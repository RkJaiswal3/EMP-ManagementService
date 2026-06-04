// middleware/auth.js
// Protects routes — only logged-in users can access
// JWT = JSON Web Token (डिजिटल पहिचान पत्र)

const jwt = require("jsonwebtoken");
const db = require("../config/db");

const JWT_SECRET = process.env.JWT_SECRET || "ems_super_secret_change_in_production";

// ─── Verify token ───────────────────────────────────────────
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "No token provided. Please login." });
    }

    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    // Load fresh user from DB every request (ensures deactivated users are blocked)
    const [rows] = await db.execute(
      `SELECT u.*, r.name AS role_name, e.first_name, e.last_name, e.emp_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN employees e ON u.employee_id = e.id
       WHERE u.id = ? AND u.is_active = 1`,
      [decoded.userId]
    );

    if (!rows.length) {
      return res.status(401).json({ success: false, message: "Account not found or deactivated." });
    }

    // Check if account is locked (धेरै गलत password हानेको)
    const user = rows[0];
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({ success: false, message: "Account temporarily locked. Try again later." });
    }

    req.user = user; // Attach user info to request
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Session expired. Please login again." });
    }
    return res.status(401).json({ success: false, message: "Invalid token." });
  }
}

// ─── Role-based access control ─────────────────────────────
// Usage: authorize("admin", "hr")
function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role_name)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${roles.join(" or ")}`
      });
    }
    next();
  };
}

// ─── Audit log helper ──────────────────────────────────────
async function logAudit({ userId, action, tableName, recordId, oldValues, newValues, req }) {
  try {
    await db.execute(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId || null,
        action,
        tableName || null,
        recordId || null,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        req?.ip || null,
        req?.headers?.["user-agent"] || null,
      ]
    );
  } catch (_) {
    // Audit log failure should never crash main request
  }
}

module.exports = { authenticate, authorize, logAudit, JWT_SECRET };