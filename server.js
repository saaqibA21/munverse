const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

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
const WAITLIST_FILE = path.join(DATA_DIR, 'waitlist.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'archive.json');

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
    return res.status(401).json({ success: false, message: 'Unauthorized: Secret admin password required.' });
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
  return res.status(201).json({ success: true, message: 'Access granted!', totalCount: waitlist.length, entry: newEntry });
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
  return res.status(201).json({ success: true, message: 'Thank you for your feedback!', totalCount: feedbackList.length, entry: newFeedback });
});

// API Endpoint: Debate Archive (MUNtube)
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

// API Endpoint: Get Platform Stats (Public)
app.get('/api/stats', (req, res) => {
  const waitlist = readData(WAITLIST_FILE);
  const feedbackList = readData(FEEDBACK_FILE);
  return res.json({
    success: true,
    waitlistCount: 2940 + waitlist.length,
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

// Real-Time Socket.io Live Chamber Engine
const activeChambers = {};

io.on('connection', (socket) => {
  console.log(`[SOCKET CONNECTED] ID: ${socket.id}`);

  socket.on('join_chamber', ({ roomId, delegateName, countryCode, countryName, role }) => {
    socket.join(roomId);
    if (!activeChambers[roomId]) {
      activeChambers[roomId] = { roomId, delegates: [], gsl: [], resolution: [] };
    }
    const delegate = { socketId: socket.id, delegateName, countryCode, countryName, role };
    activeChambers[roomId].delegates.push(delegate);

    io.to(roomId).emit('chamber_updated', activeChambers[roomId]);
    console.log(`[CHAMBER JOINED] ${delegateName} (${countryName}) -> Room ${roomId}`);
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

  socket.on('disconnect', () => {
    console.log(`[SOCKET DISCONNECTED] ID: ${socket.id}`);
  });
});

// Admin Dashboard & Frontend Routes
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/lobby', (req, res) => res.sendFile(path.join(__dirname, 'lobby.html')));
app.get('/chamber', (req, res) => res.sendFile(path.join(__dirname, 'chamber.html')));
app.get('/muntube', (req, res) => res.sendFile(path.join(__dirname, 'muntube.html')));

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

// Start Server
server.listen(PORT, () => {
  console.log(`\n==================================================`);
  console.log(`🚀 MUNverse Server running on http://localhost:${PORT}`);
  console.log(`🏛️ Lobby: http://localhost:${PORT}/lobby.html`);
  console.log(`🏛️ Chamber: http://localhost:${PORT}/chamber.html`);
  console.log(`🎬 MUNtube: http://localhost:${PORT}/muntube.html`);
  console.log(`🔑 Admin Password: ${ADMIN_PASSWORD}`);
  console.log(`==================================================\n`);
});
