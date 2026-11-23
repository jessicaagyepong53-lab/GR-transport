// ─── DRIVER DETAILS VALIDATION ───────────────────────────────────────────────
// Validates and normalises a driver's phone number, licence number and
// Ghana Card number. An empty string means "clear this field".

const { AppError } = require('./errors');

// Ghana number → stored as 10 digits starting with 0, e.g. 0241234567.
// Accepts: 024 123 4567, 0241234567, +233 24 123 4567, 233241234567, 241234567
function parsePhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+233')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('233') && digits.length === 12) digits = '0' + digits.slice(3);
  else if (/^\d{9}$/.test(digits)) digits = '0' + digits;
  if (!/^0\d{9}$/.test(digits)) {
    throw new AppError('Phone number must be a valid Ghana number, e.g. 024 123 4567', 400);
  }
  return digits;
}

// Ghana Card: GHA-123456789-0 (typed with or without dashes/spaces, any case)
function parseGhanaCard(value) {
  const raw = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!raw) return '';
  const m = raw.match(/^GHA-?(\d{9})-?(\d)$/);
  if (!m) throw new AppError('Ghana Card number must look like GHA-123456789-0', 400);
  return `GHA-${m[1]}-${m[2]}`;
}

// Licence formats vary, so only the character set and length are checked.
function parseLicense(value) {
  const raw = String(value ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  if (!/^[A-Z0-9][A-Z0-9\-\/ ]{2,29}$/.test(raw)) {
    throw new AppError("Driver's licence number may only contain letters, numbers, - and / (3–30 characters)", 400);
  }
  return raw;
}

// Reads the driver fields present in a request body (validated), keyed by the
// DriverRecord field names. Fields that weren't sent are left out entirely.
function parseDetails(body = {}) {
  const out = {};
  if (body.driverPhone !== undefined) out.phone = parsePhone(body.driverPhone);
  if (body.driverLicense !== undefined) out.licenseNumber = parseLicense(body.driverLicense);
  if (body.driverGhanaCard !== undefined) out.ghanaCardNumber = parseGhanaCard(body.driverGhanaCard);
  return out;
}

const hasAnyDetail = d => Object.values(d).some(Boolean);

module.exports = { parsePhone, parseGhanaCard, parseLicense, parseDetails, hasAnyDetail };
