const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const NoiseReport = require('../models/Report');

// ── Auth middleware ────────────────────────────────────────────────────────────
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ── WHO/NIOSH safe exposure limits (hours at given dB) ────────────────────────
// Based on NIOSH 3dB exchange rate standard
const WHO_LIMITS = [
  { minDb: 115, maxDb: 999, maxHours: 0.25  },  // 15 min
  { minDb: 112, maxDb: 115, maxHours: 0.5   },  // 30 min
  { minDb: 109, maxDb: 112, maxHours: 1     },
  { minDb: 106, maxDb: 109, maxHours: 1     },
  { minDb: 103, maxDb: 106, maxHours: 1     },
  { minDb: 100, maxDb: 103, maxHours: 2     },
  { minDb: 97,  maxDb: 100, maxHours: 3     },
  { minDb: 94,  maxDb: 97,  maxHours: 4     },
  { minDb: 91,  maxDb: 94,  maxHours: 4     },
  { minDb: 88,  maxDb: 91,  maxHours: 4     },
  { minDb: 85,  maxDb: 88,  maxHours: 8     },
  { minDb: 0,   maxDb: 85,  maxHours: 999   },  // safe
];

function getMaxSafeHours(db) {
  const limit = WHO_LIMITS.find(l => db >= l.minDb && db < l.maxDb);
  return limit ? limit.maxHours : 999;
}

// Exposure dose contribution: dose% = (actual_hours / max_safe_hours) * 100
function calcExposureDose(db, durationSeconds) {
  if (!db || !durationSeconds || db < 70) return 0;
  const hours = durationSeconds / 3600;
  const maxHours = getMaxSafeHours(db);
  return (hours / maxHours) * 100;
}

function getRiskLevel(totalDose) {
  if (totalDose >= 100) return { level: 'Dangerous',  color: '#9C27B0', bg: '#F3E5F5', icon: 'skull-outline'         };
  if (totalDose >= 75)  return { level: 'High Risk',  color: '#F44336', bg: '#FFEBEE', icon: 'warning-outline'        };
  if (totalDose >= 50)  return { level: 'Moderate',   color: '#FF9800', bg: '#FFF3E0', icon: 'alert-circle-outline'   };
  if (totalDose >= 25)  return { level: 'Low Risk',   color: '#FFC107', bg: '#FFFDE7', icon: 'information-circle-outline' };
  return                       { level: 'Safe',       color: '#4CAF50', bg: '#E8F5E9', icon: 'checkmark-circle-outline' };
}

function getHealthTip(totalDose, topDb) {
  if (totalDose >= 100) return "⚠️ You've exceeded safe noise exposure limits this week. Consider seeing a doctor and avoid loud environments for the next few days.";
  if (totalDose >= 75)  return "🔴 High noise exposure detected. Use ear protection and limit time in noisy areas. Prolonged exposure can cause permanent hearing damage.";
  if (totalDose >= 50)  return "🟠 Moderate exposure this week. Take breaks from noisy environments and consider using earplugs in loud areas.";
  if (totalDose >= 25)  return "🟡 Low but notable exposure. You're within safe limits — keep monitoring and avoid prolonged exposure above 85dB.";
  return "🟢 Great! Your noise exposure this week is within safe WHO limits. Keep it up!";
}

// ── GET /health-exposure/weekly ───────────────────────────────────────────────
router.get('/weekly', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;

    // Last 7 days
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);

    const reports = await NoiseReport.find({
      userId,
      createdAt: { $gte: weekAgo },
    }).sort({ createdAt: -1 }).lean();

    // Build daily breakdown (last 7 days)
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push({
        date:      d.toISOString().split('T')[0],
        label:     d.toLocaleDateString('en-US', { weekday: 'short' }),
        dose:      0,
        maxDb:     0,
        reports:   0,
      });
    }

    let totalDose    = 0;
    let totalReports = reports.length;
    let maxDbOverall = 0;
    let totalDbSum   = 0;
    let dbCount      = 0;

    reports.forEach(r => {
      const db       = r.aiSummary?.averageDecibel || r.ai_decibel || 0;
      // Use ai_total_duration or ai_recording_duration (seconds), fallback to 60s per report
      const duration = r.ai_total_duration || r.ai_recording_duration || 60;
      const dose     = calcExposureDose(db, duration);
      const dateKey  = new Date(r.createdAt).toISOString().split('T')[0];

      const day = days.find(d => d.date === dateKey);
      if (day) {
        day.dose    += dose;
        day.reports += 1;
        if (db > day.maxDb) day.maxDb = db;
      }

      totalDose += dose;
      if (db > 0) { totalDbSum += db; dbCount++; }
      if (db > maxDbOverall) maxDbOverall = db;
    });

    // Cap dose display at 150% for chart purposes
    days.forEach(d => { d.dose = Math.min(Math.round(d.dose), 150); });

    const avgDb    = dbCount > 0 ? Math.round(totalDbSum / dbCount) : 0;
    const risk     = getRiskLevel(totalDose);
    const tip      = getHealthTip(totalDose, maxDbOverall);

    // Noise level breakdown
    const breakdown = { green: 0, yellow: 0, red: 0, critical: 0 };
    reports.forEach(r => { if (r.noiseLevel) breakdown[r.noiseLevel] = (breakdown[r.noiseLevel] || 0) + 1; });

    res.json({
      success: true,
      summary: {
        totalDose:    Math.round(totalDose),
        totalReports,
        avgDb,
        maxDb:        maxDbOverall,
        riskLevel:    risk.level,
        riskColor:    risk.color,
        riskBg:       risk.bg,
        riskIcon:     risk.icon,
        healthTip:    tip,
        safeLimit:    100, // 100% dose = at limit
      },
      dailyBreakdown: days,
      noiseBreakdown: breakdown,
      whoReference: {
        label:   'WHO Safe Limit',
        maxDb:   85,
        maxHours: 8,
        note:    'Based on WHO & NIOSH noise exposure standards',
      },
    });
  } catch (err) {
    console.error('❌ Health exposure error:', err);
    res.status(500).json({ error: 'Server error', details: err.message });
  }
});

module.exports = router;
