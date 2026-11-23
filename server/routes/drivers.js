const router = require('express').Router();
const multer = require('multer');
const Truck = require('../models/Truck');
const DriverRecord = require('../models/DriverRecord');
const DriverDocument = require('../models/DriverDocument');
const Trash = require('../models/Trash');
const { requireAdmin } = require('../middleware/auth');
const { asyncHandler, AppError, toObjectId } = require('../utils/errors');
const { parseDetails, hasAnyDetail } = require('../utils/driverIds');
const { ensureCurrent, syncDriver, describeRecord } = require('../utils/driverRecords');

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_DOCS_PER_DRIVER = 10;
const DOC_LABELS = ["Driver's Licence", 'Ghana Card (front)', 'Ghana Card (back)', 'Other'];

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

function receiveFile(req, res) {
  return new Promise((resolve, reject) => {
    upload.single('file')(req, res, err => {
      if (!err) return resolve();
      reject(err.code === 'LIMIT_FILE_SIZE'
        ? new AppError('File is too large (max 8 MB)', 400)
        : new AppError(err.message || 'Upload failed', 400));
    });
  });
}

// Decide the file type from its actual bytes, never from what the browser claims.
function sniffMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

function cleanFileName(name) {
  const base = String(name || 'document').split(/[\\/]/).pop().replace(/[\u0000-\u001f"]/g, '').trim();
  return (base || 'document').slice(0, 120);
}

// GET /api/drivers — all driver assignments (public: names only)
router.get('/', asyncHandler(async (req, res) => {
  const trucks = await Truck.find().sort('truckId');
  const drivers = trucks.map(t => ({
    truckId: t.truckId,
    driver: t.driver || '',
    driverNotes: t.driverNotes || ''
  }));
  res.json(drivers);
}));

// GET /api/drivers/all/details — ADMIN ONLY: every truck's CURRENT driver details in one call
// (used by the Manage Drivers table on the dashboard)
router.get('/all/details', requireAdmin, asyncHandler(async (req, res) => {
  const [records, docs] = await Promise.all([
    DriverRecord.find({}),
    DriverDocument.find({}).select('-content')
  ]);
  const docCount = {};
  docs.forEach(d => { const k = String(d.driverRecordId); docCount[k] = (docCount[k] || 0) + 1; });

  const out = {};
  records.forEach(r => {
    if (!out[r.truckId]) out[r.truckId] = { name: '', phone: '', licenseNumber: '', ghanaCardNumber: '', documentCount: 0, formerCount: 0 };
    const e = out[r.truckId];
    if (r.isCurrent) {
      Object.assign(e, {
        name: r.name, phone: r.phone || '', licenseNumber: r.licenseNumber || '',
        ghanaCardNumber: r.ghanaCardNumber || '', documentCount: docCount[String(r._id)] || 0
      });
    } else {
      e.formerCount++;
    }
  });
  res.json(out);
}));

// GET /api/drivers/orphaned/list — ADMIN ONLY: driver files whose truck no longer exists
// (deleted trucks). Files are never removed automatically, so this is where you find them.
router.get('/orphaned/list', requireAdmin, asyncHandler(async (req, res) => {
  const [records, trucks, trashed] = await Promise.all([
    DriverRecord.find({}).sort({ isCurrent: -1, createdAt: -1 }),
    Truck.find().sort('truckId'),
    Trash.find({ type: 'truck' }).select('label')
  ]);
  const live = new Set(trucks.map(t => t.truckId));
  const inTrash = new Set(trashed.map(t => t.label));
  const orphans = records.filter(r => !live.has(r.truckId));
  if (!orphans.length) return res.json([]);

  const docs = await DriverDocument.find({ driverRecordId: { $in: orphans.map(r => r._id) } })
    .select('-content').sort('createdAt');
  const byRecord = {};
  docs.forEach(d => { const k = String(d.driverRecordId); (byRecord[k] = byRecord[k] || []).push(d); });

  const groups = {};
  orphans.forEach(r => {
    if (!groups[r.truckId]) groups[r.truckId] = { truckId: r.truckId, inTrash: inTrash.has(r.truckId), records: [] };
    groups[r.truckId].records.push(describeRecord(r, byRecord[String(r._id)] || []));
  });
  res.json(Object.values(groups).sort((a, b) => a.truckId.localeCompare(b.truckId)));
}));

// GET /api/drivers/documents/:docId/download — ADMIN ONLY: open an ID document
router.get('/documents/:docId/download', requireAdmin, asyncHandler(async (req, res) => {
  const doc = await DriverDocument.findById(toObjectId(req.params.docId));
  if (!doc || !doc.content) throw new AppError('Document not found', 404);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(doc.content);
}));

// DELETE /api/drivers/documents/:docId — ADMIN ONLY
router.delete('/documents/:docId', requireAdmin, asyncHandler(async (req, res) => {
  const doc = await DriverDocument.findByIdAndDelete(toObjectId(req.params.docId));
  if (!doc) throw new AppError('Document not found', 404);
  res.json({ success: true });
}));

// DELETE /api/drivers/records/:recordId — ADMIN ONLY: purposely delete a former driver's whole file
// (or any driver file left behind by a deleted truck)
// (details + documents). Nothing else in the app ever deletes driver files automatically.
router.delete('/records/:recordId', requireAdmin, asyncHandler(async (req, res) => {
  const rec = await DriverRecord.findById(toObjectId(req.params.recordId));
  if (!rec) throw new AppError('Driver file not found', 404);
  if (rec.isCurrent && await Truck.exists({ truckId: rec.truckId })) {
    throw new AppError("The current driver's file can't be deleted — change the truck's driver first", 400);
  }
  await DriverDocument.deleteMany({ driverRecordId: rec._id });
  await rec.deleteOne();
  res.json({ success: true });
}));

// GET /api/drivers/:truckId/details — ADMIN ONLY: current driver + all previous drivers,
// with phone, licence / Ghana Card numbers and uploaded documents.
router.get('/:truckId/details', requireAdmin, asyncHandler(async (req, res) => {
  const truck = await Truck.findOne({ truckId: req.params.truckId });
  if (!truck) throw new AppError('Truck not found', 404);
  await ensureCurrent(truck);

  const records = await DriverRecord.find({ truckId: truck.truckId }).sort({ isCurrent: -1, createdAt: -1 });
  const docs = await DriverDocument.find({ driverRecordId: { $in: records.map(r => r._id) } })
    .select('-content').sort('createdAt');
  const byRecord = {};
  docs.forEach(d => { const k = String(d.driverRecordId); (byRecord[k] = byRecord[k] || []).push(d); });

  const all = records.map(r => describeRecord(r, byRecord[String(r._id)] || []));
  res.json({
    truckId: truck.truckId,
    driver: truck.driver || '',
    current: all.find(r => r.isCurrent) || null,
    former: all.filter(r => !r.isCurrent),
    labels: DOC_LABELS
  });
}));

// POST /api/drivers/:truckId/documents — ADMIN ONLY: attach an ID document to the CURRENT driver
router.post('/:truckId/documents', requireAdmin, asyncHandler(async (req, res) => {
  await receiveFile(req, res);
  if (!req.file) throw new AppError('No file uploaded', 400);

  const truck = await Truck.findOne({ truckId: req.params.truckId });
  if (!truck) throw new AppError('Truck not found', 404);
  const current = await ensureCurrent(truck);
  if (!current) throw new AppError('Set a driver name for this truck before uploading documents', 400);

  const mimeType = sniffMime(req.file.buffer);
  if (!mimeType) throw new AppError('Only JPG, PNG or WEBP images and PDF files are allowed', 400);

  const count = await DriverDocument.countDocuments({ driverRecordId: current._id });
  if (count >= MAX_DOCS_PER_DRIVER) {
    throw new AppError(`A driver can have at most ${MAX_DOCS_PER_DRIVER} documents — delete one first`, 400);
  }

  const label = DOC_LABELS.includes(req.body?.label) ? req.body.label : 'Other';
  const doc = await DriverDocument.create({
    driverRecordId: current._id,
    truckId: truck.truckId,
    label,
    originalName: cleanFileName(req.file.originalname),
    mimeType,
    size: req.file.size,
    content: req.file.buffer
  });

  res.status(201).json({
    id: String(doc._id), label: doc.label, originalName: doc.originalName,
    mimeType: doc.mimeType, size: doc.size, uploadedAt: doc.createdAt,
    url: `/api/drivers/documents/${doc._id}/download`
  });
}));

// GET /api/drivers/:truckId (public: name only)
router.get('/:truckId', asyncHandler(async (req, res) => {
  const truck = await Truck.findOne({ truckId: req.params.truckId });
  if (!truck) throw new AppError('Truck not found', 404);
  res.json({ truckId: truck.truckId, driver: truck.driver });
}));

// PUT /api/drivers/:truckId — update driver assignment (and, optionally, driver details)
// body.driverChange: 'correct' = same person, spelling fix; anything else = a different driver
router.put('/:truckId', requireAdmin, asyncHandler(async (req, res) => {
  const { driver, driverNotes, startDates, endOfTerm } = req.body;
  const truck = await Truck.findOne({ truckId: req.params.truckId });
  if (!truck) throw new AppError('Truck not found', 404);

  const details = parseDetails(req.body);          // validates before anything is saved
  const oldName = truck.driver || '';
  const nextName = driver !== undefined ? String(driver).trim() : oldName;
  if (!nextName && hasAnyDetail(details)) {
    throw new AppError('Enter a driver name before adding phone or ID details', 400);
  }

  const update = {};
  if (driver !== undefined) update.driver = nextName;
  if (driverNotes !== undefined) update.driverNotes = String(driverNotes);
  if (startDates !== undefined) {
    if (typeof startDates !== 'object' || startDates === null || Array.isArray(startDates)) {
      throw new AppError('startDates must be an object keyed by year', 400);
    }
    update.startDates = startDates;
  }
  if (endOfTerm !== undefined) update.endOfTerm = endOfTerm;

  const updated = await Truck.findOneAndUpdate({ truckId: req.params.truckId }, update, { new: true });
  if (!updated) throw new AppError('Truck not found', 404);

  if (driver !== undefined || Object.keys(details).length) {
    const mode = req.body.driverChange === 'correct' ? 'correct' : 'replace';
    await syncDriver(updated.truckId, oldName, updated.driver || '', mode, details);
  }
  res.json({ truckId: updated.truckId, driver: updated.driver, driverNotes: updated.driverNotes || '' });
}));

module.exports = router;
