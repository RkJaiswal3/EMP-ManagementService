// config/db.js
// Database Connection using Pool (पुल = एकै समयमा धेरै connection)
// Pool is better than single connection for production

const mysql = require("mysql2/promise");
require("dotenv").config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "emp_management",
  waitForConnections: true,   // Wait if all connections are busy
  connectionLimit: 10,         // Max 10 connections at once
  queueLimit: 0,               // No limit on waiting queries
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

// Test connection on startup
async function testConnection() {
  try {
    const conn = await pool.getConnection();
    console.log("✅ MySQL Connected Successfully!");
    conn.release(); // Release back to pool
  } catch (err) {
    console.error("❌ MySQL Connection Failed:", err.message);
    process.exit(1);
  }
}

testConnection();

module.exports = pool;