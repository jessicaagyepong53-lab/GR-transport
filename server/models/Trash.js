const mongoose = require('mongoose');

// Soft-deleted items (trucks, year entries, weekly entries, salary payments,
// reference files). Kept for 30 days so they can be restored from the Recovery
// Bin, then MongoDB removes them automatically (TTL index on expiresAt).
const RETENTION_DAYS = 30;

const trashSchema = new mongoose.Schema({
  type: { type: String, required: true },      // truck | yearEntry | weeklyEntry | salaryPayment | referenceFile
  label: { type: String, default: '' },        // what the Recovery Bin shows as the title
  data: { type: mongoose.Schema.Types.Mixed, default: {} },  // snapshot used to restore the item
  deletedAt: { type: Date, default: Date.now },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000),
    index: { expireAfterSeconds: 0 }           // delete automatically once expiresAt passes
  }
});

module.exports = mongoose.model('Trash', trashSchema);
