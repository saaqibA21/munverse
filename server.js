const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust proxy for IP tracking
app.set('trust proxy', true);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Data Directory Setup
const DATA_DIR = path.join(__dirname, 'data');
const WAITLIST_FILE = path.join(DATA_DIR, 'waitlist.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const LOGS_FILE = path.join(DATA_DIR, 'request_logs.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Data Storage Helpers
function readData(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err.message);
  }
  return [];
}

function writeData(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err.message);
    return false;
  }
}

// Per-User / Per-IP Rate Limiting & Tracking
const requestHistory = {}; // ip -> [{ timestamp, endpoint }]

function checkRateLimit(ip, endpoint, maxRequests = 5, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  if (!requestHistory[ip]) requestHistory[ip] = [];

  // Filter timestamps within window
  requestHistory[ip] = requestHistory[ip].filter(item => (now - item.timestamp) < windowMs);

  const endpointRequests = requestHistory[ip].filter(item => item.endpoint === endpoint);
  if (endpointRequests.length >= maxRequests) {
    return false; // Rate limit exceeded
  }

  requestHistory[ip].push({ timestamp: now, endpoint });
  return true;
}

// Log Request Metadata per User
function logUserRequest(req, type, details) {
  const logs = readData(LOGS_FILE);
  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  
  const logEntry = {
    id: Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
    timestamp: new Date().toISOString(),
    ip: clientIp,
    userAgent: req.headers['user-agent'] || 'Unknown Browser',
    type: type,
    details: details
  };

  logs.push(logEntry);
  writeData(LOGS_FILE, logs);
}

// Serve Static Frontend Files
app.use(express.static(__dirname));

// API Endpoint: Submit Waitlist
app.post('/api/waitlist', (req, res) => {
  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';

  // Check rate limit: max 5 signups per IP per 15 min
  if (!checkRateLimit(clientIp, 'waitlist', 5)) {
    return res.status(429).json({ 
      success: false, 
      message: 'Too many requests from this IP. Please try again in a few minutes.' 
    });
  }

  const { email, role, preferredCountry } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Valid email required.' });
  }

  const waitlist = readData(WAITLIST_FILE);
  const normalizedEmail = email.toLowerCase().trim();
  
  // Check if already subscribed
  const existing = waitlist.find(entry => entry.email === normalizedEmail);
  if (existing) {
    return res.json({ 
      success: true, 
      alreadyRegistered: true,
      message: 'You are already registered on the waitlist!',
      totalCount: waitlist.length
    });
  }

  const newEntry = {
    id: 'W-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: normalizedEmail,
    role: role || 'Delegate',
    preferredCountry: preferredCountry || 'General',
    createdAt: new Date().toISOString(),
    ip: clientIp,
    userAgent: req.headers['user-agent'] || 'Unknown'
  };

  waitlist.push(newEntry);
  writeData(WAITLIST_FILE, waitlist);
  logUserRequest(req, 'WAITLIST_SUBMIT', { email: normalizedEmail, role });

  console.log(`[WAITLIST NEW] ${newEntry.email} (${newEntry.role}) from IP: ${clientIp}`);

  return res.status(201).json({
    success: true,
    message: 'Access granted! You are registered on the alpha waitlist.',
    totalCount: waitlist.length,
    entry: newEntry
  });
});

// API Endpoint: Submit Feedback
app.post('/api/feedback', (req, res) => {
  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';

  // Check rate limit: max 5 feedback submissions per IP per 15 min
  if (!checkRateLimit(clientIp, 'feedback', 5)) {
    return res.status(429).json({ 
      success: false, 
      message: 'Feedback limit reached for this session. Please try again later.' 
    });
  }

  const { email, rating, category, message, userRole } = req.body;

  if (!message || message.trim().length < 3) {
    return res.status(400).json({ success: false, message: 'Feedback message is required.' });
  }

  const feedbackList = readData(FEEDBACK_FILE);
  const newFeedback = {
    id: 'FB-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: (email || 'anonymous@munverse.internal').toLowerCase().trim(),
    rating: parseInt(rating) || 5,
    category: category || 'General',
    message: message.trim(),
    userRole: userRole || 'Delegate',
    createdAt: new Date().toISOString(),
    ip: clientIp,
    userAgent: req.headers['user-agent'] || 'Unknown'
  };

  feedbackList.push(newFeedback);
  writeData(FEEDBACK_FILE, feedbackList);
  logUserRequest(req, 'FEEDBACK_SUBMIT', { rating: newFeedback.rating, category });

  console.log(`[FEEDBACK NEW] Rating: ${newFeedback.rating}/5 | Category: ${newFeedback.category} | IP: ${clientIp}`);

  return res.status(201).json({
    success: true,
    message: 'Thank you for your feedback! The Secretariat has received your submission.',
    totalCount: feedbackList.length,
    entry: newFeedback
  });
});

// API Endpoint: Get Platform Stats
app.get('/api/stats', (req, res) => {
  const waitlist = readData(WAITLIST_FILE);
  const feedbackList = readData(FEEDBACK_FILE);
  const baseOffset = 2940;

  return res.json({
    success: true,
    waitlistCount: baseOffset + waitlist.length,
    rawWaitlistCount: waitlist.length,
    feedbackCount: feedbackList.length
  });
});

// Admin API Endpoints
app.get('/api/admin/waitlist', (req, res) => {
  const waitlist = readData(WAITLIST_FILE);
  res.json({ success: true, count: waitlist.length, data: waitlist });
});

app.get('/api/admin/feedback', (req, res) => {
  const feedbackList = readData(FEEDBACK_FILE);
  res.json({ success: true, count: feedbackList.length, data: feedbackList });
});

// Admin Dashboard Route
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Fallback Route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`\n==================================================`);
  console.log(`🚀 MUNverse Server running on http://localhost:${PORT}`);
  console.log(`📁 Data Storage Path: ${DATA_DIR}`);
  console.log(`📊 Admin Dashboard: http://localhost:${PORT}/admin`);
  console.log(`==================================================\n`);
});
