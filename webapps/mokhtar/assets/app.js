/* مفتاح أيمن، النسخة الويب ٣٫٢.
   بيقرا صفحة محفوظة أو الصفحة اللي انت عليها، ويطلع الروابط والأرقام والأكواد والملفات
   في قايمة واحدة تتقرا بالصوت، مع فتح وتحميل ونسخ ومشاركة وسجل ببحث وقراءة كود مربع.
   كل حاجة على الجهاز: مفيش صفحة ولا صورة بتتبعت لأي مكان. */

import {
  ar, scanNumbers, spellDigits, amountSpeech, parseSize, singleSize, humanSize,
  fileKind, FILE_KIND_WORD, sentences, countPhrase, logMatch,
} from './engine.js';

const $ = (id) => document.getElementById(id);

/* ---------- الصوت: التطبيق هو اللي بينطق ---------- */

const synth = window.speechSynthesis;
const tts = {
  voice: null,
  speak(text) {
    if (!text) return;
    if (!synth) return;
    const parts = sentences(text);
    if (!parts.length) return;
    this.stop();
    if (!this.voice) this.pick();
    for (const part of parts) {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = 'ar-EG';
      if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang || 'ar-EG'; }
      synth.speak(u);
    }
  },
  pick() {
    try {
      const voices = synth.getVoices() || [];
      const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
      this.voice = arabic.find((v) => /maged|majed|laila|mouna|tarik|hoda|naayf/i.test(v.name)) || arabic[0] || null;
    } catch { this.voice = null; }
  },
  stop() { try { synth.cancel(); } catch { /* تجاهل */ } },
};
if (synth) {
  tts.pick();
  if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', () => tts.pick());
}

const statusEl = $('status');
const alertEl = $('alert');
let alertTimer = 0;

/** رسالة بتتعرض على الشاشة وبتتقال بصوت التطبيق. مفيش aria-live: القناة واحدة. */
function say(msg) {
  if (statusEl) statusEl.textContent = msg || '';
  tts.speak(msg);
}

function warn(msg) {
  if (alertEl) {
    alertEl.hidden = false;
    alertEl.textContent = msg;
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => { alertEl.hidden = true; alertEl.textContent = ''; }, 12000);
  }
  tts.speak(msg);
}

const prefs = {
  get(k, d) { try { const v = localStorage.getItem('mokhtar.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mokhtar.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- استخراج العناصر ---------- */

const MAX_ITEMS = 400;
const TYPE_WORD = {
  link: 'رابط', file: 'ملف', button: 'زرار', heading: 'عنوان', field: 'خانة كتابة',
  phone: 'رقم تليفون', amount: 'مبلغ', date: 'تاريخ', code: 'كود أو رقم مرجع',
};
const NUMBER_TYPES = ['phone', 'amount', 'date', 'code'];
const LINK_TYPES = ['link', 'file', 'button', 'heading', 'field'];

function textOf(el) {
  const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  if (t) return t;
  const label = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt');
  if (label) return label.trim();
  const img = el.querySelector('img[alt]');
  if (img) return img.getAttribute('alt').trim();
  return '';
}

function nameOfUrl(url) {
  try {
    const u = new URL(url, location.href);
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
  } catch { return String(url || ''); }
}

/** النص اللي بعد العنصر جوه أبوه، زي «اسم الملف» وبعده «٥٫٢ ميجا». */
function textAfter(el, stop) {
  let out = '';
  let n = el.nextSibling;
  while (n && out.length < 140) {
    if (n.nodeType === 3) out += ` ${n.nodeValue || ''}`;
    else if (n.nodeType === 1) out += ` ${n.textContent || ''}`;
    n = n.nextSibling;
    if (n === stop) break;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * الحجم من نص الرابط نفسه، أو من اللي جنبه على الصفحة، أو من سطره لو فيه حجم واحد بس.
 * لو مش متأكدين بنرجع -1 والتطبيق بيقول «الحجم مش ظاهر في الصفحة» — الحجم الغلط أسوأ من مفيش.
 */
function sizeNear(el, text) {
  const own = parseSize(text);
  if (own > 0) return own;
  let node = el;
  for (let depth = 0; depth < 3 && node; depth += 1) {
    const parent = node.parentElement;
    if (!parent) break;
    const after = parseSize(textAfter(node, parent).slice(0, 100));
    if (after > 0) return after;
    const whole = (parent.textContent || '').replace(/\s+/g, ' ').trim();
    if (whole.length <= 300) {
      const one = singleSize(whole);
      if (one > 0) return one;
    }
    node = parent;
  }
  return -1;
}

/** العناصر المخفية مش بتتقرا: اللي مش على الشاشة مايتقالش. */
function hidden(el) {
  try { return !!el.closest('[hidden], [aria-hidden="true"]'); } catch { return false; }
}

function extract(root, baseUrl) {
  const items = [];
  const seen = new Set();
  const add = (it) => {
    if (items.length >= MAX_ITEMS) return;
    const key = `${it.type}:${String(it.text || it.href).toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(it);
  };

  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (!href || /^javascript:/i.test(href) || hidden(a)) continue;
    let abs = href;
    try { abs = new URL(href, baseUrl || location.href).href; } catch { /* سيبه زي ما هو */ }
    const text = textOf(a) || abs;
    const kind = fileKind(nameOfUrl(abs)) || fileKind(text);
    if (kind) add({ type: 'file', text, href: abs, size: sizeNear(a, text), kind });
    else add({ type: 'link', text, href: abs });
  }

  for (const b of root.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]')) {
    if (hidden(b)) continue;
    add({ type: 'button', text: textOf(b) || b.value || 'زرار', href: '' });
  }
  for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')) {
    if (hidden(h)) continue;
    add({ type: 'heading', text: textOf(h), href: '', level: /^H[1-6]$/.test(h.tagName) ? Number(h.tagName[1]) : 0 });
  }
  for (const f of root.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')) {
    const label = f.labels && f.labels.length ? f.labels[0].innerText : '';
    if (hidden(f)) continue;
    const name = (label || f.getAttribute('aria-label') || f.getAttribute('placeholder') || f.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
    if (name) add({ type: 'field', text: name, href: '' });
  }

  // الأرقام والأكواد والتواريخ والمبالغ وأسماء الملفات من نص الصفحة
  const pageText = (root.innerText || root.textContent || '').replace(/[ \t]+/g, ' ');
  for (const m of scanNumbers(pageText)) {
    if (m.kind === 'link') continue;
    if (m.kind === 'file') {
      if (items.length >= MAX_ITEMS) break;
      const around = pageText.slice(Math.max(0, m.start - 40), m.end + 60);
      add({ type: 'file', text: m.value, href: '', size: singleSize(around), kind: fileKind(m.value) });
      continue;
    }
    add({ type: m.kind, text: m.value, href: '' });
  }
  return items;
}

function countOf(items, type) { return items.filter((it) => it.type === type).length; }

function sectionOf(type) { return NUMBER_TYPES.includes(type) ? 'numbers' : 'links'; }

function countsSentence(items) {
  const links = items.filter((it) => sectionOf(it.type) === 'links').length;
  const numbers = items.filter((it) => sectionOf(it.type) === 'numbers').length;
  if (!items.length) return 'مالقيتش حاجة في الصفحة دي.';
  const parts = [];
  if (links) parts.push(countPhrase(links, ['عنصر', 'عنصرين', 'عناصر', 'عنصر']));
  if (numbers) parts.push(countPhrase(numbers, ['رقم', 'رقمين', 'أرقام', 'رقم']));
  const tail = items.length >= MAX_ITEMS ? ` (وقفت عند أول ${ar(MAX_ITEMS)} عنصر)` : '';
  return `الصفحة فيها ${parts.join(' و')}${tail}.`;
}

/* ---------- السجل ---------- */

const LOG_KEY = 'mokhtar.log';
const LOG_MAX = 300;

function logLoad() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function logSave(list) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, LOG_MAX))); } catch { /* تجاهل */ }
}

let logEntries = logLoad();

function logAdd(action, item, value) {
  const entry = {
    at: Date.now(),
    action,
    kind: item ? item.type : 'code',
    text: item ? item.text : '',
    value: value || (item ? (item.href || item.text) : ''),
    where: pageName || 'الصفحة',
  };
  logEntries = [entry, ...logEntries].slice(0, LOG_MAX);
  logSave(logEntries);
  renderLog();
}

function whenText(at) {
  try {
    return new Date(at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
  } catch { return ''; }
}

/* ---------- العرض ---------- */

let allItems = [];
let pageName = '';
let section = 'links';
let logQuery = '';

const listEl = $('list');
const resultEl = $('result');

function rowLabel(it) {
  if (it.type === 'code') return spellDigits(it.text);
  if (it.type === 'amount') return amountSpeech(it.text);
  return it.text;
}

function metaLine(it) {
  if (it.type === 'link') return `رابط: ${it.href}`;
  if (it.type === 'file') {
    const word = FILE_KIND_WORD[it.kind] || 'ملف';
    const size = it.size > 0 ? humanSize(it.size) : 'الحجم مش ظاهر في الصفحة';
    const name = it.text || nameOfUrl(it.href);
    return `ملف ${word}: ${name}، ${size}`;
  }
  if (it.type === 'heading' && it.level) return `عنوان ${ar(it.level)}`;
  return TYPE_WORD[it.type] || '';
}

function checkedTypes() {
  return {
    link: $('f-link').checked, file: $('f-file').checked, button: $('f-button').checked,
    heading: $('f-heading').checked, field: $('f-field').checked,
    phone: $('f-phone').checked, amount: $('f-amount').checked, code: $('f-code').checked,
    date: $('f-date').checked,
  };
}

function visibleItems() {
  const q = ($('q').value || '').trim().toLowerCase();
  const on = checkedTypes();
  return allItems.filter((it) => {
    if (sectionOf(it.type) !== section) return false;
    if (!on[it.type]) return false;
    if (q && !`${it.text} ${it.href}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function button(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls || 'btn';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function render() {
  if (!listEl) return;
  const shown = visibleItems();
  listEl.textContent = '';

  const total = allItems.filter((it) => sectionOf(it.type) === section).length;
  $('count-line').textContent = total
    ? `${ar(shown.length)} من ${ar(total)} ${section === 'numbers' ? 'رقم' : 'عنصر'}`
    : '';

  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = total
      ? 'مفيش عناصر مطابقة للبحث ده. غيّر الكلمة أو رجّع المربعات.'
      : (section === 'numbers' ? 'مفيش أرقام ولا أكواد ولا مبالغ في اللي فتحته. جرّب قسم الروابط.' : 'مفيش روابط ولا ملفات في اللي فتحته. جرّب قسم الأرقام.');
    listEl.appendChild(p);
    return;
  }

  let index = 0;
  for (const it of shown) {
    index += 1;
    const card = document.createElement('div');
    card.className = 'card';

    const h = document.createElement('h3');
    h.textContent = `${ar(index)}. ${rowLabel(it)}`;
    card.appendChild(h);

    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = metaLine(it);
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'actions';

    if (it.type === 'link' && /^(https?|mailto|tel):/i.test(it.href)) {
      const open = document.createElement('a');
      open.className = 'btn primary';
      open.href = it.href;
      open.target = '_blank';
      open.rel = 'noopener';
      open.textContent = 'افتح';
      open.addEventListener('click', () => logAdd('فتح', it));
      actions.appendChild(open);
    }

    if (it.type === 'file' && it.href) {
      const dl = document.createElement('a');
      dl.className = 'btn primary';
      dl.href = it.href;
      dl.setAttribute('download', nameOfUrl(it.href) || 'file');
      dl.textContent = 'تحميل';
      dl.addEventListener('click', () => logAdd('تحميل', it));
      actions.appendChild(dl);
      if (/^https?:/i.test(it.href)) {
        const open = document.createElement('a');
        open.className = 'btn';
        open.href = it.href;
        open.target = '_blank';
        open.rel = 'noopener';
        open.textContent = 'افتح';
        open.addEventListener('click', () => logAdd('فتح', it));
        actions.appendChild(open);
      }
    }

    if (it.type === 'phone') {
      const call = document.createElement('a');
      call.className = 'btn primary';
      call.href = `tel:${it.text.replace(/\s/g, '')}`;
      call.textContent = 'اتصل';
      call.addEventListener('click', () => logAdd('فتح', it));
      actions.appendChild(call);
    }

    const value = it.href || it.text;
    actions.appendChild(button('انسخ', 'btn', () => copyText(value, it)));
    if (navigator.share) {
      actions.appendChild(button('شارك', 'btn', () => shareItem(it)));
    }
    actions.appendChild(button('اسمع', 'btn', () => tts.speak(`${rowLabel(it)}. ${metaLine(it)}`)));

    card.appendChild(actions);
    listEl.appendChild(card);
  }
}

function showPage(name, items) {
  allItems = items;
  pageName = name;
  resultEl.hidden = false;
  $('page-title').textContent = name || 'صفحة';
  $('counts').textContent = countsSentence(items);
  const numbers = items.filter((it) => sectionOf(it.type) === 'numbers').length;
  const links = items.filter((it) => sectionOf(it.type) === 'links').length;
  section = links || !numbers ? 'links' : 'numbers';
  paintSection();
  render();
  resultEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
  say(countsSentence(items));
}

function paintSection() {
  $('tab-links').setAttribute('aria-pressed', String(section === 'links'));
  $('tab-numbers').setAttribute('aria-pressed', String(section === 'numbers'));
  $('chips-links').hidden = section !== 'links';
  $('chips-numbers').hidden = section !== 'numbers';
  const links = allItems.filter((it) => sectionOf(it.type) === 'links').length;
  const numbers = allItems.filter((it) => sectionOf(it.type) === 'numbers').length;
  $('tab-links').textContent = `الروابط والأزرار: ${ar(links)}`;
  $('tab-numbers').textContent = `الأرقام: ${ar(numbers)}`;
}

/* ---------- الأفعال ---------- */

async function copyText(text, item) {
  try {
    await navigator.clipboard.writeText(text);
    if (item) logAdd('نسخ', item, text);
    say('اتنسخ.');
  } catch {
    warn('المتصفح مش سامح بالنسخ. حدّد النص وانسخه بإيدك.');
  }
}

async function shareItem(it) {
  try {
    await navigator.share({ title: pageName || 'مفتاح أيمن', text: it.href ? `${it.text}\n${it.href}` : it.text });
    logAdd('مشاركة', it);
  } catch { /* المستخدم قفل */ }
}

/* ---------- فتح صفحة محفوظة ---------- */

$('btn-file').addEventListener('click', () => $('html-input').click());

$('html-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    say('بقرا الملف…');
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const title = (doc.title || '').trim() || file.name;
    const items = extract(doc.body || doc.documentElement, null);
    if (!items.length) { warn('الملف ده مفيهوش روابط ولا أرقام ولا حاجة تتقرا.'); return; }
    showPage(title, items);
  } catch (err) {
    console.warn(err);
    warn('مقدرتش أقرا الملف. اتأكد إنه صفحة محفوظة بصيغة html.');
  }
});

$('btn-demo').addEventListener('click', () => {
  const main = document.querySelector('main');
  const items = extract(main, location.href).filter((it) => !(it.type === 'link' && /app\.js|app\.css/.test(it.href)));
  showPage('الصفحة دي', items);
});

$('btn-close').addEventListener('click', () => {
  resultEl.hidden = true;
  allItems = [];
  say('اتقفلت القايمة.');
});

$('btn-read-counts').addEventListener('click', () => tts.speak(countsSentence(allItems)));

$('btn-copy-all').addEventListener('click', () => {
  const shown = visibleItems();
  if (!shown.length) { say('مفيش حاجة تتنسخ في القسم ده.'); return; }
  const lines = [pageName, countsSentence(allItems), ''];
  let n = 0;
  for (const it of shown) {
    n += 1;
    lines.push(`${ar(n)}. [${TYPE_WORD[it.type]}] ${rowLabel(it)}${it.href ? ` — ${it.href}` : ''}`);
  }
  copyText(lines.join('\n'), null);
});

$('tab-links').addEventListener('click', () => { section = 'links'; paintSection(); render(); say('قسم الروابط.'); });
$('tab-numbers').addEventListener('click', () => { section = 'numbers'; paintSection(); render(); say('قسم الأرقام.'); });
$('filter') && $('filter').addEventListener('change', render);
$('q').addEventListener('input', render);
for (const id of ['f-link', 'f-file', 'f-button', 'f-heading', 'f-field', 'f-phone', 'f-amount', 'f-code', 'f-date']) {
  $(id).addEventListener('change', render);
}

/* ---------- السجل ---------- */

function renderLog() {
  const list = $('log-list');
  const shown = logEntries.filter((e) => logMatch(e, logQuery));
  list.textContent = '';
  $('log-count').textContent = logEntries.length
    ? `${ar(shown.length)} من ${ar(logEntries.length)} بند في السجل`
    : 'لسه مفيش حاجة في السجل. أول ما تنسخ أو تفتح أو تحمّل حاجة هتتسجل هنا.';
  for (const e of shown) {
    const card = document.createElement('div');
    card.className = 'card';
    const h = document.createElement('h3');
    h.textContent = `${e.action}: ${e.text || e.value}`;
    card.appendChild(h);
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = `${whenText(e.at)} · ${TYPE_WORD[e.kind] || ''} · ${e.where || ''}`;
    card.appendChild(meta);
    const actions = document.createElement('div');
    actions.className = 'actions';
    if (/^https?:/i.test(e.value || '')) {
      const open = document.createElement('a');
      open.className = 'btn';
      open.href = e.value;
      open.target = '_blank';
      open.rel = 'noopener';
      open.textContent = 'افتح';
      open.addEventListener('click', () => logAdd('فتح', { type: e.kind, text: e.text, href: e.value }, e.value));
      actions.appendChild(open);
    }
    if (/^tel:/i.test(e.value || '') || e.kind === 'phone') {
      const call = document.createElement('a');
      call.className = 'btn';
      call.href = `tel:${String(e.value).replace(/^tel:/, '')}`;
      call.textContent = 'اتصل';
      actions.appendChild(call);
    }
    actions.appendChild(button('انسخ', 'btn', () => copyText(e.value || e.text, null)));
    card.appendChild(actions);
    list.appendChild(card);
  }
}

$('log-q').addEventListener('input', (e) => { logQuery = e.target.value; renderLog(); });
$('btn-log-clear').addEventListener('click', () => {
  logEntries = [];
  logSave(logEntries);
  renderLog();
  say('اتمسح السجل.');
});

/* ---------- قراءة كود المربع ---------- */

let qrStream = null;
let qrTimer = 0;
let qrValue = '';
let jsqrPromise = null;

function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsqrPromise) {
    jsqrPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'assets/vendor/jsQR.js';
      s.onload = () => resolve(window.jsQR);
      s.onerror = () => reject(new Error('load failed'));
      document.head.appendChild(s);
    });
  }
  return jsqrPromise;
}

function frameOf(source, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

async function decodeSource(source, w, h) {
  if ('BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const found = await detector.detect(source);
      if (found && found.length) return found[0].rawValue;
    } catch { /* نكمّل بقراءة الصورة نفسها */ }
  }
  const jsQR = await loadJsQR();
  if (!jsQR) return null;
  const data = frameOf(source, w, h);
  const result = jsQR(data.data, w, h);
  // jsQR بيرجّع النص في data (مش text) — ده اللي بيوقع أي حد أول مرة
  return result ? (result.data || null) : null;
}

function qrStop() {
  clearInterval(qrTimer);
  qrTimer = 0;
  if (qrStream) {
    for (const track of qrStream.getTracks()) track.stop();
    qrStream = null;
  }
  $('qr-box').hidden = true;
  const video = $('qr-video');
  if (video) video.srcObject = null;
}

function qrShow(text, from) {
  qrStop();
  qrValue = text;
  $('qr-result').hidden = false;
  $('qr-result').textContent = `اللي في الكود (${from}): ${text}`;
  $('qr-actions').hidden = false;
  const open = $('qr-open');
  const openable = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(mailto|tel):/i.test(text);
  open.hidden = !openable;
  if (openable) open.href = text;
  logAdd('كود', { type: 'code', text }, text);
  say(`لقيت كود من ${from}. اللي جواه: ${text}`);
}

function qrFail(msg) {
  qrStop();
  $('qr-state').textContent = msg;
  warn(msg);
}

async function qrFromCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    qrFail('المتصفح ده مش بيدعم الكاميرا. جرّب تقرا الكود من صورة.');
    return;
  }
  try {
    // لو المستخدم ساب رسالة الإذن من غير رد، بنقول حاجة بدل ما نفضل ساكتين
    qrStream = await Promise.race([
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000)),
    ]);
  } catch (err) {
    qrFail(err && err.message === 'timeout'
      ? 'الكاميرا مستنية إذن منك. ادّي الإذن للموقع، أو اقرا الكود من صورة.'
      : 'من غير إذن الكاميرا مش هقدر أقرا. ادّي الإذن للموقع، أو اقرا الكود من صورة.');
    return;
  }
  $('qr-box').hidden = false;
  $('qr-result').hidden = true;
  $('qr-actions').hidden = true;
  const video = $('qr-video');
  video.srcObject = qrStream;
  try { await video.play(); } catch { /* بيشتغل لوحده على موبايلات كتير */ }
  $('qr-state').textContent = 'وجّه الكاميرا ناحية الكود وثبّت شوية. بقرا…';
  say('وجّه الكاميرا ناحية الكود وثبّت شوية. بقرا…');
  qrTimer = setInterval(async () => {
    if (!video.videoWidth) return;
    try {
      const text = await decodeSource(video, video.videoWidth, video.videoHeight);
      if (text) qrShow(text, 'الكاميرا');
    } catch { /* نجرّب تاني في الدورة الجاية */ }
  }, 400);
}

function qrFromImage(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = async () => {
    $('qr-state').textContent = 'بفتح الصورة وبقرا الكود اللي فيها…';
    say('بفتح الصورة وبقرا الكود اللي فيها…');
    try {
      const text = await decodeSource(img, img.width, img.height);
      if (text) qrShow(text, 'صورة');
      else qrFail('مقدرتش ألاقي كود واضح في الصورة دي. جرّب صورة أقرب أو أوضح.');
    } catch {
      qrFail('مقدرتش أقرا الصورة دي. جرّب صورة تانية.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  img.onerror = () => { URL.revokeObjectURL(url); qrFail('مقدرتش أفتح الصورة دي.'); };
  img.src = url;
}

$('btn-qr-cam').addEventListener('click', qrFromCamera);
$('btn-qr-img').addEventListener('click', () => $('qr-input').click());
$('qr-input').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) qrFromImage(file);
});
$('qr-again').addEventListener('click', () => {
  qrStop();
  qrValue = '';
  $('qr-result').hidden = true;
  $('qr-actions').hidden = true;
  say('دوس على «اقرا كود من الكاميرا» أو «اقرا كود من صورة».');
});
$('qr-copy').addEventListener('click', () => { if (qrValue) copyText(qrValue, null); });

/* ---------- المفتاح على أي صفحة ---------- */

const KEY_CODE = `(function(){var T={a:'رابط',b:'زرار',h:'عنوان',f:'خانة'};var out=[];var t=function(e){return (e.innerText||e.textContent||e.getAttribute('aria-label')||e.getAttribute('title')||e.getAttribute('alt')||'').replace(/\\s+/g,' ').trim()};document.querySelectorAll('a[href]').forEach(function(a){var h=a.href;if(!h||h.indexOf('javascript:')===0)return;var x=t(a);if(x)out.push([T.a,x,h])});document.querySelectorAll('button,[role=button]').forEach(function(b){var x=t(b);if(x)out.push([T.b,x,''])});document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function(h){var x=t(h);if(x)out.push([T.h,x,''])});document.querySelectorAll('input:not([type=hidden]),select,textarea').forEach(function(f){var l=(f.labels&&f.labels[0]?f.labels[0].innerText:'')||f.getAttribute('aria-label')||f.getAttribute('placeholder')||f.getAttribute('name')||'';l=l.replace(/\\s+/g,' ').trim();if(l)out.push([T.f,l,''])});var w=window.open('','_blank');if(!w){alert('المتصفح قفل النافذة. جرّب تاني واضغط على المفتاح مرة واحدة.');return}var d=w.document;d.title='قايمة الصفحة';d.documentElement.lang='ar';d.documentElement.dir='rtl';d.body.style.cssText='font-family:system-ui,sans-serif;font-size:20px;line-height:1.8;padding:16px;max-width:900px;margin:auto';var c={};out.forEach(function(o){c[o[0]]=(c[o[0]]||0)+1});var s=Object.keys(c).map(function(k){return c[k]+' '+k}).join(' و ');d.body.innerHTML='<h1>اللي في الصفحة</h1><p>'+s+'</p><ol>'+out.map(function(o){return '<li>['+o[0]+'] '+(o[2]?'<a href="'+o[2].replace(/"/g,'&quot;')+'">'+o[1].replace(/</g,'&lt;')+'</a>':o[1].replace(/</g,'&lt;'))+'</li>'}).join('')+'</ol>'})();`;

function bookmarkletHref() {
  return 'javascript:' + encodeURIComponent(KEY_CODE);
}

$('btn-copy-key').addEventListener('click', () => copyText(bookmarkletHref(), null));
$('btn-key-help').addEventListener('click', () => {
  const box = $('key-help');
  box.hidden = !box.hidden;
  say(box.hidden ? 'اتقفلت الخطوات.' : 'خطوات التركيب ظاهرة.');
});
$('key-link').setAttribute('href', bookmarkletHref());
$('key-link').addEventListener('click', (e) => {
  if (!e.currentTarget.getAttribute('href').startsWith('javascript:')) return;
  e.preventDefault();
  warn('المتصفح بيمنع تشغيل المفتاح من هنا. انسخه وحطه في مفضّلة، أو اسحبه لشريط المفضّلة على الكمبيوتر.');
});

/* ---------- الإعدادات ---------- */

let installEvent = null;
const installBtn = $('btn-install');
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; installBtn.hidden = false; });
installBtn.addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => null);
  installEvent = null;
  installBtn.hidden = true;
});

function paintTheme() {
  const t = prefs.get('theme', '');
  if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
  else document.documentElement.removeAttribute('data-theme');
}
function paintText() {
  const large = prefs.get('text', '') === 'large';
  document.documentElement.setAttribute('data-text', large ? 'large' : 'normal');
  $('btn-text').textContent = large ? 'رجّع الخط لحجمه' : 'كبّر الخط';
}
paintTheme();
paintText();
renderLog();

$('btn-theme').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  prefs.set('theme', next);
  paintTheme();
  say(next === 'dark' ? 'الوضع الليلي شغال.' : 'الوضع النهاري شغال.');
});
$('btn-text').addEventListener('click', () => {
  const large = prefs.get('text', '') === 'large';
  prefs.set('text', large ? 'normal' : 'large');
  paintText();
  say(large ? 'رجّعت الخط لحجمه.' : 'كبّرت الخط.');
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch(() => {});
  });
}
