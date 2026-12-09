import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';
const root = `${SUPABASE_URL}/rest/v1`, auth = `${SUPABASE_URL}/auth/v1`;
const keyHeaders = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' };
const loginPanel = document.querySelector('#login-panel'), dashboard = document.querySelector('#dashboard');
const loginMessage = document.querySelector('#login-message'), dashboardMessage = document.querySelector('#dashboard-message');
let session = null, allVisits = [], allReaders = [], allOrders = [], activeTab = 'visitors';
const sessionKey = 'endlessScroll.adminSession';
function setMessage(el, text) { el.textContent = text; }
function safeEmail(value) { return value.trim().toLowerCase(); }
async function signInWithPassword(email, password) {
  const res = await fetch(`${auth}/token?grant_type=password`, { method: 'POST', headers: keyHeaders, body: JSON.stringify({ email, password }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('Email or password was not accepted. Check both and try again.');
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
function renderOrders() {
  const tbody = document.querySelector('#order-rows'); tbody.replaceChildren();
  document.querySelector('#order-count').textContent = allOrders.length.toLocaleString('en-IN');
  document.querySelector('#pending-payment-count').textContent = allOrders.filter(o => o.payment_method === 'upi' && o.payment_status === 'pending').length.toLocaleString('en-IN');
  document.querySelector('#cod-order-count').textContent = allOrders.filter(o => o.payment_method === 'cod').length.toLocaleString('en-IN');
  document.querySelector('#confirmed-order-count').textContent = allOrders.filter(o => ['confirmed','processing','shipped','delivered'].includes(o.order_status)).length.toLocaleString('en-IN');
  const textCell = (tr, value) => { const td = tr.insertCell(); td.textContent = value == null || value === '' ? '—' : String(value); return td; };
  const selectCell = (tr, id, field, value, choices) => {
    const td = tr.insertCell(), select = document.createElement('select');
    select.dataset.orderId = id; select.dataset.orderField = field; select.setAttribute('aria-label', `${field} for order`);
    choices.forEach(([v, label]) => { const option = document.createElement('option'); option.value = v; option.textContent = label; select.append(option); });
    select.value = value; td.append(select);
  };
  for (const o of allOrders) {
    const tr = tbody.insertRow();
    textCell(tr, `${o.order_no}\n${timeText(o.created_at)}`);
    textCell(tr, `${o.customer_name}\n${o.phone}${o.email ? `\n${o.email}` : ''}`);
    textCell(tr, `${o.address}, ${o.city}, ${o.state} ${o.pincode}`);
    textCell(tr, `${o.quantity} × ₹399\n₹${Number(o.amount).toLocaleString('en-IN')}`);
    textCell(tr, `${o.payment_method.toUpperCase()}\n${o.utr || (o.payment_method === 'cod' ? 'Pay on delivery' : 'No UTR')}`);
    selectCell(tr, o.id, 'payment_status', o.payment_status, [['pending','Pending'],['verified','Verified'],['rejected','Rejected'],['not_required','Not required']]);
    selectCell(tr, o.id, 'order_status', o.order_status, [['new','New order'],['confirmed','Confirmed'],['processing','Processing'],['shipped','Shipped'],['delivered','Delivered'],['cancelled','Cancelled']]);
  }
}
document.querySelector('#order-rows').addEventListener('change', async event => {
  const control = event.target;
  if (!(control instanceof HTMLSelectElement) || !control.dataset.orderId || !control.dataset.orderField) return;
  control.disabled = true;
  try {
    const body = { [control.dataset.orderField]: control.value };
    const res = await adminFetch(`book_orders?id=eq.${encodeURIComponent(control.dataset.orderId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('Could not save this order update.');
    const row = allOrders.find(o => o.id === control.dataset.orderId); if (row) Object.assign(row, body);
    renderOrders(); setMessage(dashboardMessage, 'Order updated.');
  } catch (e) { setMessage(dashboardMessage, e.message); renderOrders(); }
});
async function loadDashboard() {
  setMessage(dashboardMessage, 'Loading saved records…');
  try {
    await confirmAdmin();
    [allVisits, allReaders, allOrders] = await Promise.all([
      allRows('page_views', 'visitor_id,page_path,visited_at,device_type,browser_type,country,city', 'visited_at.desc'),
      allRows('reader_sessions', 'id,reader_name,book_title,started_at,last_activity_at,duration_seconds', 'started_at.desc'),
      allRows('book_orders', 'id,order_no,customer_name,phone,email,address,city,state,pincode,quantity,amount,payment_method,utr,payment_status,order_status,created_at', 'created_at.desc')
    ]);
    loginPanel.hidden = true; dashboard.hidden = false; document.querySelector('#logout').hidden = false;
    renderVisitors(); renderReaders(); renderOrders(); setMessage(dashboardMessage, '');
  } catch (e) { setMessage(dashboardMessage, e.message); }
}
function signOut() {
  session = null; localStorage.removeItem(sessionKey); dashboard.hidden = true; loginPanel.hidden = false;
  document.querySelector('#logout').hidden = true;
}
document.querySelector('#admin-login').addEventListener('submit', async e => {
  e.preventDefault(); setMessage(loginMessage, 'Checking sign-in…');
  const button = e.currentTarget.querySelector('button[type="submit"]'); button.disabled = true;
  try { await signInWithPassword(safeEmail(document.querySelector('#admin-email').value), document.querySelector('#admin-password').value); await loadDashboard(); }
  catch (err) { setMessage(loginMessage, err.message); }
  finally { button.disabled = false; }
});
document.querySelector('#logout').addEventListener('click', signOut);
document.querySelector('#filter-visitors').addEventListener('click', renderVisitors);
document.querySelector('#filter-readers').addEventListener('click', renderReaders);
document.querySelectorAll('.admin-tabs button').forEach(btn => btn.addEventListener('click', () => {
  activeTab = btn.dataset.panel;
  document.querySelectorAll('.admin-tabs button').forEach(b => b.classList.toggle('active', b === btn));
  for (const panel of ['visitors','readers','orders']) document.querySelector(`#${panel}-panel`).hidden = activeTab !== panel;
}));
function csvEscape(v) { return `"${String(v ?? '').replaceAll('"', '""')}"`; }
document.querySelector('#export-csv').addEventListener('click', () => {
  const rows = activeTab === 'readers' ? allReaders.map(r => [r.reader_name, r.book_title, r.started_at, r.last_activity_at, r.duration_seconds]) : activeTab === 'orders' ? allOrders.map(o => [o.order_no,o.customer_name,o.phone,o.email,o.address,o.city,o.state,o.pincode,o.quantity,o.amount,o.payment_method,o.utr,o.payment_status,o.order_status,o.created_at]) : allVisits.map(r => [r.visitor_id, r.page_path, r.visited_at, r.device_type, r.browser_type, r.country, r.city]);
  const columns = activeTab === 'readers' ? ['Reader name', 'Book', 'Started at', 'Last activity', 'Approx seconds'] : activeTab === 'orders' ? ['Order ID','Customer','Phone','Email','Address','City','State','PIN','Quantity','Amount','Payment method','UTR','Payment status','Order status','Created'] : ['Anonymous visitor ID', 'Page', 'Visited at', 'Device', 'Browser', 'Country', 'City'];
  const blob = new Blob([[columns, ...rows].map(r => r.map(csvEscape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `endless-scroll-${activeTab}.csv`; a.click(); URL.revokeObjectURL(a.href);
});
try {
  if (location.hash) history.replaceState(null, '', `${location.pathname}${location.search}`);
  session = JSON.parse(localStorage.getItem(sessionKey) || 'null');
  if (session) loadDashboard();
} catch { signOut(); }
