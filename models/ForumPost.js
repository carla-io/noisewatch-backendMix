const mongoose = require('mongoose');

const CommentSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:      { type: String, required: true, maxlength: 500 },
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
}, { timestamps: true });

module.exports = mongoose.model('ForumPost', ForumPostSchema);
