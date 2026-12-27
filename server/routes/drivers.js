const express = require('express');
const db = require('../db');
const {
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  requireVerifiedStudent,
} = require('../middleware/auth');

const router = express.Router();
const ALLOWED_DOC_TYPES = ['registration', 'fitness', 'tax_token', 'insurance', 'other'];

// GET /api/drivers/vehicle-types — public lookup
router.get('/vehicle-types', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name, max_seats FROM vehicle_types ORDER BY max_seats');
    res.json({ vehicle_types: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load vehicle types.' });
  }
});

// ============================================================
// Student: Driver Verification
// ============================================================

// GET /api/drivers/verification/me
router.get(
  '/verification/me',
  verifyFirebaseToken,
  requireAuthUser,
  async (req, res) => {
    try {
      const [rows] = await db.query(
        `SELECT id, license_number, license_expiry, license_doc_url,
                status, rejection_reason, submitted_at, reviewed_at
         FROM driver_verifications
         WHERE user_id = ?
         ORDER BY submitted_at DESC`,
        [req.user.id]
      );
      const isApproved = rows.some((r) => r.status === 'approved');
      res.json({ is_approved_driver: isApproved, submissions: rows });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: 'Failed to load driver verification.' });
    }
  }
);

// POST /api/drivers/verification
router.post(
  '/verification',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const { license_number, license_expiry, license_doc_url } = req.body;
    if (!license_number?.trim() || !license_expiry || !license_doc_url?.trim()) {
      return res.status(400).json({
        error: 'License number, expiry date, and document URL are required.',
      });
    }

    try {
      const [existing] = await db.query(
        `SELECT status FROM driver_verifications
         WHERE user_id = ? AND status IN ('pending', 'approved')`,
        [req.user.id]
      );
      if (existing.some((r) => r.status === 'approved')) {
        return res.status(400).json({ error: 'You are already an approved driver.' });
      }
      if (existing.some((r) => r.status === 'pending')) {
        return res.status(409).json({ error: 'You already have a pending driver request.' });
      }

      const [result] = await db.query(
        `INSERT INTO driver_verifications (user_id, license_number, license_expiry, license_doc_url, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [req.user.id, license_number.trim(), license_expiry, license_doc_url.trim()]
      );
      res.status(201).json({ message: 'Driver verification submitted.', id: result.insertId });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'This driving license number is already registered.' });
      }
      console.error(err.message);
      res.status(500).json({ error: 'Failed to submit driver verification.' });
    }
  }
);

// ============================================================
// Student: Vehicles & Documents
// ============================================================

// GET /api/drivers/vehicles/me
router.get(
  '/vehicles/me',
  verifyFirebaseToken,
  requireAuthUser,
  async (req, res) => {
    try {
      const [vehicles] = await db.query(
        `SELECT v.id, v.vehicle_type_id, vt.name AS vehicle_type_name,
                v.model, v.registration_number, v.seat_capacity,
                v.approval_status, v.rejection_reason, v.created_at
         FROM vehicles v
         JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
         WHERE v.owner_user_id = ?
         ORDER BY v.created_at DESC`,
        [req.user.id]
      );

      if (vehicles.length === 0) return res.json({ vehicles: [] });

      const ids = vehicles.map((v) => v.id);
      const [docs] = await db.query(
        `SELECT id, vehicle_id, document_type, file_url, uploaded_at
         FROM vehicle_documents
         WHERE vehicle_id IN (?)`,
        [ids]
      );

      const docsByVehicle = {};
      for (const d of docs) {
        if (!docsByVehicle[d.vehicle_id]) docsByVehicle[d.vehicle_id] = [];
        docsByVehicle[d.vehicle_id].push(d);
      }

      const merged = vehicles.map((v) => ({
        ...v,
        documents: docsByVehicle[v.id] || [],
      }));
      res.json({ vehicles: merged });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: 'Failed to load vehicles.' });
    }
  }
);

// POST /api/drivers/vehicles
router.post(
  '/vehicles',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const {
      vehicle_type_id,
      model,
      registration_number,
      seat_capacity,
      document_type,
      document_url,
    } = req.body;

    const seats = Number(seat_capacity);
    if (!vehicle_type_id || !model?.trim() || !registration_number?.trim() || !seats) {
      return res.status(400).json({ error: 'All vehicle fields are required.' });
    }
    if (document_url?.trim() && !ALLOWED_DOC_TYPES.includes(document_type || 'registration')) {
      return res.status(400).json({ error: 'Invalid document type.' });
    }

    const conn = await db.getConnection();
    try {
      const [types] = await conn.query(
        'SELECT id, name, max_seats FROM vehicle_types WHERE id = ?',
        [Number(vehicle_type_id)]
      );
      if (types.length === 0) {
        return res.status(400).json({ error: 'Invalid vehicle type.' });
      }
      if (!Number.isInteger(seats) || seats < 1 || seats > types[0].max_seats) {
        return res.status(400).json({
          error: `Seat capacity for ${types[0].name} must be between 1 and ${types[0].max_seats}.`,
        });
      }

      await conn.beginTransaction();

      const [result] = await conn.query(
        `INSERT INTO vehicles
           (owner_user_id, vehicle_type_id, model, registration_number, seat_capacity, approval_status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [req.user.id, Number(vehicle_type_id), model.trim(), registration_number.trim(), seats]
      );
      const vehicleId = result.insertId;

      if (document_url?.trim()) {
        await conn.query(
          `INSERT INTO vehicle_documents (vehicle_id, document_type, file_url)
           VALUES (?, ?, ?)`,
          [vehicleId, document_type || 'registration', document_url.trim()]
        );
      }

      await conn.commit();
      res.status(201).json({ message: 'Vehicle added and pending admin approval.', id: vehicleId });
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'This registration number is already registered.' });
      }
      console.error(err.message);
      res.status(500).json({ error: 'Failed to add vehicle.' });
    } finally {
      conn.release();
    }
  }
);

// POST /api/drivers/vehicles/:id/documents
router.post(
  '/vehicles/:id/documents',
  verifyFirebaseToken,
  requireAuthUser,
  requireVerifiedStudent,
  async (req, res) => {
    const vehicleId = Number(req.params.id);
    const { document_type, file_url } = req.body;
    if (!ALLOWED_DOC_TYPES.includes(document_type) || !file_url?.trim()) {
      return res.status(400).json({ error: 'Valid document type and file URL are required.' });
    }

    try {
      const [rows] = await db.query(
        'SELECT id FROM vehicles WHERE id = ? AND owner_user_id = ?',
        [vehicleId, req.user.id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Vehicle not found.' });
      }

      await db.query(
        'INSERT INTO vehicle_documents (vehicle_id, document_type, file_url) VALUES (?, ?, ?)',
        [vehicleId, document_type, file_url.trim()]
      );
      res.status(201).json({ message: 'Document added.' });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: 'Failed to attach document.' });
    }
  }
);

// ============================================================
// Admin: Review Driver Verifications & Vehicles
// ============================================================

// GET /api/drivers/admin/verifications?status=pending
router.get(
  '/admin/verifications',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const { status } = req.query;
    const allowed = ['pending', 'approved', 'rejected'];
    const params = [];
    let where = '';
    if (status && allowed.includes(status)) {
      where = 'WHERE dv.status = ?';
      params.push(status);
    }

    try {
      const [rows] = await db.query(
        `SELECT dv.id, dv.user_id, dv.license_number, dv.license_expiry,
                dv.license_doc_url, dv.status, dv.rejection_reason,
                dv.submitted_at, dv.reviewed_at,
                sp.full_name, sp.student_id, sp.batch, d.code AS department_code
         FROM driver_verifications dv
         JOIN student_profiles sp ON sp.user_id = dv.user_id
         JOIN departments d ON d.id = sp.department_id
         ${where}
         ORDER BY dv.submitted_at DESC`,
        params
      );
      res.json({ requests: rows });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: 'Failed to load driver requests.' });
    }
  }
);

// PATCH /api/drivers/admin/verifications/:id
router.patch(
  '/admin/verifications/:id',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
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
        'SELECT id, user_id, status FROM driver_verifications WHERE id = ? FOR UPDATE',
        [id]
      );
      const record = rows[0];
      if (!record) {
        await conn.rollback();
        return res.status(404).json({ error: 'Driver verification request not found.' });
      }
      if (record.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: `Request is already ${record.status}.` });
      }

      await conn.query(
        `UPDATE driver_verifications
         SET status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ?`,
        [newStatus, reason, req.user.id, id]
      );

      await conn.query(
        `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, 'driver_verification')`,
        [
          record.user_id,
          newStatus === 'approved' ? 'Driver Verification Approved' : 'Driver Verification Rejected',
          newStatus === 'approved'
            ? 'You are now an approved driver! Once you have an approved vehicle, you can publish Driver Posts.'
            : `Your driver verification was rejected. Reason: ${reason}`,
        ]
      );

      await conn.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
         VALUES (?, ?, 'driver_verification', ?, ?)`,
        [
          req.user.id,
          `driver_verification_${newStatus}`,
          String(id),
          JSON.stringify({ target_user_id: record.user_id, rejection_reason: reason }),
        ]
      );

      await conn.commit();
      res.json({ message: `Driver verification ${newStatus}.`, status: newStatus });
    } catch (err) {
      await conn.rollback();
      console.error(err.message);
      res.status(500).json({ error: 'Failed to update driver verification.' });
    } finally {
      conn.release();
    }
  }
);

// GET /api/drivers/admin/vehicles?status=pending
router.get(
  '/admin/vehicles',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const { status } = req.query;
    const allowed = ['pending', 'approved', 'rejected'];
    const params = [];
    let where = '';
    if (status && allowed.includes(status)) {
      where = 'WHERE v.approval_status = ?';
      params.push(status);
    }

    try {
      const [vehicles] = await db.query(
        `SELECT v.id, v.owner_user_id, vt.name AS vehicle_type_name,
                v.model, v.registration_number, v.seat_capacity,
                v.approval_status, v.rejection_reason, v.created_at,
                sp.full_name, sp.student_id, d.code AS department_code
         FROM vehicles v
         JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
         JOIN student_profiles sp ON sp.user_id = v.owner_user_id
         JOIN departments d ON d.id = sp.department_id
         ${where}
         ORDER BY v.created_at DESC`,
        params
      );

      if (vehicles.length === 0) return res.json({ vehicles: [] });

      const ids = vehicles.map((v) => v.id);
      const [docs] = await db.query(
        'SELECT id, vehicle_id, document_type, file_url FROM vehicle_documents WHERE vehicle_id IN (?)',
        [ids]
      );
      const docsByVehicle = {};
      for (const d of docs) {
        if (!docsByVehicle[d.vehicle_id]) docsByVehicle[d.vehicle_id] = [];
        docsByVehicle[d.vehicle_id].push(d);
      }

      res.json({
        vehicles: vehicles.map((v) => ({ ...v, documents: docsByVehicle[v.id] || [] })),
      });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: 'Failed to load vehicles.' });
    }
  }
);

// PATCH /api/drivers/admin/vehicles/:id
router.patch(
  '/admin/vehicles/:id',
  verifyFirebaseToken,
  requireAuthUser,
  requireAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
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
        'SELECT id, owner_user_id, model, registration_number, approval_status FROM vehicles WHERE id = ? FOR UPDATE',
        [id]
      );
      const vehicle = rows[0];
      if (!vehicle) {
        await conn.rollback();
        return res.status(404).json({ error: 'Vehicle not found.' });
      }
      if (vehicle.approval_status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: `Vehicle is already ${vehicle.approval_status}.` });
      }

      await conn.query(
        `UPDATE vehicles
         SET approval_status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ?`,
        [newStatus, reason, req.user.id, id]
      );

      await conn.query(
        `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, 'vehicle_verification')`,
        [
          vehicle.owner_user_id,
          newStatus === 'approved' ? 'Vehicle Approved' : 'Vehicle Rejected',
          newStatus === 'approved'
            ? `Your vehicle ${vehicle.model} (${vehicle.registration_number}) has been approved.`
            : `Your vehicle ${vehicle.model} (${vehicle.registration_number}) was rejected. Reason: ${reason}`,
        ]
      );

      await conn.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
         VALUES (?, ?, 'vehicle', ?, ?)`,
        [
          req.user.id,
          `vehicle_${newStatus}`,
          String(id),
          JSON.stringify({ target_user_id: vehicle.owner_user_id, rejection_reason: reason }),
        ]
      );

      await conn.commit();
      res.json({ message: `Vehicle ${newStatus}.`, status: newStatus });
    } catch (err) {
      await conn.rollback();
      console.error(err.message);
      res.status(500).json({ error: 'Failed to update vehicle.' });
    } finally {
      conn.release();
    }
  }
);

module.exports = router;