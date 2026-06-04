// // server.js — Main entry point (मुख्य फाइल)
// // This file starts the entire backend server

// require("dotenv").config();
// const express = require("express");
// const cors = require("cors");
// const helmet = require("helmet");
// const morgan = require("morgan");

// const app = express();
// const PORT = process.env.PORT || 3000;

// // ─────────────────────────────────────────
// // Middleware (बीचमा काम गर्ने layer)
// // ─────────────────────────────────────────
// app.use(helmet());                          // Security headers
// app.use(cors({ origin: "*" }));            // Allow frontend to connect
// app.use(express.json());                    // Parse JSON body
// app.use(express.urlencoded({ extended: true }));
// app.use(morgan("dev"));                     // Log all requests
// app.use(express.static("../frontend"));    // Serve frontend files

// // ─────────────────────────────────────────
// // Routes (API बाटोहरू)
// // ─────────────────────────────────────────
// app.use("/api/employees", require("./routes/employees"));
// app.use("/api/departments", require("./routes/departments"));
// app.use("/api/attendance", require("./routes/attendance"));

// // Dashboard stats endpoint
// app.get("/api/dashboard", async (req, res) => {
//   try {
//     const db = require("./config/db");

//     const [[{ total_employees }]] = await db.execute("SELECT COUNT(*) AS total_employees FROM employees WHERE status = 'active'");
//     const [[{ total_departments }]] = await db.execute("SELECT COUNT(*) AS total_departments FROM departments");
//     const [[{ present_today }]] = await db.execute("SELECT COUNT(*) AS present_today FROM attendance WHERE date = CURDATE() AND status = 'present'");
//     const [[{ avg_salary }]] = await db.execute("SELECT ROUND(AVG(salary), 2) AS avg_salary FROM employees WHERE status = 'active'");

//     res.json({
//       success: true,
//       data: { total_employees, total_departments, present_today, avg_salary }
//     });
//   } catch (err) {
//     res.status(500).json({ success: false, message: err.message });
//   }
// });

// // Health check (सर्भर ठीक छ कि छैन जाँच्ने)
// app.get("/api/health", (req, res) => {
//   res.json({ success: true, message: "Server is running!", timestamp: new Date() });
// });

// // 404 handler
// app.use((req, res) => {
//   res.status(404).json({ success: false, message: "Route not found" });
// });

// // Global error handler (सबै error समात्ने)
// app.use((err, req, res, next) => {
//   console.error(err.stack);
//   res.status(500).json({ success: false, message: "Internal server error" });
// });

// // Start server
// app.listen(PORT, () => {
//   console.log(`🚀 Server running at http://localhost:${PORT}`);
//   console.log(`📊 API Base URL: http://localhost:${PORT}/api`);
// });

// server.js — EMS Production Backend v2.0
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Security Middleware ─────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || "*", credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));
app.use(express.static("../frontend"));

// Rate limiting — prevent brute force (बारम्बार attack रोक्ने)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutes
  max: 200,
  message: { success: false, message: "Too many requests. Try after 15 minutes." }
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,                    // Only 20 login attempts per 15 min
  message: { success: false, message: "Too many login attempts. Try later." }
});
app.use("/api/", limiter);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// ─── Auth Middleware (for protected routes) ──────────────────
const { authenticate, authorize } = require("./middleware/auth");

// ─── Routes ─────────────────────────────────────────────────
app.use("/api/auth", require("./routes/auth"));
app.use("/api/employees", authenticate, require("./routes/employees"));
app.use("/api/departments", authenticate, require("./routes/departments"));
app.use("/api/attendance", authenticate, require("./routes/attendance"));
app.use("/api/leave", require("./routes/leave"));
app.use("/api/payroll", require("./routes/payroll"));
app.use("/api/announcements", require("./routes/announcements"));
app.use("/api/users", require("./routes/users"));

// ─── Dashboard (Admin/HR only) ───────────────────────────────
app.get("/api/dashboard", authenticate, async (req, res) => {
  try {
    const db = require("./config/db");
    const [[{ total_employees }]] = await db.execute("SELECT COUNT(*) AS total_employees FROM employees WHERE status='active'");
    const [[{ total_departments }]] = await db.execute("SELECT COUNT(*) AS total_departments FROM departments");
    const [[{ present_today }]] = await db.execute("SELECT COUNT(*) AS present_today FROM attendance WHERE date=CURDATE() AND status='present'");
    const [[{ avg_salary }]] = await db.execute("SELECT ROUND(AVG(salary),2) AS avg_salary FROM employees WHERE status='active'");
    const [[{ pending_leaves }]] = await db.execute("SELECT COUNT(*) AS pending_leaves FROM leave_requests WHERE status='pending'");
    const [[{ total_users }]] = await db.execute("SELECT COUNT(*) AS total_users FROM users WHERE is_active=1");

    res.json({
      success: true, data: {
        total_employees, total_departments, present_today, avg_salary, pending_leaves, total_users
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── Audit Logs (Admin only) ─────────────────────────────────
app.get("/api/audit-logs", authenticate, authorize("admin"), async (req, res) => {
  try {
    const db = require("./config/db");
    const [rows] = await db.execute(
      `SELECT al.*, u.username, CONCAT(e.first_name,' ',e.last_name) AS full_name
       FROM audit_logs al
       LEFT JOIN users u ON al.user_id = u.id
       LEFT JOIN employees e ON u.employee_id = e.id
       ORDER BY al.created_at DESC LIMIT 100`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── Health check ─────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "EMS Server is running!", version: "2.0", timestamp: new Date() });
});

// ─── 404 handler ─────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// ─── Global error handler ────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("💥 Error:", err.stack);
  res.status(500).json({ success: false, message: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`🚀 EMS Server v2.0 running at http://localhost:${PORT}`);
  console.log(`🔐 Auth:       http://localhost:${PORT}/api/auth`);
  console.log(`👥 Employees:  http://localhost:${PORT}/api/employees`);
  console.log(`📅 Attendance: http://localhost:${PORT}/api/attendance`);
  console.log(`🏖  Leave:      http://localhost:${PORT}/api/leave`);
  console.log(`💵 Payroll:    http://localhost:${PORT}/api/payroll`);
});
