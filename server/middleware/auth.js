const { auth } = require('../firebaseAdmin');
const db = require('../db');

async function verifyFirebaseToken(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing token' });
  }

  const token = header.split(' ')[1];
  try {
    const decoded = await auth.verifyIdToken(token);
    req.firebaseUser = decoded;
    next();
  } catch (err) {
    console.error('Token verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function requireAuthUser(req, res, next) {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.email, u.role, u.status, sp.verification_status
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.firebase_uid = ?`,
      [req.firebaseUser.uid]
    );
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User profile not found.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: `Your account is ${user.status}.` });
    }
    req.user = user;
    next();
  } catch (err) {
    console.error('Auth user lookup error:', err.message);
    return res.status(500).json({ error: 'Failed to load account.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

function requireVerifiedStudent(req, res, next) {
  if (req.user?.role === 'admin') return next();
  if (req.user?.verification_status !== 'approved') {
    return res.status(403).json({ error: 'Your student account must be verified first.' });
  }
  next();
}

module.exports = {
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  requireVerifiedStudent,
};