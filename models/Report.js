const mongoose = require("mongoose");

// Schema for individual AI detection results
const aiDetectionSchema = new mongoose.Schema({
  class: { type: String, required: true },
  confidence: { type: Number, required: true, min: 0, max: 1 },
  rank: { type: Number, required: true }
});

// Schema for AI results per file
const aiFileResultSchema = new mongoose.Schema({
  fileIndex: { type: Number, required: true },
  fileName: { type: String },
  type: { type: String, enum: ["audio", "video"] },
  source: { type: String, enum: ["live", "downloaded"] },
  detections: [aiDetectionSchema],
  decibel: { type: Number, min: 0, max: 120 },
  is_reportable: { type: Boolean, default: false },
  severity_name: { type: String, enum: ["NONE", "MILD", "MODERATE", "SEVERE", "CRITICAL"], default: "NONE" },
  recommendation: { type: String },
  reasons: [{ type: String }],
  noise_level: {
    level: { type: String, enum: ["Low", "Medium", "High", "Critical"], default: "Medium" },
    value: { type: String, enum: ["green", "yellow", "red", "critical"], default: "yellow" },
    description: String,
    range: String
  },
  distance: {
    meters: Number,
    category: { type: String, enum: ["Very Close", "Close", "Moderate", "Far", "Very Far", "Unknown"], default: "Unknown" },
    description: String,
    icon: String,
    reference_sound: String,
    reference_db: Number
  },
  processing_time: Number,
  duration: { type: Number }
});

const noiseReportSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

  attachments: [{
    url: { type: String, required: true },
    type: { type: String, enum: ["audio", "video"], required: true },
    duration: Number,
    fileName: String,
    fileSize: Number,
    mimeType: String,
    source: { type: String, enum: ["live", "downloaded"] },
    publicId: String,
    cloudinaryUrl: String,
    aiResults: { type: mongoose.Schema.Types.Mixed },
    isReportable: { type: Boolean, default: false },
    severity: { type: String },
    decibel: { type: Number }
  }],

  mediaUrl: { type: String },
  mediaType: { type: String, enum: ["audio", "video"] },
  reason: { type: String, required: true },
  comment: { type: String, default: "" },

  location: {
    latitude: Number,
    longitude: Number,
    address: {
      street: String, city: String, region: String, country: String,
      postalCode: String, name: String, district: String,
      isoCountryCode: String, subregion: String, timezone: String
    },
    timestamp: Date,
    isManual: { type: Boolean, default: false }
  },

  geoLocation: {
    type: { type: String, enum: ["Point"], default: "Point" },
    coordinates: {
      type: [Number],
      required: false,
      validate: { validator: (v) => !v || v.length === 2, message: "Coordinates must be [longitude, latitude]" }
    }
  },

  noiseLevel: { type: String, enum: ["green", "yellow", "red", "critical"], required: true, default: "yellow" },

  aiResults: [aiFileResultSchema],
  rawAiResponse: { type: mongoose.Schema.Types.Mixed },

  aiSummary: {
    topDetection: { type: String },
    topConfidence: { type: Number, min: 0, max: 1 },
    averageDecibel: { type: Number },
    maxDecibel: { type: Number },
    minDecibel: { type: Number },
    estimatedDistance: { type: Number },
    distanceCategory: { type: String, enum: ["Very Close", "Close", "Moderate", "Far", "Very Far", "Unknown"] },
    filesAnalyzed: { type: Number, default: 0 },
    totalDetections: { type: Number, default: 0 },
    reportableCount: { type: Number, default: 0 },
    severeCount: { type: Number, default: 0 }
  },

  ai_decibel: { type: Number },
  ai_noise_level: { type: String },
  ai_noise_value: { type: String, enum: ["green", "yellow", "red", "critical"] },
  ai_noise_description: { type: String },
  ai_detection_1_class: { type: String },
  ai_detection_1_confidence: { type: Number },
  ai_detection_2_class: { type: String },
  ai_detection_2_confidence: { type: Number },
  ai_detection_3_class: { type: String },
  ai_detection_3_confidence: { type: Number },
  ai_distance_meters: { type: Number },
  ai_distance_category: { type: String },
  ai_distance_description: { type: String },
  ai_distance_icon: { type: String },
  ai_distance_reference_sound: { type: String },
  ai_distance_reference_db: { type: Number },
  ai_total_duration: { type: Number },
  ai_recording_duration: { type: Number },

  location_latitude: { type: Number },
  location_longitude: { type: Number },
  location_address_street: { type: String },
  location_address_city: { type: String },
  location_address_region: { type: String },
  location_address_country: { type: String },
  location_address_postalCode: { type: String },
  location_timestamp: { type: Date },
  location_is_manual: { type: Boolean, default: false },

  app_version: { type: String },
  platform: { type: String, enum: ["ios", "android", "web"] },
  platform_version: { type: String },

  consecutiveDays: { type: Number, default: 1 },
  status: { type: String, enum: ["pending", "monitoring", "action_required", "resolved"], default: "pending" },

  adminActions: [{
    action: { type: String, enum: ["Confirmed", "Officer Assigned", "Warning Issued", "Completed"], required: false },
    note: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now }
  }],

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

noiseReportSchema.pre("save", function (next) {
  this.updatedAt = Date.now();

  const noiseMap = { critical: "critical", Critical: "critical", red: "red", Red: "red", yellow: "yellow", Yellow: "yellow", green: "green", Green: "green" };
  if (this.noiseLevel) this.noiseLevel = noiseMap[this.noiseLevel] || this.noiseLevel;

  if (this.aiResults && this.aiResults.length > 0) {
    this.aiResults = this.aiResults.map(result => {
      if (result.noise_level) {
        const valueMap = { critical: "critical", Critical: "critical", red: "red", Red: "red", yellow: "yellow", Yellow: "yellow", green: "green", Green: "green" };
        const levelMap = { critical: "Critical", Critical: "Critical", high: "High", High: "High", medium: "Medium", Medium: "Medium", low: "Low", Low: "Low" };
        if (result.noise_level.value) result.noise_level.value = valueMap[result.noise_level.value] || result.noise_level.value;
        if (result.noise_level.level) result.noise_level.level = levelMap[result.noise_level.level] || result.noise_level.level;
      }
      return result;
    });

    const validResults = this.aiResults.filter(r => r.detections && r.detections.length > 0);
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
        if (["SEVERE", "CRITICAL"].includes(result.severity_name)) severeCount++;
        if (result.detections && result.detections.length > 0) {
          const top = result.detections[0];
          if (top.confidence > topConfidence) { topConfidence = top.confidence; topDetection = top.class; }
        }
      });

      const bestResult = validResults.find(r => r.distance && r.distance.meters);
      this.aiSummary = {
        topDetection,
        topConfidence: topConfidence > 0 ? topConfidence : null,
        averageDecibel: validResults.length > 0 ? Math.round(totalDecibel / validResults.length) : null,
        maxDecibel: maxDecibel !== 0 ? maxDecibel : null,
        minDecibel: minDecibel !== Infinity ? minDecibel : null,
        estimatedDistance: distanceCount > 0 ? Math.round(totalDistance / distanceCount) : null,
        distanceCategory: bestResult && bestResult.distance ? bestResult.distance.category : null,
        filesAnalyzed: validResults.length,
        totalDetections,
        reportableCount,
        severeCount
      };
    }
  }

  if (this.location && this.location.latitude && this.location.longitude) {
    this.geoLocation = { type: "Point", coordinates: [this.location.longitude, this.location.latitude] };
  } else if (this.location_latitude && this.location_longitude) {
    this.geoLocation = { type: "Point", coordinates: [this.location_longitude, this.location_latitude] };
  } else {
    this.geoLocation = undefined;
  }

  if (!this.reason && this.aiSummary && this.aiSummary.topDetection) this.reason = this.aiSummary.topDetection;
  else if (!this.reason && this.ai_detection_1_class) this.reason = this.ai_detection_1_class;
  if (!this.noiseLevel) this.noiseLevel = "yellow";

  next();
});

noiseReportSchema.index({ geoLocation: "2dsphere" });
noiseReportSchema.index({ status: 1 });
noiseReportSchema.index({ userId: 1 });
noiseReportSchema.index({ noiseLevel: 1 });
noiseReportSchema.index({ createdAt: -1 });
noiseReportSchema.index({ "aiSummary.topDetection": 1 });
noiseReportSchema.index({ "aiSummary.averageDecibel": 1 });
noiseReportSchema.index({ "aiSummary.estimatedDistance": 1 });
noiseReportSchema.index({ ai_detection_1_class: 1 });
noiseReportSchema.index({ ai_distance_category: 1 });
noiseReportSchema.index({ location_address_city: 1 });
noiseReportSchema.index({ userId: 1, createdAt: -1 });
noiseReportSchema.index({ status: 1, noiseLevel: 1 });

module.exports = mongoose.model("NoiseReport", noiseReportSchema);
