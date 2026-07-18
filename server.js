const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'munverse2026';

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

// Admin Auth Middleware
function requireAdminAuth(req, res, next) {
  const authHeader = req.headers['x-admin-password'] || req.headers['authorization'] || req.query.password;
  
  if (!authHeader || authHeader !== ADMIN_PASSWORD) {
    return res.status(401).json({ 
      success: false, 
      message: 'Unauthorized: Secret admin password required.' 
    });
  }
  next();
}

// Serve Static Frontend Files
app.use(express.static(__dirname));

// API Endpoint: Admin Password Login Verification
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    return res.json({ success: true, message: 'Authentication successful.' });
  } else {
    return res.status(401).json({ success: false, message: 'Incorrect admin password.' });
  }
});

// API Endpoint: Submit Waitlist
app.post('/api/waitlist', (req, res) => {
  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const { email, role, preferredCountry } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Valid email required.' });
  }

  const waitlist = readData(WAITLIST_FILE);
  const normalizedEmail = email.toLowerCase().trim();
  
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

  console.log(`[WAITLIST NEW] ${newEntry.email} (${newEntry.role})`);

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

  console.log(`[FEEDBACK NEW] Rating: ${newFeedback.rating}/5 | Category: ${newFeedback.category}`);

  return res.status(201).json({
    success: true,
    message: 'Thank you for your feedback! Secretariat has received your submission.',
    totalCount: feedbackList.length,
    entry: newFeedback
  });
});

// API Endpoint: Get Platform Stats (Public)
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

// Admin Protected API Endpoints
app.get('/api/admin/waitlist', requireAdminAuth, (req, res) => {
  const waitlist = readData(WAITLIST_FILE);
  res.json({ success: true, count: waitlist.length, data: waitlist });
});

app.get('/api/admin/feedback', requireAdminAuth, (req, res) => {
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
  console.log(`🔑 Admin Password: ${ADMIN_PASSWORD}`);
  console.log(`==================================================\n`);
});
