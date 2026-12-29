const express = require('express');
const db = require('../db');
const {
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
} = require('../middleware/auth');

const router = express.Router();
router.use(verifyFirebaseToken, requireAuthUser, requireAdmin);

// GET /api/admin/overview — dashboard KPIs
router.get('/overview', async (req, res) => {
  try {
    const [[stats]] = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'student') AS total_students,
        (SELECT COUNT(*) FROM student_profiles WHERE verification_status = 'approved') AS verified_students,
        (SELECT COUNT(*) FROM student_verifications WHERE status = 'pending') AS pending_student_verifications,
        (SELECT COUNT(*) FROM driver_verifications WHERE status = 'approved') AS approved_drivers,
        (SELECT COUNT(*) FROM driver_verifications WHERE status = 'pending') AS pending_driver_verifications,
        (SELECT COUNT(*) FROM vehicles) AS total_vehicles,
        (SELECT COUNT(*) FROM vehicles WHERE approval_status = 'pending') AS pending_vehicles,
        (SELECT COUNT(*) FROM ride_posts) AS total_ride_posts,
        (SELECT COUNT(*) FROM bookings) AS total_bookings,
        (SELECT COUNT(*) FROM bookings WHERE status = 'completed') AS completed_rides,
        (SELECT COUNT(*) FROM bookings WHERE status = 'cancelled') AS cancelled_rides,
        (SELECT COUNT(*) FROM complaints WHERE status IN ('open', 'under_review')) AS pending_complaints,
        (SELECT COUNT(*) FROM refunds WHERE status = 'pending') AS pending_refunds
    `);
    res.json({ stats });
  } catch (err) {
    console.error('Admin overview error:', err.message);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

// GET /api/admin/users?search=
router.get('/users', async (req, res) => {
  const search = String(req.query.search || '').trim();
  const params = [];
  let where = '';
  if (search) {
    where = `WHERE u.email LIKE ? OR sp.full_name LIKE ? OR sp.student_id LIKE ?`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  try {
    const [rows] = await db.query(
      `SELECT u.id, u.email, u.role, u.status, u.created_at,
              sp.student_id, sp.full_name, sp.batch, sp.phone, sp.verification_status,
              d.code AS department_code
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN departments d ON d.id = sp.department_id
       ${where}
       ORDER BY u.created_at DESC
       LIMIT 100`,
      params
    );
    res.json({ users: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

// PATCH /api/admin/users/:id/status — activate, suspend, deactivate
router.patch('/users/:id/status', async (req, res) => {
  const targetId = Number(req.params.id);
  const { status } = req.body;
  if (!['active', 'suspended', 'deactivated'].includes(status)) {
    return res.status(400).json({ error: 'Status must be active, suspended, or deactivated.' });
  }
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot change your own account status.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(`UPDATE users SET status = ? WHERE id = ?`, [
      status,
      targetId,
    ]);
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'User not found.' });
    }
    await conn.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, ?, 'user', ?, ?)`,
      [req.user.id, `user_status_${status}`, String(targetId), JSON.stringify({ status })]
    );
    await conn.commit();
    res.json({ message: `User account marked as ${status}.` });
  } catch (err) {
    await conn.rollback();
    console.error(err.message);
    res.status(500).json({ error: 'Failed to update user status.' });
  } finally {
    conn.release();
  }
});

// GET /api/admin/complaints
router.get('/complaints', async (req, res) => {
  try {
    const [complaints] = await db.query(
      `SELECT c.id, c.ride_post_id, c.reporter_user_id, c.reported_user_id,
              c.category, c.description, c.status, c.admin_notes,
              c.created_at, c.resolved_at,
              rep.full_name AS reporter_name, rep.student_id AS reporter_student_id,
              tgt.full_name AS reported_name
       FROM complaints c
       JOIN student_profiles rep ON rep.user_id = c.reporter_user_id
       LEFT JOIN student_profiles tgt ON tgt.user_id = c.reported_user_id
       ORDER BY c.created_at DESC`
    );
    if (complaints.length === 0) return res.json({ complaints: [] });

    const ids = complaints.map((c) => c.id);
    const [attachments] = await db.query(
      `SELECT id, complaint_id, file_url FROM complaint_attachments WHERE complaint_id IN (?)`,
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

// PATCH /api/admin/complaints/:id
router.patch('/complaints/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { status, admin_notes } = req.body;
  if (!['open', 'under_review', 'resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid complaint status.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT id, reporter_user_id FROM complaints WHERE id = ? FOR UPDATE`,
      [id]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const isDone = ['resolved', 'dismissed'].includes(status);
    await conn.query(
      `UPDATE complaints
       SET status = ?, admin_notes = ?, resolved_by = ?, resolved_at = ?
       WHERE id = ?`,
      [
        status,
        admin_notes?.trim() || null,
        isDone ? req.user.id : null,
        isDone ? new Date() : null,
        id,
      ]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, 'Complaint Status Updated', ?, 'complaint')`,
      [
        rows[0].reporter_user_id,
        `Your complaint #${id} is now marked as ${status.replace('_', ' ')}.${
          admin_notes?.trim() ? ` Note: ${admin_notes.trim()}` : ''
        }`,
      ]
    );

    await conn.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, ?, 'complaint', ?, ?)`,
      [
        req.user.id,
        `complaint_${status}`,
        String(id),
        JSON.stringify({ admin_notes: admin_notes?.trim() || null }),
      ]
    );

    await conn.commit();
    res.json({ message: `Complaint updated to ${status}.` });
  } catch (err) {
    await conn.rollback();
    console.error(err.message);
    res.status(500).json({ error: 'Failed to update complaint.' });
  } finally {
    conn.release();
  }
});

// GET /api/admin/refunds
router.get('/refunds', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT rf.id, rf.payment_id, rf.amount, rf.reason, rf.status,
              rf.created_at, rf.processed_at,
              p.transaction_ref, p.booking_id,
              sp.full_name AS passenger_name, sp.student_id AS passenger_student_id
       FROM refunds rf
       JOIN payments p ON p.id = rf.payment_id
       JOIN bookings b ON b.id = p.booking_id
       JOIN student_profiles sp ON sp.user_id = b.passenger_user_id
       ORDER BY rf.created_at DESC`
    );
    res.json({ refunds: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load refunds.' });
  }
});

// PATCH /api/admin/refunds/:id
router.patch('/refunds/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  if (!['approved', 'rejected', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved, rejected, or completed.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT rf.id, rf.payment_id, rf.amount, rf.status, b.passenger_user_id
       FROM refunds rf
       JOIN payments p ON p.id = rf.payment_id
       JOIN bookings b ON b.id = p.booking_id
       WHERE rf.id = ? FOR UPDATE`,
      [id]
    );
    const rf = rows[0];
    if (!rf) {
      await conn.rollback();
      return res.status(404).json({ error: 'Refund request not found.' });
    }
    if (['completed', 'rejected'].includes(rf.status)) {
      await conn.rollback();
      return res.status(400).json({ error: `Refund is already ${rf.status}.` });
    }

    await conn.query(
      `UPDATE refunds SET status = ?, processed_by = ?, processed_at = NOW() WHERE id = ?`,
      [status, req.user.id, id]
    );

    if (status === 'completed') {
      await conn.query(`UPDATE payments SET status = 'refunded' WHERE id = ?`, [rf.payment_id]);
    }

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, 'Refund Update', ?, 'payment')`,
      [rf.passenger_user_id, `Your refund request (#${id}) for ৳${Number(rf.amount).toFixed(0)} is now ${status}.`]
    );

    await conn.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, ?, 'refund', ?, ?)`,
      [req.user.id, `refund_${status}`, String(id), JSON.stringify({ payment_id: rf.payment_id })]
    );

    await conn.commit();
    res.json({ message: `Refund marked as ${status}.` });
  } catch (err) {
    await conn.rollback();
    console.error(err.message);
    res.status(500).json({ error: 'Failed to update refund.' });
  } finally {
    conn.release();
  }
});

// Promotions CRUD
router.get('/promotions', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, code, description, discount_type, discount_value,
              valid_from, valid_until, max_uses, used_count, is_active
       FROM promotions ORDER BY id DESC`
    );
    res.json({ promotions: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load promotions.' });
  }
});

router.post('/promotions', async (req, res) => {
  const { code, description, discount_type, discount_value, valid_from, valid_until, max_uses } =
    req.body;
  const cleanCode = String(code || '').trim().toUpperCase();
  const val = Number(discount_value);

  if (!cleanCode || !['percent', 'fixed'].includes(discount_type) || !(val > 0) || !valid_from || !valid_until) {
    return res.status(400).json({ error: 'Code, type, value (>0), and validity dates are required.' });
  }
  if (new Date(valid_until) <= new Date(valid_from)) {
    return res.status(400).json({ error: 'valid_until must be after valid_from.' });
  }

  try {
    const [result] = await db.query(
      `INSERT INTO promotions
         (code, description, discount_type, discount_value, valid_from, valid_until, max_uses, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        cleanCode,
        description?.trim() || null,
        discount_type,
        val,
        valid_from,
        valid_until,
        max_uses ? Number(max_uses) : null,
      ]
    );
    await db.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'promotion_created', 'promotion', ?, ?)`,
      [req.user.id, String(result.insertId), JSON.stringify({ code: cleanCode, discount_type, val })]
    );
    res.status(201).json({ message: `Promo code ${cleanCode} created.`, id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That promo code already exists.' });
    }
    console.error(err.message);
    res.status(500).json({ error: 'Failed to create promo code.' });
  }
});

router.patch('/promotions/:id/toggle', async (req, res) => {
  try {
    await db.query(
      `UPDATE promotions SET is_active = IF(is_active = 1, 0, 1) WHERE id = ?`,
      [Number(req.params.id)]
    );
    res.json({ message: 'Promotion status toggled.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to toggle promotion.' });
  }
});

// GET /api/admin/audit-logs
router.get('/audit-logs', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT al.id, al.action, al.entity_type, al.entity_id, al.details, al.created_at,
              sp.full_name AS actor_name, u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    );
    res.json({ logs: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

module.exports = router;