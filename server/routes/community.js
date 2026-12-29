const express = require('express');
const db = require('../db');
const { verifyFirebaseToken, requireAuthUser } = require('../middleware/auth');

const router = express.Router();
router.use(verifyFirebaseToken, requireAuthUser);

// ============================================================
// Notifications & Preferences
// ============================================================

// GET /api/community/notifications
router.get('/notifications', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, title, message, type, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.user.id]
    );
    const unreadCount = rows.filter((n) => !n.is_read).length;
    res.json({ notifications: rows, unread_count: unreadCount });
  } catch (err) {
    console.error('Notifications error:', err.message);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

// PATCH /api/community/notifications/:id/read
router.patch('/notifications/:id/read', async (req, res) => {
  try {
    await db.query(
      `UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`,
      [Number(req.params.id), req.user.id]
    );
    res.json({ message: 'Marked as read.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// PATCH /api/community/notifications/read-all
router.patch('/notifications/read-all', async (req, res) => {
  try {
    await db.query(
      `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`,
      [req.user.id]
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// GET /api/community/notification-preferences
router.get('/notification-preferences', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT booking_updates, verification_updates, ride_reminders,
              complaint_updates, admin_announcements
       FROM notification_preferences
       WHERE user_id = ?`,
      [req.user.id]
    );
    res.json({
      preferences: rows[0] || {
        booking_updates: 1,
        verification_updates: 1,
        ride_reminders: 1,
        complaint_updates: 1,
        admin_announcements: 1,
      },
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load notification preferences.' });
  }
});

// PUT /api/community/notification-preferences
router.put('/notification-preferences', async (req, res) => {
  const b = (v) => (v ? 1 : 0);
  const {
    booking_updates = 1,
    verification_updates = 1,
    ride_reminders = 1,
    complaint_updates = 1,
    admin_announcements = 1,
  } = req.body;

  try {
    await db.query(
      `INSERT INTO notification_preferences
         (user_id, booking_updates, verification_updates, ride_reminders, complaint_updates, admin_announcements)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         booking_updates = VALUES(booking_updates),
         verification_updates = VALUES(verification_updates),
         ride_reminders = VALUES(ride_reminders),
         complaint_updates = VALUES(complaint_updates),
         admin_announcements = VALUES(admin_announcements)`,
      [
        req.user.id,
        b(booking_updates),
        b(verification_updates),
        b(ride_reminders),
        b(complaint_updates),
        b(admin_announcements),
      ]
    );
    res.json({ message: 'Notification preferences saved.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to save preferences.' });
  }
});

// ============================================================
// Complaints & Attachments
// ============================================================

// GET /api/community/complaints/me
router.get('/complaints/me', async (req, res) => {
  try {
    const [complaints] = await db.query(
      `SELECT c.id, c.ride_post_id, c.reported_user_id, c.category,
              c.description, c.status, c.admin_notes, c.created_at, c.resolved_at,
              sp.full_name AS reported_name
       FROM complaints c
       LEFT JOIN student_profiles sp ON sp.user_id = c.reported_user_id
       WHERE c.reporter_user_id = ?
       ORDER BY c.created_at DESC`,
      [req.user.id]
    );
    if (complaints.length === 0) return res.json({ complaints: [] });

    const ids = complaints.map((c) => c.id);
    const [attachments] = await db.query(
      `SELECT id, complaint_id, file_url, uploaded_at
       FROM complaint_attachments WHERE complaint_id IN (?)`,
      [ids]
    );
    const byId = {};
    for (const a of attachments) {
      if (!byId[a.complaint_id]) byId[a.complaint_id] = [];
      byId[a.complaint_id].push(a);
    }
    res.json({
      complaints: complaints.map((c) => ({ ...c, attachments: byId[c.id] || [] })),
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load complaints.' });
  }
});

// POST /api/community/complaints
router.post('/complaints', async (req, res) => {
  const { category, description, ride_post_id, reported_user_id, attachment_url } = req.body;
  if (!category?.trim() || !description?.trim()) {
    return res.status(400).json({ error: 'Category and description are required.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO complaints (ride_post_id, reporter_user_id, reported_user_id, category, description, status)
       VALUES (?, ?, ?, ?, ?, 'open')`,
      [
        ride_post_id ? Number(ride_post_id) : null,
        req.user.id,
        reported_user_id ? Number(reported_user_id) : null,
        category.trim(),
        description.trim(),
      ]
    );
    const complaintId = result.insertId;

    if (attachment_url?.trim()) {
      await conn.query(
        `INSERT INTO complaint_attachments (complaint_id, file_url) VALUES (?, ?)`,
        [complaintId, attachment_url.trim()]
      );
    }

    await conn.commit();
    res.status(201).json({ message: 'Complaint submitted for admin review.', id: complaintId });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ error: 'Invalid Ride Post ID or User ID provided.' });
    }
    console.error(err.message);
    res.status(500).json({ error: 'Failed to submit complaint.' });
  } finally {
    conn.release();
  }
});

// ============================================================
// Emergency Contacts
// ============================================================

router.get('/emergency-contacts', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, contact_name, relationship, phone, created_at
       FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ contacts: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load emergency contacts.' });
  }
});

router.post('/emergency-contacts', async (req, res) => {
  const { contact_name, relationship, phone } = req.body;
  if (!contact_name?.trim() || !relationship?.trim() || !phone?.trim()) {
    return res.status(400).json({ error: 'Name, relationship, and phone are required.' });
  }
  try {
    const [result] = await db.query(
      `INSERT INTO emergency_contacts (user_id, contact_name, relationship, phone)
       VALUES (?, ?, ?, ?)`,
      [req.user.id, contact_name.trim(), relationship.trim(), phone.trim()]
    );
    res.status(201).json({ message: 'Emergency contact added.', id: result.insertId });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to add emergency contact.' });
  }
});

router.delete('/emergency-contacts/:id', async (req, res) => {
  try {
    await db.query(`DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?`, [
      Number(req.params.id),
      req.user.id,
    ]);
    res.json({ message: 'Emergency contact removed.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to remove contact.' });
  }
});

// ============================================================
// Saved Places
// ============================================================

router.get('/saved-places', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, label, address, latitude, longitude, created_at
       FROM saved_places WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ places: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load saved places.' });
  }
});

router.post('/saved-places', async (req, res) => {
  const { label, address } = req.body;
  if (!label?.trim() || !address?.trim()) {
    return res.status(400).json({ error: 'Label and address are required.' });
  }
  try {
    const [result] = await db.query(
      `INSERT INTO saved_places (user_id, label, address) VALUES (?, ?, ?)`,
      [req.user.id, label.trim(), address.trim()]
    );
    res.status(201).json({ message: 'Saved place added.', id: result.insertId });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to add saved place.' });
  }
});

router.delete('/saved-places/:id', async (req, res) => {
  try {
    await db.query(`DELETE FROM saved_places WHERE id = ? AND user_id = ?`, [
      Number(req.params.id),
      req.user.id,
    ]);
    res.json({ message: 'Saved place removed.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to remove saved place.' });
  }
});

module.exports = router;