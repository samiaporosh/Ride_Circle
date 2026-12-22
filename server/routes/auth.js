const express = require('express');
const db = require('../db');
const { verifyFirebaseToken } = require('../middleware/auth');
const router = express.Router();
async function getUserProfile(firebaseUid) {
  const [rows] = await db.query(
    `SELECT
       u.id, u.firebase_uid, u.email, u.role, u.status, u.created_at,
       sp.student_id, sp.full_name, sp.department_id,
       d.code AS department_code, d.name AS department_name,
       sp.batch, sp.phone, sp.photo_url, sp.verification_status
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN departments d ON d.id = sp.department_id
     WHERE u.firebase_uid = ?`,
    [firebaseUid]
  );
  return rows[0] || null;
}
router.post('/register', verifyFirebaseToken, async (req, res) => {
  const { uid, email } = req.firebaseUser;
  const { student_id, full_name, department_id, batch, phone } = req.body;

  if (!student_id || !full_name || !department_id || !batch || !phone) {
    return res.status(400).json({ error: 'All student fields are required.' });
  }
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [userResult] = await conn.query(
      `INSERT INTO users (firebase_uid, email, role, status) VALUES (?, ?, 'student', 'active')`,
      [uid, email]
    );
    const userId = userResult.insertId;
    await conn.query(
      `INSERT INTO student_profiles
         (user_id, student_id, full_name, department_id, batch, phone, verification_status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [userId, student_id.trim(), full_name.trim(), Number(department_id), batch.trim(), phone.trim()]
    );
    await conn.query(
      `INSERT INTO notification_preferences (user_id) VALUES (?)`,
      [userId]
    );
    await conn.commit();
    const profile = await getUserProfile(uid);
    return res.status(201).json({ user: profile });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This email or Student ID is already registered.' });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ error: 'Invalid department selected.' });
    }
    console.error('Register error:', err.message);
    return res.status(500).json({ error: 'Registration failed.' });
  } finally {
    conn.release();
  }
});

router.get('/me', verifyFirebaseToken, async (req, res) => {
  try {
    const profile = await getUserProfile(req.firebaseUser.uid);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found. Please complete registration.' });
    }
    return res.json({ user: profile });
  } catch (err) {
    console.error('Get me error:', err.message);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});
module.exports = router;