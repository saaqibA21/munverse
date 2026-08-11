/**
 * MUNverse Shared Utilities
 * Included on every page for auth guard, nav badge, and feedback widget.
 */

// ─── AUTH GUARD ────────────────────────────────────────────────────────────
function requireAuth() {
  const token = localStorage.getItem('munverseToken');
  if (!token) {
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = '/auth.html?returnTo=' + returnTo;
    return false;
  }
  return true;
}

// ─── NAV USER BADGE ────────────────────────────────────────────────────────
const COUNTRY_FLAGS = {
  'France': '🇫🇷', 'United States': '🇺🇸', 'United Kingdom': '🇬🇧',
  'China': '🇨🇳', 'Russia': '🇷🇺', 'India': '🇮🇳', 'Germany': '🇩🇪',
  'Japan': '🇯🇵', 'Brazil': '🇧🇷', 'Canada': '🇨🇦', 'Australia': '🇦🇺',
  'South Africa': '🇿🇦', 'Mexico': '🇲🇽', 'Argentina': '🇦🇷',
  'Pakistan': '🇵🇰', 'Nigeria': '🇳🇬', 'Egypt': '🇪🇬', 'Turkey': '🇹🇷',
  'Indonesia': '🇮🇩', 'Saudi Arabia': '🇸🇦', 'Israel': '🇮🇱',
  'Sweden': '🇸🇪', 'Norway': '🇳🇴', 'Switzerland': '🇨🇭'
};

async function loadUserNav() {
  const token = localStorage.getItem('munverseToken');
  const container = document.getElementById('userNavContainer');
  if (!container) return null;

  if (!token) {
    container.innerHTML = `<a href="/auth.html" class="nav-btn-delegate">🔑 DELEGATE PASS</a>`;
    return null;
  }

  // Try from cache first for instant render
  const cached = localStorage.getItem('munverseUser');
  if (cached) {
    try { renderUserNavBadge(JSON.parse(cached)); } catch(e) {}
  }

  // Then validate with server
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    if (!res.ok) {
      localStorage.removeItem('munverseToken');
      localStorage.removeItem('munverseUser');
      container.innerHTML = `<a href="/auth.html" class="nav-btn-delegate">🔑 DELEGATE PASS</a>`;
      return null;
    }
    const json = await res.json();
    if (json.success) {
      localStorage.setItem('munverseUser', JSON.stringify(json.user));
      renderUserNavBadge(json.user);
      return json.user;
    }
  } catch(e) {
    // Network error — keep cached render
  }
  return null;
}

function renderUserNavBadge(user) {
  const container = document.getElementById('userNavContainer');
  if (!container) return;
  const flag = COUNTRY_FLAGS[user.country] || '🌐';
  const firstName = (user.name || 'Delegate').split(' ')[0];
  container.innerHTML = `
    <a href="/settings.html" id="userNavBadge" style="
      display:inline-flex; align-items:center; gap:8px; text-decoration:none;
      font-family:'Space Mono', monospace; font-size:0.78rem; font-weight:700;
      color:var(--un-blue-deep); padding:8px 14px; border-radius:8px;
      border:1.5px solid var(--border); background:#fff; transition:all 0.2s;
    ">
      <span>${flag}</span> ${firstName.toUpperCase()}
    </a>
    <button onclick="logoutUser()" style="
      background:#fff; border:1.5px solid #dc2626; color:#dc2626;
      font-family:'Space Mono', monospace; font-size:0.75rem; font-weight:700;
      padding:8px 12px; border-radius:8px; cursor:pointer; transition:all 0.2s;
    ">LOG OUT</button>
  `;
}

function logoutUser() {
  localStorage.removeItem('munverseToken');
  localStorage.removeItem('munverseUser');
  window.location.href = '/auth.html';
}

// ─── FEEDBACK WIDGET ───────────────────────────────────────────────────────
function initFeedbackWidget() {
  if (document.getElementById('munverseFeedbackWidget')) return;

  const widget = document.createElement('div');
  widget.id = 'munverseFeedbackWidget';
  widget.style.cssText = 'position:fixed; bottom:24px; right:24px; z-index:9990; font-family:"Plus Jakarta Sans", sans-serif;';
  widget.innerHTML = `
    <div id="fbPanel" style="
      display:none; background:#fff; border:1px solid #cbd5e1;
      border-top:4px solid #009edb; border-radius:16px; padding:24px;
      width:300px; box-shadow:0 15px 40px rgba(0,43,73,0.15); margin-bottom:12px;
    ">
      <div style="font-family:'Playfair Display',serif; font-size:1.1rem; font-weight:800; color:#002b49; margin-bottom:14px;">SEND FEEDBACK</div>
      <select id="fbCat" style="width:100%; padding:9px 12px; margin-bottom:10px; border:1.5px solid #cbd5e1; border-radius:6px; font-size:0.85rem; outline:none;">
        <option>Bug Report</option>
        <option>Feature Request</option>
        <option>Design Feedback</option>
        <option>Chamber Issue</option>
        <option>General</option>
      </select>
      <div style="display:flex; gap:6px; margin-bottom:10px;" id="fbStars">
        ${[1,2,3,4,5].map(n=>`<span onclick="setFbRating(${n})" style="font-size:1.4rem;cursor:pointer;" id="fbStar${n}">${n<=5?'⭐':'☆'}</span>`).join('')}
      </div>
      <textarea id="fbMsg" placeholder="Describe your experience..." rows="3" style="
        width:100%; padding:10px; border:1.5px solid #cbd5e1; border-radius:6px;
        font-size:0.9rem; resize:none; margin-bottom:10px; outline:none;
      "></textarea>
      <div id="fbStatus" style="font-size:0.8rem; color:#16a34a; margin-bottom:8px; display:none;">✅ Feedback transmitted!</div>
      <button onclick="submitFbWidget()" style="
        width:100%; background:#009edb; color:#fff; border:none;
        font-family:'Space Mono',monospace; font-size:0.82rem; font-weight:700;
        padding:11px; border-radius:8px; cursor:pointer;
      ">TRANSMIT TO SECRETARIAT →</button>
    </div>
    <button onclick="toggleFbPanel()" style="
      display:flex; align-items:center; gap:8px;
      background:#009edb; color:#fff; border:none;
      font-family:'Space Mono',monospace; font-size:0.8rem; font-weight:700;
      padding:12px 20px; border-radius:30px; cursor:pointer;
      box-shadow:0 4px 15px rgba(0,158,219,0.4);
    ">💬 FEEDBACK</button>
  `;
  document.body.appendChild(widget);
}

let fbRating = 5;
function setFbRating(n) {
  fbRating = n;
  [1,2,3,4,5].forEach(i => {
    const el = document.getElementById('fbStar' + i);
    if (el) el.textContent = i <= n ? '⭐' : '☆';
  });
}

function toggleFbPanel() {
  const panel = document.getElementById('fbPanel');
  if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

async function submitFbWidget() {
  const msg = document.getElementById('fbMsg')?.value?.trim();
  const cat = document.getElementById('fbCat')?.value;
  if (!msg) return;

  const user = (() => { try { return JSON.parse(localStorage.getItem('munverseUser') || '{}'); } catch(e) { return {}; } })();

  try {
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, rating: fbRating, category: cat, email: user.email || 'anonymous@munverse.app', userRole: user.role || 'Delegate' })
    });
  } catch(e) {}

  document.getElementById('fbMsg').value = '';
  const status = document.getElementById('fbStatus');
  if (status) { status.style.display = 'block'; setTimeout(() => { status.style.display = 'none'; toggleFbPanel(); }, 2000); }
}
