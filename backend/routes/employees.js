// routes/employees.js
// All employee-related API endpoints (API = Application Programming Interface)

const express = require("express");
const router = express.Router();
const db = require("../config/db");

// ─────────────────────────────────────────
// GET /api/employees — Get all employees
// ─────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const { search, department, status } = req.query;

    let query = `
      SELECT e.*, d.name AS department_name
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE 1=1
    `;
    const params = [];

    // Search by name or email or emp_code
    if (search) {
      query += ` AND (e.first_name LIKE ? OR e.last_name LIKE ? OR e.email LIKE ? OR e.emp_code LIKE ?)`;
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }

    if (department) {
      query += ` AND e.department_id = ?`;
      params.push(department);
    }

    if (status) {
      query += ` AND e.status = ?`;
      params.push(status);
    }

    query += ` ORDER BY e.created_at DESC`;

    const [rows] = await db.execute(query, params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────
// GET /api/employees/:id — Get single employee
// ─────────────────────────────────────────
router.get("/:id", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT e.*, d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON e.department_id = d.id
       WHERE e.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Employee not found" });
    }

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────
// POST /api/employees — Add new employee
// ─────────────────────────────────────────
router.post("/", async (req, res) => {
  try {
    const {
      emp_code, first_name, last_name, email,
      phone, department_id, position, salary, join_date
    } = req.body;

    // Basic validation (जाँच / प्रमाणीकरण)
    if (!emp_code || !first_name || !last_name || !email || !join_date) {
      return res.status(400).json({
        success: false,
        message: "Required fields: emp_code, first_name, last_name, email, join_date"
      });
    }

    const [result] = await db.execute(
      `INSERT INTO employees 
       (emp_code, first_name, last_name, email, phone, department_id, position, salary, join_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [emp_code, first_name, last_name, email, phone || null, department_id || null, position || null, salary || 0, join_date]
    );

    res.status(201).json({
      success: true,
      message: "Employee added successfully!",
      data: { id: result.insertId }
    });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "Employee code or email already exists!" });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────
// PUT /api/employees/:id — Update employee
// ─────────────────────────────────────────
router.put("/:id", async (req, res) => {
  try {
    const { first_name, last_name, email, phone, department_id, position, status } = req.body;

    const [result] = await db.execute(
      `UPDATE employees 
       SET first_name=?, last_name=?, email=?, phone=?, department_id=?, position=?, status=?, updated_at=NOW()
       WHERE id=?`,
      [first_name, last_name, email, phone, department_id, position, status, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Employee not found" });
    }

    res.json({ success: true, message: "Employee updated successfully!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────
// PUT /api/employees/:id/salary — Update salary
// ─────────────────────────────────────────
router.put("/:id/salary", async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction(); // Start transaction (एकसाथ सबै काम गर्नु)

    const { new_salary, reason } = req.body;

    if (!new_salary || new_salary <= 0) {
      return res.status(400).json({ success: false, message: "Valid salary required" });
    }

    // Get current salary
    const [emp] = await conn.execute("SELECT salary FROM employees WHERE id = ?", [req.params.id]);
    if (emp.length === 0) {
      return res.status(404).json({ success: false, message: "Employee not found" });
    }

    const old_salary = emp[0].salary;

    // Update employee salary
    await conn.execute("UPDATE employees SET salary = ?, updated_at = NOW() WHERE id = ?", [new_salary, req.params.id]);

    // Save salary history (इतिहास राख्नु)
    await conn.execute(
      "INSERT INTO salary_history (employee_id, old_salary, new_salary, reason) VALUES (?, ?, ?, ?)",
      [req.params.id, old_salary, new_salary, reason || "Salary update"]
    );

    await conn.commit(); // Save all changes

    res.json({
      success: true,
      message: "Salary updated successfully!",
      data: { old_salary, new_salary }
    });
  } catch (err) {
    await conn.rollback(); // Undo if error (गल्ती भए पूर्ववत गर्नु)
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }
});

// ─────────────────────────────────────────
// DELETE /api/employees/:id — Delete employee
// ─────────────────────────────────────────
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await db.execute("DELETE FROM employees WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Employee not found" });
    }
    res.json({ success: true, message: "Employee deleted successfully!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;