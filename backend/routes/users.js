// routes/users.js
// User account management (प्रयोगकर्ता खाता व्यवस्थापन)
// Admin only — view, create, activate/deactivate users

const express = require("express");
const bcrypt = require("bcryptjs");
const router = express.Router();
const db = require("../config/db");
const { authenticate, authorize, logAudit } = require("../middleware/auth");

// All routes require login + admin/hr role
router.use(authenticate);

// ── GET /api/users ────────────────────────────────────────────
// Get all users with their role and linked employee info
router.get("/", authorize("admin", "hr"), async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT
        u.id,
        u.username,
        u.email,
        u.is_active,
        u.last_login,
        u.failed_attempts,
        u.locked_until,
        u.created_at,
        r.id   AS role_id,
        r.name AS role_name,
        e.id        AS employee_id,
        e.emp_code,
        e.first_name,
        e.last_name,
        e.department_id,
        d.name AS department_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN employees e ON u.employee_id = e.id
      LEFT JOIN departments d ON e.department_id = d.id
      ORDER BY u.created_at DESC
    `);

    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/users/:id ────────────────────────────────────────
router.get("/:id", authorize("admin", "hr"), async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT u.*, r.name AS role_name,
             e.first_name, e.last_name, e.emp_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN employees e ON u.employee_id = e.id
      WHERE u.id = ?
    `, [req.params.id]);

    if (!rows.length) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/users ───────────────────────────────────────────
// Admin creates a user directly (without going through register)
router.post("/", authorize("admin"), async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const { username, email, password, role_id, employee_id, emp_code } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: "username, email, password required." });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    }

    // Seed roles (safety net)
    await conn.execute(`
      INSERT IGNORE INTO roles (id, name, description) VALUES
        (1,'admin','Full access'),(2,'hr','HR access'),
        (3,'manager','Manager access'),(4,'employee','Standard access')
    `);

    // Check duplicate
    const [dup] = await conn.execute(
      "SELECT id FROM users WHERE email=? OR username=?", [email, username]
    );
    if (dup.length) {
      return res.status(409).json({ success: false, message: "Username or email already exists." });
    }

    // Resolve employee by emp_code if provided
    let resolvedEmpId = employee_id || null;
    if (!resolvedEmpId && emp_code) {
      const [emp] = await conn.execute(
        "SELECT id FROM employees WHERE emp_code=?", [emp_code.trim().toUpperCase()]
      );
      if (emp.length) resolvedEmpId = emp[0].id;
    }

    const VALID_ROLES = [1, 2, 3, 4];
    const safeRoleId = VALID_ROLES.includes(Number(role_id)) ? Number(role_id) : 4;
    const hash = await bcrypt.hash(password, 12);

    const [result] = await conn.execute(
      `INSERT INTO users (employee_id, role_id, username, email, password_hash)
       VALUES (?, ?, ?, ?, ?)`,
      [resolvedEmpId, safeRoleId, username, email, hash]
    );

    await logAudit({
      userId: req.user.id, action: "CREATE_USER", tableName: "users",
      recordId: result.insertId, newValues: { username, email, role_id: safeRoleId }, req
    });

    await conn.commit();
    res.status(201).json({
      success: true,
      message: "User created successfully!",
      data: { id: result.insertId }
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }
});

// ── PUT /api/users/:id ────────────────────────────────────────
// Update role or link to employee
router.put("/:id", authorize("admin"), async (req, res) => {
  try {
    const { role_id, employee_id, emp_code } = req.body;

    const VALID_ROLES = [1, 2, 3, 4];
    const safeRoleId = VALID_ROLES.includes(Number(role_id)) ? Number(role_id) : null;

    let resolvedEmpId = employee_id || null;
    if (!resolvedEmpId && emp_code) {
      const [emp] = await db.execute(
        "SELECT id FROM employees WHERE emp_code=?", [emp_code.trim().toUpperCase()]
      );
      if (emp.length) resolvedEmpId = emp[0].id;
    }

    // Build dynamic update
    const fields = [];
    const params = [];
    if (safeRoleId) { fields.push("role_id=?"); params.push(safeRoleId); }
    if (resolvedEmpId) { fields.push("employee_id=?"); params.push(resolvedEmpId); }

    if (!fields.length) {
      return res.status(400).json({ success: false, message: "Nothing to update." });
    }

    params.push(req.params.id);
    await db.execute(`UPDATE users SET ${fields.join(",")} WHERE id=?`, params);

    await logAudit({
      userId: req.user.id, action: "UPDATE_USER", tableName: "users",
      recordId: req.params.id, newValues: { role_id: safeRoleId, employee_id: resolvedEmpId }, req
    });

    res.json({ success: true, message: "User updated." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/users/:id/toggle ─────────────────────────────────
// Activate or deactivate a user account (खाता सक्रिय/निष्क्रिय)
router.put("/:id/toggle", authorize("admin"), async (req, res) => {
  try {
    // Prevent admin from deactivating their own account
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ success: false, message: "You cannot deactivate your own account." });
    }

    const [rows] = await db.execute("SELECT is_active FROM users WHERE id=?", [req.params.id]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const newStatus = rows[0].is_active ? 0 : 1;
    await db.execute("UPDATE users SET is_active=? WHERE id=?", [newStatus, req.params.id]);

    await logAudit({
      userId: req.user.id, action: newStatus ? "ACTIVATE_USER" : "DEACTIVATE_USER",
      tableName: "users", recordId: req.params.id, req
    });

    res.json({
      success: true,
      message: `User ${newStatus ? "activated" : "deactivated"} successfully.`,
      data: { is_active: newStatus }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/users/:id/unlock ─────────────────────────────────
// Unlock a locked account (बन्द खाता खोल्नु)
router.put("/:id/unlock", authorize("admin", "hr"), async (req, res) => {
  try {
    await db.execute(
      "UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=?",
      [req.params.id]
    );
    res.json({ success: true, message: "Account unlocked." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/users/:id/reset-password ────────────────────────
// Admin resets another user's password
router.put("/:id/reset-password", authorize("admin"), async (req, res) => {
  try {
    const { new_password } = req.body;
    if (!new_password || new_password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    }

    const hash = await bcrypt.hash(new_password, 12);
    await db.execute(
      "UPDATE users SET password_hash=?, refresh_token=NULL, failed_attempts=0, locked_until=NULL WHERE id=?",
      [hash, req.params.id]
    );

    await logAudit({
      userId: req.user.id, action: "RESET_PASSWORD", tableName: "users",
      recordId: req.params.id, req
    });

    res.json({ success: true, message: "Password reset successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── DELETE /api/users/:id ─────────────────────────────────────
router.delete("/:id", authorize("admin"), async (req, res) => {
  try {
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ success: false, message: "You cannot delete your own account." });
    }

    const [result] = await db.execute("DELETE FROM users WHERE id=?", [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    await logAudit({
      userId: req.user.id, action: "DELETE_USER", tableName: "users",
      recordId: req.params.id, req
    });

    res.json({ success: true, message: "User deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;