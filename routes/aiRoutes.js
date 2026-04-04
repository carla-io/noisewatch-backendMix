

// const express = require('express');
// const axios = require('axios');
// const FormData = require('form-data');
// const multer = require('multer'); // ADD THIS for file uploads
// const upload = multer(); // ADD THIS

// const router = express.Router();

// console.log('✅ AI Routes module loaded');

// // HEALTH CHECK
// router.get('/health', async (req, res) => {
//   try {
//     console.log('🔌 Checking Flask health...');
    
//     // Add headers to bypass ngrok warning
//     const flaskResponse = await axios.get('http://localhost:5001/health', {
//       timeout: 5000,
//       headers: {
//         'ngrok-skip-browser-warning': 'true',
//         'User-Agent': 'NodeJS-Proxy/1.0',
//       }
//     });
    
//     console.log('✅ Flask health response received');
    
//     res.json({
//       status: 'healthy',
//       main_backend: true,
//       flask_ai: flaskResponse.data,
//       timestamp: new Date().toISOString()
//     });
    
//   } catch (error) {
//     console.error('❌ Flask health check failed:', error.message);
    
//     res.json({
//       status: 'partially_healthy',
//       main_backend: true,
//       flask_ai: {
//         status: 'unavailable',
//         error: error.message,
//         suggestion: 'Make sure Flask is running on http://localhost:5001'
//       },
//       timestamp: new Date().toISOString()
//     });
//   }
// });

// // =============================================
// // UPDATED: Handle BOTH audio (JSON) AND video (multipart)
// // =============================================

// // OPTION 1: Handle JSON/audio requests
// router.post('/analyze', express.json({ limit: '100mb' }), async (req, res, next) => {
//   // Only handle if it's JSON with audio_data
//   if (req.headers['content-type']?.includes('application/json') && req.body?.audio_data) {
//     try {
//       console.log('📡 Proxying AUDIO request to Flask...');
//       console.log('📦 Request type: JSON');
//       console.log('📦 Request body keys:', Object.keys(req.body));
      
//       // Create FormData for Flask
//       const formData = new FormData();
      
//       if (req.body.audio_data) {
//         formData.append('audio_data', req.body.audio_data);
//         console.log(`📊 Audio data: ${req.body.audio_data.length} chars`);
//       }
      
//       if (req.body.mime_type) {
//         formData.append('mime_type', req.body.mime_type);
//       }
      
//       if (req.body.filename) {
//         formData.append('filename', req.body.filename);
//       }
      
//       // Forward to Flask
//       const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
//         headers: {
//           ...formData.getHeaders(),
//           'ngrok-skip-browser-warning': 'true',
//         },
//         timeout: 60000, // 60 seconds
//         maxContentLength: Infinity,
//         maxBodyLength: Infinity
//       });
      
//       console.log('✅ Flask response received');
//       return res.json(flaskResponse.data);
      
//     } catch (error) {
//       console.error('❌ Flask proxy error:', error.message);
//       return handleError(error, res);
//     }
//   }
  
//   // Not JSON audio, pass to next handler
//   next();
// });

// // OPTION 2: Handle multipart/form-data (VIDEO files)
// router.post('/analyze', upload.any(), async (req, res) => {
//   try {
//     console.log('📡 Proxying VIDEO request to Flask...');
//     console.log('📦 Request type: multipart/form-data');
    
//     // Create new FormData for Flask
//     const formData = new FormData();
    
//     // Check if there are files (video)
//     if (req.files && req.files.length > 0) {
//       console.log(`🎬 Received ${req.files.length} file(s)`);
      
//       req.files.forEach((file, index) => {
//         console.log(`📁 File ${index + 1}:`, {
//           fieldname: file.fieldname,
//           originalname: file.originalname,
//           mimetype: file.mimetype,
//           size: file.size
//         });
        
//         // Append file to FormData
//         formData.append(file.fieldname, file.buffer, {
//           filename: file.originalname || 'video.mp4',
//           contentType: file.mimetype || 'video/mp4'
//         });
//       });
      
//       // Also add metadata from fields
//       if (req.body) {
//         Object.keys(req.body).forEach(key => {
//           if (req.body[key]) {
//             formData.append(key, req.body[key]);
//             console.log(`📝 Field: ${key} = ${req.body[key]}`);
//           }
//         });
//       }
      
//       console.log(`📤 Forwarding ${req.files[0].size} bytes to Flask...`);
      
//     } else if (req.body && Object.keys(req.body).length > 0) {
//       // Handle form data without files (unlikely but just in case)
//       console.log('📦 Received form fields only');
//       Object.keys(req.body).forEach(key => {
//         if (req.body[key]) {
//           formData.append(key, req.body[key]);
//         }
//       });
//     } else {
//       console.log('❌ No files or data received');
//       return res.status(400).json({
//         success: false,
//         error: 'No files or data received'
//       });
//     }
    
//     // Forward to Flask
//     const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
//       headers: {
//         ...formData.getHeaders(),
//         'ngrok-skip-browser-warning': 'true',
//       },
//       timeout: 120000, // 2 minutes for video
//       maxContentLength: Infinity,
//       maxBodyLength: Infinity
//     });
    
//     console.log('✅ Flask response received');
//     res.json(flaskResponse.data);
    
//   } catch (error) {
//     console.error('❌ Flask proxy error:', error.message);
//     handleError(error, res);
//   }
// });

// // Error handler helper function
// function handleError(error, res) {
//   if (error.code === 'ECONNREFUSED') {
//     return res.status(503).json({
//       success: false,
//       error: 'Flask AI service is not running',
//       details: 'Start Flask with: python app.py',
//       timestamp: new Date().toISOString()
//     });
//   }
  
//   if (error.response) {
//     console.error('Flask response error:', error.response.data);
//     return res.status(error.response.status).json(error.response.data);
//   }
  
//   res.status(500).json({
//     success: false,
//     error: 'Proxy error',
//     details: error.message,
//     timestamp: new Date().toISOString()
//   });
// }

// module.exports = router;

// --------------------------------------------------latest working code ---------------------------------------------------
// const express = require('express');
// const axios = require('axios');
// const FormData = require('form-data');
// const multer = require('multer');

// const router = express.Router();

// console.log('✅ AI Routes module loaded');

// // Configure multer for memory storage (files will be in buffer)
// const upload = multer({
//   limits: {
//     fileSize: 100 * 1024 * 1024, // 100MB per file
//     files: 10 // Maximum 10 files
//   }
// });

// // HEALTH CHECK
// router.get('/health', async (req, res) => {
//   try {
//     console.log('🔌 Checking Flask health...');
    
//     const flaskResponse = await axios.get('http://localhost:5001/health', {
//       timeout: 5000,
//       headers: {
//         'ngrok-skip-browser-warning': 'true',
//         'User-Agent': 'NodeJS-Proxy/1.0',
//       }
//     });
    
//     console.log('✅ Flask health response received');
    
//     res.json({
//       status: 'healthy',
//       main_backend: true,
//       flask_ai: flaskResponse.data,
//       supportsMultipleFiles: true,
//       maxFiles: 10,
//       timestamp: new Date().toISOString()
//     });
    
//   } catch (error) {
//     console.error('❌ Flask health check failed:', error.message);
    
//     res.json({
//       status: 'partially_healthy',
//       main_backend: true,
//       flask_ai: {
//         status: 'unavailable',
//         error: error.message,
//         suggestion: 'Make sure Flask is running on http://localhost:5001'
//       },
//       timestamp: new Date().toISOString()
//     });
//   }
// });

// // =============================================
// // UPDATED: Handle MULTIPLE file uploads (both audio and video)
// // =============================================

// // Main analyze endpoint that handles multiple files
// router.post('/analyze', upload.any(), async (req, res) => {
//   try {
//     console.log('📡 Proxying request to Flask...');
//     console.log('📦 Content-Type:', req.headers['content-type']);
    
//     // Create new FormData for Flask
//     const formData = new FormData();
    
//     // Handle multiple files (from req.files)
//     if (req.files && req.files.length > 0) {
//       console.log(`🎬 Received ${req.files.length} file(s)`);
      
//       req.files.forEach((file, index) => {
//         console.log(`📁 File ${index + 1}:`, {
//           fieldname: file.fieldname,
//           originalname: file.originalname,
//           mimetype: file.mimetype,
//           size: file.size
//         });
        
//         // IMPORTANT: Use the SAME field name 'audio' for all files
//         // Flask backend should use request.files.getlist('audio') to get all files
//         formData.append('audio', file.buffer, {
//           filename: file.originalname || `file_${index}.${file.mimetype.split('/')[1] || 'bin'}`,
//           contentType: file.mimetype
//         });
//       });
//     } 
//     // Handle case where file is in req.file (single file upload)
//     else if (req.file) {
//       console.log('🎬 Received single file');
//       formData.append('audio', req.file.buffer, {
//         filename: req.file.originalname || 'recording',
//         contentType: req.file.mimetype
//       });
//     }
    
//     // Handle form fields
//     if (req.body) {
//       Object.keys(req.body).forEach(key => {
//         const value = req.body[key];
//         if (value !== undefined && value !== null) {
//           // If it's an array field (like multiple metadata entries)
//           if (Array.isArray(value)) {
//             value.forEach((item, index) => {
//               formData.append(`${key}[${index}]`, item);
//             });
//           } else {
//             formData.append(key, value);
//           }
//           console.log(`📝 Field: ${key} = ${value}`);
//         }
//       });
//     }
    
//     // Check if we have any data to send
//     if (req.files?.length === 0 && !req.file && Object.keys(req.body).length === 0) {
//       console.log('❌ No files or data received');
//       return res.status(400).json({
//         success: false,
//         error: 'No files or data received'
//       });
//     }
    
//     console.log(`📤 Forwarding ${req.files?.length || 0} file(s) to Flask...`);
    
//     // Forward to Flask with extended timeout for multiple files
//     const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
//       headers: {
//         ...formData.getHeaders(),
//         'ngrok-skip-browser-warning': 'true',
//       },
//       timeout: 180000, // 3 minutes for multiple files
//       maxContentLength: Infinity,
//       maxBodyLength: Infinity
//     });
    
//     console.log('✅ Flask response received');
    
//     // Enhance response with file count info
//     const response = flaskResponse.data;
//     response.files_processed = req.files?.length || (req.file ? 1 : 0);
    
//     res.json(response);
    
//   } catch (error) {
//     console.error('❌ Flask proxy error:', error.message);
//     handleError(error, res);
//   }
// });

// // Batch analysis endpoint - analyze multiple files and return combined results
// router.post('/analyze-batch', upload.any(), async (req, res) => {
//   try {
//     console.log('📡 Processing BATCH analysis...');
    
//     if (!req.files || req.files.length === 0) {
//       return res.status(400).json({
//         success: false,
//         error: 'No files uploaded'
//       });
//     }
    
//     console.log(`🔄 Analyzing ${req.files.length} files in batch`);
    
//     // Process files sequentially (or you could do parallel with Promise.all)
//     const results = [];
    
//     for (let i = 0; i < req.files.length; i++) {
//       const file = req.files[i];
//       console.log(`📁 Processing file ${i + 1}/${req.files.length}: ${file.originalname}`);
      
//       const formData = new FormData();
//       formData.append('audio', file.buffer, {
//         filename: file.originalname,
//         contentType: file.mimetype
//       });
      
//       // Add any common metadata
//       if (req.body) {
//         Object.keys(req.body).forEach(key => {
//           formData.append(key, req.body[key]);
//         });
//       }
      
//       try {
//         const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
//           headers: {
//             ...formData.getHeaders(),
//             'ngrok-skip-browser-warning': 'true',
//           },
//           timeout: 120000
//         });
        
//         results.push({
//           filename: file.originalname,
//           success: true,
//           result: flaskResponse.data
//         });
//       } catch (error) {
//         results.push({
//           filename: file.originalname,
//           success: false,
//           error: error.message
//         });
//       }
//     }
    
//     // Calculate summary
//     const successful = results.filter(r => r.success).length;
//     const failed = results.filter(r => !r.success).length;
    
//     res.json({
//       success: true,
//       batch: true,
//       total_files: req.files.length,
//       successful,
//       failed,
//       results,
//       timestamp: new Date().toISOString()
//     });
    
//   } catch (error) {
//     console.error('❌ Batch analysis error:', error);
//     handleError(error, res);
//   }
// });

// // Error handler helper function
// function handleError(error, res) {
//   if (error.code === 'ECONNREFUSED') {
//     return res.status(503).json({
//       success: false,
//       error: 'Flask AI service is not running',
//       details: 'Start Flask with: python app.py',
//       timestamp: new Date().toISOString()
//     });
//   }
  
//   if (error.response) {
//     console.error('Flask response error:', error.response.data);
//     return res.status(error.response.status).json({
//       success: false,
//       ...error.response.data,
//       proxy_error: error.message
//     });
//   }
  
//   if (error.code === 'ECONNABORTED') {
//     return res.status(504).json({
//       success: false,
//       error: 'Request timeout',
//       details: 'The AI service took too long to respond',
//       timestamp: new Date().toISOString()
//     });
//   }
  
//   res.status(500).json({
//     success: false,
//     error: 'Proxy error',
//     details: error.message,
//     timestamp: new Date().toISOString()
//   });
// }

// module.exports = router;

const express = require('express');
const axios = require('axios');
const FormData = require('form-data');
const multer = require('multer');

const router = express.Router();

console.log('✅ AI Routes module loaded');

// Configure multer for memory storage (files will be in buffer)
const upload = multer({
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB per file (matches Flask)
    files: 10 // Maximum 10 files
  }
});

// HEALTH CHECK
router.get('/health', async (req, res) => {
  try {
    console.log('🔌 Checking Flask health...');
    
    const flaskResponse = await axios.get('http://localhost:5001/health', {
      timeout: 5000,
      headers: {
        'ngrok-skip-browser-warning': 'true',
        'User-Agent': 'NodeJS-Proxy/1.0',
      }
    });
    
    console.log('✅ Flask health response received');
    
    res.json({
      status: 'healthy',
      main_backend: true,
      flask_ai: flaskResponse.data,
      supportsMultipleFiles: true,
      maxFiles: 10,
      maxFileSize: '500MB',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ Flask health check failed:', error.message);
    
    res.json({
      status: 'partially_healthy',
      main_backend: true,
      flask_ai: {
        status: 'unavailable',
        error: error.message,
        suggestion: 'Make sure Flask is running on http://localhost:5001'
      },
      timestamp: new Date().toISOString()
    });
  }
});

// =============================================
// MAIN ANALYZE ENDPOINT
// =============================================
router.post('/analyze', upload.any(), async (req, res) => {
  try {
    console.log('📡 Proxying request to Flask...');
    console.log('📦 Content-Type:', req.headers['content-type']);
    
    // Create new FormData for Flask
    const formData = new FormData();
    
    // Handle multiple files (from req.files)
    if (req.files && req.files.length > 0) {
      console.log(`🎬 Received ${req.files.length} file(s)`);
      
      req.files.forEach((file, index) => {
        console.log(`📁 File ${index + 1}:`, {
          fieldname: file.fieldname,
          originalname: file.originalname,
          mimetype: file.mimetype,
          size: file.size
        });
        
        formData.append('audio', file.buffer, {
          filename: file.originalname || `file_${index}.${file.mimetype.split('/')[1] || 'bin'}`,
          contentType: file.mimetype
        });
      });
    } 
    // Handle case where file is in req.file (single file upload)
    else if (req.file) {
      console.log('🎬 Received single file');
      formData.append('audio', req.file.buffer, {
        filename: req.file.originalname || 'recording',
        contentType: req.file.mimetype
      });
    }
    
    // Handle form fields
    if (req.body) {
      Object.keys(req.body).forEach(key => {
        const value = req.body[key];
        if (value !== undefined && value !== null) {
          if (Array.isArray(value)) {
            value.forEach((item, index) => {
              formData.append(`${key}[${index}]`, item);
            });
          } else {
            formData.append(key, value);
          }
          console.log(`📝 Field: ${key} = ${value}`);
        }
      });
    }
    
    // Check if we have any data to send
    if ((!req.files || req.files.length === 0) && !req.file && Object.keys(req.body).length === 0) {
      console.log('❌ No files or data received');
      return res.status(400).json({
        success: false,
        error: 'No files or data received'
      });
    }
    
    console.log(`📤 Forwarding ${req.files?.length || 0} file(s) to Flask...`);
    
    // Forward to Flask with extended timeout
    const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
      headers: {
        ...formData.getHeaders(),
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 180000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });
    
    console.log('✅ Flask response received');
    
    // Get the original response from Flask
    const response = flaskResponse.data;
    
    // Add file count info
    response.files_processed = req.files?.length || (req.file ? 1 : 0);
    
    // Add frontend-friendly disturbance summary if disturbance_assessment exists
    if (response.disturbance_assessment) {
      const da = response.disturbance_assessment;
      response.disturbance_summary = {
        is_reportable: da.is_reportable,
        severity: da.severity_name,
        severity_score: da.severity,
        category: da.category_name,
        recommendation: da.recommendation,
        reasons: da.reasons,
        normalized_spl: da.normalized_spl_db,
        disturbance_score: da.disturbance_score,
        sound_type: da.sound_type,
        confidence: da.confidence
      };
    }
    
    // Add reportable flag at top level for easy access
    if (response.disturbance_assessment) {
      response.is_reportable = response.disturbance_assessment.is_reportable;
    }
    
    // For multiple files response
    if (response.results && Array.isArray(response.results)) {
      response.disturbance_summary = {
        total_reportable: response.reportable_count || 0,
        total_files: response.results.length,
        files_with_disturbance: response.results
          .filter(r => r.disturbance_assessment?.is_reportable)
          .map(r => ({
            file_index: r.file_index,
            sound_type: r.urban_classification?.primary_sound,
            severity: r.disturbance_assessment?.severity_name,
            recommendation: r.disturbance_assessment?.recommendation,
            reasons: r.disturbance_assessment?.reasons
          }))
      };
    }
    
    res.json(response);
    
  } catch (error) {
    console.error('❌ Flask proxy error:', error.message);
    handleError(error, res);
  }
});

// =============================================
// SPECIALIZED DISTURBANCE DETECTION ENDPOINT
// =============================================
router.post('/analyze/disturbance', upload.any(), async (req, res) => {
  try {
    console.log('🚨 Processing DISTURBANCE detection...');
    
    // Create new FormData for Flask
    const formData = new FormData();
    
    // Handle multiple files
    if (req.files && req.files.length > 0) {
      console.log(`🎬 Received ${req.files.length} file(s) for disturbance analysis`);
      
      req.files.forEach((file, index) => {
        console.log(`📁 File ${index + 1}: ${file.originalname}`);
        formData.append('audio', file.buffer, {
          filename: file.originalname,
          contentType: file.mimetype
        });
      });
    } 
    else if (req.file) {
      console.log('🎬 Received single file for disturbance analysis');
      formData.append('audio', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype
      });
    }
    
    // Handle form fields (like current hour for quiet hours detection)
    if (req.body) {
      Object.keys(req.body).forEach(key => {
        const value = req.body[key];
        if (value !== undefined && value !== null) {
          formData.append(key, value);
          console.log(`📝 Field: ${key} = ${value}`);
        }
      });
    }
    
    // Check if we have any files
    if ((!req.files || req.files.length === 0) && !req.file) {
      return res.status(400).json({
        success: false,
        error: 'No audio files received for disturbance detection'
      });
    }
    
    console.log(`📤 Forwarding to Flask disturbance endpoint...`);
    
    // Forward to Flask's specialized disturbance endpoint
    const flaskResponse = await axios.post('http://localhost:5001/analyze/disturbance', formData, {
      headers: {
        ...formData.getHeaders(),
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 180000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });
    
    console.log('✅ Disturbance detection complete');
    
    // Get the original response from Flask
    const response = flaskResponse.data;
    
    // Enhance with frontend-friendly format
    if (response.success) {
      // Add summary for frontend display
      response.frontend_summary = {
        has_reportable_noise: response.reportable_events > 0,
        severity_level: response.max_severity,
        needs_action: response.max_severity === 'SEVERE' || response.max_severity === 'SIGNIFICANT',
        recommendation: response.summary_recommendation,
        reportable_count: response.reportable_events,
        total_files: response.files_processed
      };
      
      // Format reportable details for easier frontend consumption
      if (response.reportable_details && response.reportable_details.length > 0) {
        response.reportable_details = response.reportable_details.map(event => ({
          filename: event.filename,
          sound_type: event.sound_type,
          severity: event.severity,
          decibel: event.decibel,
          normalized_spl: event.normalized_spl,
          distance: event.distance,
          duration: event.duration,
          reasons: event.reasons,
          action: event.recommendation
        }));
      }
    }
    
    res.json(response);
    
  } catch (error) {
    console.error('❌ Disturbance detection error:', error.message);
    handleError(error, res);
  }
});

// =============================================
// BATCH ANALYSIS ENDPOINT
// =============================================
router.post('/analyze-batch', upload.any(), async (req, res) => {
  try {
    console.log('📡 Processing BATCH analysis with disturbance detection...');
    
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'No files uploaded'
      });
    }
    
    console.log(`🔄 Analyzing ${req.files.length} files in batch`);
    
    // Process files sequentially
    const results = [];
    let totalReportable = 0;
    let highestSeverity = 'NONE';
    const severityOrder = { 'NONE': 0, 'MINOR': 1, 'MODERATE': 2, 'SIGNIFICANT': 3, 'SEVERE': 4 };
    
    for (let i = 0; i < req.files.length; i++) {
      const file = req.files[i];
      console.log(`📁 Processing file ${i + 1}/${req.files.length}: ${file.originalname}`);
      
      const formData = new FormData();
      formData.append('audio', file.buffer, {
        filename: file.originalname,
        contentType: file.mimetype
      });
      
      // Add any common metadata
      if (req.body) {
        Object.keys(req.body).forEach(key => {
          formData.append(key, req.body[key]);
        });
      }
      
      try {
        const flaskResponse = await axios.post('http://localhost:5001/analyze', formData, {
          headers: {
            ...formData.getHeaders(),
            'ngrok-skip-browser-warning': 'true',
          },
          timeout: 120000
        });
        
        const disturbance = flaskResponse.data.disturbance_assessment || {};
        const isReportable = disturbance.is_reportable || false;
        const severity = disturbance.severity_name || 'NONE';
        
        if (isReportable) totalReportable++;
        if (severityOrder[severity] > severityOrder[highestSeverity]) {
          highestSeverity = severity;
        }
        
        results.push({
          filename: file.originalname,
          success: true,
          result: {
            sound_type: flaskResponse.data.urban_classification?.primary_sound,
            confidence: flaskResponse.data.urban_classification?.confidence,
            decibel: flaskResponse.data.decibel,
            noise_level: flaskResponse.data.noise_level,
            duration: flaskResponse.data.duration_seconds,
            distance: flaskResponse.data.distance,
            disturbance: {
              is_reportable: isReportable,
              severity: severity,
              reasons: disturbance.reasons || [],
              recommendation: disturbance.recommendation,
              normalized_spl: disturbance.normalized_spl_db,
              disturbance_score: disturbance.disturbance_score
            }
          }
        });
        
      } catch (error) {
        results.push({
          filename: file.originalname,
          success: false,
          error: error.message
        });
      }
    }
    
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    
    res.json({
      success: true,
      batch: true,
      total_files: req.files.length,
      successful,
      failed,
      disturbance_summary: {
        total_reportable: totalReportable,
        highest_severity: highestSeverity,
        needs_action: highestSeverity === 'SEVERE' || highestSeverity === 'SIGNIFICANT'
      },
      results,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ Batch analysis error:', error);
    handleError(error, res);
  }
});

// =============================================
// TRAINING ENDPOINT
// =============================================
router.post('/train/yamnet-trans', async (req, res) => {
  try {
    console.log('🎓 Training request received');
    
    const flaskResponse = await axios.post('http://localhost:5001/train/yamnet-trans', req.body, {
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 300000
    });
    
    res.json(flaskResponse.data);
    
  } catch (error) {
    console.error('❌ Training error:', error.message);
    handleError(error, res);
  }
});

// =============================================
// DISTURBANCE HISTORY ENDPOINT
// =============================================
router.get('/disturbance/history', async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'Disturbance history endpoint - implement with database storage',
      history: [],
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ History error:', error);
    handleError(error, res);
  }
});

// =============================================
// ERROR HANDLER HELPER
// =============================================
function handleError(error, res) {
  if (error.code === 'ECONNREFUSED') {
    return res.status(503).json({
      success: false,
      error: 'Flask AI service is not running',
      details: 'Start Flask with: python test_yamnet.py',
      recommendation: 'Make sure Flask server is running on http://localhost:5001',
      timestamp: new Date().toISOString()
    });
  }
  
  if (error.response) {
    console.error('Flask response error:', error.response.data);
    return res.status(error.response.status).json({
      success: false,
      ...error.response.data,
      proxy_error: error.message,
      timestamp: new Date().toISOString()
    });
  }
  
  if (error.code === 'ECONNABORTED') {
    return res.status(504).json({
      success: false,
      error: 'Request timeout',
      details: 'The AI service took too long to respond',
      recommendation: 'Try with a smaller file or check Flask server performance',
      timestamp: new Date().toISOString()
    });
  }
  
  res.status(500).json({
    success: false,
    error: 'Proxy error',
    details: error.message,
    timestamp: new Date().toISOString()
  });
}

module.exports = router;