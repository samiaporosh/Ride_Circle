require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./db');
const authRoutes = require('./routes/auth');
const verificationRoutes = require('./routes/verifications');
const driverRoutes = require('./routes/drivers');
const rideRoutes = require('./routes/rides');
const bookingRoutes = require('./routes/bookings');
const paymentRoutes = require('./routes/payments');
const ratingRoutes = require('./routes/ratings');
const communityRoutes = require('./routes/community');
const adminRoutes = require('./routes/admin');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ server: 'ok', database: 'ok' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ server: 'ok', database: 'failed' });
  }
});

// Public lookup: BAIUST departments
app.get('/api/departments', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, code, name FROM departments ORDER BY name');
    res.json({ departments: rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/verifications', verificationRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/ratings', ratingRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/admin', adminRoutes);

app.listen(process.env.PORT, () => {
  console.log(`Server running on port ${process.env.PORT}`);
});