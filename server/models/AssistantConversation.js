const mongoose = require('mongoose');

const assistantConversationSchema = new mongoose.Schema({
  question: { type: String, required: true, trim: true, maxlength: 2000 },
  normalizedQuestion: { type: String, required: true, unique: true, index: true },
  topic: { type: String, required: true },
  result: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

assistantConversationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AssistantConversation', assistantConversationSchema);
