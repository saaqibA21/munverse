const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'munverse2026';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Storage Paths - Use /tmp on Vercel serverless environment for writes, and process.cwd()/data for pre-seeded reads
const isVercel = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
const WRITE_DATA_DIR = isVercel ? '/tmp/data' : path.join(__dirname, '../data');
const READ_DATA_DIR = path.join(process.cwd(), 'data');

const USERS_FILE = path.join(WRITE_DATA_DIR, 'users.json');
const WAITLIST_FILE = path.join(WRITE_DATA_DIR, 'waitlist.json');
const FEEDBACK_FILE = path.join(WRITE_DATA_DIR, 'feedback.json');
const ARCHIVE_FILE = path.join(WRITE_DATA_DIR, 'archive.json');
const CONTACT_FILE = path.join(WRITE_DATA_DIR, 'contact.json');

const COUNTRIES_FILE = path.join(READ_DATA_DIR, 'countries.json');
const SCENARIOS_FILE = path.join(READ_DATA_DIR, 'scenarios.json');
const SEEDED_ARCHIVE_FILE = path.join(READ_DATA_DIR, 'archive.json');

// Global In-Memory Fallbacks for Serverless Instances
let inMemoryUsers = [];
let inMemoryWaitlist = [];
let inMemoryFeedback = [];
let inMemoryArchive = [];
let inMemoryContact = [];

function hashPassword(password) {
  return crypto.createHash('sha256').update(password + 'MUNVERSE_SALT_2026').digest('hex');
}

function readData(filePath, secondaryPath, memoryArray) {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {}

  try {
    if (secondaryPath && fs.existsSync(secondaryPath)) {
      const data = fs.readFileSync(secondaryPath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {}

  return memoryArray || [];
}

function writeData(filePath, data) {
  try {
    if (!fs.existsSync(WRITE_DATA_DIR)) {
      fs.mkdirSync(WRITE_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {}
}

function requireAdminAuth(req, res, next) {
  const authHeader = req.headers['x-admin-password'] || req.headers['authorization'] || req.query.password;
  if (!authHeader || authHeader !== ADMIN_PASSWORD) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Admin password required.' });
  }
  next();
}

// =========================================================================
// API ENDPOINTS
// =========================================================================

app.get('/api/scenarios', (req, res) => {
  const scenarios = readData(SCENARIOS_FILE, null, []);
  return res.json({ success: true, count: scenarios.length, data: scenarios });
});

app.get('/api/scenarios/:id', (req, res) => {
  const scenarios = readData(SCENARIOS_FILE, null, []);
  const scenario = scenarios.find(s => String(s.id) === String(req.params.id));
  if (!scenario) return res.status(404).json({ success: false, message: 'Scenario not found.' });
  return res.json({ success: true, data: scenario });
});

app.get('/api/countries', (req, res) => {
  const countries = readData(COUNTRIES_FILE, null, []);
  return res.json({ success: true, count: countries.length, data: countries });
});

// POST /api/auth/register
app.post('/api/auth/register', (req, res) => {
  try {
    const { name, email, password, role, country, institution } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password required.' });
    }
    if (!email.includes('@')) {
      return res.status(400).json({ success: false, message: 'Invalid email address.' });
    }

    let users = readData(USERS_FILE, null, inMemoryUsers);
    const normalizedEmail = email.toLowerCase().trim();

    if (users.find(u => u.email === normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const token = 'MNT-' + crypto.randomBytes(16).toString('hex');
    const newUser = {
      id: 'USR-' + Date.now().toString(36),
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      token: token,
      role: role || 'Delegate',
      country: country || 'France',
      institution: institution || 'Global MUN Society',
      bio: 'Diplomat & Model UN Participant on MUNverse.',
      badges: ['Verifiable Diplomat', 'Early Alpha Access'],
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    inMemoryUsers = users;
    writeData(USERS_FILE, users);

    const { passwordHash, ...userProfile } = newUser;
    return res.status(201).json({ success: true, message: 'Account created successfully!', token, user: userProfile });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during registration: ' + err.message });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password required.' });
    }

    let users = readData(USERS_FILE, null, inMemoryUsers);
    const normalizedEmail = email.toLowerCase().trim();
    const pwdHash = hashPassword(password);

    const user = users.find(u => u.email === normalizedEmail && u.passwordHash === pwdHash);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = 'MNT-' + crypto.randomBytes(16).toString('hex');
    user.token = token;
    writeData(USERS_FILE, users);

    const { passwordHash, ...userProfile } = user;
    return res.json({ success: true, message: 'Login successful!', token, user: userProfile });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Login error: ' + err.message });
  }
});

// GET /api/auth/me
app.get('/api/auth/me', (req, res) => {
  const token = req.headers['authorization']?.replace('Bearer ', '') || req.query.token;
  if (!token) {
    return res.status(401).json({ success: false, message: 'No authorization token provided.' });
  }

  let users = readData(USERS_FILE, null, inMemoryUsers);
  const user = users.find(u => u.token === token);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Invalid token.' });
  }

  const { passwordHash, ...userProfile } = user;
  return res.json({ success: true, user: userProfile });
});

// POST /api/user/profile
app.post('/api/user/profile', (req, res) => {
  const token = req.headers['authorization']?.replace('Bearer ', '') || req.body.token;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authorization required.' });
  }

  let users = readData(USERS_FILE, null, inMemoryUsers);
  const user = users.find(u => u.token === token);
  if (!user) {
    return res.status(401).json({ success: false, message: 'User session not found.' });
  }

  const { name, role, country, institution, bio } = req.body;
  if (name) user.name = name.trim();
  if (role) user.role = role;
  if (country) user.country = country;
  if (institution) user.institution = institution.trim();
  if (bio !== undefined) user.bio = bio.trim();

  writeData(USERS_FILE, users);

  const { passwordHash, ...userProfile } = user;
  return res.json({ success: true, message: 'Profile updated successfully!', user: userProfile });
});

// POST /api/contact
app.post('/api/contact', (req, res) => {
  const { name, email, subject, message } = req.body;
  if (!name || !email || !message) {
    return res.status(400).json({ success: false, message: 'Name, email, and message required.' });
  }

  let contacts = readData(CONTACT_FILE, null, inMemoryContact);
  const newContact = {
    id: 'CNT-' + Date.now().toString(36),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    subject: subject || 'General Inquiry',
    message: message.trim(),
    createdAt: new Date().toISOString()
  };

  contacts.push(newContact);
  inMemoryContact = contacts;
  writeData(CONTACT_FILE, contacts);

  return res.status(201).json({ success: true, message: 'Message sent to Secretariat!' });
});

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

  let waitlist = readData(WAITLIST_FILE, null, inMemoryWaitlist);
  const normalizedEmail = email.toLowerCase().trim();

  if (waitlist.find(e => e.email === normalizedEmail)) {
    return res.json({ success: true, alreadyRegistered: true, message: 'You are already registered!', totalCount: waitlist.length });
  }

  const newEntry = {
    id: 'W-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: normalizedEmail,
    role: role || 'Delegate',
    preferredCountry: preferredCountry || 'General',
    createdAt: new Date().toISOString()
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

  let feedbackList = readData(FEEDBACK_FILE, null, inMemoryFeedback);
  const newFeedback = {
    id: 'FB-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    email: (email || 'anonymous@munverse.internal').toLowerCase().trim(),
    rating: parseInt(rating) || 5,
    category: category || 'General',
    message: message.trim(),
    userRole: userRole || 'Delegate',
    createdAt: new Date().toISOString()
  };

  feedbackList.push(newFeedback);
  inMemoryFeedback = feedbackList;
  writeData(FEEDBACK_FILE, feedbackList);

  return res.status(201).json({ success: true, message: 'Thank you for your feedback!', totalCount: feedbackList.length, entry: newFeedback });
});

// API: Debate Archive (MUNtube)
app.get('/api/archive', (req, res) => {
  let archives = readData(ARCHIVE_FILE, SEEDED_ARCHIVE_FILE, inMemoryArchive);
  return res.json({ success: true, count: archives.length, data: archives });
});

app.post('/api/archive', (req, res) => {
  let archives = readData(ARCHIVE_FILE, SEEDED_ARCHIVE_FILE, inMemoryArchive);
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
  let waitlist = readData(WAITLIST_FILE, null, inMemoryWaitlist);
  let feedbackList = readData(FEEDBACK_FILE, null, inMemoryFeedback);
  let users = readData(USERS_FILE, null, inMemoryUsers);
  return res.json({ success: true, waitlistCount: 2940 + waitlist.length, rawWaitlistCount: waitlist.length, feedbackCount: feedbackList.length, userCount: users.length });
});

// Protected Admin API Endpoints
app.get('/api/admin/waitlist', requireAdminAuth, (req, res) => {
  let waitlist = readData(WAITLIST_FILE, null, inMemoryWaitlist);
  res.json({ success: true, count: waitlist.length, data: waitlist });
});

app.get('/api/admin/feedback', requireAdminAuth, (req, res) => {
  let feedbackList = readData(FEEDBACK_FILE, null, inMemoryFeedback);
  res.json({ success: true, count: feedbackList.length, data: feedbackList });
});

app.get('/api/admin/users', requireAdminAuth, (req, res) => {
  let users = readData(USERS_FILE, null, inMemoryUsers);
  const sanitized = users.map(({ passwordHash, ...u }) => u);
  res.json({ success: true, count: users.length, data: sanitized });
});

app.get('/api/admin/contacts', requireAdminAuth, (req, res) => {
  let contacts = readData(CONTACT_FILE, null, inMemoryContact);
  res.json({ success: true, count: contacts.length, data: contacts });
});

module.exports = app;
