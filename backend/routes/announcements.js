// routes/announcements.js
// Company announcements (कम्पनी सूचनाहरू)

const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { authenticate, authorize, logAudit } = require("../middleware/auth");

router.use(authenticate);

// ── GET /api/announcements ────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT a.*,
              CONCAT(e.first_name,' ',e.last_name) AS created_by_name
       FROM announcements a
       LEFT JOIN users u ON a.created_by = u.id
       LEFT JOIN employees e ON u.employee_id = e.id
       WHERE a.is_active = 1
         AND (a.expires_at IS NULL OR a.expires_at > NOW())
       ORDER BY
         FIELD(a.priority,'urgent','high','medium','low'),
         a.created_at DESC`,
      []
    );
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/announcements ───────────────────────────────────
router.post("/", authorize("admin", "hr"), async (req, res) => {
  try {
    const { title, content, priority, target, target_id, expires_at } = req.body;
    if (!title || !content) {
      return res.status(400).json({ success: false, message: "title and content required." });
    }

    const [result] = await db.execute(
      `INSERT INTO announcements (title, content, priority, target, target_id, expires_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, content, priority || "medium", target || "all",
        target_id || null, expires_at || null, req.user.id]
    );

    await logAudit({
      userId: req.user.id, action: "CREATE", tableName: "announcements",
      recordId: result.insertId, newValues: { title, priority }, req
    });

    res.status(201).json({ success: true, message: "Announcement posted!", data: { id: result.insertId } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/announcements/:id ────────────────────────────────
router.put("/:id", authorize("admin", "hr"), async (req, res) => {
  try {
    const { title, content, priority, is_active, expires_at } = req.body;
    await db.execute(
      `UPDATE announcements SET title=?, content=?, priority=?, is_active=?, expires_at=? WHERE id=?`,
      [title, content, priority, is_active ?? 1, expires_at || null, req.params.id]
    );
    res.json({ success: true, message: "Announcement updated." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── DELETE /api/announcements/:id ─────────────────────────────
router.delete("/:id", authorize("admin", "hr"), async (req, res) => {
  try {
    await db.execute("UPDATE announcements SET is_active=0 WHERE id=?", [req.params.id]);
    res.json({ success: true, message: "Announcement removed." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/announcements/notifications ──────────────────────
router.get("/notifications/me", async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [req.user.id]
    );
    const [unread] = await db.execute(
      "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0",
      [req.user.id]
    );
    res.json({ success: true, unread: unread[0].count, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PUT /api/announcements/notifications/read ─────────────────
router.put("/notifications/read", async (req, res) => {
  try {
    await db.execute("UPDATE notifications SET is_read=1 WHERE user_id=?", [req.user.id]);
    res.json({ success: true, message: "All notifications marked as read." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;