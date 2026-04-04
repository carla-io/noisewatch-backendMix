// server-fixed.js
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const fs = require('fs');

dotenv.config();

const app = express();

// Connect to MongoDB
mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/noise-report', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
});

const db = mongoose.connection;
db.on('error', (error) => console.error('❌ MongoDB error:', error.message));
db.once('open', () => console.log('✅ Database Connected'));

// Middleware
app.use(cors());
app.use(express.json());

// Logging middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
    next();
});

// ============ CREATE SIMPLE AI ROUTES ============
console.log('\n🔧 Setting up AI routes...');

const aiRouter = express.Router();

// Health endpoint - SAME AS DEBUG SERVER
aiRouter.get('/health', (req, res) => {
    console.log('🏥 AI Health check requested');
    res.json({
        success: true,
        message: 'AI Service is running',
        status: 'healthy',
        service: 'Express AI Proxy',
        timestamp: new Date().toISOString(),
        endpoints: {
            'POST /api/ai/detect/detect': 'Analyze audio',
            'GET /api/ai/detect/health': 'This health check',
            'GET /api/ai/detect/test': 'Test endpoint'
        }
    });
});

// Test endpoint
aiRouter.get('/test', (req, res) => {
    res.json({
        success: true,
        message: 'AI routes are working!',
        timestamp: new Date().toISOString(),
        next_step: 'Try POST /api/ai/detect/detect with an audio file'
    });
});

// Detect endpoint (simple version)
aiRouter.post('/detect', (req, res) => {
    console.log('📡 AI Detect endpoint called');
    res.json({
        success: true,
        message: 'Audio detection would happen here',
        model: 'fallback',
        detections: [
            { class: "Speech", confidence: 0.85 },
            { class: "Music", confidence: 0.45 },
            { class: "Background noise", confidence: 0.25 }
        ],
        timestamp: new Date().toISOString()
    });
});

// Mount AI router
app.use('/api/ai/detect', aiRouter);
console.log('✅ AI routes created at /api/ai/detect');
// =================================================

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        message: 'Noise Report API',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        endpoints: {
            root: 'GET /',
            ai_health: 'GET /api/ai/detect/health',
            ai_test: 'GET /api/ai/detect/test',
            ai_detect: 'POST /api/ai/detect/detect'
        }
    });
});

// Load other routes (optional - comment out if causing issues)
try {
    app.use('/auth', require('./routes/auth'));
    console.log('✅ Auth routes loaded');
} catch (error) {
    console.log('⚠️  Auth routes skipped:', error.message);
}

try {
    app.use('/user', require('./routes/user'));
    console.log('✅ User routes loaded');
} catch (error) {
    console.log('⚠️  User routes skipped:', error.message);
}

try {
    app.use('/reports', require('./routes/reportRoute'));
    console.log('✅ Report routes loaded');
} catch (error) {
    console.log('⚠️  Report routes skipped:', error.message);
}

// Create uploads directory
if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads', { recursive: true });
    console.log('📁 Created uploads directory');
}

// 404 handler
app.use((req, res) => {
    console.log(`❌ 404: ${req.method} ${req.url}`);
    res.status(404).json({
        success: false,
        error: `Route ${req.url} not found`,
        timestamp: new Date().toISOString(),
        available_routes: {
            root: 'GET /',
            ai_health: 'GET /api/ai/detect/health',
            ai_test: 'GET /api/ai/detect/test'
        }
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`
========================================
🚀 SERVER STARTED SUCCESSFULLY
========================================
📡 Port: ${PORT}
🌐 Local: http://localhost:${PORT}
🔗 Root: http://localhost:${PORT}/
🤖 AI Health: http://localhost:${PORT}/api/ai/detect/health
🧪 AI Test: http://localhost:${PORT}/api/ai/detect/test
========================================
    `);
});