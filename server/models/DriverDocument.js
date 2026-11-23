const mongoose = require('mongoose');

// Scanned/photographed ID documents for a driver. Stored in the database
// (like your reference files) so nothing depends on the server's disk.
const driverDocumentSchema = new mongoose.Schema({
  driverRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'DriverRecord', required: true, index: true },
  truckId: { type: String, required: true, index: true },
  label: { type: String, default: 'Other' },
  originalName: { type: String, default: 'document' },
  mimeType: { type: String, required: true },
  size: { type: Number, default: 0 },
  content: { type: Buffer, required: true }
}, { timestamps: true });

module.exports = mongoose.model('DriverDocument', driverDocumentSchema);
