const mongoose = require('mongoose');

const ForumNotificationSchema = new mongoose.Schema({
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  postId:      { type: mongoose.Schema.Types.ObjectId, ref: 'ForumPost', required: true },
  type:        { type: String, enum: ['like', 'comment', 'removed'], required: true },
  message:     { type: String, required: true },
  read:        { type: Boolean, default: false },
}, { timestamps: true });

// Index for fast per-user queries
ForumNotificationSchema.index({ recipientId: 1, read: 1, createdAt: -1 });

module.exports = mongoose.model('ForumNotification', ForumNotificationSchema);
