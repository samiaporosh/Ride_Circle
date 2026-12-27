const express = require('express');
const db = require('../db');
const { verifyFirebaseToken, requireAuthUser } = require('../middleware/auth');

const router = express.Router();

// GET /api/payments/methods — active payment methods
router.get('/methods', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id, name FROM payment_methods WHERE is_active = 1 ORDER BY id'
    );
    res.json({ methods: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load payment methods.' });
  }
});

// GET /api/payments/me — current user's payments (as passenger)
router.get('/me', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT p.id, p.booking_id, p.payment_method_id, pm.name AS method_name,
              p.amount, p.status, p.transaction_ref, p.paid_at, p.created_at,
              (SELECT rf.status FROM refunds rf WHERE rf.payment_id = p.id ORDER BY rf.id DESC LIMIT 1) AS refund_status
       FROM payments p
       JOIN payment_methods pm ON pm.id = p.payment_method_id
       JOIN bookings b ON b.id = p.booking_id
       WHERE b.passenger_user_id = ?
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    res.json({ payments: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load payments.' });
  }
});

// POST /api/payments/apply-promo — apply a promo code to a booking
router.post('/apply-promo', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const bookingId = Number(req.body.booking_id);
  const code = String(req.body.code || '').trim().toUpperCase();
  if (!bookingId || !code) {
    return res.status(400).json({ error: 'Booking ID and promo code are required.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [bookings] = await conn.query(
      `SELECT id, passenger_user_id, total_fare, status
       FROM bookings WHERE id = ? FOR UPDATE`,
      [bookingId]
    );
    const b = bookings[0];
    if (!b || b.passenger_user_id !== req.user.id) {
      await conn.rollback();
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (!['pending', 'accepted'].includes(b.status)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Promo codes can only be applied before completion.' });
    }

    const [already] = await conn.query(
      'SELECT id FROM booking_promotions WHERE booking_id = ?',
      [bookingId]
    );
    if (already.length > 0) {
      await conn.rollback();
      return res.status(409).json({ error: 'A promo code is already applied to this booking.' });
    }

    const [paid] = await conn.query(
      `SELECT id FROM payments WHERE booking_id = ? AND status = 'paid'`,
      [bookingId]
    );
    if (paid.length > 0) {
      await conn.rollback();
      return res.status(400).json({ error: 'Cannot apply promo after payment is completed.' });
    }

    const [promos] = await conn.query(
      `SELECT id, code, discount_type, discount_value, max_uses, used_count
       FROM promotions
       WHERE UPPER(code) = ? AND is_active = 1 AND NOW() BETWEEN valid_from AND valid_until
       FOR UPDATE`,
      [code]
    );
    const promo = promos[0];
    if (!promo) {
      await conn.rollback();
      return res.status(404).json({ error: 'Invalid or expired promo code.' });
    }
    if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
      await conn.rollback();
      return res.status(400).json({ error: 'This promo code has reached its usage limit.' });
    }

    const total = Number(b.total_fare);
    const rawDiscount =
      promo.discount_type === 'percent'
        ? (total * Number(promo.discount_value)) / 100
        : Number(promo.discount_value);
    const discountApplied = Number(Math.min(total, rawDiscount).toFixed(2));
    const finalFare = Number((total - discountApplied).toFixed(2));

    await conn.query(
      `INSERT INTO booking_promotions (booking_id, promotion_id, discount_applied)
       VALUES (?, ?, ?)`,
      [bookingId, promo.id, discountApplied]
    );
    await conn.query(
      `UPDATE bookings SET discount_amount = ?, final_fare = ? WHERE id = ?`,
      [discountApplied, finalFare, bookingId]
    );
    await conn.query(
      `UPDATE promotions SET used_count = used_count + 1 WHERE id = ?`,
      [promo.id]
    );

    await conn.commit();
    res.json({
      message: `Promo ${promo.code} applied! Saved ৳${discountApplied.toFixed(0)}.`,
      discount_applied: discountApplied,
      final_fare: finalFare,
    });
  } catch (err) {
    await conn.rollback();
    console.error(err.message);
    res.status(500).json({ error: 'Failed to apply promo code.' });
  } finally {
    conn.release();
  }
});

// POST /api/payments — record a simulated payment for an accepted/completed booking
router.post('/', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const bookingId = Number(req.body.booking_id);
  const paymentMethodId = Number(req.body.payment_method_id);
  if (!bookingId || !paymentMethodId) {
    return res.status(400).json({ error: 'Booking and payment method are required.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [bookings] = await conn.query(
      `SELECT b.id, b.passenger_user_id, b.final_fare, b.status,
              rp.author_user_id AS driver_user_id
       FROM bookings b
       JOIN ride_offers ro ON ro.ride_post_id = b.ride_offer_id
       JOIN ride_posts rp ON rp.id = ro.ride_post_id
       WHERE b.id = ? FOR UPDATE`,
      [bookingId]
    );
    const b = bookings[0];
    if (!b || b.passenger_user_id !== req.user.id) {
      await conn.rollback();
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (!['accepted', 'completed'].includes(b.status)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Only accepted or completed bookings can be paid.' });
    }

    const [existing] = await conn.query(
      `SELECT id FROM payments WHERE booking_id = ? AND status = 'paid'`,
      [bookingId]
    );
    if (existing.length > 0) {
      await conn.rollback();
      return res.status(409).json({ error: 'This booking is already paid.' });
    }

    const [methods] = await conn.query(
      'SELECT id, name FROM payment_methods WHERE id = ? AND is_active = 1',
      [paymentMethodId]
    );
    if (methods.length === 0) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid payment method.' });
    }

    const txRef = `RC-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const [result] = await conn.query(
      `INSERT INTO payments (booking_id, payment_method_id, amount, status, transaction_ref, paid_at)
       VALUES (?, ?, ?, 'paid', ?, NOW())`,
      [bookingId, paymentMethodId, b.final_fare, txRef]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, 'Payment Received', ?, 'payment')`,
      [
        b.driver_user_id,
        `Payment of ৳${Number(b.final_fare).toFixed(0)} via ${methods[0].name} recorded for booking #${bookingId} (${txRef}).`,
      ]
    );

    await conn.commit();
    res.status(201).json({
      message: `Payment successful (${txRef}).`,
      id: result.insertId,
      transaction_ref: txRef,
    });
  } catch (err) {
    await conn.rollback();
    console.error(err.message);
    res.status(500).json({ error: 'Failed to process payment.' });
  } finally {
    conn.release();
  }
});

// POST /api/payments/:id/refund — passenger requests a refund
router.post('/:id/refund', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const paymentId = Number(req.params.id);
  const reason = String(req.body.reason || '').trim();
  if (!reason) {
    return res.status(400).json({ error: 'Please provide a refund reason.' });
  }

  try {
    const [rows] = await db.query(
      `SELECT p.id, p.amount, p.status, b.passenger_user_id
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
       WHERE p.id = ?`,
      [paymentId]
    );
    const p = rows[0];
    if (!p || p.passenger_user_id !== req.user.id) {
      return res.status(404).json({ error: 'Payment not found.' });
    }
    if (p.status !== 'paid') {
      return res.status(400).json({ error: 'Only paid transactions can be refunded.' });
    }

    const [dup] = await db.query(
      `SELECT id FROM refunds WHERE payment_id = ? AND status IN ('pending', 'approved', 'completed')`,
      [paymentId]
    );
    if (dup.length > 0) {
      return res.status(409).json({ error: 'A refund request already exists for this payment.' });
    }

    await db.query(
      `INSERT INTO refunds (payment_id, amount, reason, status) VALUES (?, ?, ?, 'pending')`,
      [paymentId, p.amount, reason]
    );
    res.status(201).json({ message: 'Refund request submitted for admin review.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to request refund.' });
  }
});

module.exports = router;