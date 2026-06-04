// routes/attendance.js
// Attendance tracking routes (उपस्थिति रेकर्ड)

const express = require("express");
const router = express.Router();
const db = require("../config/db");

// GET /api/attendance — Get attendance report
router.get("/", async (req, res) => {
  try {
    const { date, employee_id, month, year } = req.query;

    let query = `
      SELECT a.*, 
             CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
             e.emp_code,
             d.name AS department_name,
             TIMEDIFF(a.check_out, a.check_in) AS hours_worked
      FROM attendance a
      JOIN employees e ON a.employee_id = e.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE 1=1
    `;
    const params = [];

    if (employee_id) { query += " AND a.employee_id = ?"; params.push(employee_id); }
    if (date) { query += " AND a.date = ?"; params.push(date); }
    if (month && year) { query += " AND MONTH(a.date) = ? AND YEAR(a.date) = ?"; params.push(month, year); }

    query += " ORDER BY a.date DESC, e.first_name ASC";

    const [rows] = await db.execute(query, params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/attendance — Mark attendance
router.post("/", async (req, res) => {
  try {
    const { employee_id, date, check_in, check_out, status, notes } = req.body;

    if (!employee_id || !date) {
      return res.status(400).json({ success: false, message: "employee_id and date required" });
    }

    await db.execute(
      `INSERT INTO attendance (employee_id, date, check_in, check_out, status, notes)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE check_in=VALUES(check_in), check_out=VALUES(check_out), 
       status=VALUES(status), notes=VALUES(notes)`,
      [employee_id, date, check_in || null, check_out || null, status || "present", notes || null]
    );

    res.status(201).json({ success: true, message: "Attendance marked successfully!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/attendance/summary — Summary report
router.get("/summary", async (req, res) => {
  try {
    const { month, year } = req.query;
    const m = month || new Date().getMonth() + 1;
    const y = year || new Date().getFullYear();

    const [rows] = await db.execute(
      `SELECT 
        e.id, e.emp_code,
        CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
        d.name AS department,
        COUNT(CASE WHEN a.status = 'present' THEN 1 END) AS present_days,
        COUNT(CASE WHEN a.status = 'absent' THEN 1 END) AS absent_days,
        COUNT(CASE WHEN a.status = 'half_day' THEN 1 END) AS half_days,
        COUNT(a.id) AS total_marked
       FROM employees e
       LEFT JOIN departments d ON e.department_id = d.id
       LEFT JOIN attendance a ON e.id = a.employee_id 
         AND MONTH(a.date) = ? AND YEAR(a.date) = ?
       WHERE e.status = 'active'
       GROUP BY e.id
       ORDER BY e.first_name`,
      [m, y]
    );

    res.json({ success: true, month: m, year: y, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;