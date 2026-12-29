const express = require('express');
const db = require('../db');
const {
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
} = require('../middleware/auth');

const router = express.Router();

// Helper: attach ordered intermediate stops to a list of ride posts
async function attachStops(posts) {
  if (posts.length === 0) return [];
  const routeIds = [...new Set(posts.map((p) => p.route_id))];
  const [stops] = await db.query(
    `SELECT route_id, stop_name, stop_order
     FROM route_stops
     WHERE route_id IN (?)
     ORDER BY route_id, stop_order ASC`,
    [routeIds]
  );

  const stopsByRoute = {};
  for (const s of stops) {
    if (!stopsByRoute[s.route_id]) stopsByRoute[s.route_id] = [];
    stopsByRoute[s.route_id].push(s.stop_name);
  }
  return posts.map((p) => ({ ...p, stops: stopsByRoute[p.route_id] || [] }));
}

const BASE_RIDE_SELECT = `
  SELECT
    rp.id, rp.author_user_id, rp.route_id, rp.post_type,
    rp.departure_date, rp.departure_time, rp.instructions,
    rp.status, rp.cancel_reason, rp.created_at,
    r.start_location, r.destination,
    sp.full_name AS author_name, sp.student_id AS author_student_id,
    sp.batch AS author_batch, sp.verification_status AS author_verification_status,
    d.code AS author_department_code,
    ro.vehicle_id, ro.total_seats, ro.available_seats, ro.fare_per_seat,
    ro.started_at, ro.completed_at,
    v.model AS vehicle_model, v.registration_number AS vehicle_reg,
    v.vehicle_type_id, vt.name AS vehicle_type_name,
    rr.seats_needed,
    (SELECT ROUND(AVG(rt.score), 1) FROM ratings rt WHERE rt.ratee_user_id = rp.author_user_id) AS avg_rating,
    (SELECT COUNT(*) FROM ratings rt WHERE rt.ratee_user_id = rp.author_user_id) AS rating_count
  FROM ride_posts rp
  JOIN routes r ON r.id = rp.route_id
  JOIN student_profiles sp ON sp.user_id = rp.author_user_id
  JOIN departments d ON d.id = sp.department_id
  LEFT JOIN ride_offers ro ON ro.ride_post_id = rp.id
  LEFT JOIN vehicles v ON v.id = ro.vehicle_id
  LEFT JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
  LEFT JOIN ride_requests rr ON rr.ride_post_id = rp.id
`;

// POST /api/rides — create a Passenger or Driver post
router.post(
  '/',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const {
      post_type,
      start_location,
      destination,
      stops = [],
      departure_date,
      departure_time,
      instructions,
      vehicle_id,
      total_seats,
      fare_per_seat,
      seats_needed,
    } = req.body;

    if (!['driver', 'passenger'].includes(post_type)) {
      return res.status(400).json({ error: 'post_type must be "driver" or "passenger".' });
    }
    if (!start_location?.trim() || !destination?.trim() || !departure_date || !departure_time) {
      return res.status(400).json({
        error: 'Starting location, destination, departure date, and time are required.',
      });
    }

    const cleanStops = Array.isArray(stops)
      ? stops.map((s) => String(s).trim()).filter(Boolean)
      : String(stops || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const conn = await db.getConnection();
    try {
      // Validate role-specific fields & business rules
      if (post_type === 'driver') {
        const seats = Number(total_seats);
        const fare = Number(fare_per_seat);

        if (!vehicle_id || !Number.isInteger(seats) || seats < 1 || Number.isNaN(fare) || fare < 0) {
          return res.status(400).json({
            error: 'Vehicle, valid seat count (>= 1), and fare (>= 0) are required for Driver Posts.',
          });
        }

        const [dv] = await conn.query(
          `SELECT id FROM driver_verifications WHERE user_id = ? AND status = 'approved' LIMIT 1`,
          [req.user.id]
        );
        if (dv.length === 0) {
          return res.status(403).json({
            error: 'Only approved drivers can publish Driver Posts.',
          });
        }

        const [vh] = await conn.query(
          `SELECT id, seat_capacity, approval_status FROM vehicles
           WHERE id = ? AND owner_user_id = ?`,
          [Number(vehicle_id), req.user.id]
        );
        if (vh.length === 0) {
          return res.status(404).json({ error: 'Selected vehicle not found.' });
        }
        if (vh[0].approval_status !== 'approved') {
          return res.status(403).json({
            error: 'Only approved vehicles can be used for active Driver Posts.',
          });
        }
        if (seats > vh[0].seat_capacity) {
          return res.status(400).json({
            error: `Available seats cannot exceed vehicle capacity (${vh[0].seat_capacity}).`,
          });
        }
      } else {
        const needed = Number(seats_needed);
        if (!Number.isInteger(needed) || needed < 1) {
          return res.status(400).json({ error: 'Seats needed must be at least 1.' });
        }
      }

      await conn.beginTransaction();

      const [routeResult] = await conn.query(
        `INSERT INTO routes (start_location, destination, created_by) VALUES (?, ?, ?)`,
        [start_location.trim(), destination.trim(), req.user.id]
      );
      const routeId = routeResult.insertId;

      for (let i = 0; i < cleanStops.length; i++) {
        await conn.query(
          `INSERT INTO route_stops (route_id, stop_name, stop_order) VALUES (?, ?, ?)`,
          [routeId, cleanStops[i], i + 1]
        );
      }

      const [postResult] = await conn.query(
        `INSERT INTO ride_posts
           (author_user_id, route_id, post_type, departure_date, departure_time, instructions, status)
         VALUES (?, ?, ?, ?, ?, ?, 'active')`,
        [
          req.user.id,
          routeId,
          post_type,
          departure_date,
          departure_time,
          instructions?.trim() || null,
        ]
      );
      const postId = postResult.insertId;

      if (post_type === 'driver') {
        const seats = Number(total_seats);
        await conn.query(
          `INSERT INTO ride_offers
             (ride_post_id, vehicle_id, total_seats, available_seats, fare_per_seat)
           VALUES (?, ?, ?, ?, ?)`,
          [postId, Number(vehicle_id), seats, seats, Number(fare_per_seat)]
        );
      } else {
        await conn.query(
          `INSERT INTO ride_requests (ride_post_id, seats_needed) VALUES (?, ?)`,
          [postId, Number(seats_needed)]
        );
      }

      await conn.commit();
      res.status(201).json({ message: 'Ride post published!', id: postId });
    } catch (err) {
      await conn.rollback();
      console.error('Create ride error:', err.message);
      res.status(500).json({ error: 'Failed to create ride post.' });
    } finally {
      conn.release();
    }
  }
);

// GET /api/rides/me — current student's own posts (Driver & Passenger)
router.get('/me', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  try {
    const [rows] = await db.query(
      `${BASE_RIDE_SELECT}
       WHERE rp.author_user_id = ?
       ORDER BY rp.created_at DESC`,
      [req.user.id]
    );
    const rides = await attachStops(rows);
    res.json({ rides });
  } catch (err) {
    console.error('My rides error:', err.message);
    res.status(500).json({ error: 'Failed to load your ride posts.' });
  }
});

// GET /api/rides — search & filter active rides
router.get(
  '/',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const {
      type = 'driver',
      from,
      to,
      stop,
      date,
      time_from,
      min_seats,
      vehicle_type_id,
      min_fare,
      max_fare,
    } = req.query;

    const postType = type === 'passenger' ? 'passenger' : 'driver';
    const clauses = ['rp.post_type = ?', "rp.status = 'active'"];
    const params = [postType];

    if (from?.trim()) {
      clauses.push('r.start_location LIKE ?');
      params.push(`%${from.trim()}%`);
    }
    if (to?.trim()) {
      clauses.push('r.destination LIKE ?');
      params.push(`%${to.trim()}%`);
    }
    if (stop?.trim()) {
      clauses.push(
        `EXISTS (SELECT 1 FROM route_stops rs WHERE rs.route_id = rp.route_id AND rs.stop_name LIKE ?)`
      );
      params.push(`%${stop.trim()}%`);
    }
    if (date) {
      clauses.push('rp.departure_date = ?');
      params.push(date);
    }
    if (time_from) {
      clauses.push('rp.departure_time >= ?');
      params.push(time_from);
    }
    if (min_seats !== undefined && min_seats !== '') {
      clauses.push(postType === 'driver' ? 'ro.available_seats >= ?' : 'rr.seats_needed >= ?');
      params.push(Number(min_seats));
    }
    if (postType === 'driver') {
      if (vehicle_type_id !== undefined && vehicle_type_id !== '') {
        clauses.push('v.vehicle_type_id = ?');
        params.push(Number(vehicle_type_id));
      }
      if (min_fare !== undefined && min_fare !== '') {
        clauses.push('ro.fare_per_seat >= ?');
        params.push(Number(min_fare));
      }
      if (max_fare !== undefined && max_fare !== '') {
        clauses.push('ro.fare_per_seat <= ?');
        params.push(Number(max_fare));
      }
    }

    try {
      const [rows] = await db.query(
        `${BASE_RIDE_SELECT}
         WHERE ${clauses.join(' AND ')}
         ORDER BY rp.departure_date ASC, rp.departure_time ASC`,
        params
      );
      const rides = await attachStops(rows);
      res.json({ rides });
    } catch (err) {
      console.error('Search rides error:', err.message);
      res.status(500).json({ error: 'Failed to search rides.' });
    }
  }
);

// GET /api/rides/:id — ride details
router.get(
  '/:id',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    try {
      const [rows] = await db.query(`${BASE_RIDE_SELECT} WHERE rp.id = ?`, [Number(req.params.id)]);
      if (rows.length === 0) return res.status(404).json({ error: 'Ride post not found.' });
      const [ride] = await attachStops(rows);
      res.json({ ride });
    } catch (err) {
      console.error('Ride details error:', err.message);
      res.status(500).json({ error: 'Failed to load ride details.' });
    }
  }
);

// PATCH /api/rides/:id/status — activate, deactivate, start, complete, or cancel
router.patch('/:id/status', verifyFirebaseToken, requireAuthUser, async (req, res) => {
  const postId = Number(req.params.id);
  const { status, cancel_reason } = req.body;
  const allowed = ['active', 'inactive', 'started', 'completed', 'cancelled'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  if (status === 'cancelled' && !cancel_reason?.trim()) {
    return res.status(400).json({ error: 'Please provide a cancellation reason.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT id, author_user_id, post_type, status FROM ride_posts WHERE id = ? FOR UPDATE',
      [postId]
    );
    const post = rows[0];
    if (!post) {
      await conn.rollback();
      return res.status(404).json({ error: 'Ride post not found.' });
    }
    if (post.author_user_id !== req.user.id && req.user.role !== 'admin') {
      await conn.rollback();
      return res.status(403).json({ error: 'Only the post author or admin can update this post.' });
    }
    if (['cancelled', 'completed'].includes(post.status)) {
      await conn.rollback();
      return res.status(400).json({ error: `Cannot change a ${post.status} ride post.` });
    }

    await conn.query(
      `UPDATE ride_posts SET status = ?, cancel_reason = ? WHERE id = ?`,
      [status, status === 'cancelled' ? cancel_reason.trim() : null, postId]
    );

    if (post.post_type === 'driver' && status === 'started') {
      await conn.query(`UPDATE ride_offers SET started_at = NOW() WHERE ride_post_id = ?`, [postId]);
    }
    if (post.post_type === 'driver' && status === 'completed') {
      await conn.query(`UPDATE ride_offers SET completed_at = NOW() WHERE ride_post_id = ?`, [postId]);
    }

    await conn.commit();
    res.json({ message: `Ride post marked as ${status}.`, status });
  } catch (err) {
    await conn.rollback();
    console.error('Update ride status error:', err.message);
    res.status(500).json({ error: 'Failed to update ride status.' });
  } finally {
    conn.release();
  }
});
// POST /api/rides/requests/:id/offer — approved driver accepts a passenger request
router.post(
  '/requests/:id/offer',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const requestId = Number(req.params.id);
    const vehicleId = Number(req.body.vehicle_id);
    const totalSeats = req.body.total_seats ? Number(req.body.total_seats) : null;
    const farePerSeat = Number(req.body.fare_per_seat);
    const instructions = String(req.body.instructions || '').trim() || null;

    if (!requestId || !vehicleId || Number.isNaN(farePerSeat) || farePerSeat < 0) {
      return res.status(400).json({
        error: 'Valid vehicle and fare per seat (>= 0) are required.',
      });
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      // 1. Lock & validate the passenger request
      const [reqRows] = await conn.query(
        `SELECT rp.id, rp.author_user_id, rp.route_id, rp.post_type, rp.status,
                rp.departure_date, rp.departure_time,
                rr.seats_needed,
                r.start_location, r.destination,
                sp.full_name AS passenger_name
         FROM ride_posts rp
         JOIN ride_requests rr ON rr.ride_post_id = rp.id
         JOIN routes r ON r.id = rp.route_id
         JOIN student_profiles sp ON sp.user_id = rp.author_user_id
         WHERE rp.id = ?
         FOR UPDATE`,
        [requestId]
      );
      const request = reqRows[0];
      if (!request || request.post_type !== 'passenger') {
        await conn.rollback();
        return res.status(404).json({ error: 'Passenger ride request not found.' });
      }
      if (request.status !== 'active') {
        await conn.rollback();
        return res.status(400).json({ error: 'This request is no longer active.' });
      }
      if (request.author_user_id === req.user.id) {
        await conn.rollback();
        return res.status(400).json({ error: 'You cannot offer a ride on your own request.' });
      }

      // 2. Verify driver & vehicle approval rules
      const [dv] = await conn.query(
        `SELECT id FROM driver_verifications WHERE user_id = ? AND status = 'approved' LIMIT 1`,
        [req.user.id]
      );
      if (dv.length === 0) {
        await conn.rollback();
        return res.status(403).json({
          error: 'Only approved drivers can accept passenger requests.',
        });
      }

      const [vh] = await conn.query(
        `SELECT id, model, seat_capacity, approval_status FROM vehicles
         WHERE id = ? AND owner_user_id = ?`,
        [vehicleId, req.user.id]
      );
      if (vh.length === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'Selected vehicle not found.' });
      }
      if (vh[0].approval_status !== 'approved') {
        await conn.rollback();
        return res.status(403).json({
          error: 'Only approved vehicles can be used to offer rides.',
        });
      }

      const finalTotalSeats = totalSeats ?? request.seats_needed;
      if (!Number.isInteger(finalTotalSeats) || finalTotalSeats < request.seats_needed) {
        await conn.rollback();
        return res.status(400).json({
          error: `Total seats must be at least ${request.seats_needed} to cover this request.`,
        });
      }
      if (finalTotalSeats > vh[0].seat_capacity) {
        await conn.rollback();
        return res.status(400).json({
          error: `Total seats cannot exceed vehicle capacity (${vh[0].seat_capacity}).`,
        });
      }

      // 3. Create matching Driver Post & reserve the passenger's seats
      const [offerPost] = await conn.query(
        `INSERT INTO ride_posts
           (author_user_id, route_id, post_type, departure_date, departure_time, instructions, status)
         VALUES (?, ?, 'driver', ?, ?, ?, 'active')`,
        [
          req.user.id,
          request.route_id,
          request.departure_date,
          request.departure_time,
          instructions,
        ]
      );
      const offerPostId = offerPost.insertId;
      const availableSeats = finalTotalSeats - request.seats_needed;

      await conn.query(
        `INSERT INTO ride_offers
           (ride_post_id, vehicle_id, total_seats, available_seats, fare_per_seat)
         VALUES (?, ?, ?, ?, ?)`,
        [offerPostId, vehicleId, finalTotalSeats, availableSeats, farePerSeat]
      );

      // 4. Create the accepted booking for the passenger
      const totalFare = Number((request.seats_needed * farePerSeat).toFixed(2));
      const [bookingResult] = await conn.query(
        `INSERT INTO bookings
           (ride_offer_id, passenger_user_id, seats_booked, total_fare, discount_amount, final_fare, status)
         VALUES (?, ?, ?, ?, 0.00, ?, 'accepted')`,
        [offerPostId, request.author_user_id, request.seats_needed, totalFare, totalFare]
      );
      const bookingId = bookingResult.insertId;

      for (let i = 0; i < request.seats_needed; i++) {
        await conn.query(
          `INSERT INTO booking_passengers (booking_id, student_user_id, passenger_name, pickup_stop)
           VALUES (?, ?, ?, ?)`,
          [
            bookingId,
            i === 0 ? request.author_user_id : null,
            i === 0 ? request.passenger_name : `Guest ${i + 1}`,
            request.start_location,
          ]
        );
      }

      await conn.query(
        `INSERT INTO booking_status_history (booking_id, old_status, new_status, changed_by, reason)
         VALUES (?, NULL, 'accepted', ?, 'Driver accepted passenger ride request')`,
        [bookingId, req.user.id]
      );

      // 5. Mark the passenger request as claimed (inactive)
      await conn.query(`UPDATE ride_posts SET status = 'inactive' WHERE id = ?`, [requestId]);

      const [driverProfile] = await conn.query(
        `SELECT full_name FROM student_profiles WHERE user_id = ?`,
        [req.user.id]
      );
      const driverName = driverProfile[0]?.full_name || 'A verified driver';

      await conn.query(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES (?, 'Ride Request Accepted', ?, 'booking')`,
        [
          request.author_user_id,
          `${driverName} accepted your ride request (${request.start_location} → ${request.destination}) with ${vh[0].model} at ৳${farePerSeat.toFixed(0)}/seat. Check your Bookings tab!`,
        ]
      );

      await conn.commit();
      res.status(201).json({
        message: 'Passenger request accepted! Booking added to your Bookings tab.',
        booking_id: bookingId,
        ride_offer_id: offerPostId,
      });
    } catch (err) {
      await conn.rollback();
      console.error('Offer ride error:', err.message);
      res.status(500).json({ error: 'Failed to accept passenger request.' });
    } finally {
      conn.release();
    }
  }
);

module.exports = router;