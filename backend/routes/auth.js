// routes/auth.js
// User registration (दर्ता) and login (लगइन)

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const router = express.Router();
const db = require("../config/db");
const { authenticate, logAudit, JWT_SECRET } = require("../middleware/auth");

const JWT_EXPIRES = "8h";   // Token valid for 8 hours
const REFRESH_EXPIRES = "7d";   // Refresh token valid 7 days
const MAX_ATTEMPTS = 5;      // Lock after 5 failed logins
const LOCK_MINUTES = 15;

// ── Helper: generate tokens ──────────────────────────────────
function generateTokens(userId, roleId, roleName) {
  const payload = { userId, roleId, roleName };
  const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });
  const refreshToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: REFRESH_EXPIRES });
  return { accessToken, refreshToken };
}

// ─────────────────────────────────────────────────────────────
// POST /api/auth/register
// Create a new user account linked to an employee
// ─────────────────────────────────────────────────────────────
router.post("/register", async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    // Accept both employee_id (number) and emp_code (string like "EMP001")
    const { username, email, password, employee_id, emp_code, role_id } = req.body;

    // ── Validation (प्रमाणीकरण) ──
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: "username, email and password are required." });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: "Invalid email format." });
    }

    // Validate role_id — allowed values: 1=admin, 2=hr, 3=manager, 4=employee
    // We validate in code, not DB, so it works even before seed data is inserted
    const VALID_ROLES = [1, 2, 3, 4];
    const finalRoleId = Number(role_id);
    const safeRoleId = VALID_ROLES.includes(finalRoleId) ? finalRoleId : 4; // default = employee

    // ── Check duplicate username/email ──
    const [existing] = await conn.execute(
      "SELECT id FROM users WHERE email = ? OR username = ?",
      [email, username]
    );
    if (existing.length) {
      return res.status(409).json({ success: false, message: "Username or email already taken." });
    }

    // ── Resolve employee: accept emp_code OR employee_id ──
    let resolvedEmpId = employee_id || null;

    if (!resolvedEmpId && emp_code) {
      // Look up employee by code (e.g. "EMP001")
      const [empRows] = await conn.execute(
        "SELECT id FROM employees WHERE emp_code = ?", [emp_code.trim().toUpperCase()]
      );
      if (!empRows.length) {
        return res.status(404).json({ success: false, message: `Employee code "${emp_code}" not found.` });
      }
      resolvedEmpId = empRows[0].id;
    }

    if (resolvedEmpId) {
      // Make sure employee record actually exists
      const [emp] = await conn.execute("SELECT id FROM employees WHERE id = ?", [resolvedEmpId]);
      if (!emp.length) {
        return res.status(404).json({ success: false, message: "Employee not found." });
      }
      // Make sure employee does not already have a login account
      const [linked] = await conn.execute("SELECT id FROM users WHERE employee_id = ?", [resolvedEmpId]);
      if (linked.length) {
        return res.status(409).json({ success: false, message: "This employee already has a login account." });
      }
    }

    // ── Hash password with bcrypt (पासवर्ड सुरक्षित गर्नु) ──
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    const [result] = await conn.execute(
      `INSERT INTO users (employee_id, role_id, username, email, password_hash)
       VALUES (?, ?, ?, ?, ?)`,
      [resolvedEmpId || null, safeRoleId, username, email, passwordHash]
    );

    await logAudit({
      userId: result.insertId,
      action: "REGISTER",
      tableName: "users",
      recordId: result.insertId,
      newValues: { username, email, role_id: safeRoleId },
      req,
    });

    await conn.commit();
    res.status(201).json({
      success: true,
      message: "Account created successfully! Please login.",
      data: { userId: result.insertId }
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/auth/login
// ─────────────────────────────────────────────────────────────
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Username and password required." });
    }

    // Find user by username OR email
    const [rows] = await db.execute(
      `SELECT u.*, r.name AS role_name, e.first_name, e.last_name, e.emp_code, e.profile_photo
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN employees e ON u.employee_id = e.id
       WHERE (u.username = ? OR u.email = ?) AND u.is_active = 1`,
      [username, username]
    );

    if (!rows.length) {
      return res.status(401).json({ success: false, message: "Invalid credentials." });
    }

    const user = rows[0];

    // Check if account is locked (खाता बन्द छ?)
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({
        success: false,
        message: `Account locked due to too many failed attempts. Try after ${user.locked_until}.`
      });
    }

    // Verify password
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      // Increment failed attempts
      const attempts = user.failed_attempts + 1;
      const lockSql = attempts >= MAX_ATTEMPTS
        ? ", locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)"
        : "";
      const params = attempts >= MAX_ATTEMPTS
        ? [attempts, LOCK_MINUTES, user.id]
        : [attempts, user.id];
      await db.execute(
        `UPDATE users SET failed_attempts = ? ${lockSql} WHERE id = ?`, params
      );
      return res.status(401).json({
        success: false,
        message: attempts >= MAX_ATTEMPTS
          ? `Too many failed attempts. Account locked for ${LOCK_MINUTES} minutes.`
          : "Invalid credentials."
      });
    }

    // Reset failed attempts on success
    const { accessToken, refreshToken } = generateTokens(user.id, user.role_id, user.role_name);

    await db.execute(
      `UPDATE users SET failed_attempts=0, locked_until=NULL, last_login=NOW(), refresh_token=? WHERE id=?`,
      [refreshToken, user.id]
    );

    await logAudit({ userId: user.id, action: "LOGIN", tableName: "users", recordId: user.id, req });

    res.json({
      success: true,
      message: `Welcome back, ${user.first_name || user.username}!`,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role_name,
          fullName: user.first_name ? `${user.first_name} ${user.last_name}` : user.username,
          empCode: user.emp_code || null,
          photo: user.profile_photo || null,
        }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/auth/refresh — get new access token
// ─────────────────────────────────────────────────────────────
router.post("/refresh", async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ success: false, message: "Refresh token required." });

    const decoded = jwt.verify(refreshToken, JWT_SECRET);
    const [rows] = await db.execute(
      "SELECT u.*, r.name AS role_name FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ? AND u.refresh_token = ? AND u.is_active = 1",
      [decoded.userId, refreshToken]
    );

    if (!rows.length) return res.status(401).json({ success: false, message: "Invalid refresh token." });

    const { accessToken, refreshToken: newRefresh } = generateTokens(rows[0].id, rows[0].role_id, rows[0].role_name);
    await db.execute("UPDATE users SET refresh_token = ? WHERE id = ?", [newRefresh, rows[0].id]);

    res.json({ success: true, data: { accessToken, refreshToken: newRefresh } });
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired refresh token." });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/auth/logout
// ─────────────────────────────────────────────────────────────
router.post("/logout", authenticate, async (req, res) => {
  await db.execute("UPDATE users SET refresh_token = NULL WHERE id = ?", [req.user.id]);
  await logAudit({ userId: req.user.id, action: "LOGOUT", tableName: "users", recordId: req.user.id, req });
  res.json({ success: true, message: "Logged out successfully." });
});

// ─────────────────────────────────────────────────────────────
// GET /api/auth/me — get current user info
// ─────────────────────────────────────────────────────────────
router.get("/me", authenticate, (req, res) => {
  const u = req.user;
  res.json({
    success: true,
    data: {
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role_name,
      fullName: u.first_name ? `${u.first_name} ${u.last_name}` : u.username,
      empCode: u.emp_code || null,
    }
  });
});

// ─────────────────────────────────────────────────────────────
// PUT /api/auth/change-password
// ─────────────────────────────────────────────────────────────
router.put("/change-password", authenticate, async (req, res) => {
  try {
    const { old_password, new_password } = req.body;
    if (!old_password || !new_password) {
      return res.status(400).json({ success: false, message: "old_password and new_password required." });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ success: false, message: "New password must be at least 8 characters." });
    }

    const [rows] = await db.execute("SELECT password_hash FROM users WHERE id = ?", [req.user.id]);
    const valid = await bcrypt.compare(old_password, rows[0].password_hash);
    if (!valid) return res.status(401).json({ success: false, message: "Old password is incorrect." });

    const hash = await bcrypt.hash(new_password, 12);
    await db.execute("UPDATE users SET password_hash = ?, refresh_token = NULL WHERE id = ?", [hash, req.user.id]);
    await logAudit({ userId: req.user.id, action: "CHANGE_PASSWORD", tableName: "users", recordId: req.user.id, req });

    res.json({ success: true, message: "Password changed successfully. Please login again." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;