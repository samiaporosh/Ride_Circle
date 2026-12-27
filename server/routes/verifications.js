const express = require('express');
const db = require('../db');
const {
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
} = require('../middleware/auth');

const router = express.Router();

// POST /api/verifications/student — student submits/resubmits verification
router.post('/student', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const { university_email, id_card_doc_url } = req.body;
  if (!university_email?.trim() || !id_card_doc_url?.trim()) {
    return res.status(400).json({ error: 'University email and ID card URL are required.' });
  }
  if (req.user.verification_status === 'approved') {
    return res.status(400).json({ error: 'Your student account is already verified.' });
  }

  const conn = await db.getConnection();
  try {
    const [pending] = await conn.query(
      `SELECT id FROM student_verifications WHERE user_id = ? AND status = 'pending'`,
      [req.user.id]
    );
    if (pending.length > 0) {
      return res.status(409).json({ error: 'You already have a pending verification request.' });
    }

    await conn.beginTransaction();

    const [result] = await conn.query(
      `INSERT INTO student_verifications (user_id, university_email, id_card_doc_url, status)
       VALUES (?, ?, ?, 'pending')`,
      [req.user.id, university_email.trim(), id_card_doc_url.trim()]
    );

    await conn.query(
      `UPDATE student_profiles SET verification_status = 'pending' WHERE user_id = ?`,
      [req.user.id]
    );

    await conn.commit();
    return res.status(201).json({
      message: 'Verification request submitted.',
      id: result.insertId,
    });
  } catch (err) {
    await conn.rollback();
    console.error('Submit verification error:', err.message);
    return res.status(500).json({ error: 'Failed to submit verification.' });
  } finally {
    conn.release();
  }
});

// GET /api/verifications/student/me — student views their own submissions
router.get('/student/me', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, university_email, id_card_doc_url, status, rejection_reason, submitted_at, reviewed_at
       FROM student_verifications
       WHERE user_id = ?
       ORDER BY submitted_at DESC`,
      [req.user.id]
    );
    return res.json({ submissions: rows });
  } catch (err) {
    console.error('Get my verifications error:', err.message);
    return res.status(500).json({ error: 'Failed to load verification history.' });
  }
});

// GET /api/verifications/admin/students?status=pending — admin lists requests
router.get(
  '/admin/students',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const { status } = req.query;
    const allowed = ['pending', 'approved', 'rejected'];
    const params = [];
    let where = '';

    if (status && allowed.includes(status)) {
      where = 'WHERE sv.status = ?';
      params.push(status);
    }

    try {
      const [rows] = await db.query(
        `SELECT
           sv.id, sv.user_id, sv.university_email, sv.id_card_doc_url,
           sv.status, sv.rejection_reason, sv.submitted_at, sv.reviewed_at,
           sp.student_id, sp.full_name, sp.batch, sp.phone,
           d.code AS department_code, u.email AS account_email
         FROM student_verifications sv
         JOIN users u ON u.id = sv.user_id
         JOIN student_profiles sp ON sp.user_id = sv.user_id
         JOIN departments d ON d.id = sp.department_id
         ${where}
         ORDER BY sv.submitted_at DESC`,
        params
      );
      return res.json({ requests: rows });
    } catch (err) {
      console.error('Admin list verifications error:', err.message);
      return res.status(500).json({ error: 'Failed to load verification requests.' });
    }
  }
);

// PATCH /api/verifications/admin/students/:id — admin approves or rejects
router.patch(
  '/admin/students/:id',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const verificationId = Number(req.params.id);
    const { action, rejection_reason } = req.body;

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'Action must be "approve" or "reject".' });
    }
    if (action === 'reject' && !rejection_reason?.trim()) {
      return res.status(400).json({ error: 'Please provide a rejection reason.' });
    }

    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    const reason = action === 'reject' ? rejection_reason.trim() : null;

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.query(
        `SELECT id, user_id, status FROM student_verifications WHERE id = ? FOR UPDATE`,
        [verificationId]
      );
      const record = rows[0];
      if (!record) {
        await conn.rollback();
        return res.status(404).json({ error: 'Verification request not found.' });
      }
      if (record.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: `This request is already ${record.status}.` });
      }

      await conn.query(
        `UPDATE student_verifications
         SET status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ?`,
        [newStatus, reason, req.user.id, verificationId]
      );

      await conn.query(
        `UPDATE student_profiles SET verification_status = ? WHERE user_id = ?`,
        [newStatus, record.user_id]
      );

      const notifTitle =
        newStatus === 'approved'
          ? 'Student Verification Approved'
          : 'Student Verification Rejected';
      const notifMessage =
        newStatus === 'approved'
          ? 'Welcome to RideCircle! Your BAIUST identity is verified. You can now post and book rides.'
          : `Your student verification was rejected. Reason: ${reason}`;

      await conn.query(
        `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, 'verification')`,
        [record.user_id, notifTitle, notifMessage]
      );

      await conn.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
         VALUES (?, ?, 'student_verification', ?, ?)`,
        [
          req.user.id,
          `student_verification_${newStatus}`,
          String(verificationId),
          JSON.stringify({ target_user_id: record.user_id, rejection_reason: reason }),
        ]
      );

      await conn.commit();
      return res.json({ message: `Verification ${newStatus}.`, status: newStatus });
    } catch (err) {
      await conn.rollback();
      console.error('Review verification error:', err.message);
      return res.status(500).json({ error: 'Failed to update verification.' });
    } finally {
      conn.release();
    }
  }
);

module.exports = router;