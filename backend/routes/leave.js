// routes/leave.js
// Leave request management (बिदा व्यवस्थापन)

const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { authenticate, authorize, logAudit } = require("../middleware/auth");

// All routes require login
router.use(authenticate);

// ── GET /api/leave/types ─────────────────────────────────────
router.get("/types", async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT * FROM leave_types ORDER BY name");
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/leave ───────────────────────────────────────────
// Admin/HR see all; employee sees own
router.get("/", async (req, res) => {
  try {
    const { status, employee_id } = req.query;
    const isAdmin = ["admin", "hr", "manager"].includes(req.user.role_name);

    let query = `
      SELECT lr.*,
             CONCAT(e.first_name,' ',e.last_name) AS employee_name,
             e.emp_code,
             lt.name AS leave_type_name, lt.is_paid,
             CONCAT(a.first_name,' ',a.last_name) AS approved_by_name
      FROM leave_requests lr
      JOIN employees e  ON lr.employee_id   = e.id
      JOIN leave_types lt ON lr.leave_type_id = lt.id
      LEFT JOIN users ua  ON lr.approved_by   = ua.id
      LEFT JOIN employees a ON ua.employee_id  = a.id
      WHERE 1=1
    `;
    const params = [];

    if (!isAdmin) {
      // Employee sees only their own
      query += " AND lr.employee_id = ?";
      params.push(req.user.employee_id);
    } else if (employee_id) {
      query += " AND lr.employee_id = ?";
      params.push(employee_id);
    }

    if (status) { query += " AND lr.status = ?"; params.push(status); }
    query += " ORDER BY lr.created_at DESC";

    const [rows] = await db.execute(query, params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/leave ───────────────────────────────────────────
// Submit a leave request (बिदा अनुरोध पठाउनु)
router.post("/", async (req, res) => {
  try {
    const { leave_type_id, start_date, end_date, reason, employee_id } = req.body;

    if (!leave_type_id || !start_date || !end_date) {
      return res.status(400).json({ success: false, message: "leave_type_id, start_date, end_date required." });
    }

    // Determine employee: admins can submit for others
    const empId = (["admin", "hr"].includes(req.user.role_name) && employee_id)
      ? employee_id
      : req.user.employee_id;

    if (!empId) {
      return res.status(400).json({ success: false, message: "No employee linked to this account." });
    }

    // Calculate working days (सार्वजनिक बिदाहरू छोडेर)
    const start = new Date(start_date);
    const end = new Date(end_date);
    if (end < start) {
      return res.status(400).json({ success: false, message: "end_date must be after start_date." });
    }
    let totalDays = 0;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const day = d.getDay();
      if (day !== 0 && day !== 6) totalDays++; // Skip Sat/Sun
    }

    const [result] = await db.execute(
      `INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, total_days, reason)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [empId, leave_type_id, start_date, end_date, totalDays, reason || null]
    );

    await logAudit({
      userId: req.user.id, action: "CREATE", tableName: "leave_requests",
      recordId: result.insertId, newValues: { empId, leave_type_id, start_date, end_date }, req
    });

    res.status(201).json({
      success: true,
      message: `Leave request submitted for ${totalDays} working day(s).`,
      data: { id: result.insertId, total_days: totalDays }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/leave/:id/approve ────────────────────────────────
router.put("/:id/approve", authorize("admin", "hr", "manager"), async (req, res) => {
  try {
    const { status, rejection_note } = req.body; // status = approved | rejected

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ success: false, message: "status must be 'approved' or 'rejected'." });
    }

    const [result] = await db.execute(
      `UPDATE leave_requests
       SET status=?, approved_by=?, approved_at=NOW(), rejection_note=?
       WHERE id=? AND status='pending'`,
      [status, req.user.id, rejection_note || null, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Request not found or already processed." });
    }

    await logAudit({
      userId: req.user.id, action: "UPDATE", tableName: "leave_requests",
      recordId: req.params.id, newValues: { status }, req
    });

    res.json({ success: true, message: `Leave request ${status}.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── DELETE /api/leave/:id ─────────────────────────────────────
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await db.execute(
      "UPDATE leave_requests SET status='cancelled' WHERE id=? AND status='pending'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Request not found or not pending." });
    }
    res.json({ success: true, message: "Leave request cancelled." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/leave/balance/:empId ─────────────────────────────
router.get("/balance/:empId", async (req, res) => {
  try {
    const year = req.query.year || new Date().getFullYear();
    const [rows] = await db.execute(
      `SELECT lt.id, lt.name, lt.days_per_year, lt.is_paid,
              COALESCE(SUM(CASE WHEN lr.status='approved' THEN lr.total_days ELSE 0 END),0) AS used_days
       FROM leave_types lt
       LEFT JOIN leave_requests lr
         ON lt.id = lr.leave_type_id
         AND lr.employee_id = ?
         AND YEAR(lr.start_date) = ?
       GROUP BY lt.id
       ORDER BY lt.name`,
      [req.params.empId, year]
    );

    const result = rows.map(r => ({
      ...r,
      remaining_days: Math.max(0, r.days_per_year - r.used_days)
    }));

    res.json({ success: true, year, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;