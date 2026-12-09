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
const pdfUrl = new URL('the-endless-scroll.pdf', document.baseURI).href;
const pdfPages = document.querySelector('#pdf-pages');
const pdfStatus = document.querySelector('#pdf-status');
const pdfStatusText = pdfStatus.querySelector('span:last-child');
const pdfError = document.querySelector('#pdf-error');
for (const link of document.querySelectorAll('#open-pdf, #download-pdf, #open-pdf-error, #download-pdf-error')) link.href = pdfUrl;
if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.js', document.baseURI).href;
let currentPdf = null, renderObserver = null, renderGeneration = 0;
function showPdfError() {
  pdfStatus.hidden = true;
  pdfError.hidden = false;
}
async function renderBookPDF() {
  const generation = ++renderGeneration;
  pdfPages.replaceChildren(); pdfError.hidden = true; pdfStatus.hidden = false;
  pdfStatusText.textContent = 'Loading the book…';
  if (!window.pdfjsLib) { showPdfError(); return; }
  try {
    const loadingTask = window.pdfjsLib.getDocument({ url: pdfUrl, rangeChunkSize: 65536 });
    loadingTask.onProgress = ({ loaded, total }) => {
      if (generation !== renderGeneration || !total) return;
      const percent = Math.min(99, Math.round(loaded / total * 100));
      pdfStatusText.textContent = `Loading the book… ${percent}%`;
    };
    const pdf = await loadingTask.promise;
    if (generation !== renderGeneration) { await pdf.destroy(); return; }
    currentPdf = pdf;
    const firstPage = await pdf.getPage(1);
    const firstViewport = firstPage.getViewport({ scale: 1 });
    pdfPages.style.setProperty('--pdf-ratio', `${firstViewport.width} / ${firstViewport.height}`);
    pdfPages.setAttribute('aria-label', `${pdf.numPages} pages of The Endless Scroll`);
    const pageNodes = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = document.createElement('section');
      page.className = 'pdf-page'; page.setAttribute('aria-label', `Page ${number} of ${pdf.numPages}`);
      page.dataset.pageNumber = String(number);
      pageNodes.push(page); pdfPages.append(page);
    }
    if (renderObserver) renderObserver.disconnect();
    renderObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const node = entry.target;
        if (entry.isIntersecting && !node.dataset.rendered && !node.dataset.rendering) {
          node.dataset.rendering = 'true';
          drawPdfPage(pdf, node, Number(node.dataset.pageNumber), generation);
        } else if (!entry.isIntersecting && node.dataset.rendered) {
          node.querySelector('canvas')?.remove();
          delete node.dataset.rendered;
        }
      }
    }, { root: pdfPages, rootMargin: '900px 0px', threshold: 0 });
    pageNodes.forEach(node => renderObserver.observe(node));
    pageNodes[0].dataset.rendering = 'true';
    drawPdfPage(pdf, pageNodes[0], 1, generation);
  } catch (error) {
    console.error('PDF reader failed to load:', error);
    showPdfError();
  }
}
async function drawPdfPage(pdf, node, pageNumber, generation) {
  try {
    const page = await pdf.getPage(pageNumber);
    if (generation !== renderGeneration || !viewer.open) return;
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, Math.max(.5, (pdfPages.clientWidth - 24) / base.width));
    const viewport = page.getViewport({ scale });
    node.style.aspectRatio = `${base.width} / ${base.height}`;
    const canvas = document.createElement('canvas');
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.ceil(viewport.width * dpr); canvas.height = Math.ceil(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`; canvas.style.height = `${viewport.height}px`;
    const context = canvas.getContext('2d', { alpha: false });
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    node.replaceChildren(canvas);
    await page.render({ canvasContext: context, viewport }).promise;
    if (generation === renderGeneration) { node.dataset.rendered = 'true'; delete node.dataset.rendering; }
    if (pageNumber === 1 && generation === renderGeneration) pdfStatus.hidden = true;
  } catch (error) {
    delete node.dataset.rendering;
    if (generation === renderGeneration) { console.error(`Could not render PDF page ${pageNumber}:`, error); showPdfError(); }
  }
}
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
    viewer.showModal();
    await renderBookPDF();
    durationTimer = setInterval(() => sendSessionUpdate(), 30000);
  } catch {
    errorBox.textContent = 'Could not save your reading session. Please try again in a moment.';
  }
});
function closeReader() {
  if (activeSession) { sendSessionUpdate(); clearInterval(durationTimer); activeSession = null; }
  renderGeneration++;
  renderObserver?.disconnect(); renderObserver = null;
  if (currentPdf) { currentPdf.destroy().catch(() => {}); currentPdf = null; }
  pdfPages.replaceChildren(); pdfError.hidden = true; pdfStatus.hidden = false; pdfStatusText.textContent = 'Loading the book…';
  if (viewer.open) viewer.close();
}
document.querySelector('#close-reader').addEventListener('click', closeReader);
viewer.addEventListener('close', () => { if (activeSession) closeReader(); });
document.addEventListener('visibilitychange', () => { if (activeSession && document.visibilityState === 'hidden') sendSessionUpdate(true); });
addEventListener('pagehide', () => sendSessionUpdate(true));

// Paperback checkout: COD or UPI intent with a UTR for manual verification.
const orderDialog = document.querySelector('#order-dialog');
const orderForm = document.querySelector('#order-form');
const orderError = orderForm.querySelector('.form-error');
const qtyInput = orderForm.elements.quantity;
const paymentRadios = orderForm.querySelectorAll('input[name="payment_method"]');
function orderQuantity() { return Math.min(5, Math.max(1, Number.parseInt(qtyInput.value, 10) || 1)); }
function updateOrderTotal() {
  const amount = orderQuantity() * 399;
  document.querySelector('#order-total').textContent = `₹${amount.toLocaleString('en-IN')}`;
  document.querySelector('#upi-amount').textContent = `₹${amount.toLocaleString('en-IN')}`;
  const payLink = new URL('upi://pay');
  payLink.search = new URLSearchParams({ pa: '9102575373@fam', pn: 'Ayush Ranjan', tn: 'The Endless Scroll paperback', cu: 'INR', am: String(amount) }).toString();
  document.querySelector('#upi-pay-link').href = payLink.toString();
}
function updatePaymentChoice() {
  const upi = orderForm.elements.payment_method.value === 'upi';
  document.querySelector('#upi-instructions').hidden = !upi;
  document.querySelector('#submit-order').textContent = upi ? 'Submit UPI order for verification' : 'Place COD order';
  orderForm.elements.utr.required = upi;
}
document.querySelector('#start-order').addEventListener('click', () => {
  orderError.textContent = ''; updateOrderTotal(); updatePaymentChoice(); orderDialog.showModal();
});
orderDialog.querySelector('.dialog-close').addEventListener('click', () => orderDialog.close());
qtyInput.addEventListener('input', updateOrderTotal);
paymentRadios.forEach(radio => radio.addEventListener('change', updatePaymentChoice));
orderForm.addEventListener('submit', async event => {
  event.preventDefault(); orderError.textContent = '';
  if (!orderForm.reportValidity()) return;
  const f = orderForm.elements, quantity = orderQuantity(), payment = f.payment_method.value;
  const name = f.customer_name.value.trim().replace(/\s+/g, ' ');
  const address = f.address.value.trim().replace(/\s+/g, ' ');
  const city = f.city.value.trim().replace(/\s+/g, ' '), state = f.state.value.trim().replace(/\s+/g, ' ');
  const phone = f.phone.value.trim(), pincode = f.pincode.value.trim();
  const utr = f.utr.value.trim().toUpperCase();
  if (payment === 'upi' && !/^[A-Z0-9]{6,30}$/.test(utr)) { orderError.textContent = 'Enter the UTR shown by your UPI app after paying.'; return; }
  const button = document.querySelector('#submit-order'); button.disabled = true;
  button.textContent = payment === 'cod' ? 'Saving order…' : 'Submitting for verification…';
  try {
    const response = await fetch(`${api}/book_orders`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ customer_name: name, phone, email: f.email.value.trim() || null, address, city, state, pincode, quantity, amount: quantity * 399, payment_method: payment, utr: payment === 'upi' ? utr : null })
    });
    if (!response.ok) throw new Error('Order could not be saved. Please check your details and try again.');
    const [order] = await response.json();
    orderDialog.close(); orderForm.reset(); updateOrderTotal(); updatePaymentChoice();
    alert(payment === 'upi' ? `Order ${order.order_no} submitted. Payment will be confirmed after the UTR is checked.` : `COD order ${order.order_no} placed. Ayush will confirm it before dispatch.`);
  } catch (error) {
    orderError.textContent = error.message || 'Could not place the order. Please try again.';
  } finally {
    button.disabled = false; updatePaymentChoice();
  }
});
