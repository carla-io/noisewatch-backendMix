const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const User = require('../models/User');
const cloudinary = require('cloudinary').v2;
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'user-profiles',
        allowed_formats: ['jpg', 'jpeg', 'png'],
        transformation: [{ width: 500, height: 500, crop: 'limit' }]
    }
});

const upload = multer({ storage });

// GET /user/profile
router.get('/profile', authenticate, async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.status(200).json({
      success: true,
      user: { id: user._id, username: user.username, email: user.email, userType: user.userType, profilePhoto: user.profilePhoto }
    });
  } catch (error) {
    console.error('Profile Fetch Error:', error);
    return res.status(500).json({ success: false, message: 'Error fetching profile' });
  }
});

// PUT /user/update/:id
router.put('/update/:id', authenticate, upload.single('profilePhoto'), async (req, res) => {
  try {
    const { username, email, password, userType } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (username) user.username = username;
    if (email) user.email = email;
    if (userType) user.userType = userType;

    if (password) {
      const bcrypt = require('bcryptjs');
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(password, salt);
    }

    if (req.file && req.file.path) {
      if (user.profilePhoto && !user.profilePhoto.includes('default_profile.png')) {
        const publicId = user.profilePhoto.split('/').pop().split('.')[0];
        await cloudinary.uploader.destroy(`profile_photos/${publicId}`);
      }
      user.profilePhoto = req.file.path;
    }

    await user.save();
    res.json({ message: 'User updated successfully', user });
  } catch (error) {
    console.error('Update error:', error);
    res.status(500).json({ message: 'An error occurred while updating user', error: error.message });
  }
});

// GET /user/getAll
router.get('/getAll', async (req, res) => {
  try {
    const users = await User.find({}, '-password');
    res.status(200).json({ success: true, users });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// GET /user/countUsersOnly
router.get('/countUsersOnly', async (req, res) => {
  try {
    const count = await User.countDocuments({ userType: 'user' });
    res.status(200).json({ success: true, count });
  } catch (error) {
    console.error('Error counting user-type users:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// GET /user/getAllUsersOnly
router.get('/getAllUsersOnly', async (req, res) => {
  try {
    const users = await User.find({ userType: 'user' }, '-password');
    res.status(200).json({ success: true, users });
  } catch (error) {
    console.error('Error fetching user-type users:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// PUT /user/toggle-status/:id
router.put('/toggle-status/:id', authenticate, async (req, res) => {
  try {
    const userId = req.params.id;
    const { status } = req.body;

    if (!userId) return res.status(400).json({ success: false, message: 'User ID is required' });
    if (!status || !['active', 'inactive'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be either "active" or "inactive"' });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    user.isVerified = status === 'active';
    await user.save();

    return res.status(200).json({
      success: true,
      message: `User ${status === 'active' ? 'activated' : 'deactivated'} successfully`,
      user: { _id: user._id, username: user.username, email: user.email, userType: user.userType, isVerified: user.isVerified, profilePhoto: user.profilePhoto, status: user.isVerified ? 'active' : 'inactive' }
    });
  } catch (error) {
    console.error('Toggle Status Error:', error);
    return res.status(500).json({ success: false, message: 'Error updating user status' });
  }
});

module.exports = router;
