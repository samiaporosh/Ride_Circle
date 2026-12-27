require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./db');
const authRoutes = require('./routes/auth');
const app = express();
const verificationRoutes = require('./routes/verifications');
const driverRoutes = require('./routes/drivers');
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
app.listen(process.env.PORT, () => {
  console.log(`Server running on port ${process.env.PORT}`);
});