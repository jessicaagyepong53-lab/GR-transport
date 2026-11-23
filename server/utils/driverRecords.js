// ─── DRIVER HISTORY SERVICE ──────────────────────────────────────────────────
// Keeps DriverRecord rows in step with Truck.driver (the current driver's name,
// which the rest of the app already uses).

const DriverRecord = require('../models/DriverRecord');
const DriverDocument = require('../models/DriverDocument');

const today = () => new Date().toISOString().slice(0, 10);

function getCurrent(truckId) {
  return DriverRecord.findOne({ truckId, isCurrent: true });
}

async function createRecord(fields) {
  try {
    return await DriverRecord.create(fields);
  } catch (err) {
    // Two requests raced to create the current record — use the one that won.
    if (err && err.code === 11000 && fields.isCurrent) return getCurrent(fields.truckId);
    throw err;
  }
}

// Make sure a truck that already has a driver name also has a current record
// (trucks created before this feature only have the name).
async function ensureCurrent(truck) {
  const current = await getCurrent(truck.truckId);
  if (current || !truck.driver) return current;
  return createRecord({ truckId: truck.truckId, name: truck.driver, isCurrent: true });
}

// Call after Truck.driver has been (possibly) changed.
//   mode 'replace' — a different person took over: the old record is closed
//                    (kept as a former driver) and a fresh record is started.
//   mode 'correct' — same person, name just fixed: the record is renamed.
// `details` (phone / licence / Ghana Card) always land on the resulting
// CURRENT record, so a replacement driver never inherits the old one's numbers.
async function syncDriver(truckId, oldName, newName, mode, details) {
  oldName = String(oldName || '').trim();
  newName = String(newName || '').trim();
  let current = await getCurrent(truckId);

  if (current && current.name === newName) {
    // name unchanged — nothing to roll over
  } else if (!current) {
    if (oldName && oldName !== newName && mode !== 'correct') {
      await createRecord({ truckId, name: oldName, isCurrent: false, endDate: today() });
    }
    if (newName) current = await createRecord({ truckId, name: newName, isCurrent: true });
  } else if (mode === 'correct' && newName) {
    current.name = newName;
    await current.save();
  } else {
    current.isCurrent = false;
    current.endDate = today();
    await current.save();
    current = newName ? await createRecord({ truckId, name: newName, isCurrent: true }) : null;
  }

  if (current && details && Object.keys(details).length) {
    Object.assign(current, details);
    await current.save();
  }
  return current;
}

function describeRecord(rec, docs = []) {
  return {
    id: String(rec._id),
    name: rec.name,
    phone: rec.phone || '',
    licenseNumber: rec.licenseNumber || '',
    ghanaCardNumber: rec.ghanaCardNumber || '',
    isCurrent: !!rec.isCurrent,
    endDate: rec.endDate || '',
    startedAt: rec.createdAt,
    documents: docs.map(d => ({
      id: String(d._id),
      label: d.label,
      originalName: d.originalName,
      mimeType: d.mimeType,
      size: d.size,
      uploadedAt: d.createdAt,
      url: `/api/drivers/documents/${d._id}/download`
    }))
  };
}

// A truck was renamed — keep its driver files attached to it.
async function renameTruckRecords(oldId, newId) {
  await DriverRecord.updateMany({ truckId: oldId }, { truckId: newId });
  await DriverDocument.updateMany({ truckId: oldId }, { truckId: newId });
}

module.exports = { ensureCurrent, syncDriver, describeRecord, renameTruckRecords };
