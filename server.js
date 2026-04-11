const dotenv = require('dotenv');
dotenv.config();

const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');

const app = express();

// ================== MONGODB — lazy connect with ready-check ==================
let mongoConnecting = false;

const ensureMongoConnected = async () => {
    if (mongoose.connection.readyState === 1) return; // already connected
    if (mongoConnecting) {
        // Wait up to 5s for an in-progress connection
        for (let i = 0; i < 50; i++) {
            await new Promise(r => setTimeout(r, 100));
            if (mongoose.connection.readyState === 1) return;
        }
        return;
    }
    mongoConnecting = true;
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
            serverSelectionTimeoutMS: 5000,
        });
        console.log('✅ MongoDB Connected');
    } catch (err) {
        console.log('❌ MongoDB connection error:', err.message);
    } finally {
        mongoConnecting = false;
    }
};

// Kick off connection immediately
ensureMongoConnected();

const db = mongoose.connection;
db.on('error', (err) => console.log('❌ MongoDB error:', err.message));
db.once('open', () => console.log('✅ MongoDB Connected'));

// ================== CORS — must be before everything ==================
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }
    next();
});

// Middleware: ensure DB is connected before every request
app.use(async (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        await ensureMongoConnected();
    }
    next();
});

// ================== BODY PARSING ==================
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// ================== MULTER (multi-file, used by AI routes) ==================
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024, files: 10 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('audio/') || file.mimetype.startsWith('video/')) {
            cb(null, true);
        } else {
            cb(new Error('Only audio and video files are allowed'), false);
        }
    }
});
app.locals.upload = upload;

// ================== ROOT ==================
app.get('/', (req, res) => {
    res.json({
        message: 'NOISEWATCH API is running',
        endpoints: {
            auth: '/auth',
            users: '/user',
            reports: '/reports',
            analytics: '/analytics',
            notifications: '/notification',
            ai: '/api/ai'
        }
    });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString()
    });
});

app.get('/api/test', (req, res) => {
    res.json({ message: 'Server is running!', timestamp: new Date().toISOString() });
});

// ================== ROUTES ==================
console.log('\n=== LOADING ROUTES ===');

try {
    app.use('/auth', require('./routes/auth'));
    console.log('✅ Auth routes loaded');
} catch (err) { console.log('❌ Auth routes failed:', err.message); }

try {
    app.use('/user', require('./routes/user'));
    console.log('✅ User routes loaded');
} catch (err) { console.log('❌ User routes failed:', err.message); }

try {
    app.use('/reports', require('./routes/reportRoute'));
    console.log('✅ Report routes loaded');
} catch (err) { console.log('❌ Report routes failed:', err.message); }

try {
    app.use('/analytics', require('./routes/analytics'));
    console.log('✅ Analytics routes loaded');
} catch (err) { console.log('❌ Analytics routes failed:', err.message); }

try {
    app.use('/notification', require('./routes/notification'));
    console.log('✅ Notification routes loaded');
} catch (err) { console.log('❌ Notification routes failed:', err.message); }

try {
    app.use('/forum', require('./routes/forum'));
    console.log('✅ Forum routes loaded at /forum');
} catch (err) { console.log('❌ Forum routes failed:', err.message); }

try {
    app.use('/chatbot', require('./routes/chatbot'));
    console.log('✅ Chatbot routes loaded at /chatbot');
} catch (err) { console.log('❌ Chatbot routes failed:', err.message); }

try {
    app.use('/health-exposure', require('./routes/healthExposure'));
    console.log('✅ Health exposure routes loaded at /health-exposure');
} catch (err) { console.log('❌ Health exposure routes failed:', err.message); }

try {
    app.use('/api/ai', require('./routes/aiRoutes'));
    console.log('✅ AI routes loaded at /api/ai');
} catch (err) {
    console.log('❌ AI routes failed:', err.message);
    const aiRouter = express.Router();
    aiRouter.get('/health', (req, res) => res.json({ status: 'unavailable', timestamp: new Date().toISOString() }));
    aiRouter.post('/analyze', (req, res) => res.json({ success: false, message: 'AI service not available' }));
    app.use('/api/ai', aiRouter);
    console.log('✅ AI fallback routes created');
}

// ================== ERROR HANDLERS ==================
app.use((err, req, res, next) => {
    console.error('❌ Server error:', err.message);
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File too large. Max 100MB.' });
        if (err.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: 'Too many files. Max 10.' });
    }
    res.status(500).json({ error: 'Something went wrong!', message: err.message });
});

app.use((req, res) => {
    res.status(404).json({ error: 'Route not found', message: `Cannot ${req.method} ${req.url}` });
});

// ================== START ==================
const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'production' || process.env.VERCEL !== '1') {
  app.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}\n`);
  });
}

module.exports = app;
