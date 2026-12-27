const express = require('express');
const db = require('../db');
const {
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
} = require('../middleware/auth');

const router = express.Router();

// Helper: attach booking_passengers and booking_status_history arrays
async function enrichBookings(rows) {
  if (rows.length === 0) return [];
  const ids = rows.map((b) => b.id);

  const [passengers] = await db.query(
    `SELECT id, booking_id, student_user_id, passenger_name, pickup_stop
     FROM booking_passengers
     WHERE booking_id IN (?)
     ORDER BY id ASC`,
    [ids]
  );

  const [history] = await db.query(
    `SELECT h.id, h.booking_id, h.old_status, h.new_status, h.reason, h.changed_at,
            sp.full_name AS changed_by_name
     FROM booking_status_history h
     LEFT JOIN student_profiles sp ON sp.user_id = h.changed_by
     WHERE h.booking_id IN (?)
     ORDER BY h.changed_at ASC, h.id ASC`,
    [ids]
  );

  const passengersByBooking = {};
  for (const p of passengers) {
    if (!passengersByBooking[p.booking_id]) passengersByBooking[p.booking_id] = [];
    passengersByBooking[p.booking_id].push(p);
  }
  const historyByBooking = {};
  for (const h of history) {
    if (!historyByBooking[h.booking_id]) historyByBooking[h.booking_id] = [];
    historyByBooking[h.booking_id].push(h);
  }

  return rows.map((b) => ({
    ...b,
    passengers: passengersByBooking[b.id] || [],
    history: historyByBooking[b.id] || [],
  }));
}

const BOOKING_SELECT = `
  SELECT
    b.id, b.ride_offer_id, b.passenger_user_id,
    b.seats_booked, b.total_fare, b.discount_amount, b.final_fare,
    b.status, b.created_at, b.updated_at,
    rp.author_user_id AS driver_user_id, rp.departure_date, rp.departure_time,
    rp.status AS ride_status,
    r.start_location, r.destination,
    ro.fare_per_seat, ro.available_seats, ro.total_seats,
    v.model AS vehicle_model, vt.name AS vehicle_type_name,
    dsp.full_name AS driver_name, dsp.phone AS driver_phone, dd.code AS driver_dept,
    psp.full_name AS passenger_name, psp.student_id AS passenger_student_id,
    psp.phone AS passenger_phone, pd.code AS passenger_dept
  FROM bookings b
  JOIN ride_offers ro ON ro.ride_post_id = b.ride_offer_id
  JOIN ride_posts rp ON rp.id = ro.ride_post_id
  JOIN routes r ON r.id = rp.route_id
  JOIN vehicles v ON v.id = ro.vehicle_id
  JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
  JOIN student_profiles dsp ON dsp.user_id = rp.author_user_id
  JOIN departments dd ON dd.id = dsp.department_id
  JOIN student_profiles psp ON psp.user_id = b.passenger_user_id
  JOIN departments pd ON pd.id = psp.department_id
`;

// POST /api/bookings — passenger sends a booking request (supports group bookings)
router.post(
  '/',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const rideOfferId = Number(req.body.ride_offer_id);
    const seatsBooked = Number(req.body.seats_booked);
    const rawPassengers = Array.isArray(req.body.passengers) ? req.body.passengers : [];

    if (!rideOfferId || !Number.isInteger(seatsBooked) || seatsBooked < 1) {
      return res.status(400).json({ error: 'Valid ride and seat count (>= 1) are required.' });
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      const [rides] = await conn.query(
        `SELECT rp.id, rp.author_user_id, rp.post_type, rp.status,
                ro.available_seats, ro.fare_per_seat,
                r.start_location, r.destination
         FROM ride_offers ro
         JOIN ride_posts rp ON rp.id = ro.ride_post_id
         JOIN routes r ON r.id = rp.route_id
         WHERE ro.ride_post_id = ?
         FOR UPDATE`,
        [rideOfferId]
      );
      const ride = rides[0];
      if (!ride || ride.post_type !== 'driver') {
        await conn.rollback();
        return res.status(404).json({ error: 'Driver ride offer not found.' });
      }
      if (ride.status !== 'active') {
        await conn.rollback();
        return res.status(400).json({ error: 'This ride is no longer accepting bookings.' });
      }
      if (ride.author_user_id === req.user.id) {
        await conn.rollback();
        return res.status(400).json({ error: 'You cannot book your own ride post.' });
      }
      if (seatsBooked > ride.available_seats) {
        await conn.rollback();
        return res.status(400).json({
          error: `Only ${ride.available_seats} seat(s) available on this ride.`,
        });
      }

      const [dup] = await conn.query(
        `SELECT id FROM bookings
         WHERE ride_offer_id = ? AND passenger_user_id = ? AND status IN ('pending', 'accepted')`,
        [rideOfferId, req.user.id]
      );
      if (dup.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          error: 'You already have an active or pending booking for this ride.',
        });
      }

      const [meRows] = await conn.query(
        'SELECT full_name FROM student_profiles WHERE user_id = ?',
        [req.user.id]
      );
      const myName = meRows[0]?.full_name || 'Student Passenger';

      const totalFare = Number((seatsBooked * Number(ride.fare_per_seat)).toFixed(2));
      const [bookingResult] = await conn.query(
        `INSERT INTO bookings
           (ride_offer_id, passenger_user_id, seats_booked, total_fare, discount_amount, final_fare, status)
         VALUES (?, ?, ?, ?, 0.00, ?, 'pending')`,
        [rideOfferId, req.user.id, seatsBooked, totalFare, totalFare]
      );
      const bookingId = bookingResult.insertId;

      // Save each passenger row for group booking support
      for (let i = 0; i < seatsBooked; i++) {
        const p = rawPassengers[i] || {};
        const name = String(p.passenger_name || '').trim() || (i === 0 ? myName : `Guest ${i + 1}`);
        const pickup = String(p.pickup_stop || '').trim() || null;
        await conn.query(
          `INSERT INTO booking_passengers (booking_id, student_user_id, passenger_name, pickup_stop)
           VALUES (?, ?, ?, ?)`,
          [bookingId, i === 0 ? req.user.id : null, name, pickup]
        );
      }

      await conn.query(
        `INSERT INTO booking_status_history (booking_id, old_status, new_status, changed_by, reason)
         VALUES (?, NULL, 'pending', ?, 'Booking request submitted')`,
        [bookingId, req.user.id]
      );

      await conn.query(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES (?, 'New Booking Request', ?, 'booking')`,
        [
          ride.author_user_id,
          `${myName} requested ${seatsBooked} seat(s) for ${ride.start_location} → ${ride.destination}.`,
        ]
      );

      await conn.commit();
      res.status(201).json({
        message: 'Booking request sent!',
        id: bookingId,
        total_fare: totalFare,
      });
    } catch (err) {
      await conn.rollback();
      console.error('Create booking error:', err.message);
      res.status(500).json({ error: 'Failed to create booking.' });
    } finally {
      conn.release();
    }
  }
);

// GET /api/bookings/me — passenger's own bookings
router.get('/me', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [rows] = await db.query(
      `${BOOKING_SELECT}
       WHERE b.passenger_user_id = ?
       ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json({ bookings: await enrichBookings(rows) });
  } catch (err) {
    console.error('My bookings error:', err.message);
    res.status(500).json({ error: 'Failed to load your bookings.' });
  }
});

// GET /api/bookings/incoming — driver's incoming booking requests
router.get('/incoming', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [rows] = await db.query(
      `${BOOKING_SELECT}
       WHERE rp.author_user_id = ?
       ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json({ bookings: await enrichBookings(rows) });
  } catch (err) {
    console.error('Incoming bookings error:', err.message);
    res.status(500).json({ error: 'Failed to load incoming bookings.' });
  }
});

// PATCH /api/bookings/:id/status — accept, reject, cancel, or complete
router.patch('/:id/status', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const bookingId = Number(req.params.id);
  const { action, reason } = req.body;
  const actionMap = {
    accept: 'accepted',
    reject: 'rejected',
    cancel: 'cancelled',
    complete: 'completed',
  };
  const newStatus = actionMap[action];
  if (!newStatus) {
    return res.status(400).json({ error: 'Action must be accept, reject, cancel, or complete.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT b.id, b.ride_offer_id, b.passenger_user_id, b.seats_booked, b.status,
              rp.author_user_id AS driver_user_id,
              ro.available_seats, ro.total_seats,
              r.start_location, r.destination
       FROM bookings b
       JOIN ride_offers ro ON ro.ride_post_id = b.ride_offer_id
       JOIN ride_posts rp ON rp.id = ro.ride_post_id
       JOIN routes r ON r.id = rp.route_id
       WHERE b.id = ?
       FOR UPDATE`,
      [bookingId]
    );
    const b = rows[0];
    if (!b) {
      await conn.rollback();
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const isDriver = b.driver_user_id === req.user.id;
    const isPassenger = b.passenger_user_id === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!isDriver && !isPassenger && !isAdmin) {
      await conn.rollback();
      return res.status(403).json({ error: 'Not authorized to update this booking.' });
    }

    const oldStatus = b.status;

    if (action === 'accept') {
      if (!isDriver) {
        await conn.rollback();
        return res.status(403).json({ error: 'Only the driver can accept bookings.' });
      }
      if (oldStatus !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: `Cannot accept a ${oldStatus} booking.` });
      }
      if (b.available_seats < b.seats_booked) {
        await conn.rollback();
        return res.status(400).json({ error: 'Not enough available seats left.' });
      }
      await conn.query(
        `UPDATE ride_offers SET available_seats = available_seats - ? WHERE ride_post_id = ?`,
        [b.seats_booked, b.ride_offer_id]
      );
    } else if (action === 'reject') {
      if (!isDriver) {
        await conn.rollback();
        return res.status(403).json({ error: 'Only the driver can reject bookings.' });
      }
      if (oldStatus !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: `Cannot reject a ${oldStatus} booking.` });
      }
    } else if (action === 'cancel') {
      if (!['pending', 'accepted'].includes(oldStatus)) {
        await conn.rollback();
        return res.status(400).json({ error: `Cannot cancel a ${oldStatus} booking.` });
      }
      if (oldStatus === 'accepted') {
        await conn.query(
          `UPDATE ride_offers
           SET available_seats = LEAST(total_seats, available_seats + ?)
           WHERE ride_post_id = ?`,
          [b.seats_booked, b.ride_offer_id]
        );
      }
    } else if (action === 'complete') {
      if (!isDriver) {
        await conn.rollback();
        return res.status(403).json({ error: 'Only the driver can complete bookings.' });
      }
      if (oldStatus !== 'accepted') {
        await conn.rollback();
        return res.status(400).json({ error: 'Only accepted bookings can be marked completed.' });
      }
    }

    await conn.query(`UPDATE bookings SET status = ? WHERE id = ?`, [newStatus, bookingId]);
    await conn.query(
      `INSERT INTO booking_status_history (booking_id, old_status, new_status, changed_by, reason)
       VALUES (?, ?, ?, ?, ?)`,
      [bookingId, oldStatus, newStatus, req.user.id, reason?.trim() || null]
    );

    // Notify the other party
    const notifyUserId = isDriver ? b.passenger_user_id : b.driver_user_id;
    await conn.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, ?, ?, 'booking')`,
      [
        notifyUserId,
        `Booking ${newStatus.charAt(0).toUpperCase() + newStatus.slice(1)}`,
        `Booking #${bookingId} for ${b.start_location} → ${b.destination} is now ${newStatus}.${
          reason?.trim() ? ` Reason: ${reason.trim()}` : ''
        }`,
      ]
    );

    await conn.commit();
    res.json({ message: `Booking ${newStatus}.`, status: newStatus });
  } catch (err) {
    await conn.rollback();
    console.error('Update booking error:', err.message);
    res.status(500).json({ error: 'Failed to update booking.' });
  } finally {
    conn.release();
  }
});

module.exports = router;