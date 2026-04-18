const mongoose = require('mongoose');

const ReplySchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:      { type: String, required: true, maxlength: 500 },
  isAdmin:   { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

const CommentSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:      { type: String, required: true, maxlength: 500 },
  isAdmin:   { type: Boolean, default: false },
  replies:   [ReplySchema],
  createdAt: { type: Date, default: Date.now },
});

const ForumPostSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:      { type: String, maxlength: 1000, default: '' },
  mediaUrl:  { type: String, default: null },
  mediaType: { type: String, enum: ['image', 'video', null], default: null },
  publicId:  { type: String, default: null },
  likes:     [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  comments:  [CommentSchema],
  isAdminPost: { type: Boolean, default: false },
  // Moderation
  isDeleted:     { type: Boolean, default: false },
  deletedReason: { type: String, default: null },
  deletedBy:     { type: String, enum: ['user', 'admin'], default: null },
  deletedAt:     { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('ForumPost', ForumPostSchema);
