import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';
const root = `${SUPABASE_URL}/rest/v1`, auth = `${SUPABASE_URL}/auth/v1`;
const keyHeaders = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' };
const loginPanel = document.querySelector('#login-panel'), dashboard = document.querySelector('#dashboard');
const loginMessage = document.querySelector('#login-message'), dashboardMessage = document.querySelector('#dashboard-message');
let session = null, allVisits = [], allReaders = [], activeTab = 'visitors';
const sessionKey = 'endlessScroll.adminSession';
function setMessage(el, text) { el.textContent = text; }
function safeEmail(value) { return value.trim().toLowerCase(); }
async function requestCode(email) {
  const redirectTo = new URL('./admin.html', location.href).href;
  const res = await fetch(`${auth}/otp?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', headers: keyHeaders, body: JSON.stringify({ email, create_user: true }) });
  if (!res.ok) throw new Error('No sign-in code could be sent. Use the approved Supabase account email.');
}
async function verifyCode(email, token) {
  const res = await fetch(`${auth}/verify`, { method: 'POST', headers: keyHeaders, body: JSON.stringify({ email, token, type: 'email' }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('That code was not accepted. Check it and try again.');
  session = { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.now() + (data.expires_in || 3600) * 1000 };
  localStorage.setItem(sessionKey, JSON.stringify(session));
}
async function accessToken() {
  if (!session) throw new Error('Please sign in again.');
  if (session.expires_at > Date.now() + 60000) return session.access_token;
  const res = await fetch(`${auth}/token?grant_type=refresh_token`, { method: 'POST', headers: keyHeaders, body: JSON.stringify({ refresh_token: session.refresh_token }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) { signOut(); throw new Error('Your session expired. Sign in again.'); }
  session = { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.now() + (data.expires_in || 3600) * 1000 };
  localStorage.setItem(sessionKey, JSON.stringify(session)); return session.access_token;
}
async function adminFetch(path, options = {}) {
  const token = await accessToken();
  return fetch(`${root}/${path}`, { ...options, headers: { ...keyHeaders, Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
}
async function confirmAdmin() {
  const res = await adminFetch('rpc/is_current_user_admin', { method: 'POST', body: '{}' });
  if (!res.ok) throw new Error('This account is not approved to view the private dashboard.');
  const value = await res.json();
  if (value !== true) throw new Error('This account is not approved to view the private dashboard.');
}
async function allRows(table, select, order) {
  const rows = []; let offset = 0;
  while (true) {
    const qs = new URLSearchParams({ select, order, limit: '1000', offset: String(offset) });
    const res = await adminFetch(`${table}?${qs}`);
    if (!res.ok) throw new Error('Could not load the saved dashboard records.');
    const batch = await res.json(); rows.push(...batch);
    if (batch.length < 1000) return rows;
    offset += batch.length;
  }
}
const dateOnly = d => new Date(d).toISOString().slice(0, 10);
const timeText = d => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
const today = dateOnly(new Date());
function filtered(rows, from, to, query, field) {
  const q = query.trim().toLowerCase();
  return rows.filter(r => (!from || dateOnly(r.started_at || r.visited_at) >= from) && (!to || dateOnly(r.started_at || r.visited_at) <= to) && (!q || String(r[field] || '').toLowerCase().includes(q)));
}
function cell(row, value) { const td = row.insertCell(); td.textContent = value == null ? '—' : String(value); return td; }
function renderVisitors() {
  const rows = filtered(allVisits, document.querySelector('#visitor-from').value, document.querySelector('#visitor-to').value, document.querySelector('#visitor-search').value, 'page_path');
  const people = new Set(rows.map(r => r.visitor_id));
  document.querySelector('#total-visitors').textContent = people.size.toLocaleString('en-IN');
  document.querySelector('#total-views').textContent = rows.length.toLocaleString('en-IN');
  document.querySelector('#today-views').textContent = rows.filter(r => dateOnly(r.visited_at) === today).length.toLocaleString('en-IN');
  const month = today.slice(0, 7); document.querySelector('#month-views').textContent = rows.filter(r => dateOnly(r.visited_at).startsWith(month)).length.toLocaleString('en-IN');
  const counts = new Map(); for (const r of rows) counts.set(r.page_path, (counts.get(r.page_path) || 0) + 1);
  const popular = document.querySelector('#popular-pages'); popular.replaceChildren();
  [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([page, count]) => { const tr = popular.insertRow(); cell(tr, page); cell(tr, count); });
  const tbody = document.querySelector('#visitor-rows'); tbody.replaceChildren();
  rows.slice(0, 500).forEach(r => { const tr = tbody.insertRow(); cell(tr, r.page_path); cell(tr, timeText(r.visited_at)); cell(tr, r.device_type); cell(tr, r.browser_type); });
}
function durationText(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  return s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min ${s % 60} sec`;
}
function renderReaders() {
  const rows = filtered(allReaders, document.querySelector('#reader-from').value, document.querySelector('#reader-to').value, document.querySelector('#reader-search').value, 'reader_name');
  document.querySelector('#unique-readers').textContent = new Set(rows.map(r => r.reader_name.trim().toLowerCase())).size.toLocaleString('en-IN');
  document.querySelector('#reader-sessions').textContent = rows.length.toLocaleString('en-IN');
  document.querySelector('#today-readers').textContent = rows.filter(r => dateOnly(r.started_at) === today).length.toLocaleString('en-IN');
  const avg = rows.length ? Math.round(rows.reduce((sum, r) => sum + (Number(r.duration_seconds) || 0), 0) / rows.length) : 0;
  document.querySelector('#average-duration').textContent = durationText(avg);
  const tbody = document.querySelector('#reader-rows'); tbody.replaceChildren();
  rows.forEach(r => { const tr = tbody.insertRow(); cell(tr, r.reader_name); cell(tr, r.book_title); cell(tr, timeText(r.started_at)); cell(tr, timeText(r.last_activity_at)); cell(tr, durationText(r.duration_seconds)); });
}
async function loadDashboard() {
  setMessage(dashboardMessage, 'Loading saved records…');
  try {
    await confirmAdmin();
    [allVisits, allReaders] = await Promise.all([
      allRows('page_views', 'visitor_id,page_path,visited_at,device_type,browser_type,country,city', 'visited_at.desc'),
      allRows('reader_sessions', 'id,reader_name,book_title,started_at,last_activity_at,duration_seconds', 'started_at.desc')
    ]);
    loginPanel.hidden = true; dashboard.hidden = false; document.querySelector('#logout').hidden = false;
    renderVisitors(); renderReaders(); setMessage(dashboardMessage, '');
  } catch (e) { setMessage(dashboardMessage, e.message); }
}
function signOut() {
  session = null; localStorage.removeItem(sessionKey); dashboard.hidden = true; loginPanel.hidden = false;
  document.querySelector('#logout').hidden = true; document.querySelector('#verify-code').hidden = true;
}
document.querySelector('#request-code').addEventListener('submit', async e => {
  e.preventDefault(); setMessage(loginMessage, 'Sending a one-time code…');
  try { await requestCode(safeEmail(document.querySelector('#admin-email').value)); document.querySelector('#verify-code').hidden = false; setMessage(loginMessage, 'Code sent to that email if it belongs to an approved Supabase account.'); }
  catch (err) { setMessage(loginMessage, err.message); }
});
document.querySelector('#verify-code').addEventListener('submit', async e => {
  e.preventDefault(); setMessage(loginMessage, 'Checking code…');
  try { await verifyCode(safeEmail(document.querySelector('#admin-email').value), document.querySelector('#admin-code').value.trim()); await loadDashboard(); }
  catch (err) { setMessage(loginMessage, err.message); }
});
document.querySelector('#logout').addEventListener('click', signOut);
document.querySelector('#filter-visitors').addEventListener('click', renderVisitors);
document.querySelector('#filter-readers').addEventListener('click', renderReaders);
document.querySelectorAll('.admin-tabs button').forEach(btn => btn.addEventListener('click', () => {
  activeTab = btn.dataset.panel;
  document.querySelectorAll('.admin-tabs button').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelector('#visitors-panel').hidden = activeTab !== 'visitors';
  document.querySelector('#readers-panel').hidden = activeTab !== 'readers';
}));
function csvEscape(v) { return `"${String(v ?? '').replaceAll('"', '""')}"`; }
document.querySelector('#export-csv').addEventListener('click', () => {
  const rows = activeTab === 'readers' ? allReaders.map(r => [r.reader_name, r.book_title, r.started_at, r.last_activity_at, r.duration_seconds]) : allVisits.map(r => [r.visitor_id, r.page_path, r.visited_at, r.device_type, r.browser_type, r.country, r.city]);
  const columns = activeTab === 'readers' ? ['Reader name', 'Book', 'Started at', 'Last activity', 'Approx seconds'] : ['Anonymous visitor ID', 'Page', 'Visited at', 'Device', 'Browser', 'Country', 'City'];
  const blob = new Blob([[columns, ...rows].map(r => r.map(csvEscape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `endless-scroll-${activeTab}.csv`; a.click(); URL.revokeObjectURL(a.href);
});
function acceptEmailLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const accessToken = params.get('access_token'), refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) return false;
  const expiresAt = Number(params.get('expires_at')) * 1000 || Date.now() + Number(params.get('expires_in') || 3600) * 1000;
  session = { access_token: accessToken, refresh_token: refreshToken, expires_at: expiresAt };
  localStorage.setItem(sessionKey, JSON.stringify(session));
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  return true;
}
try {
  const fromEmailLink = acceptEmailLink();
  if (!fromEmailLink) session = JSON.parse(localStorage.getItem(sessionKey) || 'null');
  if (session) loadDashboard();
} catch { signOut(); }
