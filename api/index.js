const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'munverse2026';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Storage Paths - Use /tmp on Vercel serverless environment
const isVercel = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
const DATA_DIR = isVercel ? '/tmp/data' : path.join(__dirname, '../data');
const WAITLIST_FILE = path.join(DATA_DIR, 'waitlist.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'archive.json');

// Global In-Memory Fallbacks for Serverless Instances
let inMemoryWaitlist = [];
let inMemoryFeedback = [];
let inMemoryArchive = [];

function readData(filePath, memoryArray) {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {}
  return memoryArray || [];
}

function writeData(filePath, data) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {}
}

// Admin Auth Middleware
function requireAdminAuth(req, res, next) {
  const authHeader = req.headers['x-admin-password'] || req.headers['authorization'] || req.query.password;
  if (!authHeader || authHeader !== ADMIN_PASSWORD) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Admin password required.' });
  }
  next();
}

// Admin Login Check
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    return res.json({ success: true, message: 'Authentication successful.' });
  } else {
    return res.status(401).json({ success: false, message: 'Incorrect admin password.' });
  }
});

// API: Waitlist Submit
app.post('/api/waitlist', (req, res) => {
  const { email, role, preferredCountry } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Valid email required.' });
  }

  let waitlist = readData(WAITLIST_FILE, inMemoryWaitlist);
  const normalizedEmail = email.toLowerCase().trim();

  const existing = waitlist.find(e => e.email === normalizedEmail);
  if (existing) {
    return res.json({ success: true, alreadyRegistered: true, message: 'You are already registered!', totalCount: waitlist.length });
  }

  const newEntry = {
    id: 'W-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: normalizedEmail,
    role: role || 'Delegate',
    preferredCountry: preferredCountry || 'General',
    createdAt: new Date().toISOString(),
    ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1'
  };

  waitlist.push(newEntry);
  inMemoryWaitlist = waitlist;
  writeData(WAITLIST_FILE, waitlist);

  return res.status(201).json({ success: true, message: 'Access granted!', totalCount: waitlist.length, entry: newEntry });
});

// API: Feedback Submit
app.post('/api/feedback', (req, res) => {
  const { email, rating, category, message, userRole } = req.body;
  if (!message || message.trim().length < 3) {
    return res.status(400).json({ success: false, message: 'Feedback message required.' });
  }

  let feedbackList = readData(FEEDBACK_FILE, inMemoryFeedback);
  const newFeedback = {
    id: 'FB-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: (email || 'anonymous@munverse.internal').toLowerCase().trim(),
    rating: parseInt(rating) || 5,
    category: category || 'General',
    message: message.trim(),
    userRole: userRole || 'Delegate',
    createdAt: new Date().toISOString(),
    ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1'
  };

  feedbackList.push(newFeedback);
  inMemoryFeedback = feedbackList;
  writeData(FEEDBACK_FILE, feedbackList);

  return res.status(201).json({ success: true, message: 'Thank you for your feedback!', totalCount: feedbackList.length, entry: newFeedback });
});

// API: Debate Archive (MUNtube)
app.get('/api/archive', (req, res) => {
  let archives = readData(ARCHIVE_FILE, inMemoryArchive);
  return res.json({ success: true, count: archives.length, data: archives });
});

app.post('/api/archive', (req, res) => {
  let archives = readData(ARCHIVE_FILE, inMemoryArchive);
  const newArchive = {
    id: 'ARC-' + Date.now().toString(36),
    title: req.body.title || 'Untitled Session',
    committee: req.body.committee || 'UNSC',
    agenda: req.body.agenda || 'General Debate',
    resolutionOutcome: req.body.resolutionOutcome || 'Passed',
    participatingCountries: req.body.participatingCountries || [],
    duration: req.body.duration || '45:00',
    date: new Date().toISOString()
  };
  archives.push(newArchive);
  inMemoryArchive = archives;
  writeData(ARCHIVE_FILE, archives);
  return res.status(201).json({ success: true, entry: newArchive });
});

// API: Stats
app.get('/api/stats', (req, res) => {
  let waitlist = readData(WAITLIST_FILE, inMemoryWaitlist);
  let feedbackList = readData(FEEDBACK_FILE, inMemoryFeedback);
  return res.json({ success: true, waitlistCount: 2940 + waitlist.length, rawWaitlistCount: waitlist.length, feedbackCount: feedbackList.length });
});

// Protected Admin API Endpoints
app.get('/api/admin/waitlist', requireAdminAuth, (req, res) => {
  let waitlist = readData(WAITLIST_FILE, inMemoryWaitlist);
  res.json({ success: true, count: waitlist.length, data: waitlist });
});

app.get('/api/admin/feedback', requireAdminAuth, (req, res) => {
  let feedbackList = readData(FEEDBACK_FILE, inMemoryFeedback);
  res.json({ success: true, count: feedbackList.length, data: feedbackList });
});

module.exports = app;
