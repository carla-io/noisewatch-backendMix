const express = require('express');
const router = express.Router();
const User = require('../models/User');
const NoiseReport = require('../models/Report');

const formatTimeAgo = (timestamp) => {
  const now = new Date();
  const date = new Date(timestamp);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hr ago`;
  if (diffDays < 7) return `${diffDays} day ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const getPriority = (noiseLevel) => {
  switch (noiseLevel) {
    case 'critical': return 'critical';
    case 'red': return 'emergency';
    case 'yellow': return 'high';
    case 'green': return 'medium';
    default: return 'low';
  }
};

const getNotificationIcon = (noiseLevel) => {
  switch (noiseLevel) {
    case 'critical': return '🔴';
    case 'red': return '🚨';
    case 'yellow': return '⚠️';
    case 'green': return '🔊';
    default: return '📢';
  }
};

const getNotificationTitle = (noiseLevel) => {
  switch (noiseLevel) {
    case 'critical': return '🔴 CRITICAL: Extreme Noise Report';
    case 'red': return '🚨 HIGH: Severe Noise Report';
    case 'yellow': return '⚠️ MEDIUM: Noise Report';
    case 'green': return '🔊 LOW: Minor Noise Report';
    default: return 'New Noise Report';
  }
};

const buildReportNotification = (report) => {
  const username = (report.userId && report.userId.username) || 'Anonymous';
  const noiseLevel = report.noiseLevel;
  const topDetection = (report.aiSummary && report.aiSummary.topDetection) || report.ai_detection_1_class || report.reason;
  const averageDecibel = (report.aiSummary && report.aiSummary.averageDecibel != null ? report.aiSummary.averageDecibel : null) || report.ai_decibel || null;
  const estimatedDistance = (report.aiSummary && report.aiSummary.estimatedDistance != null ? report.aiSummary.estimatedDistance : null) || report.ai_distance_meters || null;
  const distanceCategory = (report.aiSummary && report.aiSummary.distanceCategory) || report.ai_distance_category || null;
  const isReportable = ((report.aiSummary && report.aiSummary.reportableCount) || 0) > 0;
  const severeCount = (report.aiSummary && report.aiSummary.severeCount) || 0;
  const filesAnalyzed = (report.aiSummary && report.aiSummary.filesAnalyzed) || (report.attachments && report.attachments.length) || 1;
  const city = (report.location && report.location.address && report.location.address.city) || report.location_address_city || null;
  const region = (report.location && report.location.address && report.location.address.region) || report.location_address_region || null;
  const locationLabel = city ? (region ? `${city}, ${region}` : city) : 'Unknown location';

  let message = `${username} reported ${topDetection || 'noise'} (${noiseLevel} level)`;
  if (averageDecibel) message += ` — ${averageDecibel} dB`;
  if (distanceCategory) message += ` — ${distanceCategory}`;

  return {
    id: `report-${report._id}-${new Date(report.createdAt).getTime()}`,
    type: 'report',
    title: getNotificationTitle(noiseLevel),
    message,
    user: report.userId ? { id: report.userId._id, username: report.userId.username, email: report.userId.email, profilePhoto: report.userId.profilePhoto || null } : null,
    noiseLevel, reason: report.reason, status: report.status,
    location: locationLabel,
    coordinates: (report.geoLocation && report.geoLocation.coordinates) || null,
    time: formatTimeAgo(report.createdAt), timestamp: report.createdAt,
    priority: getPriority(noiseLevel), icon: getNotificationIcon(noiseLevel), read: false,
    ai: { topDetection, averageDecibel, estimatedDistance, distanceCategory, distanceDescription: report.ai_distance_description || null, isReportable, severeCount, filesAnalyzed, topConfidence: (report.aiSummary && report.aiSummary.topConfidence != null ? report.aiSummary.topConfidence : null), maxDecibel: (report.aiSummary && report.aiSummary.maxDecibel) || null },
    data: { reportId: report._id, mediaUrl: report.mediaUrl || (report.attachments && report.attachments[0] && report.attachments[0].url) || null, fileCount: (report.attachments && report.attachments.length) || 1 }
  };
};

router.get('/test', (req, res) => {
  res.json({ success: true, message: 'Notification route is working!', timestamp: new Date().toISOString() });
});

router.get('/all', async (req, res) => {
  try {
    const { limit = 50, hours = 24 } = req.query;
    const timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000);
    const [recentUsers, recentReports] = await Promise.all([
      User.find({ createdAt: { $gte: timeAgo } }).sort({ createdAt: -1 }).limit(parseInt(limit)).lean(),
      NoiseReport.find({ createdAt: { $gte: timeAgo } }).sort({ createdAt: -1 }).limit(parseInt(limit)).populate('userId', 'username email profilePhoto').lean()
    ]);
    const notifications = [];
    recentUsers.forEach(user => {
      notifications.push({ id: `user-${user._id}-${new Date(user.createdAt).getTime()}`, type: 'registration', title: 'New User Registration', message: `${user.username || 'A new user'} joined the platform`, user: { id: user._id, username: user.username, email: user.email, profilePhoto: user.profilePhoto }, time: formatTimeAgo(user.createdAt), timestamp: user.createdAt, priority: 'medium', icon: '👤', read: false, data: { userId: user._id, userType: user.userType } });
    });
    recentReports.forEach(report => notifications.push(buildReportNotification(report)));
    notifications.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const limited = notifications.slice(0, parseInt(limit));
    res.json({ success: true, count: limited.length, total: notifications.length, hours: parseInt(hours), notifications: limited });
  } catch (error) {
    console.error('❌ Error fetching notifications:', error);
    res.status(500).json({ success: false, error: 'Internal server error', message: error.message });
  }
});

router.get('/unread-count', async (req, res) => {
  try {
    const { hours = 24 } = req.query;
    const timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000);
    const [newUsers, newReports, criticalReports, reportableReports] = await Promise.all([
      User.countDocuments({ createdAt: { $gte: timeAgo } }),
      NoiseReport.countDocuments({ createdAt: { $gte: timeAgo } }),
      NoiseReport.countDocuments({ createdAt: { $gte: timeAgo }, noiseLevel: 'critical' }),
      NoiseReport.countDocuments({ createdAt: { $gte: timeAgo }, 'aiSummary.reportableCount': { $gt: 0 } })
    ]);
    res.json({ success: true, count: newUsers + newReports, details: { users: newUsers, reports: newReports, criticalReports, reportableReports } });
  } catch (error) {
    console.error('❌ Error counting unread notifications:', error);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.get('/recent-activity', async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    const [recentUsers, recentReports] = await Promise.all([
      User.find({}).sort({ createdAt: -1 }).limit(3).lean(),
      NoiseReport.find({}).sort({ createdAt: -1 }).limit(7).populate('userId', 'username').lean()
    ]);
    const activities = [];
    recentUsers.forEach(user => activities.push({ id: user._id, type: 'registration', user: user.username || 'New User', action: 'registered as new user', time: formatTimeAgo(user.createdAt), timestamp: user.createdAt, icon: 'person_add' }));
    recentReports.forEach(report => {
      const username = (report.userId && report.userId.username) || 'Anonymous';
      const topDetection = (report.aiSummary && report.aiSummary.topDetection) || report.ai_detection_1_class || report.reason;
      const averageDecibel = (report.aiSummary && report.aiSummary.averageDecibel) || report.ai_decibel || null;
      const distanceCategory = (report.aiSummary && report.aiSummary.distanceCategory) || report.ai_distance_category || null;
      const city = (report.location && report.location.address && report.location.address.city) || report.location_address_city || null;
      activities.push({ id: report._id, type: 'report', user: username, action: 'reported noise', reason: topDetection, noiseLevel: report.noiseLevel, location: city, averageDecibel, distanceCategory, isReportable: ((report.aiSummary && report.aiSummary.reportableCount) || 0) > 0, time: formatTimeAgo(report.createdAt), timestamp: report.createdAt, icon: report.noiseLevel === 'critical' ? 'crisis_alert' : report.noiseLevel === 'red' ? 'warning' : report.noiseLevel === 'yellow' ? 'volume_up' : 'notifications' });
    });
    activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    res.json(activities.slice(0, parseInt(limit)));
  } catch (error) {
    console.error('❌ Error fetching recent activity:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

router.get('/critical', async (req, res) => {
  try {
    const { hours = 48 } = req.query;
    const timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000);
    const criticalReports = await NoiseReport.find({ createdAt: { $gte: timeAgo }, $or: [{ noiseLevel: { $in: ['critical', 'red'] } }, { 'aiSummary.reportableCount': { $gt: 0 } }, { 'aiSummary.severeCount': { $gt: 0 } }] }).sort({ createdAt: -1 }).limit(20).populate('userId', 'username email profilePhoto').lean();
    res.json({ success: true, count: criticalReports.length, hours: parseInt(hours), notifications: criticalReports.map(buildReportNotification) });
  } catch (error) {
    console.error('❌ Error fetching critical notifications:', error);
    res.status(500).json({ success: false, error: 'Internal server error', message: error.message });
  }
});

router.get('/by-status/:status', async (req, res) => {
  try {
    const { status } = req.params;
    const { limit = 20 } = req.query;
    if (!['pending', 'monitoring', 'action_required', 'resolved'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    const reports = await NoiseReport.find({ status }).sort({ createdAt: -1 }).limit(parseInt(limit)).populate('userId', 'username email profilePhoto').lean();
    res.json({ success: true, count: reports.length, status, notifications: reports.map(buildReportNotification) });
  } catch (error) {
    console.error('❌ Error fetching notifications by status:', error);
    res.status(500).json({ success: false, error: 'Internal server error', message: error.message });
  }
});

module.exports = router;
