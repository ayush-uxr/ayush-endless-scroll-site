import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

const api = `${SUPABASE_URL}/rest/v1`;
const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, 'Content-Type': 'application/json' };
const safeId = () => crypto.randomUUID();
async function insert(table, row) {
  const response = await fetch(`${api}/${table}`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!response.ok) throw new Error(`Save failed (${response.status})`);
}

// Cover controls and the requested one-second page-turn transition.
const coverView = document.querySelector('#cover-view');
let coverSide = 'front', flipping = false;
function setCover(which) {
  coverSide = which; coverView.src = which === 'back' ? 'back-cover.png' : 'front-cover.jpg';
  coverView.alt = `The Endless Scroll ${which} cover`;
  document.querySelector('#view-front').classList.toggle('selected', which === 'front');
  document.querySelector('#view-back').classList.toggle('selected', which === 'back');
}
function showCover(which) {
  if (flipping || which === coverSide) return;
  flipping = true; coverView.classList.add('turning');
  setTimeout(() => setCover(which), 500);
  setTimeout(() => { coverView.classList.remove('turning'); flipping = false; }, 1000);
}
document.querySelector('#view-front').addEventListener('click', () => showCover('front'));
document.querySelector('#view-back').addEventListener('click', () => showCover('back'));
setInterval(() => showCover(coverSide === 'front' ? 'back' : 'front'), 4000);
document.querySelector('.menu').addEventListener('click', () => document.querySelector('.masthead nav').classList.toggle('nav-open'));

// Optional first-party analytics: the anonymous identifier exists only after opt-in.
const consentKey = 'endlessScroll.analyticsConsent';
const notice = document.querySelector('#analytics-notice');
if (!localStorage.getItem(consentKey)) notice.hidden = false;
document.querySelector('#allow-analytics').addEventListener('click', () => {
  localStorage.setItem(consentKey, 'yes'); notice.hidden = true; trackPage();
});
document.querySelector('#deny-analytics').addEventListener('click', () => {
  localStorage.setItem(consentKey, 'no'); notice.hidden = true;
});
function visitorId() {
  let id = localStorage.getItem('endlessScroll.visitorId');
  if (!id) { id = safeId(); localStorage.setItem('endlessScroll.visitorId', id); }
  return id;
}
function deviceType() {
  const ua = navigator.userAgent;
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}
function browserType() {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Edge'; if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome'; if (/Safari\//.test(ua)) return 'Safari';
  return 'Other';
}
let lastTracked = '';
function trackPage() {
  if (localStorage.getItem(consentKey) !== 'yes') return;
  const page = `${location.pathname}${location.hash || ''}`.slice(0, 180);
  if (page === lastTracked) return; lastTracked = page;
  insert('page_views', { visitor_id: visitorId(), page_path: page, device_type: deviceType(), browser_type: browserType() }).catch(() => {});
}
trackPage();
addEventListener('hashchange', trackPage);

// Name collection and PDF session timing. Page-level close events update only the
// random session UUID; the PDF viewer itself does not expose reliable page numbers.
const nameDialog = document.querySelector('#reader-name-dialog');
const readerForm = document.querySelector('#reader-name-form');
const viewer = document.querySelector('#reader-viewer');
const errorBox = readerForm.querySelector('.form-error');
let activeSession = null, sessionStartedAt = 0, durationTimer = null;
document.querySelector('#read-free').addEventListener('click', () => { errorBox.textContent = ''; nameDialog.showModal(); });
document.querySelector('.dialog-close').addEventListener('click', () => nameDialog.close());
function sendSessionUpdate(keepalive = false) {
  if (!activeSession) return;
  const elapsed = Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000));
  const body = JSON.stringify({ last_activity_at: new Date().toISOString(), duration_seconds: Math.min(elapsed, 86400) });
  fetch(`${api}/reader_sessions?id=eq.${encodeURIComponent(activeSession)}`, {
    method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body, keepalive
  }).catch(() => {});
}
readerForm.addEventListener('submit', async event => {
  event.preventDefault(); errorBox.textContent = '';
  if (!readerForm.reportValidity()) return;
  const name = readerForm.elements.reader_name.value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80) { errorBox.textContent = 'Please enter a valid name.'; return; }
  const session = safeId();
  try {
    await insert('reader_sessions', { id: session, reader_name: name, book_title: 'The Endless Scroll: The Psychology of Scrolling' });
    activeSession = session; sessionStartedAt = Date.now();
    nameDialog.close();
    document.querySelector('#book-pdf').src = 'the-endless-scroll.pdf#toolbar=1';
    viewer.showModal();
    durationTimer = setInterval(() => sendSessionUpdate(), 30000);
  } catch {
    errorBox.textContent = 'Could not save your reading session. Please try again in a moment.';
  }
});
function closeReader() {
  if (!activeSession) return;
  sendSessionUpdate(); clearInterval(durationTimer); activeSession = null;
  document.querySelector('#book-pdf').src = 'about:blank'; viewer.close();
}
document.querySelector('#close-reader').addEventListener('click', closeReader);
viewer.addEventListener('close', () => { if (activeSession) closeReader(); });
document.addEventListener('visibilitychange', () => { if (activeSession && document.visibilityState === 'hidden') sendSessionUpdate(true); });
addEventListener('pagehide', () => sendSessionUpdate(true));
