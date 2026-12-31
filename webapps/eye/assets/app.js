/* عين أيمن، النسخة الويب.
   كل حاجة على الجهاز: استخراج النص محليًا، والقراءة بصوت الجهاز، والأرشيف والمصاريف في المتصفح.
   مفيش أي مفتاح ولا نداء لأي خدمة خارجية. */

const $ = (id) => document.getElementById(id);
const AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (n) => String(n).replace(/[0-9]/g, (d) => AR_D[+d]);
const toLatinDigits = (s) => String(s)
  .replace(/[٠-٩]/g, (d) => String(AR_D.indexOf(d)))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

/* ---------- الحالة ---------- */

const statusEl = $('status');
const alertEl = $('alert');
let alertTimer = 0;

function say(msg) { statusEl.textContent = msg; }
function warn(msg) {
  alertEl.hidden = false;
  alertEl.textContent = msg;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { alertEl.hidden = true; alertEl.textContent = ''; }, 12000);
}
function clearWarn() { alertEl.hidden = true; alertEl.textContent = ''; }

const prefs = {
  get(k, d) { try { const v = localStorage.getItem('eye.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('eye.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- التخزين ---------- */

const DB_NAME = 'eye-web';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('archive')) db.createObjectStore('archive', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('expenses')) db.createObjectStore('expenses', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('expiring')) db.createObjectStore('expiring', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(store, value) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => res(value);
    tx.onerror = () => rej(tx.error);
  });
}
async function dbAll(store) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}
async function dbDel(store, id) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function dbClear(store) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/* ---------- الكلام ---------- */

const synth = window.speechSynthesis;
const SPEEDS = [
  { key: 'slow', label: 'بطيء', rate: 0.8 },
  { key: 'normal', label: 'عادي', rate: 1 },
  { key: 'fast', label: 'سريع', rate: 1.35 },
];
let speedIndex = Number(prefs.get('speed', 1)) || 1;

const tts = {
  voice: null,
  speaking: false,
  lastText: '',

  pickVoice() {
    if (!synth) return null;
    const voices = synth.getVoices() || [];
    const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
    if (!arabic.length) return null;
    for (const name of ['maged', 'majed', 'laila', 'mouna', 'tarik', 'hoda']) {
      const hit = arabic.find((v) => v.name.toLowerCase().includes(name));
      if (hit) return hit;
    }
    return arabic[0];
  },

  stop() {
    if (synth) synth.cancel();
    this.speaking = false;
  },

  speak(text, onEnd) {
    if (!text || !text.trim()) return;
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    this.stop();
    this.lastText = text;
    const rate = SPEEDS[speedIndex].rate;
    if (!this.voice) this.voice = this.pickVoice();
    const parts = String(text).match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
    let i = 0;
    this.speaking = true;
    const next = () => {
      if (!this.speaking || i >= parts.length) {
        this.speaking = false;
        if (onEnd) onEnd();
        return;
      }
      const piece = parts[i].trim();
      i += 1;
      if (!piece) { next(); return; }
      const u = new SpeechSynthesisUtterance(piece);
      u.lang = 'ar-EG';
      if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang || 'ar-EG'; }
      u.rate = rate;
      u.onend = next;
      u.onerror = () => { this.speaking = false; };
      synth.speak(u);
    };
    next();
  },

  repeat() {
    if (!this.lastText) { say('مفيش حاجة اتقالت لسه.'); return; }
    this.speak(this.lastText);
  },
};

/* ---------- استخراج النص من الصورة (OCR) ---------- */

let ocrWorker = null;

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  say('بجهّز القارئ على الجهاز… أول مرة بس.');
  if (!window.Tesseract) {
    await import('../vendor/tesseract/tesseract.min.js');
  }
  const T = window.Tesseract;
  if (!T) throw new Error('tesseract-missing');
  const base = new URL('../vendor/', import.meta.url);
  let lastPct = -1;
  ocrWorker = await T.createWorker(['ara', 'eng'], 1, {
    workerPath: new URL('tesseract/worker.min.js', base).href,
    corePath: new URL('tesseract', base).href,
    langPath: new URL('tessdata', base).href,
    gzip: true,
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round((m.progress || 0) * 100);
        if (pct >= lastPct + 25) { lastPct = pct; say(`بقرا الصورة… ${ar(pct)}٪`); }
      }
    },
    errorHandler: (e) => console.warn('ocr', e),
  });
  return ocrWorker;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

async function prepareImage(file, maxSide = 1900) {
  let src = null;
  let w = 0;
  let h = 0;
  if (typeof createImageBitmap === 'function') {
    try { src = await createImageBitmap(file); w = src.width; h = src.height; } catch { src = null; }
  }
  if (!src) { src = await loadImage(file); w = src.naturalWidth || src.width; h = src.naturalHeight || src.height; }
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.filter = 'grayscale(1) contrast(1.15)';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  if (src.close) src.close();
  return canvas.toDataURL('image/png');
}

async function ocrFile(file) {
  const dataUrl = await prepareImage(file);
  const worker = await getOcrWorker();
  say('بقرا الصورة…');
  const { data } = await worker.recognize(dataUrl);
  const text = (data.text || '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, confidence: data.confidence || 0 };
}

/* ---------- فهم الورقة ---------- */

const MONTHS = {
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6,
  'يوليو': 7, 'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10,
  'نوفمبر': 11, 'ديسمبر': 12,
};

function parseDateFrom(str) {
  const s = toLatinDigits(str);
  const SEP = '[\\/\\-.\\[\\]|\\\\ ]';
  let m = s.match(new RegExp(`(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{2,4})`));
  if (m) {
    let [, d, mo, y] = m.map(Number);
    if (y < 100) y += 2000;
    if (d > 31) { const t = d; d = mo; mo = t; }
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return new Date(y, mo - 1, d);
  }
  m = s.match(new RegExp(`(\\d{4})\\s*${SEP}{1,3}\\s*(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{1,2})`));
  if (m) {
    const [, y, mo, d] = m.map(Number);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return new Date(y, mo - 1, d);
  }
  for (const [name, mo] of Object.entries(MONTHS)) {
    const re = new RegExp(`(\\d{1,2})\\s*${name}\\s*(\\d{4})?`);
    const hit = s.match(re);
    if (hit) {
      const d = Number(hit[1]);
      const y = hit[2] ? Number(hit[2]) : new Date().getFullYear();
      if (d >= 1 && d <= 31) return new Date(y, mo - 1, d);
    }
  }
  return null;
}

function allDates(text) {
  const out = [];
  const s = toLatinDigits(text);
  const SEP = '[\\/\\-.\\[\\]|\\\\ ]';
  const re = new RegExp(`(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{2,4})|(\\d{4})\\s*${SEP}{1,3}\\s*(\\d{1,2})\\s*${SEP}{1,3}\\s*(\\d{1,2})`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const d = parseDateFrom(m[0]);
    if (d && !Number.isNaN(d.getTime())) out.push(d);
  }
  for (const name of Object.keys(MONTHS)) {
    const re2 = new RegExp(`(\\d{1,2})\\s*${name}\\s*(\\d{4})`, 'g');
    while ((m = re2.exec(s))) {
      const d = new Date(Number(m[2]), MONTHS[name] - 1, Number(m[1]));
      if (!Number.isNaN(d.getTime())) out.push(d);
    }
  }
  return out;
}

function fmtDate(d) {
  if (!d) return '';
  return `${ar(d.getDate())}/${ar(d.getMonth() + 1)}/${ar(d.getFullYear())}`;
}

const CURRENCY = /(جنيه|ج\.?\s?م|جنية|ريال|دولار|درهم|دينار|يورو|EGP|LE|SAR|USD|AED|£|\$)/i;

function extractAmounts(text) {
  const s = toLatinDigits(text);
  const found = [];
  const re = /(\d{1,3}(?:[,\u066C]\d{3})+|\d+)(?:[.,](\d{1,2}))?/g;
  let m;
  while ((m = re.exec(s))) {
    const raw = m[0];
    const value = Number(raw.replace(/[,\u066C]/g, '').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) continue;
    const context = s.slice(Math.max(0, m.index - 25), m.index + raw.length + 25);
    const hasCurrency = CURRENCY.test(context);
    const looksMoney = hasCurrency || /[.,]\d{1,2}\b/.test(raw);
    found.push({ value, raw, context, hasCurrency, looksMoney, index: m.index });
  }
  return found;
}

function extractTotal(text) {
  const s = toLatinDigits(text);
  const lines = s.split('\n');
  for (const line of lines) {
    if (/(الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|total|amount due)/i.test(line)) {
      const amounts = extractAmounts(line);
      if (amounts.length) {
        const big = amounts.reduce((a, b) => (b.value > a.value ? b : a));
        return big.value;
      }
    }
  }
  const all = extractAmounts(text).filter((a) => a.hasCurrency || a.looksMoney);
  if (!all.length) return null;
  return all.reduce((a, b) => (b.value > a.value ? b : a)).value;
}

function extractLabeled(text, labels) {
  const s = toLatinDigits(text);
  for (const line of s.split('\n')) {
    for (const label of labels) {
      const re = new RegExp(label + '\\s*[:：\\-]?\\s*(.{2,60})', 'i');
      const hit = line.match(re);
      if (hit && hit[1].trim()) return hit[1].trim();
    }
  }
  return '';
}

function extractDocNumber(text) {
  const s = toLatinDigits(text);
  const m = s.match(/(?:رقم المستند|رقم الفاتورة|فاتورة|إيصال|ايصال|مستند|invoice|inv|no\.?|#)\s*[:：\-]?\s*([A-Za-z0-9]+(?:[-\/][A-Za-z0-9]+)*)/i);
  return m ? m[1] : '';
}

function guessKind(text, mode) {
  if (mode === 'official') {
    const map = [
      [/رخص(ة|ه)\s*(قيادة|سياقة)/, 'رخصة قيادة'],
      [/بطاق(ة|ه)\s*(الرقم|القومي|شخصية)/, 'بطاقة رقم قومي'],
      [/جواز\s*سفر/, 'جواز سفر'],
      [/شهاد(ة|ه)/, 'شهادة'],
      [/توكيل/, 'توكيل'],
      [/عقد/, 'عقد'],
      [/قسيم(ة|ه)/, 'قسيمة'],
    ];
    for (const [re, label] of map) if (re.test(text)) return label;
    return 'ورقة رسمية';
  }
  if (mode === 'doc') {
    if (/فاتورة\s*(ضريبية|مبسطة)?/.test(text)) return 'فاتورة';
    if (/إيصال|ايصال/.test(text)) return 'إيصال';
    if (/عرض\s*سعر/.test(text)) return 'عرض سعر';
    if (/أمر\s*شراء/.test(text)) return 'أمر شراء';
    return 'مستند';
  }
  return 'صورة';
}

function extractItems(text, total) {
  const s = toLatinDigits(text);
  const items = [];
  for (const line of s.split('\n')) {
    const t = line.trim();
    if (t.length < 4) continue;
    if (t.includes(':')) continue;
    if (/(الإجمالي|الاجمالي|إجمالي|المجموع|الضريبة|ضريبة|total|vat|tax|صافي|خصم)/i.test(t)) continue;
    if (!/\d+[.,]?\d*\s*(جنيه|ج\.?م)?\s*$/.test(t)) continue;
    const amounts = extractAmounts(t);
    const words = t.replace(/[\d.,\[\]|]/g, '').trim();
    if (amounts.length && words.length >= 3) {
      const value = amounts[amounts.length - 1].value;
      const label = t.replace(/[\d.,]+\s*(جنيه|ج\.?م)?\s*$/, '').replace(/[\[\]|]/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (label && value > 0 && (!total || value <= total * 1.05)) items.push({ label, value });
    }
  }
  return items.slice(0, 8);
}

function extractExpiry(text) {
  const s = toLatinDigits(text);
  const lines = s.split('\n');
  for (const line of lines) {
    if (/(تاريخ\s*الانتهاء|ينتهي|تنتهي|صالح\s*حتى|valid\s*until|expiry|exp\b)/i.test(line)) {
      const d = parseDateFrom(line);
      if (d) return d;
      const all = allDates(line);
      if (all.length) return all[0];
    }
  }
  const dates = allDates(text);
  if (dates.length) {
    const future = dates.filter((d) => d.getTime() > Date.now() - 86400000);
    if (future.length) return future.sort((a, b) => a - b)[0];
  }
  return null;
}

function analyze(text, mode) {
  awUsed();
  const kind = guessKind(text, mode);
  const amounts = extractAmounts(text);
  const total = extractTotal(text);
  const dates = allDates(text);
  const date = dates.length ? dates[0] : null;
  const docNumber = extractDocNumber(text);
  const party = extractLabeled(text, ['الطرف التاني', 'اسم العميل', 'السيد', 'السادة', 'العميل', 'اسم', 'المورد', 'إلى', 'الى', 'Mr', 'Customer']);
  const issuer = extractLabeled(text, ['الجهة', 'الجهة المصدرة', 'جهة الإصدار', 'وزارة', 'محافظة', 'الهيئة', 'الجمهورية']);
  const expiry = mode === 'official' ? extractExpiry(text) : null;
  const items = mode === 'doc' ? extractItems(text, total) : [];
  const years = new Set(dates.map((d) => String(d.getFullYear())));
  const numbers = (toLatinDigits(text).match(/\b\d{4,}\b/g) || [])
    .filter((n) => !(n.length === 4 && years.has(n)))
    .slice(0, 6);

  const lines = [];
  lines.push(`النوع: ${kind}`);
  if (total != null) lines.push(`الإجمالي: ${ar(total.toFixed(2))} جنيه`);
  if (date && !(expiry && fmtDate(expiry) === fmtDate(date))) lines.push(`التاريخ: ${fmtDate(date)}`);
  if (docNumber) lines.push(`رقم المستند: ${docNumber}`);
  if (party) lines.push(`${mode === 'official' ? 'الاسم' : 'الطرف التاني'}: ${party}`);
  if (issuer) lines.push(`الجهة: ${issuer}`);
  if (expiry) lines.push(`تاريخ الانتهاء: ${fmtDate(expiry)}`);
  if (numbers.length) {
    // الأرقام بتتقال رقم رقم، وبنعزلها LTR عشان ترتيبها ميتقلبش في العرض العربي
    const spoken = numbers.map((n) => `\u2066${n.split('').map((d) => ar(d)).join(' ')}\u2069`);
    lines.push(`الأرقام المهمة: ${spoken.join('، ')}`);
  }

  if (mode === 'doc' && items.length) {
    const sum = items.reduce((a, b) => a + b.value, 0);
    lines.push(`أهم البنود: ${items.map((i) => `${i.label} ${ar(i.value.toFixed(2))}`).join('، ')}`);
    if (total != null && sum > 0 && Math.abs(sum - total) > Math.max(1, total * 0.02)) {
      lines.push(`تحذير: مجموع البنود ${ar(sum.toFixed(2))} مش مطابق للإجمالي ${ar(total.toFixed(2))}`);
    }
  }

  if (mode === 'doc' && date) {
    const months = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24 * 30);
    if (months > 6) lines.push(`التاريخ قديم (${fmtDate(date)})`);
  }
  if (expiry) {
    const days = Math.ceil((expiry.getTime() - Date.now()) / 86400000);
    if (days < 0) lines.push(`الورقة دي منتهية (${fmtDate(expiry)})`);
    else if (days <= 7) lines.push(`الورقة هتنتهي بعد ${ar(days)} يوم`);
  }
  if (!total && !date && !docNumber && !expiry && amounts.length === 0) {
    lines.push('فيها نص، بس مش لاقي فيها مبالغ ولا تواريخ.');
  }

  return { kind, total, date, docNumber, party, issuer, expiry, items, numbers, lines };
}

/* ---------- الأرشيف ---------- */

let lastScan = null;

async function saveScan() {
  if (!lastScan) return;
  const id = 'scan-' + Date.now();
  await dbPut('archive', { id, at: Date.now(), mode: lastScan.mode, kind: lastScan.analysis.kind, text: lastScan.text, summary: lastScan.analysis.lines });
  if (lastScan.analysis.expiry) {
    await dbPut('expiring', {
      id: 'exp-' + id,
      label: lastScan.analysis.kind,
      date: lastScan.analysis.expiry.getTime(),
      at: Date.now(),
    });
  }
  say('الصورة اتحفظت في الأرشيف.');
  loadArchive();
  loadExpiring();
}

async function loadArchive() {
  const list = $('archive-list');
  const q = toLatinDigits(($('archive-q').value || '').trim());
  const all = (await dbAll('archive')).sort((a, b) => b.at - a.at);
  const items = q ? all.filter((x) => toLatinDigits(x.text).includes(q) || (x.kind || '').includes(q)) : all;
  list.textContent = '';
  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = q ? 'مفيش نتائج للبحث ده.' : 'مفيش صور محفوظة لسه. صوّر حاجة الأول.';
    list.appendChild(p);
    return;
  }
  for (const item of items.slice(0, 20)) {
    const card = document.createElement('div');
    card.className = 'card';
    const h3 = document.createElement('h3');
    h3.textContent = `${item.kind || 'صورة'}، ${new Date(item.at).toLocaleString('ar-EG')}`;
    card.appendChild(h3);
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = (item.summary || []).join(' · ').slice(0, 160);
    card.appendChild(p);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const read = document.createElement('button');
    read.className = 'btn';
    read.textContent = 'اقراها تاني';
    read.addEventListener('click', () => { tts.speak((item.summary || []).join('. ') + '. ' + item.text); say('بقرا الصورة المحفوظة.'); });
    actions.appendChild(read);
    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'امسحها';
    del.addEventListener('click', async () => { await dbDel('archive', item.id); loadArchive(); say('اتمسحت.'); });
    actions.appendChild(del);
    card.appendChild(actions);
    list.appendChild(card);
  }
}

async function loadExpiring() {
  const list = $('expiring-list');
  const all = await dbAll('expiring');
  const soon = all
    .filter((x) => (x.date - Date.now()) / 86400000 <= 30)
    .sort((a, b) => a.date - b.date);
  list.textContent = '';
  if (!soon.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'مفيش ورقة مسجلة هتنتهي في الشهر الجاي.';
    list.appendChild(p);
    return;
  }
  for (const item of soon) {
    const card = document.createElement('div');
    card.className = 'card';
    const h3 = document.createElement('h3');
    const days = Math.ceil((item.date - Date.now()) / 86400000);
    h3.textContent = `${item.label}، ${days >= 0 ? `فاضل ${ar(days)} يوم` : 'انتهت'}`;
    card.appendChild(h3);
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = `تنتهي ${fmtDate(new Date(item.date))}`;
    card.appendChild(p);
    list.appendChild(card);
  }
}

/* ---------- المصاريف ---------- */

const NUMBER_WORDS = {
  'صفر': 0, 'واحد': 1, 'واحدة': 1, 'اتنين': 2, 'اثنين': 2, 'تنين': 2, 'تلاتة': 3, 'ثلاثة': 3, 'تلاته': 3,
  'اربعة': 4, 'أربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'تمانية': 8, 'ثمانية': 8, 'تسعة': 9,
  'عشرة': 10, 'عشره': 10, 'حداشر': 11, 'حدعشر': 11, 'اتناشر': 12, 'اتنعشر': 12, 'تلاتاشر': 13, 'تلتاشر': 13,
  'اربعتاشر': 14, 'خمستاشر': 15, 'ستاشر': 16, 'سبعتاشر': 17, 'تمنتاشر': 18, 'تسعتاشر': 19,
  'عشرين': 20, 'تلاتين': 30, 'ثلاثين': 30, 'اربعين': 40, 'أربعين': 40, 'خمسين': 50, 'ستين': 60,
  'سبعين': 70, 'تمانين': 80, 'ثمانين': 80, 'تسعين': 90, 'مية': 100, 'ميه': 100, 'مائة': 100,
  'ميتين': 200, 'تلتمية': 300, 'ربعمية': 400, 'خمسمية': 500, 'خمسمائة': 500, 'ستميت': 600, 'سبعمية': 700,
  'تمنميت': 800, 'تسعمية': 900, 'ألف': 1000, 'الف': 1000, 'ألفين': 2000, 'الفين': 2000, 'مليون': 1000000,
};

function parseAmountText(text) {
  const s = String(text).trim();
  const digits = toLatinDigits(s).replace(/,/g, '');
  const dm = digits.match(/(\d+(?:\.\d{1,2})?)/);
  if (dm) {
    const v = Number(dm[1]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  const tokens = s.split(/[\s،,.]+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let matched = false;
  for (const raw of tokens) {
    const t = raw.replace(/^و/, '');
    if (NUMBER_WORDS[t] != null) {
      const v = NUMBER_WORDS[t];
      matched = true;
      if (v >= 1000) {
        current = (current || 1) * v;
        total += current;
        current = 0;
      } else if (v >= 100) {
        current = (current || 1) * v;
      } else {
        current += v;
      }
    }
  }
  total += current;
  return matched && total > 0 ? total : null;
}

function extractParty(text) {
  const m = String(text).match(/(?:لـ|ل|لصالح|للمهندس|للاستاذ|للأستاذ)\s*([\u0600-\u06FF]{3,}(?:\s+[\u0600-\u06FF]{2,})?)/);
  if (m) return m[1].trim();
  return '';
}

async function addExpense(amount, party) {
  if (!amount || amount <= 0) { warn('المبلغ مش مفهوم، اكتب رقم أكبر من صفر.'); return; }
  await dbPut('expenses', { id: 'e-' + Date.now(), at: Date.now(), amount, party: party || '' });
  say(`اتسجل المصروف: ${ar(amount.toFixed(2))} جنيه${party ? ' لـ' + party : ''}.`);
  loadExpenses();
}

function sumExpenses(list) {
  return list.reduce((a, b) => a + b.amount, 0);
}

function expensesIn(days) {
  const from = Date.now() - days * 86400000;
  return dbAll('expenses').then((all) => all.filter((x) => x.at >= from));
}

async function sayPeriod(label, days) {
  const list = await expensesIn(days);
  if (!list.length) { say(`${label} مفيش مصاريف متسجلة.`); tts.speak(`${label} مفيش مصاريف متسجلة.`); return; }
  const total = sumExpenses(list);
  const msg = `${label} صرفت ${ar(total.toFixed(2))} جنيه في ${ar(list.length)} مصروف.`;
  say(msg);
  tts.speak(msg);
}

async function sayBudget() {
  const budget = Number(prefs.get('budget', 0)) || 0;
  const month = await expensesIn(30);
  const spent = sumExpenses(month);
  if (!budget) {
    const msg = `مفيش ميزانية متحددة. صرفت ${ar(spent.toFixed(2))} جنيه في آخر ٣٠ يوم. قول «معايا ألف جنيه» عشان أحددلك ميزانية.`;
    say(msg);
    tts.speak(msg);
    return;
  }
  const left = budget - spent;
  const msg = left >= 0
    ? `صرفت ${ar(spent.toFixed(2))} من ${ar(budget.toFixed(2))}، فاضل ${ar(left.toFixed(2))} جنيه.`
    : `صرفت ${ar(spent.toFixed(2))} من ${ar(budget.toFixed(2))}، يعني عديت الميزانية بـ${ar(Math.abs(left).toFixed(2))} جنيه.`;
  say(msg);
  tts.speak(msg);
}

async function loadExpenses() {
  const list = $('exp-list');
  const all = (await dbAll('expenses')).sort((a, b) => b.at - a.at);
  list.textContent = '';
  if (!all.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'دفتر المصاريف فاضي. سجّل أول مصروف بالصوت أو بالكيبورد.';
    list.appendChild(p);
    return;
  }
  const total = sumExpenses(all);
  const head = document.createElement('p');
  head.className = 'hint';
  head.textContent = `الإجمالي: ${ar(total.toFixed(2))} جنيه في ${ar(all.length)} مصروف.`;
  list.appendChild(head);
  for (const item of all.slice(0, 20)) {
    const card = document.createElement('div');
    card.className = 'card';
    const h3 = document.createElement('h3');
    h3.textContent = `${ar(item.amount.toFixed(2))} جنيه${item.party ? ' لـ' + item.party : ''}`;
    card.appendChild(h3);
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = new Date(item.at).toLocaleString('ar-EG');
    card.appendChild(p);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'احذف القيد';
    del.addEventListener('click', async () => { await dbDel('expenses', item.id); loadExpenses(); say('اتحذف القيد.'); });
    actions.appendChild(del);
    card.appendChild(actions);
    list.appendChild(card);
  }
}

/* ---------- الصوت للمصروف ---------- */

let recognizer = null;

function voiceSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

async function startVoice() {
  $('voice-box').hidden = false;
  $('voice-hint').textContent = '';
  if (!voiceSupported()) {
    $('voice-hint').textContent = 'السماع مش متاح على المتصفح ده. استخدم الكيبورد تحت.';
    say('السماع مش متاح هنا، استخدم الكيبورد.');
    return;
  }
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognizer = new Rec();
  recognizer.lang = 'ar-EG';
  recognizer.interimResults = false;
  recognizer.maxAlternatives = 1;
  recognizer.onresult = async (event) => {
    const said = event.results[0][0].transcript;
    $('voice-hint').textContent = `سمعت: ${said}`;
    handleSpokenExpense(said);
  };
  recognizer.onerror = (e) => {
    $('voice-hint').textContent = e.error === 'not-allowed'
      ? 'الميكروفون مش مسموح. استخدم الكيبورد تحت.'
      : 'حصلت مشكلة وأنا بسمع. جرّب تاني أو استخدم الكيبورد.';
  };
  recognizer.onend = () => { say('خلص السماع.'); };
  try {
    recognizer.start();
    say('اتفضل اتكلم دلوقتي.');
  } catch {
    $('voice-hint').textContent = 'مش قادر أبدأ السماع. استخدم الكيبورد تحت.';
  }
}

async function handleSpokenExpense(said) {
  const text = String(said);
  if (/معايا|ميزانية/.test(text) && !/صرفت/.test(text)) {
    const amount = parseAmountText(text);
    if (amount) {
      prefs.set('budget', amount);
      say(`حددت ميزانية الشهر ${ar(amount)} جنيه.`);
      tts.speak(`حددت ميزانية الشهر ${ar(amount)} جنيه.`);
      return;
    }
  }
  if (/فاضل|باقي/.test(text)) { sayBudget(); return; }
  if (/صرفت كام/.test(text)) {
    if (/النهاردة|اليوم/.test(text)) sayPeriod('النهاردة', 1);
    else if (/الأسبوع|اسبوع/.test(text)) sayPeriod('الأسبوع ده', 7);
    else sayPeriod('الشهر ده', 30);
    return;
  }
  const amount = parseAmountText(text);
  if (!amount) {
    say('مش سامع المبلغ. قوله تاني ووضّح الرقم.');
    return;
  }
  const party = extractParty(text);
  await addExpense(amount, party);
}

/* ---------- المسح ---------- */

let currentMode = 'scan';

function openCamera(mode) {
  currentMode = mode;
  const input = $('cam-input');
  input.click();
}

async function handleImage(file, mode) {
  if (!file) return;
  clearWarn();
  say('بجهّز الصورة…');
  try {
    const { text, confidence } = await ocrFile(file);
    if (!text || text.replace(/\s/g, '').length < 3) {
      warn('مش قادر أقرا الصورة. قرّب الكاميرا أو حسّن الإضاءة وجرّب تاني.');
      say('الصورة مش واضحة.');
      return;
    }
    const analysis = analyze(text, mode);
    lastScan = { mode, text, analysis };
    renderResult();
    const firstLine = analysis.lines.slice(0, 4).join('. ');
    say(`خلصت. ${firstLine}`);
    tts.speak(`${firstLine}. لو عايز تسمع كل حاجة دوس «اقرا كل حاجة».`);
    if (confidence && confidence < 55) {
      warn('جودة القراءة في الصورة دي ضعيفة. جرّب تصوير أوضح لو الأرقام مهمة.');
    }
  } catch (err) {
    console.warn(err);
    warn('حصلت مشكلة وأنا بقرا الصورة. جرّب تاني.');
  }
}

const MODE_LABEL = { scan: 'صورة', doc: 'فاتورة أو مستند', official: 'ورقة رسمية' };

function renderResult() {
  if (!lastScan) return;
  $('result').hidden = false;
  $('result-mode').textContent = MODE_LABEL[lastScan.mode] || 'صورة';
  const summary = $('summary');
  summary.textContent = '';
  const h3 = document.createElement('h3');
  h3.textContent = 'الملخص';
  summary.appendChild(h3);
  const ul = document.createElement('ul');
  for (const line of lastScan.analysis.lines) {
    const li = document.createElement('li');
    li.textContent = line;
    ul.appendChild(li);
  }
  summary.appendChild(ul);
  $('text-out').textContent = lastScan.text;
  $('result').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/* ---------- ربط الأزرار ---------- */

function bind(id, event, handler) {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
}

bind('btn-scan', 'click', () => openCamera('scan'));
bind('btn-doc', 'click', () => openCamera('doc'));
bind('btn-official', 'click', () => openCamera('official'));
bind('btn-repeat', 'click', () => { tts.repeat(); say('بقرا آخر حاجة تاني.'); });
bind('btn-stop', 'click', () => { tts.stop(); say('وقفت الكلام.'); });

bind('btn-gallery', 'click', () => { currentMode = 'scan'; $('gal-input').click(); });
bind('cam-input', 'change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; handleImage(f, currentMode); });
bind('gal-input', 'change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; handleImage(f, currentMode); });

bind('btn-read-all', 'click', () => {
  if (!lastScan) return;
  const text = `${lastScan.analysis.lines.join('. ')}. النص: ${lastScan.text}`;
  tts.speak(text);
  say('بقرا الملخص والنص.');
});
bind('btn-read-text', 'click', () => { if (lastScan) { tts.speak(lastScan.text); say('بقرا النص.'); } });
bind('btn-amount', 'click', () => {
  if (!lastScan) return;
  const amounts = extractAmounts(lastScan.text);
  if (!amounts.length) { tts.speak('مش لاقي مبلغ في الورقة.'); say('مش لاقي مبلغ.'); return; }
  if (amounts.length === 1) { const m = `المبلغ ${ar(amounts[0].value.toFixed(2))} جنيه.`; tts.speak(m); say(m); return; }
  const list = amounts.slice(0, 4).map((a) => ar(a.value.toFixed(2))).join('، ');
  const m = `فيه كذا مبلغ في الورقة: ${list}. الإجمالي ${lastScan.analysis.total != null ? ar(lastScan.analysis.total.toFixed(2)) : 'مش واضح'} جنيه.`;
  tts.speak(m); say(m);
});
bind('btn-date', 'click', () => {
  if (!lastScan) return;
  const d = lastScan.analysis.date;
  const m = d ? `التاريخ ${fmtDate(d)}.` : 'مش لاقي تاريخ في الورقة.';
  tts.speak(m); say(m);
});
bind('btn-copy', 'click', async () => {
  if (!lastScan) return;
  try { await navigator.clipboard.writeText(lastScan.text); say('النص اتنسخ.'); } catch { warn('مش قادر أنسخ. اختار النص بإيدك.'); }
});
bind('btn-share', 'click', async () => {
  if (!lastScan) return;
  if (navigator.share) {
    try { await navigator.share({ title: 'نص الصورة', text: lastScan.text }); return; } catch { /* لغى */ }
  }
  try { await navigator.clipboard.writeText(lastScan.text); say('النص اتنسخ.'); } catch { warn('مش قادر أشارك.'); }
});
bind('btn-save', 'click', () => saveScan());
bind('btn-rescan', 'click', () => openCamera(currentMode));

bind('btn-voice', 'click', () => startVoice());
bind('btn-talk', 'click', () => startVoice());
bind('btn-voice-cancel', 'click', () => {
  $('voice-box').hidden = true;
  if (recognizer) { try { recognizer.abort(); } catch { /* تجاهل */ } }
  say('اتلغى.');
});
bind('btn-exp-save', 'click', async () => {
  const amount = Number($('exp-amount').value);
  const party = $('exp-party').value.trim();
  if (!amount || amount <= 0) { warn('المبلغ مش مفهوم، اكتب رقم أكبر من صفر.'); return; }
  await addExpense(amount, party);
  $('exp-amount').value = '';
  $('exp-party').value = '';
});

bind('btn-today', 'click', () => sayPeriod('النهاردة', 1));
bind('btn-week', 'click', () => sayPeriod('الأسبوع ده', 7));
bind('btn-month', 'click', () => sayPeriod('الشهر ده', 30));
bind('btn-budget', 'click', () => sayBudget());

bind('archive-q', 'input', () => loadArchive());

bind('btn-speed', 'click', () => {
  speedIndex = (speedIndex + 1) % SPEEDS.length;
  prefs.set('speed', speedIndex);
  say(`سرعة الكلام بقت ${SPEEDS[speedIndex].label}.`);
  tts.speak(`سرعة الكلام بقت ${SPEEDS[speedIndex].label}.`);
});

bind('btn-text', 'click', () => {
  const large = document.documentElement.getAttribute('data-text') === 'large';
  if (large) { document.documentElement.removeAttribute('data-text'); prefs.set('text', 'normal'); say('الخط رجع لحجمه العادي.'); }
  else { document.documentElement.setAttribute('data-text', 'large'); prefs.set('text', 'large'); say('الخط كبر.'); }
});

bind('btn-theme', 'click', () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (dark) { document.documentElement.setAttribute('data-theme', 'light'); prefs.set('theme', 'light'); say('الوضع النهاري.'); }
  else { document.documentElement.setAttribute('data-theme', 'dark'); prefs.set('theme', 'dark'); say('الوضع الليلي.'); }
});

bind('btn-clear', 'click', async () => {
  if (!window.confirm('هتمسح الأرشيف ودفتر المصاريف والتنبيهات. مش هينفع ترجعها. نكمل؟')) return;
  await dbClear('archive');
  await dbClear('expenses');
  await dbClear('expiring');
  prefs.set('budget', 0);
  say('اتمسحت كل البيانات.');
  loadArchive(); loadExpenses(); loadExpiring();
});

/* ---------- التركيب ---------- */

function setupInstall() {
  const btn = $('btn-install');
  const hint = $('install-hint');
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) {
    hint.hidden = false;
    hint.textContent = 'على الآيفون والآيباد: دوس زر المشاركة في Safari، وبعدين «إضافة إلى الشاشة الرئيسية».';
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installEvent = e; btn.hidden = false; });
  btn.addEventListener('click', async () => {
    const ev = window.__installEvent;
    if (!ev) return;
    ev.prompt();
    try { await ev.userChoice; } catch { /* تجاهل */ }
    btn.hidden = true;
  });
}

function restorePrefs() {
  if (prefs.get('text', '') === 'large') document.documentElement.setAttribute('data-text', 'large');
  const theme = prefs.get('theme', '');
  if (theme) document.documentElement.setAttribute('data-theme', theme);
}

async function main() {
  restorePrefs();
  setupInstall();
  await loadArchive();
  await loadExpenses();
  await loadExpiring();
  if (synth) {
    synth.addEventListener?.('voiceschanged', () => { tts.voice = tts.pickVoice(); });
    tts.voice = tts.pickVoice();
  }
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js', { scope: './' }); } catch (err) { console.warn('sw', err); }
  }
  say('عين أيمن جاهز. دوس «صوّر أي حاجة» ووجّه الكاميرا على الورقة.');
}

main();


/* --- حدث GoatCounter: "استُخدم" مرة واحدة بس لكل جهاز --- */
let awUsedSent = false;
function awUsed() {
  try {
    if (awUsedSent) return;
    const KEY = 'aw-used:eye';
    if (localStorage.getItem(KEY) === '1') { awUsedSent = true; return; }
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({ path: 'programs/yisma3-alsura/used', event: true });
          try { localStorage.setItem(KEY, '1'); } catch (e) {}
          awUsedSent = true;
          return true;
        }
      } catch (e) {}
      return false;
    };
    if (send()) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (send() || tries >= 20) clearInterval(timer);
    }, 500);
  } catch (e) {}
}
