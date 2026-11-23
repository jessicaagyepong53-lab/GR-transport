const mongoose = require('mongoose');

// One row per driver per truck. The driver currently assigned to a truck has
// isCurrent = true; when a truck gets a new driver the old row is kept, marked
// isCurrent = false and given an endDate, so their details stay on file.
const driverRecordSchema = new mongoose.Schema({
  truckId: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  phone: { type: String, default: '' },
  licenseNumber: { type: String, default: '' },
  ghanaCardNumber: { type: String, default: '' },
  isCurrent: { type: Boolean, default: true },
  endDate: { type: String, default: '' }   // YYYY-MM-DD, set when the driver is replaced
}, { timestamps: true });

// Fast lookup of a truck's driver history (newest first).
driverRecordSchema.index({ truckId: 1, createdAt: -1 });

// A truck can only ever have ONE current driver record. (Uses a different key
// pattern from the index above, so MongoDB accepts both on every version.)
driverRecordSchema.index(
  { truckId: 1, isCurrent: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_driver_per_truck' }
);

module.exports = mongoose.model('DriverRecord', driverRecordSchema);
