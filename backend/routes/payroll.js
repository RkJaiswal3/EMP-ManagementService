// routes/payroll.js
// Payroll generation & payslip (तलब पर्ची)

const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { authenticate, authorize, logAudit } = require("../middleware/auth");

router.use(authenticate);

// ── GET /api/payroll ─────────────────────────────────────────
router.get("/", authorize("admin", "hr"), async (req, res) => {
  try {
    const { month, year, status } = req.query;
    let query = `
      SELECT p.*, CONCAT(e.first_name,' ',e.last_name) AS employee_name,
             e.emp_code, d.name AS department_name
      FROM payroll p
      JOIN employees e ON p.employee_id = e.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE 1=1
    `;
    const params = [];
    if (month) { query += " AND p.month = ?"; params.push(month); }
    if (year) { query += " AND p.year = ?"; params.push(year); }
    if (status) { query += " AND p.status = ?"; params.push(status); }
    query += " ORDER BY p.year DESC, p.month DESC, e.first_name";

    const [rows] = await db.execute(query, params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/payroll/my ───────────────────────────────────────
// Employee sees own payslips
router.get("/my", async (req, res) => {
  try {
    if (!req.user.employee_id) {
      return res.status(400).json({ success: false, message: "No employee linked." });
    }
    const [rows] = await db.execute(
      "SELECT * FROM payroll WHERE employee_id = ? ORDER BY year DESC, month DESC",
      [req.user.employee_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/payroll/generate ────────────────────────────────
// Generate payroll for a month (तलब तयार गर्नु)
router.post("/generate", authorize("admin", "hr"), async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const { month, year, allowances = 0, deductions = 0 } = req.body;
    if (!month || !year) {
      return res.status(400).json({ success: false, message: "month and year required." });
    }

    // Get all active employees
    const [employees] = await conn.execute(
      "SELECT id, salary FROM employees WHERE status = 'active'"
    );

    const results = [];
    for (const emp of employees) {
      // Count attendance for the month
      const [attRows] = await conn.execute(
        `SELECT
          COUNT(CASE WHEN status='present'  THEN 1 END) AS present_days,
          COUNT(CASE WHEN status='absent'   THEN 1 END) AS absent_days,
          COUNT(CASE WHEN status='half_day' THEN 1 END) AS half_days,
          COUNT(*) AS marked_days
         FROM attendance
         WHERE employee_id=? AND MONTH(date)=? AND YEAR(date)=?`,
        [emp.id, month, year]
      );
      const att = attRows[0];

      // Days in month
      const daysInMonth = new Date(year, month, 0).getDate();
      const workingDays = daysInMonth - 8; // Approximate (skip weekends)
      const presentDays = att.present_days + att.half_days * 0.5;
      const absentDays = att.absent_days;

      // Simple payroll calculation (सरल तलब गणना)
      const dailyRate = emp.salary / workingDays;
      const basicSalary = workingDays > 0
        ? Math.round((presentDays / workingDays) * emp.salary)
        : emp.salary;

      // 20% tax on salary above 50000
      const taxableAmount = Math.max(0, basicSalary + Number(allowances) - 50000);
      const tax = Math.round(taxableAmount * 0.1); // 10% tax

      const netSalary = basicSalary + Number(allowances) - Number(deductions) - tax;

      // Upsert payroll record
      await conn.execute(
        `INSERT INTO payroll
           (employee_id, month, year, basic_salary, allowances, deductions, tax, net_salary,
            working_days, present_days, absent_days, status, generated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
         ON DUPLICATE KEY UPDATE
           basic_salary=VALUES(basic_salary), allowances=VALUES(allowances),
           deductions=VALUES(deductions), tax=VALUES(tax), net_salary=VALUES(net_salary),
           working_days=VALUES(working_days), present_days=VALUES(present_days),
           absent_days=VALUES(absent_days), status='draft', generated_by=VALUES(generated_by)`,
        [emp.id, month, year, basicSalary, allowances, deductions, tax, netSalary,
          workingDays, presentDays, absentDays, req.user.id]
      );

      results.push({ employee_id: emp.id, net_salary: netSalary });
    }

    await conn.commit();
    await logAudit({
      userId: req.user.id, action: "GENERATE_PAYROLL", tableName: "payroll",
      newValues: { month, year, count: results.length }, req
    });

    res.json({
      success: true,
      message: `Payroll generated for ${results.length} employees (${month}/${year})`,
      data: results
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }
});

// ── PUT /api/payroll/:id/pay ──────────────────────────────────
router.put("/:id/pay", authorize("admin", "hr"), async (req, res) => {
  try {
    const [result] = await db.execute(
      "UPDATE payroll SET status='paid', paid_at=NOW() WHERE id=? AND status='processed'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(400).json({ success: false, message: "Payroll not found or not in processed state." });
    }
    res.json({ success: true, message: "Marked as paid!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/payroll/:id/process ─────────────────────────────
router.put("/:id/process", authorize("admin", "hr"), async (req, res) => {
  try {
    const [result] = await db.execute(
      "UPDATE payroll SET status='processed' WHERE id=? AND status='draft'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(400).json({ success: false, message: "Payroll not found or already processed." });
    }
    res.json({ success: true, message: "Payroll processed!" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;