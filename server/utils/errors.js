// ─── SHARED ERROR + VALIDATION HELPERS ───────────────────────────────────────
// Rebuilt from the project README and from how every route file uses it.
// Only use this if your original server/utils/errors.js cannot be recovered.

const MONTH_ORDER = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Throw new AppError('message', statusCode) from anywhere inside a route and it
// becomes exactly that JSON response: { "error": "message" }.
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.status = statusCode;
    this.isOperational = true;
  }
}

// Wraps an async route handler so a thrown error / rejected promise reaches
// Express's error handling instead of crashing the process or hanging the request.
const asyncHandler = fn => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const isBlank = v => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function toInt(value, name) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (isBlank(value) || !Number.isInteger(n)) throw new AppError(`${name} must be a whole number`, 400);
  return n;
}

function toYear(value, name = 'year') {
  const n = toInt(value, name);
  if (n < 2000 || n > 2100) throw new AppError(`${name} must be between 2000 and 2100`, 400);
  return n;
}

function toWeek(value, name = 'week') {
  const n = toInt(value, name);
  if (n < 1 || n > 53) throw new AppError(`${name} must be between 1 and 53`, 400);
  return n;
}

function toQuarter(value, name = 'quarter') {
  const n = toInt(value, name);
  if (n < 1 || n > 4) throw new AppError(`${name} must be between 1 and 4`, 400);
  return n;
}

// Valid 3-letter month abbreviation (Jan–Dec); returns the canonical spelling.
function toMonth(value, name = 'month') {
  const s = String(value ?? '').trim();
  const found = s.length === 3 ? MONTH_ORDER.find(m => m.toLowerCase() === s.toLowerCase()) : null;
  if (!found) throw new AppError(`${name} must be a 3-letter month abbreviation (Jan–Dec)`, 400);
  return found;
}

// Finite number. Missing/blank → 0, unless { required: true }.
// Options: allowNegative (default true), min, max, required.
function toNumber(value, name = 'value', opts = {}) {
  const { allowNegative = true, min, max, required = false } = opts;
  if (isBlank(value)) {
    if (required) throw new AppError(`${name} is required`, 400);
    return 0;
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n)) throw new AppError(`${name} must be a valid number`, 400);
  if (!allowNegative && n < 0) throw new AppError(`${name} cannot be negative`, 400);
  if (min !== undefined && n < min) throw new AppError(`${name} must be at least ${min}`, 400);
  if (max !== undefined && n > max) throw new AppError(`${name} must be at most ${max}`, 400);
  return n;
}

// Truck IDs are trimmed and upper-cased everywhere.
function toTruckId(value, name = 'truckId') {
  const s = String(value ?? '').trim().toUpperCase();
  if (!s) throw new AppError(`${name} is required`, 400);
  if (s.length > 60) throw new AppError(`${name} is too long`, 400);
  return s;
}

// 24-character hex Mongo id.
function toObjectId(value, name = 'id') {
  const s = String(value ?? '').trim();
  if (!/^[0-9a-fA-F]{24}$/.test(s)) throw new AppError(`Invalid ${name}`, 400);
  return s;
}

// YYYY-MM-DD that is a real calendar date.
function toDateString(value, name = 'date') {
  const s = String(value ?? '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  const real = d && d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  if (!real) throw new AppError(`${name} must be a valid date (YYYY-MM-DD)`, 400);
  return s;
}

// One combined "Missing required field(s): a, b" message.
function requireFields(body, fields) {
  const src = body && typeof body === 'object' ? body : {};
  const missing = fields.filter(f => isBlank(src[f]));
  if (missing.length) throw new AppError(`Missing required field(s): ${missing.join(', ')}`, 400);
}

// Registered LAST in server/index.js. Every error becomes { "error": "..." }.
function globalErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof AppError) return res.status(err.statusCode).json({ error: err.message });

  if (err && err.name === 'ValidationError' && err.errors) {
    const msg = Object.values(err.errors).map(e => e.message).join('; ');
    return res.status(400).json({ error: msg || 'Validation failed' });
  }
  if (err && err.name === 'CastError') return res.status(400).json({ error: `Invalid ${err.path || 'value'}` });
  if (err && err.code === 11000) return res.status(409).json({ error: 'That record already exists' });
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err))) {
    return res.status(400).json({ error: 'Malformed JSON in request body' });
  }
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });

  console.error('Unexpected error:', err);
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = {
  AppError, asyncHandler, globalErrorHandler, MONTH_ORDER,
  toYear, toWeek, toQuarter, toMonth, toNumber, toTruckId, toObjectId, toDateString, requireFields
};
