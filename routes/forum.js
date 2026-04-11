const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const ForumPost = require('../models/ForumPost');
const { containsBadWord, censorText } = require('../utils/badWords');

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

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } }); // 50MB

// ── Auth middleware ────────────────────────────────────────────────────────────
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

// ── Helper: populate post ─────────────────────────────────────────────────────
function populatePost(query) {
  return query
    .populate('userId', 'username profilePhoto')
    .populate('comments.userId', 'username profilePhoto');
}

// ── GET all posts (paginated) ─────────────────────────────────────────────────
router.get('/posts', auth, async (req, res) => {
  try {
    const page  = parseInt(req.query.page)  || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip  = (page - 1) * limit;

    const [posts, total] = await Promise.all([
      populatePost(
        ForumPost.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
      ),
      ForumPost.countDocuments(),
    ]);

    const userId = req.user.id || req.user._id;
    const enriched = posts.map(p => ({
      ...p.toObject(),
      likeCount:   p.likes.length,
      likedByMe:   p.likes.map(String).includes(String(userId)),
      commentCount: p.comments.length,
    }));

    res.json({ success: true, posts: enriched, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST create post ──────────────────────────────────────────────────────────
router.post('/posts', auth, upload.single('media'), async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    let { text } = req.body;

    // Bad word check on text
    if (text && containsBadWord(text)) {
      // Delete uploaded file if any
      if (req.file?.filename) await cloudinary.uploader.destroy(req.file.filename);
      return res.status(400).json({ error: 'Your post contains inappropriate language. Please revise it.' });
    }

    // Must have text or media
    if (!text?.trim() && !req.file) {
      return res.status(400).json({ error: 'Post must have text or media.' });
    }

    let mediaUrl  = null;
    let mediaType = null;
    let publicId  = null;

    if (req.file) {
      mediaUrl  = req.file.path;
      publicId  = req.file.filename;
      mediaType = req.file.mimetype?.startsWith('video/') ? 'video' : 'image';
    }

    const post = await ForumPost.create({ userId, text: text?.trim() || '', mediaUrl, mediaType, publicId });
    const populated = await populatePost(ForumPost.findById(post._id));

    res.status(201).json({ success: true, post: populated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE post ───────────────────────────────────────────────────────────────
router.delete('/posts/:id', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    if (String(post.userId) !== String(userId)) return res.status(403).json({ error: 'Not your post' });

    if (post.publicId) await cloudinary.uploader.destroy(post.publicId, { resource_type: 'auto' });
    await post.deleteOne();

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST like / unlike ────────────────────────────────────────────────────────
router.post('/posts/:id/like', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    const liked = post.likes.map(String).includes(String(userId));
    if (liked) post.likes.pull(userId);
    else        post.likes.push(userId);
    await post.save();

    res.json({ success: true, likeCount: post.likes.length, likedByMe: !liked });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST add comment ──────────────────────────────────────────────────────────
router.post('/posts/:id/comments', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    let { text } = req.body;

    if (!text?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });

    // Bad word check
    if (containsBadWord(text)) {
      return res.status(400).json({ error: 'Your comment contains inappropriate language. Please revise it.' });
    }

    const post = await ForumPost.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    post.comments.push({ userId, text: text.trim() });
    await post.save();

    const updated = await populatePost(ForumPost.findById(post._id));
    res.json({ success: true, comments: updated.comments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE comment ────────────────────────────────────────────────────────────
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
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
