require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const { globalErrorHandler } = require('./utils/errors');

const app = express();

// Ensure DB is connected before handling any request (retries on failure)
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    res.status(500).json({ error: 'Database connection failed' });
  }
});

// Security
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      frameSrc: ["'self'", "https://view.officeapps.live.com"],
    }
  }
}));
app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// Static files — serve the project root (HTML, src/) — local dev only
if (!process.env.VERCEL) {
  app.use(express.static(path.join(__dirname, '..')));
}

// API routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/trucks', require('./routes/trucks'));
app.use('/api/monthly', require('./routes/monthly'));
app.use('/api/weekly', require('./routes/weekly'));
app.use('/api/quarterly-tax', require('./routes/quarterly-tax'));
app.use('/api/salary-payments', require('./routes/salary-payments'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/recovery', require('./routes/recovery'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/business-intelligence', require('./routes/business-intelligence'));
app.use('/api/drivers', require('./routes/drivers'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/mixer-auth', require('./routes/mixerAuth'));
app.use('/api/mixer-settings', require('./routes/mixer-settings'));
app.use('/api/equipment', require('./routes/equipment-routes'));
app.use('/api/contracts', require('./routes/contract-routes'));
app.use('/api/mixer-recovery', require('./routes/mixer-recovery'));

// Any /api/* request that didn't match a route above → consistent JSON 404
// instead of falling through to the SPA fallback and returning index.html.
// Must be registered AFTER the API routers and BEFORE the SPA fallback.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// SPA fallback — local dev only
if (!process.env.VERCEL) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
  });
}

// Global error handler — must be registered last. Catches AppErrors thrown
// anywhere above, Mongoose validation/cast errors, malformed JSON request
// bodies, and any unexpected error, and always responds with JSON.
app.use(globalErrorHandler);

module.exports = app;