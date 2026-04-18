const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const ForumPost = require('../models/ForumPost');
const ForumNotification = require('../models/ForumNotification');
const { containsBadWord } = require('../utils/badWords');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => ({
    folder: 'forum_posts',
    resource_type: 'auto',
    public_id: `forum_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  }),
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

// ── Auth middleware ───────────────────────────────────────────────────────────
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ── Admin auth middleware ─────────────────────────────────────────────────────
function adminAuth(req, res, next) {
  auth(req, res, () => {
    const role = (req.user.userType || req.user.role || '').toLowerCase();
    if (!['admin', 'administrator'].includes(role)) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  });
}

// ── Helper ────────────────────────────────────────────────────────────────────
function populatePost(query) {
  return query
    .populate('userId', 'username profilePhoto')
    .populate('comments.userId', 'username profilePhoto')
    .populate('comments.replies.userId', 'username profilePhoto');
}

// ══════════════════════════════════════════════════════════════════════════════
// USER ROUTES
// ══════════════════════════════════════════════════════════════════════════════

// GET all posts (paginated) — exclude deleted for others, show tombstone only to post owner
router.get('/posts', auth, async (req, res) => {
  try {
    const page  = parseInt(req.query.page)  || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip  = (page - 1) * limit;
    const [posts, total] = await Promise.all([
      populatePost(ForumPost.find().sort({ createdAt: -1 }).skip(skip).limit(limit)),
      ForumPost.countDocuments(),
    ]);
    const userId = String(req.user.id || req.user._id);
    const enriched = posts
      .filter(p => {
        // Hide deleted posts from everyone EXCEPT the post owner
        if (p.isDeleted && String(p.userId?._id || p.userId) !== userId) return false;
        return true;
      })
      .map(p => {
        if (p.isDeleted) {
          // Post owner sees tombstone with reason
          return {
            _id:           p._id,
            userId:        p.userId,
            isDeleted:     true,
            deletedReason: p.deletedReason,
            deletedAt:     p.deletedAt,
            createdAt:     p.createdAt,
            likeCount:     0,
            likedByMe:     false,
            commentCount:  0,
            comments:      [],
          };
        }
        return {
          ...p.toObject(),
          likeCount:    p.likes.length,
          likedByMe:    p.likes.map(String).includes(userId),
          commentCount: p.comments.length,
        };
      });
    res.json({ success: true, posts: enriched, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST create post
router.post('/posts', auth, upload.single('media'), async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (text && containsBadWord(text)) {
      if (req.file?.filename) await cloudinary.uploader.destroy(req.file.filename);
      return res.status(400).json({ error: 'Your post contains inappropriate language. Please revise it.' });
    }
    if (!text?.trim() && !req.file) return res.status(400).json({ error: 'Post must have text or media.' });
    let mediaUrl = null, mediaType = null, publicId = null;
    if (req.file) {
      mediaUrl  = req.file.path;
      publicId  = req.file.filename;
      mediaType = req.file.mimetype?.startsWith('video/') ? 'video' : 'image';
    }
    const post = await ForumPost.create({ userId, text: text?.trim() || '', mediaUrl, mediaType, publicId });
    const populated = await populatePost(ForumPost.findById(post._id));
    res.status(201).json({ success: true, post: populated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE post (owner only — admin uses /admin/posts/:id)
router.delete('/posts/:id', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    if (String(post.userId) !== String(userId)) return res.status(403).json({ error: 'Not your post' });
    if (post.publicId) await cloudinary.uploader.destroy(post.publicId, { resource_type: 'auto' });
    await post.deleteOne();
    await ForumNotification.deleteMany({ postId: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST like / unlike
router.post('/posts/:id/like', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const liked = post.likes.map(String).includes(String(userId));
    if (liked) {
      post.likes.pull(userId);
    } else {
      post.likes.push(userId);
      if (String(post.userId) !== String(userId)) {
        await ForumNotification.create({ recipientId: post.userId, senderId: userId, postId: post._id, type: 'like', message: 'liked your post' });
      }
    }
    await post.save();
    res.json({ success: true, likeCount: post.likes.length, likedByMe: !liked });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST add comment
router.post('/posts/:id/comments', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });
    if (containsBadWord(text)) return res.status(400).json({ error: 'Your comment contains inappropriate language. Please revise it.' });
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    post.comments.push({ userId, text: text.trim() });
    await post.save();
    if (String(post.userId) !== String(userId)) {
      await ForumNotification.create({ recipientId: post.userId, senderId: userId, postId: post._id, type: 'comment', message: `commented: "${text.trim().slice(0, 50)}${text.length > 50 ? '...' : ''}"` });
    }
    const updated = await populatePost(ForumPost.findById(post._id));
    res.json({ success: true, comments: updated.comments });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE comment (owner only)
router.delete('/posts/:id/comments/:commentId', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    if (String(comment.userId) !== String(userId)) return res.status(403).json({ error: 'Not your comment' });
    comment.deleteOne();
    await post.save();
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST reply to a specific comment (user)
router.post('/posts/:id/comments/:commentId/replies', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'Reply cannot be empty.' });
    if (containsBadWord(text)) return res.status(400).json({ error: 'Your reply contains inappropriate language. Please revise it.' });
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    comment.replies.push({ userId, text: text.trim() });
    await post.save();
    if (String(comment.userId) !== String(userId)) {
      await ForumNotification.create({
        recipientId: comment.userId, senderId: userId, postId: post._id,
        type: 'comment', message: `replied to your comment: "${text.trim().slice(0, 50)}${text.length > 50 ? '...' : ''}"`,
      });
    }
    const updated = await populatePost(ForumPost.findById(post._id));
    res.json({ success: true, comments: updated.comments });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET user notifications
router.get('/notifications', auth, async (req, res) => {
  try {
    const recipientId = req.user.id || req.user._id;
    const notifs = await ForumNotification.find({ recipientId })
      .sort({ createdAt: -1 }).limit(30)
      .populate('senderId', 'username profilePhoto')
      .populate('postId', 'text mediaType').lean();
    const unreadCount = await ForumNotification.countDocuments({ recipientId, read: false });
    res.json({ success: true, notifications: notifs, unreadCount });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT mark notifications read
router.put('/notifications/read', auth, async (req, res) => {
  try {
    const recipientId = req.user.id || req.user._id;
    await ForumNotification.updateMany({ recipientId, read: false }, { read: true });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN ROUTES
// ══════════════════════════════════════════════════════════════════════════════

// GET all posts for admin (paginated + search)
router.get('/admin/posts', adminAuth, async (req, res) => {
  try {
    const page   = parseInt(req.query.page)  || 1;
    const limit  = parseInt(req.query.limit) || 15;
    const search = req.query.search?.trim()  || '';
    const skip   = (page - 1) * limit;
    const query  = search ? { text: { $regex: search, $options: 'i' } } : {};
    const [posts, total] = await Promise.all([
      populatePost(ForumPost.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit)),
      ForumPost.countDocuments(query),
    ]);
    const enriched = posts.map(p => ({
      ...p.toObject(),
      likeCount:    p.likes.length,
      commentCount: p.comments.length,
    }));
    res.json({ success: true, posts: enriched, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET forum stats for admin
router.get('/admin/stats', adminAuth, async (req, res) => {
  try {
    const [totalPosts, commentsAgg, likesAgg] = await Promise.all([
      ForumPost.countDocuments(),
      ForumPost.aggregate([{ $project: { count: { $size: '$comments' } } }, { $group: { _id: null, total: { $sum: '$count' } } }]),
      ForumPost.aggregate([{ $project: { count: { $size: '$likes' } } }, { $group: { _id: null, total: { $sum: '$count' } } }]),
    ]);
    res.json({ success: true, totalPosts, totalComments: commentsAgg[0]?.total || 0, totalLikes: likesAgg[0]?.total || 0 });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE any post (admin) — soft delete with reason
router.delete('/admin/posts/:id', adminAuth, async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason) return res.status(400).json({ error: 'Deletion reason is required.' });

    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    // Soft delete — keep record so user can see why it was removed
    post.isDeleted     = true;
    post.deletedReason = reason;
    post.deletedBy     = 'admin';
    post.deletedAt     = new Date();
    // Remove media from cloudinary
    if (post.publicId) {
      await cloudinary.uploader.destroy(post.publicId, { resource_type: 'auto' }).catch(() => {});
      post.mediaUrl  = null;
      post.mediaType = null;
      post.publicId  = null;
    }
    await post.save();

    // Notify the post owner
    await ForumNotification.create({
      recipientId: post.userId,
      senderId:    req.user.id || req.user._id,
      postId:      post._id,
      type:        'removed',
      message:     `Your post was removed by an admin. Reason: ${reason}`,
    });

    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE any comment (admin)
router.delete('/admin/posts/:id/comments/:commentId', adminAuth, async (req, res) => {
  try {
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    comment.deleteOne();
    await post.save();
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST create post as admin (no bad-word filter, labeled as admin)
router.post('/admin/posts', adminAuth, upload.single('media'), async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (!text?.trim() && !req.file) return res.status(400).json({ error: 'Post must have text or media.' });
    let mediaUrl = null, mediaType = null, publicId = null;
    if (req.file) {
      mediaUrl  = req.file.path;
      publicId  = req.file.filename;
      mediaType = req.file.mimetype?.startsWith('video/') ? 'video' : 'image';
    }
    const post = await ForumPost.create({ userId, text: text?.trim() || '', mediaUrl, mediaType, publicId, isAdminPost: true });
    const populated = await populatePost(ForumPost.findById(post._id));
    res.status(201).json({ success: true, post: populated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST add comment as admin (no bad-word filter)
router.post('/admin/posts/:id/comments', adminAuth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    post.comments.push({ userId, text: text.trim(), isAdmin: true });
    await post.save();
    // Notify post owner if admin is commenting on someone else's post
    if (String(post.userId) !== String(userId)) {
      await ForumNotification.create({
        recipientId: post.userId,
        senderId:    userId,
        postId:      post._id,
        type:        'comment',
        message:     `An admin replied: "${text.trim().slice(0, 50)}${text.length > 50 ? '...' : ''}"`,
      });
    }
    const updated = await populatePost(ForumPost.findById(post._id));
    res.json({ success: true, comments: updated.comments });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST admin reply to a specific comment
router.post('/admin/posts/:id/comments/:commentId/replies', adminAuth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'Reply cannot be empty.' });
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    comment.replies.push({ userId, text: text.trim(), isAdmin: true });
    await post.save();
    // Notify the comment owner
    if (String(comment.userId) !== String(userId)) {
      await ForumNotification.create({
        recipientId: comment.userId, senderId: userId, postId: post._id,
        type: 'comment', message: `An admin replied to your comment: "${text.trim().slice(0, 50)}${text.length > 50 ? '...' : ''}"`,
      });
    }
    const updated = await populatePost(ForumPost.findById(post._id));
    res.json({ success: true, comments: updated.comments });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Allow admin to delete any post via the regular user route (override ownership check)
router.delete('/posts/:id/admin', adminAuth, async (req, res) => {
  try {
    const { reason } = req.body;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    post.isDeleted     = true;
    post.deletedReason = reason || 'Removed by admin';
    post.deletedBy     = 'admin';
    post.deletedAt     = new Date();
    if (post.publicId) {
      await cloudinary.uploader.destroy(post.publicId, { resource_type: 'auto' }).catch(() => {});
      post.mediaUrl = null; post.mediaType = null; post.publicId = null;
    }
    await post.save();
    await ForumNotification.create({
      recipientId: post.userId,
      senderId:    req.user.id || req.user._id,
      postId:      post._id,
      type:        'removed',
      message:     `Your post was removed by an admin. Reason: ${reason || 'Removed by admin'}`,
    });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Allow admin to delete any comment via the regular user route
router.delete('/posts/:id/comments/:commentId/admin', adminAuth, async (req, res) => {
  try {
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    comment.deleteOne();
    await post.save();
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
