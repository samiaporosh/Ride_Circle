const express = require('express');
const db = require('../db');
const { verifyFirebaseToken, requireAuthUser } = require('../middleware/auth');

const router = express.Router();

// GET /api/ratings/me — ratings given and received
router.get('/me', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [given] = await db.query(
      `SELECT id, booking_id, ratee_user_id, score, review, created_at
       FROM ratings WHERE rater_user_id = ? ORDER BY created_at DESC`,
      [req.user.id]
    );
    const [received] = await db.query(
      `SELECT r.id, r.booking_id, r.score, r.review, r.created_at, sp.full_name AS rater_name
       FROM ratings r
       JOIN student_profiles sp ON sp.user_id = r.rater_user_id
       WHERE r.ratee_user_id = ?
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );
    const avg =
      received.length > 0
        ? Number((received.reduce((s, r) => s + r.score, 0) / received.length).toFixed(1))
        : null;
    res.json({ given, received, avg_rating: avg });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load ratings.' });
  }
});

// POST /api/ratings — rate driver or passenger after completed booking
router.post('/', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const bookingId = Number(req.body.booking_id);
  const score = Number(req.body.score);
  const review = String(req.body.review || '').trim() || null;

  if (!bookingId || !Number.isInteger(score) || score < 1 || score > 5) {
    return res.status(400).json({ error: 'Booking ID and score (1 to 5) are required.' });
  }

  try {
    const [rows] = await db.query(
      `SELECT b.id, b.passenger_user_id, b.status, rp.author_user_id AS driver_user_id
       FROM bookings b
       JOIN ride_offers ro ON ro.ride_post_id = b.ride_offer_id
       JOIN ride_posts rp ON rp.id = ro.ride_post_id
       WHERE b.id = ?`,
      [bookingId]
    );
    const b = rows[0];
    if (!b) return res.status(404).json({ error: 'Booking not found.' });
    if (b.status !== 'completed') {
      return res.status(400).json({ error: 'You can only rate completed bookings.' });
    }

    let rateeUserId = null;
    if (req.user.id === b.passenger_user_id) rateeUserId = b.driver_user_id;
    else if (req.user.id === b.driver_user_id) rateeUserId = b.passenger_user_id;
    else return res.status(403).json({ error: 'You are not part of this booking.' });

    await db.query(
      `INSERT INTO ratings (booking_id, rater_user_id, ratee_user_id, score, review)
       VALUES (?, ?, ?, ?, ?)`,
      [bookingId, req.user.id, rateeUserId, score, review]
    );
    res.status(201).json({ message: 'Rating submitted!' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'You have already rated this booking.' });
    }
    console.error(err.message);
    res.status(500).json({ error: 'Failed to submit rating.' });
  }
});

module.exports = router;