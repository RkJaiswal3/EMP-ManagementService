// routes/departments.js
const express = require("express");
const router = express.Router();
const db = require("../config/db");

// GET all departments with employee count
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT d.*, COUNT(e.id) AS employee_count
       FROM departments d
       LEFT JOIN employees e ON d.id = e.department_id AND e.status = 'active'
       GROUP BY d.id
       ORDER BY d.name`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST — Create department
router.post("/", async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ success: false, message: "Department name required" });

    const [result] = await db.execute(
      "INSERT INTO departments (name, description) VALUES (?, ?)",
      [name, description || null]
    );
    res.status(201).json({ success: true, message: "Department created!", data: { id: result.insertId } });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "Department already exists!" });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /:id/assign — Assign employee to department
router.put("/:id/assign", async (req, res) => {
  try {
    const { employee_id } = req.body;
    if (!employee_id) return res.status(400).json({ success: false, message: "employee_id required" });

    const [result] = await db.execute(
      "UPDATE employees SET department_id = ? WHERE id = ?",
      [req.params.id, employee_id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Employee not found" });
    }

    res.json({ success: true, message: "Employee assigned to department!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;