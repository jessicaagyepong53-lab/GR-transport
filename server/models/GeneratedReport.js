const mongoose = require('mongoose');

const generatedReportSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  category: { type: String, required: true, index: true },
  reportType: { type: String, required: true, index: true },
  parameters: { type: mongoose.Schema.Types.Mixed, required: true },
  report: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

generatedReportSchema.index({ createdAt: -1 });

module.exports = mongoose.model('GeneratedReport', generatedReportSchema);
