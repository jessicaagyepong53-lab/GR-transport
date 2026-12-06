const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { getAdminPin, setAdminCookie, isAdminSessionActive } = require('../middleware/auth');
const { asyncHandler, AppError } = require('../utils/errors');
const {
  assertNotLocked,
  recordFailure,
  recordSuccess,
  getClientIdentifier,
  formatDuration
} = require('../middleware/rateLimit');

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-jwt-secret';
const COOKIE_NAME = 'gr_auth';

// POST /api/auth/verify — verify admin PIN (rate-limited: 3 tries, then a
// 15-minute lockout. If locked out AGAIN after that (another 3 wrong tries),
// the lockout escalates to 24 hours. Tracked per IP so only the guesser is
// blocked. PIN reset (recovery question/key/partial-PIN) is NOT subject to
// this escalation — see routes/settings.js.
router.post('/verify', asyncHandler(async (req, res) => {
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : req.body?.pin;
  if (!pin) throw new AppError('PIN is required', 400);

  const identifier = getClientIdentifier(req, 'login');
  await assertNotLocked(identifier);

  const adminPin = await getAdminPin();
  if (String(pin) !== String(adminPin)) {
    const { remaining, lockedMs } = await recordFailure(identifier, { escalate: true });
    if (remaining <= 0) {
      throw new AppError(`Too many failed attempts. Try again in ${formatDuration(lockedMs)}.`, 429);
    }
    throw new AppError(`Invalid PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before lockout.`, 401);
  }

  await recordSuccess(identifier);
  setAdminCookie(res, { isAdmin: true });
  res.json({ success: true, message: 'Admin access granted' });
}));

// GET /api/auth/status — check admin status
router.get('/status', (req, res) => {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return res.json({ isAdmin: false });
    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({ isAdmin: decoded.isAdmin === true && isAdminSessionActive(decoded) });
  } catch {
    // Missing/expired/invalid token just means "not logged in" — not a server error.
    res.json({ isAdmin: false });
  }
});

// POST /api/auth/refresh — extend the session after recent user activity.
router.post('/refresh', (req, res) => {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Admin authentication required' });
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.isAdmin !== true || !isAdminSessionActive(decoded)) {
      return res.status(401).json({ error: 'Admin authentication required' });
    }
    setAdminCookie(res, { isAdmin: true });
    return res.json({ success: true });
  } catch {
    return res.status(401).json({ error: 'Admin authentication required' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ success: true });
});

module.exports = router;