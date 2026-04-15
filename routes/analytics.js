const express = require('express');
const router = express.Router();
const User = require('../models/User');
const NoiseReport = require('../models/Report');

const getDateRange = (period, date = new Date(), startDate = null, endDate = null) => {
  let start = new Date(date);
  let end = new Date(date);

  if (period === 'custom' && startDate && endDate) {
    const customStart = new Date(startDate);
    const customEnd = new Date(endDate);
    
    if (!isNaN(customStart.getTime()) && !isNaN(customEnd.getTime())) {
      return { start: customStart, end: customEnd };
    }
  }

  // Fallback to default date object if 'date' is invalid
  if (isNaN(start.getTime())) start = new Date();
  if (isNaN(end.getTime())) end = new Date();

  switch (period) {
    case 'daily':
      start.setHours(0, 0, 0, 0); end.setHours(23, 59, 59, 999); break;
    case 'weekly': {
      const day = start.getDay();
      const diff = start.getDate() - day + (day === 0 ? -6 : 1);
      start.setDate(diff); start.setHours(0, 0, 0, 0);
      end.setDate(start.getDate() + 6); end.setHours(23, 59, 59, 999); break;
    }
    case 'monthly':
      start.setDate(1); start.setHours(0, 0, 0, 0);
      end.setMonth(start.getMonth() + 1); end.setDate(0); end.setHours(23, 59, 59, 999); break;
    case 'yearly':
      start.setMonth(0, 1); start.setHours(0, 0, 0, 0);
      end.setMonth(11, 31); end.setHours(23, 59, 59, 999); break;
    default: {
      // Default to last 7 days
      start.setDate(start.getDate() - 7); start.setHours(0, 0, 0, 0); 
      end.setHours(23, 59, 59, 999);
    }
  }
  return { start, end };
};

const formatTimeAgo = (timestamp) => {
  const now = new Date();
  const date = new Date(timestamp);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// ========== DASHBOARD ==========
router.get('/dashboard', async (req, res) => {
  try {
    const { period = 'weekly', startDate, endDate } = req.query;
    const dateRange = getDateRange(period, new Date(), startDate, endDate);

    const totalUsers = await User.countDocuments();
    const activeUsers = await NoiseReport.distinct('userId', {
      createdAt: { $gte: dateRange.start, $lte: dateRange.end }
    }).then(ids => ids.length);
    const newUsers = await User.countDocuments({ createdAt: { $gte: dateRange.start, $lte: dateRange.end } });

    const userByType = await User.aggregate([
      { $group: { _id: '$userType', count: { $sum: 1 } } },
      { $project: { type: '$_id', count: 1, percentage: { $multiply: [{ $divide: ['$count', totalUsers || 1] }, 100] } } }
    ]);

    const totalReports = await NoiseReport.countDocuments();
    const periodReports = await NoiseReport.countDocuments({ createdAt: { $gte: dateRange.start, $lte: dateRange.end } });

    const reportStatus = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $project: { status: '$_id', count: 1,
        percentage: { $multiply: [{ $divide: ['$count', periodReports || 1] }, 100] },
        color: { $switch: { branches: [
          { case: { $eq: ['$_id', 'resolved'] }, then: '#4CAF50' },
          { case: { $eq: ['$_id', 'monitoring'] }, then: '#2196F3' },
          { case: { $eq: ['$_id', 'pending'] }, then: '#FF9800' },
          { case: { $eq: ['$_id', 'action_required'] }, then: '#F44336' }
        ], default: '#999999' } }
      }}
    ]);

    const resolvedReports = (reportStatus.find(s => s.status === 'resolved') || {}).count || 0;

    const noiseLevels = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$noiseLevel', count: { $sum: 1 } } },
      { $project: { level: '$_id', count: 1,
        percentage: { $multiply: [{ $divide: ['$count', periodReports || 1] }, 100] },
        color: { $switch: { branches: [
          { case: { $eq: ['$_id', 'green'] }, then: '#4CAF50' },
          { case: { $eq: ['$_id', 'yellow'] }, then: '#FFC107' },
          { case: { $eq: ['$_id', 'red'] }, then: '#F44336' },
          { case: { $eq: ['$_id', 'critical'] }, then: '#9C27B0' }
        ], default: '#999999' } }
      }}
    ]);

    // Trend data
    let userGrowth = [], userActivity = [], activityLabels = [], reportTrend = [], trendLabels = [];

    if (period === 'daily') {
      activityLabels = Array.from({ length: 24 }, (_, i) =>
        i === 0 ? '12 AM' : i === 12 ? '12 PM' : i < 12 ? `${i} AM` : `${i - 12} PM`
      );
      userGrowth = Array(24).fill(0); userActivity = Array(24).fill(0); reportTrend = Array(24).fill(0); trendLabels = activityLabels;
      
      const [growthByHour, activityByHour] = await Promise.all([
        User.aggregate([
          { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
          { $group: { _id: { $hour: '$createdAt' }, count: { $sum: 1 } } }
        ]),
        NoiseReport.aggregate([
          { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
          { $group: { _id: { $hour: '$createdAt' }, count: { $sum: 1 } } }
        ])
      ]);

      growthByHour.forEach(item => { if (item._id < 24) userGrowth[item._id] = item.count; });
      activityByHour.forEach(item => { if (item._id < 24) { userActivity[item._id] = item.count; reportTrend[item._id] = item.count; } });
      
    } else if (period === 'weekly' || period === 'monthly' || period === 'custom') {
      let daysCount = 7;
      if (period !== 'weekly') {
        const diffTime = Math.abs(dateRange.end - dateRange.start);
        daysCount = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1;
        if (daysCount > 31) daysCount = 31;
      }

      activityLabels = Array.from({ length: daysCount }, (_, i) => {
        const d = new Date(dateRange.start);
        d.setDate(d.getDate() + i);
        if (period === 'weekly') return d.toLocaleDateString('en-US', { weekday: 'short' });
        if (period === 'custom') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return `${i + 1}`;
      });
      trendLabels = activityLabels;
      
      userGrowth = Array(daysCount).fill(0); 
      userActivity = Array(daysCount).fill(0); 
      reportTrend = Array(daysCount).fill(0);

      const [growthAgg, activityAgg] = await Promise.all([
        User.aggregate([
          { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
        ]),
        NoiseReport.aggregate([
          { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
        ])
      ]);

      const growthMap = Object.fromEntries(growthAgg.map(i => [i._id, i.count]));
      const activityMap = Object.fromEntries(activityAgg.map(i => [i._id, i.count]));

      for (let i = 0; i < daysCount; i++) {
        const d = new Date(dateRange.start); d.setDate(dateRange.start.getDate() + i);
        const dateKey = d.toISOString().split('T')[0];
        userGrowth[i] = growthMap[dateKey] || 0;
        const count = activityMap[dateKey] || 0;
        userActivity[i] = count; reportTrend[i] = count;
      }

    } else if (period === 'yearly') {
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      activityLabels = months; trendLabels = months;
      userGrowth = Array(12).fill(0); userActivity = Array(12).fill(0); reportTrend = Array(12).fill(0);
      
      const currentYear = dateRange.start.getFullYear();
      const som = new Date(currentYear, 0, 1);
      const eom = new Date(currentYear, 11, 31, 23, 59, 59, 999);

      const [growthAgg, activityAgg] = await Promise.all([
        User.aggregate([
          { $match: { createdAt: { $gte: som, $lte: eom } } },
          { $group: { _id: { $month: "$createdAt" }, count: { $sum: 1 } } }
        ]),
        NoiseReport.aggregate([
          { $match: { createdAt: { $gte: som, $lte: eom } } },
          { $group: { _id: { $month: "$createdAt" }, count: { $sum: 1 } } }
        ])
      ]);

      growthAgg.forEach(i => { if (i._id >= 1 && i._id <= 12) userGrowth[i._id - 1] = i.count; });
      activityAgg.forEach(i => { if (i._id >= 1 && i._id <= 12) { userActivity[i._id - 1] = i.count; reportTrend[i._id - 1] = i.count; } });
    }

    const noiseCategories = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$reason', count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 8 }
    ]);
    const colorMap = { Music: '#DAA520', Vehicle: '#8B4513', Traffic: '#8B4513', Construction: '#B8860B', Shouting: '#8B7355', Party: '#CD853F', Animal: '#D2B48C', Industrial: '#654321', Machinery: '#A0522D' };
    const formattedCategories = noiseCategories.map(cat => ({ name: cat._id, count: cat.count, color: colorMap[cat._id] || '#8B7355' }));

    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentReports = await NoiseReport.find({ createdAt: { $gte: oneDayAgo } }).sort({ createdAt: -1 }).limit(10).populate('userId', 'username email').lean();
    const recentUsers = await User.find({ createdAt: { $gte: oneDayAgo } }).sort({ createdAt: -1 }).limit(5).lean();

    const activities = [];
    recentReports.forEach(report => {
      activities.push({
        id: report._id, type: 'report',
        user: (report.userId && report.userId.username) || 'Anonymous User',
        action: 'reported noise', reason: report.reason, noiseLevel: report.noiseLevel,
        location: (report.location && report.location.address && report.location.address.city) || report.location_address_city || '',
        topDetection: (report.aiSummary && report.aiSummary.topDetection) || report.reason,
        averageDecibel: (report.aiSummary && report.aiSummary.averageDecibel) || report.ai_decibel || null,
        estimatedDistance: (report.aiSummary && report.aiSummary.estimatedDistance) || report.ai_distance_meters || null,
        distanceCategory: (report.aiSummary && report.aiSummary.distanceCategory) || report.ai_distance_category || null,
        time: formatTimeAgo(report.createdAt), timestamp: report.createdAt
      });
    });
    recentUsers.forEach(user => {
      activities.push({ id: user._id, type: 'registration', user: user.username || 'New User', action: 'registered as new user', time: formatTimeAgo(user.createdAt), timestamp: user.createdAt });
    });
    activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    res.json({
      success: true,
      period: period.charAt(0).toUpperCase() + period.slice(1),
      dateRange: { start: dateRange.start, end: dateRange.end },
      userStats: { totalUsers, activeUsers, newUsers, userByType: userByType.map(item => ({ type: item.type || 'user', count: item.count, percentage: Math.round(item.percentage) })), userGrowth, userActivity, activityLabels },
      reportStats: { totalReports, periodReports, resolvedReports, noiseLevels: noiseLevels.map(item => ({ level: item.level, count: item.count, percentage: Math.round(item.percentage), color: item.color })), reportStatus: reportStatus.map(item => ({ status: item.status, count: item.count, percentage: Math.round(item.percentage), color: item.color })), reportTrend, trendLabels },
      noiseCategories: formattedCategories,
      recentActivity: activities.slice(0, 10)
    });
  } catch (error) {
    console.error('❌ Error fetching dashboard data:', error);
    res.status(500).json({ success: false, error: 'Internal server error', message: error.message });
  }
});

// ========== USERS ==========
router.get('/users', async (req, res) => {
  try {
    const { period = 'weekly' } = req.query;
    const dateRange = getDateRange(period);
    const totalUsers = await User.countDocuments();
    const activeUsers = await NoiseReport.distinct('userId', { createdAt: { $gte: dateRange.start, $lte: dateRange.end } }).then(ids => ids.length);
    const newUsers = await User.countDocuments({ createdAt: { $gte: dateRange.start, $lte: dateRange.end } });
    const userByType = await User.aggregate([
      { $group: { _id: '$userType', count: { $sum: 1 } } },
      { $project: { type: '$_id', count: 1, percentage: { $multiply: [{ $divide: ['$count', totalUsers || 1] }, 100] } } }
    ]);
    res.json({ success: true, totalUsers, activeUsers, newUsers, userByType: userByType.map(item => ({ type: item.type || 'user', count: item.count, percentage: Math.round(item.percentage) })) });
  } catch (error) { res.status(500).json({ success: false, error: error.message }); }
});

// ========== REPORTS ==========
router.get('/reports', async (req, res) => {
  try {
    const { period = 'weekly', startDate, endDate } = req.query;
    const dateRange = getDateRange(period, new Date(), startDate, endDate);
    const totalReports = await NoiseReport.countDocuments();
    const periodReports = await NoiseReport.countDocuments({ createdAt: { $gte: dateRange.start, $lte: dateRange.end } });
    const noiseLevels = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$noiseLevel', count: { $sum: 1 } } },
      { $project: { level: '$_id', count: 1, percentage: { $multiply: [{ $divide: ['$count', periodReports || 1] }, 100] },
        color: { $switch: { branches: [{ case: { $eq: ['$_id', 'green'] }, then: '#4CAF50' }, { case: { $eq: ['$_id', 'yellow'] }, then: '#FFC107' }, { case: { $eq: ['$_id', 'red'] }, then: '#F44336' }, { case: { $eq: ['$_id', 'critical'] }, then: '#9C27B0' }], default: '#999999' } }
      }}
    ]);
    const reportStatus = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $project: { status: '$_id', count: 1, percentage: { $multiply: [{ $divide: ['$count', periodReports || 1] }, 100] },
        color: { $switch: { branches: [{ case: { $eq: ['$_id', 'resolved'] }, then: '#4CAF50' }, { case: { $eq: ['$_id', 'monitoring'] }, then: '#2196F3' }, { case: { $eq: ['$_id', 'pending'] }, then: '#FF9800' }, { case: { $eq: ['$_id', 'action_required'] }, then: '#F44336' }], default: '#999999' } }
      }}
    ]);
    res.json({ success: true, totalReports, periodReports, noiseLevels: noiseLevels.map(i => ({ level: i.level, count: i.count, percentage: Math.round(i.percentage), color: i.color })), reportStatus: reportStatus.map(i => ({ status: i.status, count: i.count, percentage: Math.round(i.percentage), color: i.color })) });
  } catch (error) { res.status(500).json({ success: false, error: error.message }); }
});

// ========== RECENT ACTIVITY ==========
router.get('/recent-activity', async (req, res) => {
  try {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentReports = await NoiseReport.find({ createdAt: { $gte: oneDayAgo } }).sort({ createdAt: -1 }).limit(8).populate('userId', 'username email').lean();
    const recentUsers = await User.find({ createdAt: { $gte: oneDayAgo } }).sort({ createdAt: -1 }).limit(3).lean();
    const activities = [];
    recentReports.forEach(report => activities.push({ id: report._id, type: 'report', user: (report.userId && report.userId.username) || 'Anonymous User', action: 'reported noise', reason: report.reason, noiseLevel: report.noiseLevel, time: formatTimeAgo(report.createdAt), timestamp: report.createdAt }));
    recentUsers.forEach(user => activities.push({ id: user._id, type: 'registration', user: user.username || 'New User', action: 'registered as new user', time: formatTimeAgo(user.createdAt), timestamp: user.createdAt }));
    activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    res.json(activities.slice(0, 10));
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ========== NOISE CATEGORIES ==========
router.get('/noise-categories', async (req, res) => {
  try {
    const { period = 'weekly', startDate, endDate } = req.query;
    const dateRange = getDateRange(period, new Date(), startDate, endDate);
    const categories = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end } } },
      { $group: { _id: '$reason', count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 8 }
    ]);
    const colorMap = { Music: '#DAA520', Vehicle: '#8B4513', Traffic: '#8B4513', Construction: '#B8860B', Shouting: '#8B7355', Party: '#CD853F', Animal: '#D2B48C', Industrial: '#654321', Machinery: '#A0522D' };
    res.json(categories.map(cat => ({ name: cat._id, count: cat.count, color: colorMap[cat._id] || '#8B7355' })));
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ========== AI SUMMARY ==========
router.get('/ai-summary', async (req, res) => {
  try {
    const { period = 'weekly', startDate, endDate } = req.query;
    const dateRange = getDateRange(period, new Date(), startDate, endDate);

    const aiStats = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end }, 'aiSummary.filesAnalyzed': { $gt: 0 } } },
      { $group: { _id: null, totalAiReports: { $sum: 1 }, avgDecibel: { $avg: '$aiSummary.averageDecibel' }, maxDecibel: { $max: '$aiSummary.maxDecibel' }, avgDistance: { $avg: '$aiSummary.estimatedDistance' }, totalReportable: { $sum: '$aiSummary.reportableCount' }, totalSevere: { $sum: '$aiSummary.severeCount' }, totalDetections: { $sum: '$aiSummary.totalDetections' } } },
      { $project: { _id: 0, totalAiReports: 1, avgDecibel: { $round: ['$avgDecibel', 1] }, maxDecibel: 1, avgDistance: { $round: ['$avgDistance', 1] }, totalReportable: 1, totalSevere: 1, totalDetections: 1 } }
    ]);

    // Count detections from aiResults array (most accurate — covers all files per report)
    const detectionCounts = {};

    const reportsWithAi = await NoiseReport.find({
      createdAt: { $gte: dateRange.start, $lte: dateRange.end },
      $or: [
        { 'aiResults.0': { $exists: true } },
        { 'aiSummary.topDetection': { $exists: true, $ne: null } },
        { ai_detection_1_class: { $exists: true, $ne: null } }
      ]
    }).select('aiResults aiSummary ai_detection_1_class ai_detection_2_class ai_detection_3_class').lean();

    reportsWithAi.forEach(report => {
      // Primary: unwind all detections from aiResults
      if (report.aiResults && report.aiResults.length > 0) {
        report.aiResults.forEach(fileResult => {
          if (fileResult.detections && fileResult.detections.length > 0) {
            fileResult.detections.forEach(det => {
              if (det.class) {
                detectionCounts[det.class] = (detectionCounts[det.class] || 0) + 1;
              }
            });
          }
        });
      } else if (report.aiSummary && report.aiSummary.topDetection) {
        // Fallback: aiSummary.topDetection
        detectionCounts[report.aiSummary.topDetection] = (detectionCounts[report.aiSummary.topDetection] || 0) + 1;
      } else {
        // Legacy fallback: flat ai_detection fields
        if (report.ai_detection_1_class) detectionCounts[report.ai_detection_1_class] = (detectionCounts[report.ai_detection_1_class] || 0) + 1;
        if (report.ai_detection_2_class) detectionCounts[report.ai_detection_2_class] = (detectionCounts[report.ai_detection_2_class] || 0) + 1;
        if (report.ai_detection_3_class) detectionCounts[report.ai_detection_3_class] = (detectionCounts[report.ai_detection_3_class] || 0) + 1;
      }
    });

    const topDetections = Object.entries(detectionCounts)
      .map(([detection, count]) => ({ detection, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const distanceDistribution = await NoiseReport.aggregate([
      {
        $match: {
          createdAt: { $gte: dateRange.start, $lte: dateRange.end },
          $or: [
            { 'aiSummary.distanceCategory': { $exists: true, $ne: null } },
            { 'aiResults.distance.category': { $exists: true, $ne: null } },
            { ai_distance_category: { $exists: true, $ne: null } }
          ]
        }
      },
      {
        $addFields: {
          resolvedDistanceCategory: {
            $cond: [
              { $and: [{ $ifNull: ['$aiSummary.distanceCategory', false] }, { $ne: ['$aiSummary.distanceCategory', null] }] },
              '$aiSummary.distanceCategory',
              {
                $cond: [
                  { $and: [{ $ifNull: ['$ai_distance_category', false] }, { $ne: ['$ai_distance_category', null] }] },
                  '$ai_distance_category',
                  { $arrayElemAt: ['$aiResults.distance.category', 0] }
                ]
              }
            ]
          }
        }
      },
      { $match: { resolvedDistanceCategory: { $ne: null } } },
      { $group: { _id: '$resolvedDistanceCategory', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $project: { _id: 0, category: '$_id', count: 1 } }
    ]);

    res.json({ success: true, period, summary: aiStats[0] || { totalAiReports: 0 }, topDetections, distanceDistribution });
  } catch (error) { res.status(500).json({ success: false, error: error.message }); }
});

// ========== DISTANCE ==========
router.get('/distance', async (req, res) => {
  try {
    const { period = 'weekly' } = req.query;
    const dateRange = getDateRange(period);
    const distanceStats = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end }, 'aiSummary.estimatedDistance': { $exists: true, $ne: null } } },
      { $group: { _id: null, avgDistance: { $avg: '$aiSummary.estimatedDistance' }, minDistance: { $min: '$aiSummary.estimatedDistance' }, maxDistance: { $max: '$aiSummary.estimatedDistance' }, count: { $sum: 1 } } },
      { $project: { _id: 0, avgDistance: { $round: ['$avgDistance', 1] }, minDistance: 1, maxDistance: 1, count: 1 } }
    ]);
    const byCategory = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end }, 'aiSummary.distanceCategory': { $exists: true, $ne: null } } },
      { $group: { _id: '$aiSummary.distanceCategory', count: { $sum: 1 }, avgDecibel: { $avg: '$aiSummary.averageDecibel' } } }, { $sort: { count: -1 } },
      { $project: { _id: 0, category: '$_id', count: 1, avgDecibel: { $round: ['$avgDecibel', 1] } } }
    ]);
    res.json({ success: true, period, stats: distanceStats[0] || { count: 0 }, byCategory });
  } catch (error) { res.status(500).json({ success: false, error: error.message }); }
});

// ========== SEVERITY ==========
router.get('/severity', async (req, res) => {
  try {
    const { period = 'weekly' } = req.query;
    const dateRange = getDateRange(period);
    const severityStats = await NoiseReport.aggregate([
      { $match: { createdAt: { $gte: dateRange.start, $lte: dateRange.end }, aiResults: { $exists: true, $ne: [] } } },
      { $unwind: '$aiResults' }, { $match: { 'aiResults.severity_name': { $exists: true } } },
      { $group: { _id: '$aiResults.severity_name', count: { $sum: 1 } } }, { $sort: { count: -1 } },
      { $project: { _id: 0, severity: '$_id', count: 1 } }
    ]);
    const reportableCount = await NoiseReport.countDocuments({ createdAt: { $gte: dateRange.start, $lte: dateRange.end }, 'aiSummary.reportableCount': { $gt: 0 } });
    res.json({ success: true, period, severityDistribution: severityStats, reportableReports: reportableCount });
  } catch (error) { res.status(500).json({ success: false, error: error.message }); }
});

// ========== HEALTH ==========
router.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString(), message: 'Analytics API is running' });
});

// ========== TOP LOCATIONS (street-level) ==========
router.get('/top-locations', async (req, res) => {
  try {
    const { period = 'weekly', startDate, endDate, limit = 5 } = req.query;
    const dateRange = getDateRange(period, new Date(), startDate, endDate);

    const reports = await NoiseReport.find(
      { createdAt: { $gte: dateRange.start, $lte: dateRange.end } },
      {
        'location.address.street': 1,
        'location.address.city': 1,
        'location.address.district': 1,
        'location.address.subregion': 1,
        'location_address_street': 1,
        'location_address_city': 1,
        'noiseLevel': 1,
      }
    ).lean();

    const counts = {};

    reports.forEach(report => {
      // Prefer nested location object, fall back to flat fields
      const addr = report.location?.address || {};
      const street   = addr.street   || report.location_address_street   || null;
      const city     = addr.city     || report.location_address_city     || null;
      const district = addr.district || addr.subregion                   || null;

      let label = null;

      if (street && city) {
        label = `${street}, ${city}`;
      } else if (street && district) {
        label = `${street}, ${district}`;
      } else if (street) {
        label = street;
      } else if (district && city) {
        label = `${district}, ${city}`;
      } else if (city) {
        label = city;
      }

      if (label && label.trim()) {
        const key = label.trim();
        if (!counts[key]) counts[key] = { location: key, count: 0, noiseBreakdown: {} };
        counts[key].count += 1;
        const lvl = report.noiseLevel || 'unknown';
        counts[key].noiseBreakdown[lvl] = (counts[key].noiseBreakdown[lvl] || 0) + 1;
      }
    });

    const topLocations = Object.values(counts)
      .sort((a, b) => b.count - a.count)
      .slice(0, parseInt(limit))
      .map((loc, i) => ({ rank: i + 1, ...loc }));

    res.json({ success: true, period, topLocations, total: reports.length });
  } catch (error) {
    console.error('❌ Top locations error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});


router.post('/send-report-email', async (req, res) => {
  try {
    const { to, pdfBase64, periodTitle, summary } = req.body;

    if (!to || !pdfBase64) {
      return res.status(400).json({ success: false, error: 'Recipient email and PDF data are required.' });
    }

    const nodemailer = require('nodemailer');

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER?.trim(),
        pass: process.env.GMAIL_APP_PASS?.trim(),
      },
    });

    const pdfBuffer = Buffer.from(pdfBase64, 'base64');
    const filename  = `NoiseWatch_Analytics_${(periodTitle || 'Report').replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;

    const summaryLines = summary
      ? Object.entries(summary).map(([k, v]) => `  ${k}: ${v}`).join('\n')
      : '';

    await transporter.sendMail({
      from: `"NoiseWatch Admin" <${process.env.GMAIL_USER?.trim()}>`,
      to,
      subject: `NoiseWatch Analytics Report — ${periodTitle || 'Report'}`,
      text:
        `Hello,\n\nPlease find attached the NoiseWatch Analytics Report for the ${periodTitle || ''} period.\n\n` +
        (summaryLines ? `Report Summary:\n${summaryLines}\n\n` : '') +
        `Generated: ${new Date().toLocaleString()}\n\nNoiseWatch Admin System`,
      attachments: [
        {
          filename,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    res.json({ success: true, message: `Report sent to ${to}` });
  } catch (err) {
    console.error('❌ Email send error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── USER PERSONAL ANALYTICS ──────────────────────────────────────────────────
const jwt = require('jsonwebtoken');

function authUser(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Invalid token' }); }
}

router.get('/user/personal', authUser, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { period = 'weekly' } = req.query;
    const dateRange = getDateRange(period);

    const [allReports, periodReports] = await Promise.all([
      NoiseReport.find({ userId }).lean(),
      NoiseReport.find({ userId, createdAt: { $gte: dateRange.start, $lte: dateRange.end } }).lean(),
    ]);

    const totalReports    = allReports.length;
    const periodCount     = periodReports.length;
    const resolvedCount   = periodReports.filter(r => r.status === 'resolved').length;
    const pendingCount    = periodReports.filter(r => r.status === 'pending').length;
    const actionCount     = periodReports.filter(r => r.status === 'action_required').length;
    const monitoringCount = periodReports.filter(r => r.status === 'monitoring').length;

    // Noise level breakdown
    const noiseLevels = ['green','yellow','red','critical'].map(level => ({
      level,
      count: periodReports.filter(r => r.noiseLevel === level).length,
    })).filter(n => n.count > 0);

    // Top categories
    const catMap = {};
    periodReports.forEach(r => {
      const key = r.aiSummary?.topDetection || r.reason || 'Unknown';
      catMap[key] = (catMap[key] || 0) + 1;
    });
    const topCategories = Object.entries(catMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    // Report trend
    let trendLabels = [], trendData = [];
    if (period === 'weekly') {
      trendLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      trendData = Array(7).fill(0);
      periodReports.forEach(r => {
        const d = new Date(r.createdAt).getDay();
        trendData[d === 0 ? 6 : d - 1]++;
      });
    } else if (period === 'monthly') {
      trendLabels = Array.from({ length: 30 }, (_, i) => `${i+1}`);
      trendData = Array(30).fill(0);
      periodReports.forEach(r => {
        const day = new Date(r.createdAt).getDate() - 1;
        if (day < 30) trendData[day]++;
      });
    } else if (period === 'yearly') {
      trendLabels = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      trendData = Array(12).fill(0);
      periodReports.forEach(r => { trendData[new Date(r.createdAt).getMonth()]++; });
    } else {
      trendLabels = Array.from({ length: 24 }, (_, i) => `${i}h`);
      trendData = Array(24).fill(0);
      periodReports.forEach(r => { trendData[new Date(r.createdAt).getHours()]++; });
    }

    // AI stats
    const aiReports = periodReports.filter(r => r.aiSummary?.filesAnalyzed > 0);
    const avgDecibel = aiReports.length > 0
      ? Math.round(aiReports.reduce((s, r) => s + (r.aiSummary?.averageDecibel || 0), 0) / aiReports.length)
      : null;
    const reportableCount = periodReports.filter(r => (r.aiSummary?.reportableCount || 0) > 0).length;

    res.json({
      success: true,
      period,
      summary: {
        totalReports,
        periodReports: periodCount,
        resolvedCount,
        pendingCount,
        actionCount,
        monitoringCount,
        avgDecibel,
        reportableCount,
        resolutionRate: periodCount > 0 ? Math.round((resolvedCount / periodCount) * 100) : 0,
      },
      noiseLevels,
      topCategories,
      reportStatus: [
        { status: 'pending',         count: pendingCount,    color: '#999'     },
        { status: 'monitoring',      count: monitoringCount, color: '#FFC107'  },
        { status: 'action_required', count: actionCount,     color: '#F44336'  },
        { status: 'resolved',        count: resolvedCount,   color: '#4CAF50'  },
      ].filter(s => s.count > 0),
      trend: { labels: trendLabels, data: trendData },
    });
  } catch (err) {
    console.error('❌ User personal analytics error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── USER NOTIFICATIONS (report status updates) ────────────────────────────────
router.get('/user/notifications', authUser, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const reports = await NoiseReport.find({
      userId,
      status: { $in: ['monitoring', 'action_required', 'resolved'] },
    }).sort({ updatedAt: -1 }).limit(30).lean();

    const notifications = reports.map(r => {
      const statusLabels = {
        monitoring:      { title: 'Report Being Monitored',    icon: 'eye-outline',              color: '#FFC107' },
        action_required: { title: 'Action Required on Report', icon: 'alert-circle-outline',     color: '#F44336' },
        resolved:        { title: 'Report Resolved',           icon: 'checkmark-circle-outline', color: '#4CAF50' },
      };
      const info   = statusLabels[r.status] || { title: 'Report Updated', icon: 'notifications-outline', color: '#999' };
      const reason = r.aiSummary?.topDetection || r.reason || 'Noise Report';
      const city   = r.location?.address?.city || r.location_address_city || '';
      return {
        _id:       r._id,
        reportId:  r._id,
        title:     info.title,
        message:   `Your report "${reason}"${city ? ` in ${city}` : ''} has been updated.`,
        status:    r.status,
        icon:      info.icon,
        color:     info.color,
        noiseLevel: r.noiseLevel,
        updatedAt: r.updatedAt || r.createdAt,
        createdAt: r.createdAt,
      };
    });

    res.json({ success: true, notifications, count: notifications.length });
  } catch (err) {
    console.error('❌ User notifications error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
