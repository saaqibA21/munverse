const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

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
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const WAITLIST_FILE = path.join(DATA_DIR, 'waitlist.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'archive.json');
const CONTACT_FILE = path.join(DATA_DIR, 'contact.json');
const LOGS_FILE = path.join(DATA_DIR, 'request_logs.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Helper: Hash password
function hashPassword(password) {
  return crypto.createHash('sha256').update(password + 'MUNVERSE_SALT_2026').digest('hex');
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

const COUNTRIES_FILE = path.join(DATA_DIR, 'countries.json');
const SCENARIOS_FILE = path.join(DATA_DIR, 'scenarios.json');

// API: Get Scenarios List
app.get('/api/scenarios', (req, res) => {
  const scenarios = readData(SCENARIOS_FILE);
  return res.json({ success: true, count: scenarios.length, data: scenarios });
});

app.get('/api/scenarios/:id', (req, res) => {
  const scenarios = readData(SCENARIOS_FILE);
  const scenario = scenarios.find(s => s.id === req.params.id);
  if (!scenario) return res.status(404).json({ success: false, message: 'Scenario not found.' });
  return res.json({ success: true, data: scenario });
});

// API: Get Countries Dataset
app.get('/api/countries', (req, res) => {
  const countries = readData(COUNTRIES_FILE);
  return res.json({ success: true, count: countries.length, data: countries });
});
function requireAdminAuth(req, res, next) {
  const authHeader = req.headers['x-admin-password'] || req.headers['authorization'] || req.query.password;
  if (!authHeader || authHeader !== ADMIN_PASSWORD) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Secret admin password required.' });
  }
  next();
}

// Serve Static Frontend Files
app.use(express.static(__dirname));

// =========================================================================
// AUTHENTICATION & USER MANAGEMENT API
// =========================================================================

// POST /api/auth/register
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role, country, institution } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
  }

  if (!email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Invalid email address.' });
  }

  if (password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
  }

  const users = readData(USERS_FILE);
  const normalizedEmail = email.toLowerCase().trim();

  const existing = users.find(u => u.email === normalizedEmail);
  if (existing) {
    return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
  }

  const token = 'MNT-' + crypto.randomBytes(16).toString('hex');
  const newUser = {
    id: 'USR-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: hashPassword(password),
    token: token,
    role: role || 'Delegate',
    country: country || 'France',
    institution: institution || 'Global MUN Society',
    bio: 'Diplomat & Model UN Participant on MUNverse.',
    badges: ['Verifiable Diplomat', 'Early Alpha Access'],
    stats: { debatesAttended: 1, speechesGiven: 3, resolutionsPassed: 1 },
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  writeData(USERS_FILE, users);

  // Sanitized user object without passwordHash
  const { passwordHash, ...userProfile } = newUser;

  return res.status(201).json({
    success: true,
    message: 'Account created successfully!',
    token: token,
    user: userProfile
  });
});

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }

  const users = readData(USERS_FILE);
  const normalizedEmail = email.toLowerCase().trim();
  const pwdHash = hashPassword(password);

  const user = users.find(u => u.email === normalizedEmail && u.passwordHash === pwdHash);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  }

  // Update session token
  const token = 'MNT-' + crypto.randomBytes(16).toString('hex');
  user.token = token;
  writeData(USERS_FILE, users);

  const { passwordHash, ...userProfile } = user;

  return res.json({
    success: true,
    message: 'Login successful!',
    token: token,
    user: userProfile
  });
});

// GET /api/auth/me
app.get('/api/auth/me', (req, res) => {
  const token = req.headers['authorization']?.replace('Bearer ', '') || req.query.token;
  if (!token) {
    return res.status(401).json({ success: false, message: 'No authorization token provided.' });
  }

  const users = readData(USERS_FILE);
  const user = users.find(u => u.token === token);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
  }

  const { passwordHash, ...userProfile } = user;
  return res.json({ success: true, user: userProfile });
});

// POST /api/user/profile (Update Profile)
app.post('/api/user/profile', (req, res) => {
  const token = req.headers['authorization']?.replace('Bearer ', '') || req.body.token;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authorization required.' });
  }

  const users = readData(USERS_FILE);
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

// =========================================================================
// CONTACT & SUPPORT DESK API
// =========================================================================

app.post('/api/contact', (req, res) => {
  const { name, email, subject, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ success: false, message: 'Name, email, and message are required.' });
  }

  const contacts = readData(CONTACT_FILE);
  const newContact = {
    id: 'CNT-' + Date.now().toString(36),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    subject: subject || 'General Inquiry',
    message: message.trim(),
    createdAt: new Date().toISOString(),
    ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1'
  };

  contacts.push(newContact);
  writeData(CONTACT_FILE, contacts);

  console.log(`[CONTACT NEW] From: ${newContact.name} (${newContact.email}) | Subject: ${newContact.subject}`);

  return res.status(201).json({
    success: true,
    message: 'Thank you for contacting the MUNverse Secretariat! We will respond within 24 hours.'
  });
});

// =========================================================================
// WAITLIST, FEEDBACK, STATS & ARCHIVE API
// =========================================================================

// Admin Password Login Check
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    return res.json({ success: true, message: 'Authentication successful.' });
  } else {
    return res.status(401).json({ success: false, message: 'Incorrect admin password.' });
  }
});

// Submit Waitlist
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
  return res.status(201).json({ success: true, message: 'Access granted!', totalCount: waitlist.length, entry: newEntry });
});

// Submit Feedback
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
  return res.status(201).json({ success: true, message: 'Thank you for your feedback!', totalCount: feedbackList.length, entry: newFeedback });
});

// Debate Archive (MUNtube)
app.get('/api/archive', (req, res) => {
  const archives = readData(ARCHIVE_FILE);
  return res.json({ success: true, count: archives.length, data: archives });
});

app.post('/api/archive', (req, res) => {
  const archives = readData(ARCHIVE_FILE);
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
  writeData(ARCHIVE_FILE, archives);
  return res.status(201).json({ success: true, entry: newArchive });
});

// Platform Stats
app.get('/api/stats', (req, res) => {
  const waitlist = readData(WAITLIST_FILE);
  const feedbackList = readData(FEEDBACK_FILE);
  const users = readData(USERS_FILE);
  return res.json({
    success: true,
    waitlistCount: 2940 + waitlist.length,
    rawWaitlistCount: waitlist.length,
    feedbackCount: feedbackList.length,
    userCount: users.length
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

app.get('/api/admin/users', requireAdminAuth, (req, res) => {
  const users = readData(USERS_FILE);
  const sanitized = users.map(({ passwordHash, ...u }) => u);
  res.json({ success: true, count: users.length, data: sanitized });
});

app.get('/api/admin/contacts', requireAdminAuth, (req, res) => {
  const contacts = readData(CONTACT_FILE);
  res.json({ success: true, count: contacts.length, data: contacts });
});

// =========================================================================
// REAL-TIME SOCKET.IO CHAMBER ENGINE
// =========================================================================

const activeChambers = {};

io.on('connection', (socket) => {
  socket.on('join_chamber', ({ roomId, delegateName, countryCode, countryName, role }) => {
    socket.join(roomId);
    if (!activeChambers[roomId]) {
      activeChambers[roomId] = { roomId, delegates: [], gsl: [], resolution: [] };
    }
    const delegate = { socketId: socket.id, delegateName, countryCode, countryName, role };
    activeChambers[roomId].delegates.push(delegate);
    io.to(roomId).emit('chamber_updated', activeChambers[roomId]);
  });

  socket.on('gavel_strike', ({ roomId }) => {
    io.to(roomId).emit('gavel_struck', { timestamp: new Date().toISOString() });
  });

  socket.on('raise_placard', ({ roomId, countryCode }) => {
    io.to(roomId).emit('placard_raised', { countryCode });
  });

  socket.on('send_chit', ({ roomId, chit }) => {
    io.to(roomId).emit('chit_received', chit);
  });

  socket.on('cast_vote', ({ roomId, vote, countryCode }) => {
    io.to(roomId).emit('vote_recorded', { vote, countryCode });
  });

  socket.on('disconnect', () => {});
});

// Page Routing Shortcuts
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/lobby', (req, res) => res.sendFile(path.join(__dirname, 'lobby.html')));
app.get('/chamber', (req, res) => res.sendFile(path.join(__dirname, 'chamber.html')));
app.get('/muntube', (req, res) => res.sendFile(path.join(__dirname, 'muntube.html')));
app.get('/settings', (req, res) => res.sendFile(path.join(__dirname, 'settings.html')));
app.get('/terms', (req, res) => res.sendFile(path.join(__dirname, 'terms.html')));
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, 'privacy.html')));
app.get('/contact', (req, res) => res.sendFile(path.join(__dirname, 'contact.html')));
app.get('/auth', (req, res) => res.sendFile(path.join(__dirname, 'auth.html')));
app.get('/coming-soon', (req, res) => res.sendFile(path.join(__dirname, 'coming-soon.html')));

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

// Start Server
server.listen(PORT, () => {
  console.log(`\n==================================================`);
  console.log(`🚀 MUNverse Enterprise Server running on http://localhost:${PORT}`);
  console.log(`🔑 Admin Password: ${ADMIN_PASSWORD}`);
  console.log(`==================================================\n`);
});
