const express = require("express");
const multer = require("multer");
const { v2: cloudinary } = require("cloudinary");
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const NoiseReport = require("../models/Report");

const router = express.Router();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => ({
    folder: "noise_reports",
    resource_type: "auto",
    public_id: `${Date.now()}-${file.originalname}`,
  }),
});

const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

// POST: CREATE NEW NOISE REPORT (multi-file + AI data)
router.post("/new-report", upload.array("media", 10), async (req, res) => {
  try {
    const { userId, reason, comment, noiseLevel, ai_analysis } = req.body;

    if (!userId) return res.status(400).json({ message: "User ID is required." });
    if (!req.files || req.files.length === 0) return res.status(400).json({ message: "At least one media file is required." });
    if (!["green", "yellow", "red", "critical"].includes(noiseLevel)) {
      return res.status(400).json({ message: "Invalid noise level." });
    }

    let parsedLocation = null;
    if (req.body.location) {
      try {
        parsedLocation = JSON.parse(req.body.location);
        // If address is a string, convert it to object format
        if (parsedLocation && typeof parsedLocation.address === 'string') {
          const parts = parsedLocation.address.split(',').map(s => s.trim());
          parsedLocation.address = {
            street: parts[0] || parsedLocation.address,
            city: parts[1] || '',
            region: parts[2] || '',
            country: parts[3] || '',
          };
        }
      }
      catch (e) { return res.status(400).json({ message: "Invalid location format." }); }
    }

    // Fallback: build location from flat fields if JSON parse failed
    if (!parsedLocation && req.body.location_latitude && req.body.location_longitude) {
      parsedLocation = {
        latitude: parseFloat(req.body.location_latitude),
        longitude: parseFloat(req.body.location_longitude),
        address: {
          street: req.body.location_address_street || '',
          city: req.body.location_address_city || '',
          region: req.body.location_address_region || '',
          country: req.body.location_address_country || '',
        },
        isManual: req.body.location_is_manual === 'true',
      };
    }

    const attachments = req.files.map(file => ({
      url: file.path,
      type: file.mimetype.startsWith("video/") ? "video" : "audio",
      fileName: file.originalname,
      fileSize: file.size,
      mimeType: file.mimetype,
    }));

    let parsedAiResults = null;
    let aiSummary = null;

    // Collect per-file AI results from media_0_ai_analysis, media_1_ai_analysis, etc.
    const aiResultsArray = [];
    for (let i = 0; i < attachments.length; i++) {
      const perFileAi = req.body[`media_${i}_ai_analysis`];
      if (perFileAi) {
        try {
          const parsed = JSON.parse(perFileAi);
          aiResultsArray.push({
            ...parsed,
            fileIndex: i,
            fileName: req.body[`media_${i}_fileName`] || attachments[i]?.fileName || `file_${i}`,
            fileType: req.body[`media_${i}_type`] || attachments[i]?.type || 'audio',
          });
        } catch (e) {
          console.error(`❌ Error parsing media_${i}_ai_analysis:`, e);
        }
      }
    }

    // Also check top-level ai_analysis field (legacy)
    if (aiResultsArray.length === 0 && ai_analysis) {
      try {
        const raw = JSON.parse(ai_analysis);
        if (Array.isArray(raw)) raw.forEach((r, i) => aiResultsArray.push({ ...r, fileIndex: i }));
        else aiResultsArray.push({ ...raw, fileIndex: 0 });
      } catch (e) {
        console.error('❌ Error parsing ai_analysis:', e);
      }
    }

    if (aiResultsArray.length > 0) {
      parsedAiResults = aiResultsArray.map((result, index) => ({
        fileIndex: result.fileIndex !== undefined ? result.fileIndex : index,
        fileName: result.fileName || `recording_${index}`,
        fileType: result.fileType || (attachments[index] ? attachments[index].type : 'audio'),
        detections: result.detections || [],
        decibel: result.decibel || 0,
        is_reportable: result.is_reportable || false,
        severity_name: (() => {
          const s = result.severity_name || 'NONE';
          const map = { HIGH: 'SEVERE', CRITICAL: 'CRITICAL', SEVERE: 'SEVERE', MODERATE: 'MODERATE', MILD: 'MILD', NONE: 'NONE' };
          return map[s.toUpperCase()] || 'NONE';
        })(),
        recommendation: result.recommendation || '',
        reasons: result.reasons || [],
        noise_level: result.noise_level || { level: 'Medium', value: 'yellow', description: '', range: '' },
        distance: result.distance || null,
        processing_time: result.processing_time || 0,
        duration: result.duration || null,
      }));

      const validResults = parsedAiResults.filter(r => r.detections && r.detections.length > 0);
      if (validResults.length > 0) {
        let topConfidence = 0, topDetection = null;
        let totalDecibel = 0, maxDecibel = 0, minDecibel = Infinity;
        let totalDistance = 0, distanceCount = 0, totalDetections = 0;
        let reportableCount = 0, severeCount = 0;

        validResults.forEach(result => {
          if (result.decibel) { totalDecibel += result.decibel; maxDecibel = Math.max(maxDecibel, result.decibel); minDecibel = Math.min(minDecibel, result.decibel); }
          if (result.distance && result.distance.meters) { totalDistance += result.distance.meters; distanceCount++; }
          if (result.detections) totalDetections += result.detections.length;
          if (result.is_reportable) reportableCount++;
          if (['SEVERE', 'CRITICAL'].includes(result.severity_name)) severeCount++;
          if (result.detections.length > 0) {
            const top = result.detections[0];
            if (top.confidence > topConfidence) { topConfidence = top.confidence; topDetection = top.class; }
          }
        });

        const bestResult = validResults.find(r => r.distance && r.distance.meters);
        aiSummary = {
          topDetection,
          topConfidence: topConfidence > 0 ? topConfidence : null,
          averageDecibel: Math.round(totalDecibel / validResults.length),
          maxDecibel: maxDecibel || null,
          minDecibel: minDecibel !== Infinity ? minDecibel : null,
          estimatedDistance: distanceCount > 0 ? Math.round(totalDistance / distanceCount) : null,
          distanceCategory: bestResult && bestResult.distance ? bestResult.distance.category : null,
          filesAnalyzed: validResults.length,
          totalDetections,
          reportableCount,
          severeCount,
        };
      }
    }

    const newReport = new NoiseReport({
      userId,
      attachments,
      mediaUrl: attachments[0] ? attachments[0].url : undefined,
      mediaType: attachments[0] ? attachments[0].type : undefined,
      reason: reason || (aiSummary && aiSummary.topDetection) || "Unknown",
      comment: comment || "",
      location: parsedLocation,
      geoLocation: (parsedLocation && parsedLocation.latitude && parsedLocation.longitude)
        ? { type: "Point", coordinates: [parsedLocation.longitude, parsedLocation.latitude] }
        : undefined,
      noiseLevel,
      aiResults: parsedAiResults,
      aiSummary,
      status: "pending",
      adminActions: [],
    });

    await newReport.save();

    res.status(201).json({
      message: "Noise report submitted successfully.",
      report: { ...newReport.toObject(), aiSummary: aiSummary || { filesAnalyzed: attachments.length } }
    });

  } catch (error) {
    console.error("❌ Error saving report:", error);
    res.status(500).json({ message: "Error saving report", error: error.message });
  }
});

// GET: ALL REPORTS (enriched)
router.get("/get-report", async (req, res) => {
  try {
    const reports = await NoiseReport.find()
      .sort({ createdAt: -1 })
      .populate("userId", "username email profileImage")
      .lean();

    const enriched = reports.map(report => ({
      ...report,
      hasAiResults: !!(report.aiResults && report.aiResults.length > 0),
      fileCount: report.attachments ? report.attachments.length : 1,
      topDetection: (report.aiSummary && report.aiSummary.topDetection) || report.reason,
      averageDecibel: (report.aiSummary && report.aiSummary.averageDecibel) || report.ai_decibel || null,
      estimatedDistance: (report.aiSummary && report.aiSummary.estimatedDistance) || report.ai_distance_meters || null,
      distanceCategory: (report.aiSummary && report.aiSummary.distanceCategory) || report.ai_distance_category || null,
      isReportable: ((report.aiSummary && report.aiSummary.reportableCount) || 0) > 0,
      city: (report.location && report.location.address && report.location.address.city) || report.location_address_city || null,
    }));

    res.json(enriched);
  } catch (error) {
    console.error("❌ Error fetching reports:", error);
    res.status(500).json({ message: "Error fetching reports" });
  }
});

// GET: SINGLE REPORT BY ID
router.get("/get-report/:reportId", async (req, res) => {
  try {
    const report = await NoiseReport.findById(req.params.reportId)
      .populate("userId", "username email profileImage")
      .lean();
    if (!report) return res.status(404).json({ message: "Report not found" });
    res.json(report);
  } catch (error) {
    console.error("❌ Error fetching report:", error);
    res.status(500).json({ message: "Error fetching report" });
  }
});

// GET: MAP DATA
router.get("/map-data", async (req, res) => {
  try {
    const result = await NoiseReport.aggregate([
      { $match: { "geoLocation.coordinates": { $exists: true } } },
      {
        $group: {
          _id: { lng: { $arrayElemAt: ["$geoLocation.coordinates", 0] }, lat: { $arrayElemAt: ["$geoLocation.coordinates", 1] } },
          count: { $sum: 1 },
          redCount: { $sum: { $cond: [{ $eq: ["$noiseLevel", "red"] }, 1, 0] } },
          yellowCount: { $sum: { $cond: [{ $eq: ["$noiseLevel", "yellow"] }, 1, 0] } },
          greenCount: { $sum: { $cond: [{ $eq: ["$noiseLevel", "green"] }, 1, 0] } },
          criticalCount: { $sum: { $cond: [{ $eq: ["$noiseLevel", "critical"] }, 1, 0] } },
        },
      },
      {
        $project: {
          _id: 0,
          coordinates: ["$_id.lng", "$_id.lat"],
          count: 1,
          noiseLevels: { red: "$redCount", yellow: "$yellowCount", green: "$greenCount", critical: "$criticalCount" }
        },
      },
    ]);
    res.json(result);
  } catch (err) {
    console.error("❌ Map data error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET: USER REPORTS
router.get("/get-user-report/:userId", async (req, res) => {
  try {
    const reports = await NoiseReport.find({ userId: req.params.userId }).sort({ createdAt: -1 }).lean();
    const enriched = reports.map(report => ({
      ...report,
      fileCount: report.attachments ? report.attachments.length : 1,
      topAiDetection: report.aiSummary && report.aiSummary.topDetection,
      averageDecibel: report.aiSummary && report.aiSummary.averageDecibel,
      estimatedDistance: report.aiSummary && report.aiSummary.estimatedDistance,
      distanceCategory: report.aiSummary && report.aiSummary.distanceCategory,
    }));
    res.json({ message: "User reports fetched.", count: reports.length, reports: enriched });
  } catch (err) {
    console.error("❌ Error fetching user reports:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// PUT: UPDATE REPORT STATUS
router.put("/update-status/:reportId", async (req, res) => {
  try {
    const { reportId } = req.params;
    const { status, note, action } = req.body;

    if (!["monitoring", "action_required", "resolved"].includes(status)) {
      return res.status(400).json({ message: "Invalid status value." });
    }

    const updateData = { status, updatedAt: Date.now() };
    const adminEntry = {};
    if (action) adminEntry.action = action;
    if (note) adminEntry.note = note;

    const updatedReport = await NoiseReport.findByIdAndUpdate(
      reportId,
      { ...updateData, ...(Object.keys(adminEntry).length > 0 ? { $push: { adminActions: { ...adminEntry, timestamp: new Date() } } } : {}) },
      { new: true }
    ).populate("userId", "username email");

    if (!updatedReport) return res.status(404).json({ message: "Report not found." });
    res.status(200).json({ message: "Status updated successfully", report: updatedReport });
  } catch (error) {
    console.error("❌ Error updating status:", error);
    res.status(500).json({ message: "Error updating status", error: error.message });
  }
});

// GET: TOTAL REPORTS COUNT
router.get("/total-reports", async (req, res) => {
  try {
    const total = await NoiseReport.countDocuments();
    res.json({ totalReports: total });
  } catch (error) {
    console.error("❌ Error counting reports:", error);
    res.status(500).json({ message: "Error counting reports" });
  }
});

// GET: AI STATISTICS
router.get("/ai-statistics", async (req, res) => {
  try {
    const stats = await NoiseReport.aggregate([
      { $match: { "aiSummary.filesAnalyzed": { $gt: 0 } } },
      {
        $group: {
          _id: null,
          totalReportsWithAi: { $sum: 1 },
          averageDecibel: { $avg: "$aiSummary.averageDecibel" },
          maxDecibel: { $max: "$aiSummary.maxDecibel" },
          averageDistance: { $avg: "$aiSummary.estimatedDistance" },
          totalReportable: { $sum: "$aiSummary.reportableCount" },
          totalSevere: { $sum: "$aiSummary.severeCount" },
        }
      },
      {
        $project: {
          _id: 0,
          totalReportsWithAi: 1,
          averageDecibel: { $round: ["$averageDecibel", 1] },
          maxDecibel: 1,
          averageDistance: { $round: ["$averageDistance", 1] },
          totalReportable: 1,
          totalSevere: 1,
        }
      }
    ]);
    res.json(stats[0] || { totalReportsWithAi: 0, message: "No AI-analyzed reports yet" });
  } catch (error) {
    console.error("❌ Error fetching AI stats:", error);
    res.status(500).json({ message: "Error fetching AI statistics" });
  }
});

module.exports = router;
