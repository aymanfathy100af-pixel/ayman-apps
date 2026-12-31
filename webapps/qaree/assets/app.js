/* قارئ أيمن، النسخة الويب
   كل المعالجة على الجهاز: مفيش رفع، ومفيش مفاتيح، ومفيش نداءات لخدمات خارجية. */

const $ = (id) => document.getElementById(id);
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (n) => String(n).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);

/* ---------- الحالة والواجهة ---------- */

const statusEl = $('status');
const alertEl = $('alert');
let alertTimer = 0;

function say(msg) {
  statusEl.textContent = msg;
}
function warn(msg) {
  alertEl.hidden = false;
  alertEl.textContent = msg;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { alertEl.hidden = true; alertEl.textContent = ''; }, 12000);
}
function clearWarn() {
  alertEl.hidden = true;
  alertEl.textContent = '';
}

/* ---------- تخزين محلي ---------- */

const DB_NAME = 'qaree-web';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('recs')) db.createObjectStore('recs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(store, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

async function dbAll(store) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbDel(store, id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------- الإعدادات ---------- */

const prefs = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('qaree.' + key);
      return v === null ? fallback : v;
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('qaree.' + key, String(value)); } catch { /* تجاهل */ }
  },
};

/* ---------- محرّك القراءة بالصوت ---------- */

const synth = window.speechSynthesis;

const tts = {
  chunks: [],
  index: 0,
  rate: Number(prefs.get('rate', 1)) || 1,
  voice: null,
  playing: false,
  paused: false,
  docId: null,
  docName: '',
  wakeLock: null,

  load(chunks, docId, docName) {
    this.stop();
    this.chunks = chunks;
    this.index = 0;
    this.docId = docId;
    this.docName = docName;
    renderText();
    updatePos();
  },

  pickVoice() {
    if (!synth) return null;
    const voices = synth.getVoices() || [];
    const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
    if (!arabic.length) return null;
    const preferred = ['maged', 'majed', 'laila', 'mouna', 'tarik', 'hoda'];
    for (const name of preferred) {
      const hit = arabic.find((v) => v.name.toLowerCase().includes(name));
      if (hit) return hit;
    }
    return arabic[0];
  },

  async keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      } else if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch { /* المتصفح ممكن يرفض، مش مشكلة */ }
  },

  speak() {
    if (!synth) {
      warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.');
      return;
    }
    if (!this.chunks.length) return;
    if (this.index >= this.chunks.length) {
      this.index = this.chunks.length - 1;
    }
    synth.cancel();
    const text = this.chunks[this.index];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-EG';
    if (!this.voice) this.voice = this.pickVoice();
    if (this.voice) {
      u.voice = this.voice;
      u.lang = this.voice.lang || 'ar-EG';
    }
    u.rate = this.rate;
    u.pitch = 1;
    u.onend = () => {
      if (!this.playing) return;
      if (this.index < this.chunks.length - 1) {
        this.index += 1;
        updatePos();
        highlight();
        this.speak();
      } else {
        this.playing = false;
        this.paused = false;
        updatePlayButton();
        this.keepAwake(false);
        say('خلص المستند.');
      }
    };
    u.onerror = (e) => {
      if (e.error === 'canceled' || e.error === 'interrupted') return;
      this.playing = false;
      updatePlayButton();
      this.keepAwake(false);
      warn('القراءة وقفت. جرّب تدوس «اقرأ» تاني، ولو المشكلة مستمرة اتأكد إن فيه صوت عربي على الجهاز.');
    };
    this.playing = true;
    this.paused = false;
    updatePlayButton();
    this.keepAwake(true);
    synth.speak(u);
    if (!this.voice) {
      setTimeout(() => {
        if (!this.voice) {
          this.voice = this.pickVoice();
          if (!this.voice) warn('مفيش صوت عربي على الجهاز. نزّل صوت عربي من إعدادات الجهاز ← تحويل النص لكلام.');
        }
      }, 600);
    }
  },

  play() {
    if (!this.chunks.length) {
      warn('مفيش نص مقروء. افتح ملف أو صوّر صفحة الأول.');
      return;
    }
    clearWarn();
    if (this.paused) {
      this.paused = false;
      this.speak();
    } else if (!this.playing) {
      this.speak();
    } else {
      this.pause();
    }
  },

  pause() {
    if (!synth) return;
    this.playing = false;
    this.paused = true;
    synth.cancel();
    updatePlayButton();
    this.keepAwake(false);
    say('القراءة وقفت عند: ' + (this.chunks[this.index] || '').slice(0, 60));
  },

  stop() {
    if (synth) synth.cancel();
    this.playing = false;
    this.paused = false;
    updatePlayButton();
    this.keepAwake(false);
  },

  step(delta) {
    if (!this.chunks.length) return;
    const wasPlaying = this.playing;
    this.index = Math.min(Math.max(0, this.index + delta), this.chunks.length - 1);
    updatePos();
    highlight();
    if (wasPlaying) this.speak();
    else say('الموضع بقى: ' + (this.chunks[this.index] || '').slice(0, 60));
  },

  setRate(value) {
    this.rate = value;
    prefs.set('rate', value);
    if (this.playing) this.speak();
  },
};

/* ---------- عرض النص ---------- */

const textBox = $('text-box');
const posEl = $('pos');

function makeChunkSpan(chunk, i) {
  const span = document.createElement('span');
  span.dataset.i = String(i);
  span.setAttribute('dir', 'auto');
  span.textContent = chunk + ' ';
  return span;
}

function renderText() {
  if (!textBox) return;
  textBox.textContent = '';
  const frag = document.createDocumentFragment();
  tts.chunks.forEach((chunk, i) => frag.appendChild(makeChunkSpan(chunk, i)));
  textBox.appendChild(frag);
  highlight();
}

function appendChunkSpans(fresh, startIndex) {
  if (!textBox) return;
  const frag = document.createDocumentFragment();
  fresh.forEach((chunk, k) => frag.appendChild(makeChunkSpan(chunk, startIndex + k)));
  textBox.appendChild(frag);
}

function highlight() {
  if (!textBox) return;
  const cur = textBox.querySelector('.cur');
  if (cur) cur.classList.remove('cur');
  const next = textBox.querySelector(`span[data-i="${tts.index}"]`);
  if (next) {
    next.classList.add('cur');
    if (document.activeElement === textBox || tts.playing) {
      next.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
}

function updatePos() {
  if (!posEl) return;
  if (!tts.chunks.length) {
    posEl.textContent = '…';
    return;
  }
  posEl.textContent = `المقطع ${ar(tts.index + 1)} من ${ar(tts.chunks.length)}`;
}

const btnPlay = $('btn-play');
function updatePlayButton() {
  if (!btnPlay) return;
  if (tts.playing) {
    btnPlay.textContent = 'إيقاف مؤقت';
    btnPlay.setAttribute('aria-pressed', 'true');
    btnPlay.setAttribute('aria-label', 'إيقاف القراءة مؤقتًا');
  } else if (tts.paused) {
    btnPlay.textContent = 'متابعة';
    btnPlay.setAttribute('aria-pressed', 'false');
    btnPlay.setAttribute('aria-label', 'متابعة القراءة من نفس المكان');
  } else {
    btnPlay.textContent = 'اقرأ';
    btnPlay.setAttribute('aria-pressed', 'false');
    btnPlay.setAttribute('aria-label', 'اقرأ المستند بصوت عالي');
  }
}

/* ---------- تقطيع النص ---------- */

const SENTENCE_END = '.!?؟…؛:';

function splitChunks(text, max = 180) {
  const clean = String(text)
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!clean) return [];

  const sentences = [];
  for (const line of clean.split('\n')) {
    let cur = '';
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      cur += ch;
      if (SENTENCE_END.includes(ch)) {
        const next = line[i + 1];
        if (next === undefined || /\s/.test(next)) {
          if (cur.trim()) sentences.push(cur.trim());
          cur = '';
        }
      }
    }
    if (cur.trim()) sentences.push(cur.trim());
  }

  const chunks = [];
  let buf = '';
  const flush = () => {
    if (buf.trim()) chunks.push(buf.trim());
    buf = '';
  };
  const lines = clean.split('\n');
  for (const line of lines) {
    const lineSentences = [];
    let cur = '';
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      cur += ch;
      if (SENTENCE_END.includes(ch)) {
        const next = line[i + 1];
        if (next === undefined || /\s/.test(next)) {
          if (cur.trim()) lineSentences.push(cur.trim());
          cur = '';
        }
      }
    }
    if (cur.trim()) lineSentences.push(cur.trim());
    for (const sentence of lineSentences) {
    if (!sentence) continue;
      if (sentence.length > max) {
        for (const word of sentence.split(' ')) {
          if (!word) continue;
          if (buf && (buf + ' ' + word).length > max) flush();
          buf = buf ? buf + ' ' + word : word;
        }
        flush();
        continue;
      }
      if (buf && (buf + ' ' + sentence).length > max) flush();
      buf = buf ? buf + ' ' + sentence : sentence;
    }
    flush();
  }
  flush();
  return chunks;
}

/* ---------- فتح المستندات ---------- */

let currentDoc = null;

async function setDocument({ id, name, text, kind }) {
  const chunks = splitChunks(text);
  if (!chunks.length) {
    warn('مفيش نص في الملف ده. لو الملف صفحاته صور، استخدم «صوّر صفحة» أو «صورة من الجهاز» عشان يستخرج النص.');
    return;
  }
  currentDoc = { id, name, text, kind, at: Date.now() };
  $('reader').hidden = false;
  $('doc-name').textContent = name;
  tts.load(chunks, id, name);
  updatePlayButton();
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  say(`المستند جاهز: ${name}. ${ar(words)} كلمة، ${ar(chunks.length)} مقطع. دوس «اقرأ» تسمعه.`);
  await dbPut('docs', { ...currentDoc, chunksCount: chunks.length, words });
  loadHistory();
  $('reader').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

const PDFJS_VERSION = '4.10.38';

async function loadPdf() {
  const mod = await import('../vendor/pdfjs/pdf.min.mjs');
  const lib = mod.default || mod;
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  return lib;
}

/* ترتيب نص الصفحة. ملفات PDF العربية بتطلع بأشكال مختلفة: حروف منفصلة بترتيب بصري،
   أو كلمات كاملة، أو خليط. بنفك كل جزء لحروف بمواضعها، وبنرتّب السطور،
   وبنعيد بناء النص المنطقي بمقاطع حسب اتجاه كل حرف. */
const AR_CHAR = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LAT_CHAR = /[A-Za-z\u00C0-\u024F]/;
const DIGIT_CHAR = /[0-9\u0660-\u0669\u06F0-\u06F9]/;

function charClass(ch) {
  if (AR_CHAR.test(ch)) return 'R';
  if (LAT_CHAR.test(ch) || DIGIT_CHAR.test(ch)) return 'L';
  return 'N';
}

function pageTextFromItems(items) {
  const chars = [];
  for (const it of items) {
    if (!it || typeof it.str !== 'string' || !it.str) continue;
    const tr = it.transform || [1,0,0,1,0,0];
    const x = tr[4], y = tr[5], w = it.width || 0;
    const h = Math.abs(tr[3]) || it.height || 10;
    const s = it.str;
    const n = s.length;
    const rtl = it.dir === 'rtl' || (it.dir === undefined && AR_CHAR.test(s));
    const adv = n > 0 ? w / n : 0;
    const itemId = chars.length + ':' + x.toFixed(1) + ':' + y.toFixed(1);
    for (let i = 0; i < n; i++) {
      const frac = n > 1 ? (rtl ? (n - 1 - i) : i) / (n - 1) : 0;
      chars.push({ ch: s[i], x: x + frac * w, y, h, rtl, adv, itemId });
    }
  }
  if (!chars.length) return '';

  // اتجاه الصفحة الأساسي: الأغلبية عربي ولا لاتيني
  let rAll = 0, lAll = 0;
  for (const c of chars) { const t = charClass(c.ch); if (t === 'R') rAll++; else if (t === 'L') lAll++; }
  const pageRtl = rAll >= lAll;

  // group into lines
  const lines = [];
  for (const c of chars.sort((a,b)=> b.y - a.y)) {
    let line = lines.find(l => Math.abs(l.y - c.y) <= Math.max(2, c.h * 0.5));
    if (!line) { line = { y: c.y, chars: [], h: c.h }; lines.push(line); }
    line.chars.push(c);
  }
  const out = [];
  for (const line of lines) {
    const sorted = line.chars.sort((a,b)=> a.x - b.x);
    // visual string with spaces from gaps
    let visual = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0) {
        const prev = sorted[i-1], cur = sorted[i];
        const gap = cur.x - prev.x;
        const adv = Math.min(prev.adv || 0, cur.adv || 0) || (cur.h || 10) * 0.5;
        const sameItem = prev.itemId === cur.itemId;
        if (!sameItem && gap > Math.max(1.2, adv * 0.5) && prev.ch !== ' ' && cur.ch !== ' ') {
          visual.push({ch:' ', cls:'N', x: prev.x + gap/2});
        }
      }
      visual.push({ ch: sorted[i].ch, cls: charClass(sorted[i].ch), x: sorted[i].x });
    }
    // resolve neutrals
    const n = visual.length;
    const types = visual.map(v => v.cls);
    for (let i = 0; i < n; i++) {
      if (types[i] !== 'N') continue;
      let j = i;
      while (j < n && types[j] === 'N') j++;
      const before = i > 0 ? types[i-1] : null;
      const after = j < n ? types[j] : null;
      let resolved;
      if (before && after && before === after) resolved = before;
      else if (before === 'R' || after === 'R') resolved = 'R';
      else if (before === 'L' || after === 'L') resolved = 'L';
      else resolved = 'R';
      for (let k = i; k < j; k++) types[k] = resolved;
      i = j - 1;
    }
    const baseRtl = pageRtl;

    // runs
    const runs = [];
    for (let i = 0; i < n; i++) {
      const t = types[i];
      if (runs.length && runs[runs.length-1].t === t) runs[runs.length-1].s.push(visual[i].ch);
      else runs.push({ t, s: [visual[i].ch] });
    }
    const order = baseRtl ? runs.slice().reverse() : runs;
    let text = '';
    let prevType = null;
    for (const run of order) {
      const str = run.s.join('');
      const piece = run.t === 'R' ? Array.from(str).reverse().join('') : str;
      text += piece;
      prevType = run.t;
    }
    try { text = text.normalize('NFKC'); } catch {}
    text = text.replace(/([\u0600-\u06FF])\s*0(?=[\s،.:؛]|$)/g, '$1');
    text = text.replace(/[ \t]+/g, ' ');
    text = text.replace(/([A-Za-z0-9]) \. ?(?=[A-Za-z0-9])/g, '$1.');
    text = text.replace(/([A-Za-z0-9])\. (?=[A-Za-z0-9])/g, '$1.');
    // حرف لاتيني واحد جوه كلمة عربية = أثر من الملف، بيتشال
    text = text.replace(/([\u0600-\u06FF])[A-Za-z](?=[\u0600-\u06FF])/g, '$1');
    text = text.replace(/([\u0600-\u06FF])([A-Za-z])/g, '$1 $2');
    text = text.replace(/([A-Za-z0-9])([\u0600-\u06FF])/g, '$1 $2');
    text = text.replace(/—(?=[A-Za-z\u0600-\u06FF])/g, '— ');
    text = text.replace(/([\u0660-\u0669\d]) \./g, '$1.');
    // إصلاح ترتيب لام-ألف اللي بيطلع مقلوب في نص بعض ملفات PDF
    text = text.replace(/األ/g, 'الأ').replace(/اإل/g, 'الإ').replace(/اآل/g, 'الآ').replace(/اهلل/g, 'الله');
    text = text.replace(/[ \t]+/g, ' ').trim();
    if (text) out.push(text);
  }
  return out.join('\n');
}


let pendingPdf = null;

/* فحص جودة طبقة النص: بيدوّر على علامات فساد معروفة في ملفات PDF العربية
   (لام-ألف مقلوبة، «الله» متقطعة، حركات متطايرة). بيرجّع نسبة الفساد. */
function textQuality(text) {
  const words = (text.match(/[\u0600-\u06FF]+/g) || []).length || 1;
  const ligature = (text.match(/األ|اإل|اآل/g) || []).length;
  const allah = (text.match(/اهلل|االله/g) || []).length;
  const strayMarks = (text.match(/[\u064B-\u0652](?=\s)/g) || []).length;
  const splitChars = (text.match(/(?:[\u0600-\u06FF] ){3,}[\u0600-\u06FF]/g) || []).length;
  // العلامات القاطعة على فساد الطبقة: لام-ألف مقلوبة، و«الله» متقطعة.
  const bad = ligature + allah * 2;
  const per1000 = (bad / words) * 1000;
  // الطبقة بتتحسب مكسورة لو فيها حروف مقطّعة كتير (نص مش كلمات)
  const singleLetterRatio = splitChars / Math.max(1, words);
  return {
    words,
    ligature,
    allah,
    strayMarks,
    splitChars,
    per1000: Math.round(per1000 * 100) / 100,
    singleLetterRatio: Math.round(singleLetterRatio * 1000) / 1000,
    corrupt: singleLetterRatio > 0.5,
    ligatureBroken: ligature + allah > 0,
  };
}

async function renderPageToDataUrl(doc, pageNumber, scale = 2) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/png');
}

async function ocrPageNumber(worker, doc, pageNumber) {
  const dataUrl = await renderPageToDataUrl(doc, pageNumber);
  const { data } = await worker.recognize(dataUrl);
  return (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
}

/* لو طبقة النص مكسورة أو الملف صفحاته صور: بنقرا الصفحات بالتصوير.
   بنبدأ نقرا أول صفحة على طول، والباقي بيكمّل في الخلفية. */
const MAX_OCR_PAGES = 60;

async function ocrPdfDocument(pdf) {
  const worker = await getOcrWorker();
  const total = Math.min(pdf.numPages, MAX_OCR_PAGES);
  let started = false;
  for (let p = 1; p <= total; p += 1) {
    if (!started) say('بجهّز الملف…');
    else say(`بجهّز الملف… صفحة ${ar(p)} من ${ar(total)}`);
    let pageText = '';
    try {
      pageText = await ocrPageNumber(worker, pdf.doc, p);
    } catch (err) {
      console.warn('ocr page', p, err);
    }
    if (!pageText.trim()) continue;
    if (!started) {
      started = true;
      await setDocument({
        id: 'pdfocr-' + Date.now(),
        name: pdf.name,
        text: pageText,
        kind: 'pdf',
      });
    } else {
      await appendDocumentText(pageText);
    }
  }
  if (!started) {
    warn('مقدرتش أقرا الملف ده. جرّب ملف تاني.');
    return;
  }
  if (pdf.numPages > total) {
    await appendDocumentText(`(اتقرأ ${total} صفحة من ${pdf.numPages})`);
  }
  say('الملف جاهز.');
}

/* إضافة نص جديد للمستند المفتوح من غير ما نوقف القراءة */
let appendQueue = Promise.resolve();
function appendDocumentText(text) {
  appendQueue = appendQueue.then(async () => {
    const fresh = splitChunks(text);
    if (!fresh.length) return;
    const startIndex = tts.chunks.length;
    tts.chunks = tts.chunks.concat(fresh);
    if (currentDoc) {
      currentDoc.text = (currentDoc.text || '') + '\n\n' + text;
    }
    appendChunkSpans(fresh, startIndex);
    updatePos();
    if (currentDoc) {
      try { await dbPut('docs', { ...currentDoc, chunksCount: tts.chunks.length }); } catch { /* تجاهل */ }
    }
  });
  return appendQueue;
}

async function readPdf(file) {

  const pdfjs = await loadPdf();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({
    data,
    cMapUrl: new URL('../vendor/pdfjs/cmaps/', import.meta.url).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('../vendor/pdfjs/standard_fonts/', import.meta.url).href,
  }).promise;
  const pages = [];
  let text = '';
  for (let p = 1; p <= doc.numPages; p += 1) {
    if (p === 1 || p % 5 === 0) say(`بقرا صفحة ${ar(p)} من ${ar(doc.numPages)}…`);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const pageText = pageTextFromItems(content.items);
    pages.push(pageText);
    text += pageText + '\n\n';
  }
  const clean = text.trim();
  const metrics = textQuality(clean);
  pendingPdf = { doc, name: file.name || 'ملف PDF', numPages: doc.numPages, metrics };
  console.log('PDF_QUALITY', JSON.stringify(metrics));
  return { text: clean, numPages: doc.numPages, metrics };
}

async function ensureMammoth() {
  if (window.mammoth) return window.mammoth;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/mammoth.browser.min.js', import.meta.url).href;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return window.mammoth;
}

async function readDocx(file) {
  const mammoth = await ensureMammoth();
  if (!mammoth) throw new Error('docx-missing');
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return { text: (result.value || '').trim() };
}

async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 0 && bad > text.length / 200) {
    try {
      text = new TextDecoder('windows-1256').decode(buf);
    } catch { /* سيب UTF-8 */ }
  }
  if (/\.(html?|htm)$/i.test(file.name)) {
    text = text
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/[ \t]{2,}/g, ' ');
  }
  return { text: text.trim() };
}

async function openFile(file) {
  if (!file) return;
  clearWarn();
  const name = file.name || 'ملف';
  const lower = name.toLowerCase();
  say(`بفتح ${name}…`);
  try {
    let result;
    if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
      result = await readPdf(file);
    } else if (lower.endsWith('.docx')) {
      result = await readDocx(file);
    } else if (/\.(txt|md|html?|htm|text)$/.test(lower) || (file.type || '').startsWith('text/')) {
      result = await readTextFile(file);
    } else if (lower.endsWith('.doc')) {
      warn('ملفات .doc القديمة مش مدعومة. حوّل الملف إلى .docx أو PDF وافتحه تاني.');
      return;
    } else {
      warn('نوع الملف ده مش مدعوم. المدعوم: PDF، وورد (docx)، ونص (txt).');
      return;
    }
    awUsed();
    const id = 'doc-' + Date.now();
    const shortText = (result.text || '').trim().length < 40;
    const needsOcr = lower.endsWith('.pdf') && pendingPdf && (shortText || (result.metrics && result.metrics.corrupt));
    if (needsOcr) {
      await ocrPdfDocument(pendingPdf);
      return;
    }
    await setDocument({ id, name, text: result.text, kind: lower.split('.').pop() || 'ملف' });
  } catch (err) {
    console.warn(err);
    if (String(err && err.message) === 'docx-missing') {
      warn('مكتبة قراءة ملفات وورد لسه بتحمّل. جرّب تاني بعد ثانية.');
    } else if (lower.endsWith('.pdf')) {
      warn('مش قادر أقرا ملف الـPDF ده. لو الملف صفحاته صور، صوّر الصفحات بزرار «صوّر صفحة».');
    } else {
      warn('حصلت مشكلة وأنا بفتح الملف. جرّب ملف تاني.');
    }
  }
}

/* ---------- التعرف الضوئي على الصور (OCR) ---------- */

let ocrWorker = null;
let ocrBusy = false;

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  say('بجهّز محرّك استخراج النص… أول مرة بس، ممكن ياخد شوية.');
  if (!window.Tesseract) {
    await import('../vendor/tesseract/tesseract.min.js');
  }
  const Tesseract = window.Tesseract;
  if (!Tesseract) throw new Error('tesseract-missing');
  const base = new URL('../vendor/', import.meta.url);
  let lastPct = -1;
  ocrWorker = await Tesseract.createWorker(['ara', 'eng'], 1, {
    workerPath: new URL('tesseract/worker.min.js', base).href,
    corePath: new URL('tesseract', base).href,
    langPath: new URL('tessdata', base).href,
    gzip: true,
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round((m.progress || 0) * 100);
        if (pct >= lastPct + 20) {
          lastPct = pct;
          say(`بستخرج النص… ${ar(pct)}٪`);
        }
      }
    },
    errorHandler: (e) => console.warn('ocr', e),
  });
  return ocrWorker;
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image-failed'));
    };
    img.src = url;
  });
}

async function shrinkImage(file, maxSide = 1800) {
  let source = null;
  let width = 0;
  let height = 0;
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file);
      width = source.width;
      height = source.height;
    } catch {
      source = null;
    }
  }
  if (!source) {
    source = await loadImageElement(file);
    width = source.naturalWidth || source.width;
    height = source.naturalHeight || source.height;
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, w, h);
  if (source.close) source.close();
  return canvas.toDataURL('image/png');
}

async function ocrImage(file) {
  if (ocrBusy) {
    warn('فيه صورة بتتقرا دلوقتي. استنى لحد ما تخلص.');
    return;
  }
  ocrBusy = true;
  $('btn-photo').disabled = true;
  $('btn-gallery').disabled = true;
  try {
    clearWarn();
    say('بجهّز الصورة…');
    const dataUrl = await shrinkImage(file);
    const worker = await getOcrWorker();
    say('بستخرج النص… ممكن ياخد ثواني.');
    const { data } = await worker.recognize(dataUrl);
    const text = (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
    if (!text) {
      warn('مقدرتش ألاقي نص في الصورة دي. جرّب تصوير أوضح وإضاءة أحسن.');
      return;
    }
    const words = text.split(/\s+/).filter(Boolean).length;
    $('ocr').hidden = false;
    $('ocr-text').textContent = text;
    window.__ocrText = text;
    say(`النص جاهز، ${ar(words)} كلمة. دوس «اقرأ النص» تسمعه. راجع الأرقام والتواريخ.`);
    $('ocr').scrollIntoView({ block: 'start', behavior: 'smooth' });
  } catch (err) {
    console.warn(err);
    warn('حصلت مشكلة وأنا بستخرج النص. اتأكد إن الصورة واضحة، وجرّب تاني.');
  } finally {
    ocrBusy = false;
    $('btn-photo').disabled = false;
    $('btn-gallery').disabled = false;
  }
}

/* ---------- المسجّل الصوتي ---------- */

const rec = {
  mediaRecorder: null,
  chunks: [],
  stream: null,
  startedAt: 0,
  timer: 0,
  mime: '',
};

function pickMime() {
  const options = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  if (!window.MediaRecorder) return '';
  for (const m of options) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch { /* تجاهل */ }
  }
  return '';
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${ar(m)}:${ar(String(s % 60).padStart(2, '0'))}`;
}

async function startRecording() {
  if (rec.mediaRecorder) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    warn('المتصفح ده مش بيدعم التسجيل. لازم الصفحة تكون على https.');
    return;
  }
  try {
    clearWarn();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    rec.stream = stream;
    rec.mime = pickMime();
    const options = rec.mime ? { mimeType: rec.mime } : undefined;
    const mr = new MediaRecorder(stream, options);
    rec.mediaRecorder = mr;
    rec.chunks = [];
    rec.startedAt = Date.now();
    mr.ondataavailable = (e) => {
      if (e.data && e.data.size) rec.chunks.push(e.data);
    };
    mr.onstop = () => saveRecording();
    mr.start(1000);
    $('btn-rec-start').hidden = true;
    $('btn-rec-stop').hidden = false;
    $('rec-timer').hidden = false;
    $('rec-timer').setAttribute('aria-hidden', 'false');
    let ticks = 0;
    rec.timer = setInterval(() => {
      ticks += 1;
      const secs = (Date.now() - rec.startedAt) / 1000;
      $('rec-timer').textContent = fmtTime(secs);
      if (ticks % 15 === 0) say(`بسجّل… ${fmtTime(secs)}`);
    }, 1000);
    say('بدأت التسجيل.');
  } catch (err) {
    console.warn(err);
    warn('مش قادر أبدأ التسجيل. اتأكد إنك وافقت على إذن الميكروفون، وإن مفيش تطبيق تاني بيستخدمه.');
  }
}

function stopRecording() {
  if (!rec.mediaRecorder) return;
  try {
    rec.mediaRecorder.stop();
  } catch (err) {
    console.warn(err);
  }
  if (rec.stream) rec.stream.getTracks().forEach((t) => t.stop());
  clearInterval(rec.timer);
  rec.stream = null;
  rec.mediaRecorder = null;
  $('btn-rec-start').hidden = false;
  $('btn-rec-stop').hidden = true;
  $('rec-timer').hidden = true;
  $('rec-timer').setAttribute('aria-hidden', 'true');
  $('rec-timer').textContent = '٠:٠٠';
}

async function saveRecording() {
  const seconds = (Date.now() - rec.startedAt) / 1000;
  const type = rec.mime || 'audio/mp4';
  const blob = new Blob(rec.chunks, { type });
  rec.chunks = [];
  if (seconds < 1.5 || !blob.size) {
    say('التسجيل قصير جدًا، مش اتحفظ.');
    return;
  }
  const stamp = new Date();
  const id = 'rec-' + Date.now();
  const name = `تسجيل ${stamp.toLocaleDateString('ar-EG')}، ${fmtTime(seconds)}`;
  await dbPut('recs', { id, name, at: stamp.getTime(), seconds, type, blob });
  say(`اتحفظ التسجيل، مدته ${fmtTime(seconds)}.`);
  loadRecordings();
}

async function loadRecordings() {
  const list = $('rec-list');
  const items = (await dbAll('recs')).sort((a, b) => b.at - a.at);
  list.textContent = '';
  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'مفيش تسجيلات لسه. دوس «ابدأ التسجيل» وسجّل ملاحظاتك.';
    list.appendChild(p);
    return;
  }
  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'card';

    const h3 = document.createElement('h3');
    h3.textContent = item.name;
    card.appendChild(h3);

    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = `${new Date(item.at).toLocaleString('ar-EG')} · ${fmtTime(item.seconds)}`;
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const playBtn = document.createElement('button');
    playBtn.className = 'btn';
    playBtn.textContent = 'شغّل';
    playBtn.setAttribute('aria-label', `شغّل ${item.name}`);

    const audio = document.createElement('audio');
    audio.controls = false;
    audio.preload = 'none';
    audio.src = URL.createObjectURL(item.blob);
    audio.hidden = true;
    card.appendChild(audio);

    playBtn.addEventListener('click', () => {
      if (audio.paused) {
        tts.stop();
        audio.play().then(() => { playBtn.textContent = 'إيقاف مؤقت'; }).catch(() => warn('مش قادر أشغل التسجيل.'));
      } else {
        audio.pause();
        playBtn.textContent = 'شغّل';
      }
    });
    audio.addEventListener('ended', () => { playBtn.textContent = 'شغّل'; });
    actions.appendChild(playBtn);

    const dl = document.createElement('a');
    dl.className = 'btn';
    dl.href = audio.src;
    const ext = item.type.includes('mp4') ? 'm4a' : item.type.includes('ogg') ? 'ogg' : 'webm';
    dl.download = `${item.name}.${ext}`;
    dl.textContent = 'حمّل التسجيل';
    dl.setAttribute('aria-label', `حمّل ${item.name}`);
    actions.appendChild(dl);

    const rename = document.createElement('button');
    rename.className = 'btn';
    rename.textContent = 'غيّر الاسم';
    rename.setAttribute('aria-label', `غيّر اسم ${item.name}`);
    rename.addEventListener('click', async () => {
      const next = window.prompt('اكتب اسم التسجيل', item.name);
      if (!next || !next.trim()) return;
      await dbPut('recs', { ...item, name: next.trim() });
      say(`الاسم بقى ${next.trim()}.`);
      loadRecordings();
    });
    actions.appendChild(rename);

    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'امسح';
    del.setAttribute('aria-label', `امسح ${item.name}`);
    del.addEventListener('click', async () => {
      if (!window.confirm('متأكد إنك عايز تمسح التسجيل ده؟')) return;
      await dbDel('recs', item.id);
      say('اتمسح.');
      loadRecordings();
    });
    actions.appendChild(del);

    card.appendChild(actions);
    list.appendChild(card);
  }
}

/* ---------- السجل ---------- */

async function loadHistory() {
  const list = $('hist-list');
  const docs = (await dbAll('docs')).sort((a, b) => b.at - a.at).slice(0, 6);
  list.textContent = '';
  if (!docs.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'مفيش ملفات مفتوحة لسه.';
    list.appendChild(p);
    return;
  }
  for (const doc of docs) {
    const card = document.createElement('div');
    card.className = 'card';
    const h3 = document.createElement('h3');
    h3.textContent = doc.name;
    card.appendChild(h3);
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = `${new Date(doc.at).toLocaleString('ar-EG')} · ${ar(doc.chunksCount || 0)} مقطع`;
    card.appendChild(meta);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const open = document.createElement('button');
    open.className = 'btn';
    open.textContent = 'افتحه تاني';
    open.setAttribute('aria-label', `افتح ${doc.name} تاني`);
    open.addEventListener('click', async () => {
      await setDocument({ id: doc.id, name: doc.name, text: doc.text, kind: doc.kind });
    });
    actions.appendChild(open);
    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'امسحه من السجل';
    del.setAttribute('aria-label', `امسح ${doc.name} من السجل`);
    del.addEventListener('click', async () => {
      await dbDel('docs', doc.id);
      loadHistory();
    });
    actions.appendChild(del);
    card.appendChild(actions);
    list.appendChild(card);
  }
}

/* ---------- «اقفز لمادة» ---------- */

function jumpToArticle() {
  if (!tts.chunks.length) return;
  const answer = window.prompt('اكتب رقم المادة');
  if (!answer) return;
  const num = answer.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[^\d]/g, '');
  if (!num) {
    warn('رقم المادة مش واضح. اكتب رقم بالعربي أو بالإنجليزي.');
    return;
  }
  const patterns = [
    new RegExp(`المادة\\s*\\(?\\s*${num}\\s*\\)?`),
    new RegExp(`المادة\\s*${ar(num)}`),
    new RegExp(`\\b${num}\\b`),
  ];
  for (const pattern of patterns) {
    const idx = tts.chunks.findIndex((c) => pattern.test(c));
    if (idx >= 0) {
      tts.index = idx;
      updatePos();
      highlight();
      if (tts.playing) tts.speak();
      say(`وديتك للمادة ${ar(num)}.`);
      return;
    }
  }
  warn(`مفيش مادة بالرقم ${ar(num)} في المستند ده.`);
}

/* ---------- التركيب والأحداث ---------- */

function bind(id, event, handler) {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
}

bind('btn-file', 'click', () => $('file-input').click());
bind('file-input', 'change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  openFile(file);
});

bind('btn-photo', 'click', () => $('photo-input').click());
bind('photo-input', 'change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) ocrImage(file);
});

bind('btn-gallery', 'click', () => $('gallery-input').click());
bind('gallery-input', 'change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) ocrImage(file);
});

bind('btn-play', 'click', () => tts.play());
bind('btn-prev', 'click', () => tts.step(-1));
bind('btn-next', 'click', () => tts.step(1));
bind('btn-jump', 'click', jumpToArticle);

let aiSummary = '';

bind('btn-ai', 'click', async () => {
  const text = currentDoc ? currentDoc.text : '';
  if (!text) { warn('مفيش نص يتبعت.'); return; }
  const btn = $('btn-ai');
  btn.disabled = true;
  say('بجهّز الملخص…');
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'read', text: text.slice(0, 8000) }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || res.status);
    aiSummary = data.text;
    const box = $('ai-out');
    box.hidden = false;
    box.textContent = aiSummary;
    $('btn-ai-speak').hidden = false;
    $('btn-ai-copy').hidden = false;
    say('الملخص جاهز.');
  } catch (err) {
    console.warn(err);
    warn('خدمة الملخص مش متاحة دلوقتي. القراءة العادية شغالة زي ما هي.');
  } finally {
    btn.disabled = false;
  }
});

bind('btn-ai-speak', 'click', () => { if (aiSummary) { tts.speak(aiSummary); say('بقرا الملخص.'); } });
bind('btn-ai-copy', 'click', async () => {
  if (!aiSummary) return;
  try { await navigator.clipboard.writeText(aiSummary); say('الملخص اتنسخ.'); }
  catch { warn('المتصفح مش سامح بالنسخ.'); }
});

bind('btn-share', 'click', async () => {
  const text = currentDoc ? currentDoc.text : '';
  if (!text) {
    warn('مفيش نص أشاركه.');
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: currentDoc.name, text });
      return;
    } catch { /* المستخدم لغى */ }
  }
  try {
    await navigator.clipboard.writeText(text);
    say('النص اتنسخ.');
  } catch {
    warn('مش قادر أشارك النص على المتصفح ده.');
  }
});

bind('rate', 'input', (e) => {
  const value = Number(e.target.value);
  tts.setRate(value);
  $('rate-out').textContent = `${ar(value.toFixed(1).replace('.', '٫'))}×`;
});

bind('btn-rec-start', 'click', startRecording);
bind('btn-rec-stop', 'click', stopRecording);

bind('btn-pdf-ocr-close', 'click', () => { $('pdf-ocr').hidden = true; });

bind('btn-pdf-ocr', 'click', async () => {
  if (!pendingPdf) {
    warn('مفيش ملف PDF مفتوح.');
    return;
  }
  const btn = $('btn-pdf-ocr');
  btn.disabled = true;
  try {
    const worker = await getOcrWorker();
    const total = Math.min(pendingPdf.numPages, 30);
    let all = '';
    for (let p = 1; p <= total; p += 1) {
      say(`بصوّر صفحة ${ar(p)} من ${ar(total)} وبستخرج نصها…`);
      const page = await pendingPdf.doc.getPage(p);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas.toDataURL('image/png'));
      const pageText = (data.text || '').trim();
      if (pageText) all += pageText + '\n\n';
    }
    if (pendingPdf.numPages > total) {
      all += `(اتقرأ ${total} صفحة من ${pendingPdf.numPages})\n`;
    }
    if (!all.trim()) {
      warn('مقدرتش ألاقي نص في صفحات الملف ده.');
      return;
    }
    $('pdf-ocr').hidden = true;
    await setDocument({
      id: 'pdfocr-' + Date.now(),
      name: pendingPdf.name + ' (بالتصوير)',
      text: all,
      kind: 'pdf',
    });
  } catch (err) {
    console.warn(err);
    warn('حصلت مشكلة وأنا بقرا الصفحات بالتصوير. جرّب تاني.');
  } finally {
    btn.disabled = false;
  }
});

bind('btn-ocr-read', 'click', async () => {
  const text = window.__ocrText || $('ocr-text').textContent || '';
  if (!text.trim()) {
    warn('مفيش نص مقروء.');
    return;
  }
  await setDocument({ id: 'ocr-' + Date.now(), name: 'نص من صورة', text, kind: 'صورة' });
  tts.play();
});
bind('btn-ocr-copy', 'click', async () => {
  const text = window.__ocrText || $('ocr-text').textContent || '';
  try {
    await navigator.clipboard.writeText(text);
    say('النص اتنسخ.');
  } catch {
    warn('مش قادر أنسخ. اختار النص بإيدك وانسخه.');
  }
});
bind('btn-ocr-save', 'click', async () => {
  const text = window.__ocrText || $('ocr-text').textContent || '';
  if (!text.trim()) return;
  await dbPut('docs', { id: 'ocr-' + Date.now(), name: 'نص من صورة', text, kind: 'صورة', at: Date.now() });
  say('اتحفظ في السجل.');
  loadHistory();
});
bind('btn-ocr-close', 'click', () => { $('ocr').hidden = true; });

bind('btn-text', 'click', () => {
  const large = document.documentElement.getAttribute('data-text') === 'large';
  if (large) {
    document.documentElement.removeAttribute('data-text');
    prefs.set('text', 'normal');
    say('الخط رجع لحجمه العادي.');
  } else {
    document.documentElement.setAttribute('data-text', 'large');
    prefs.set('text', 'large');
    say('الخط كبر.');
  }
});

bind('btn-theme', 'click', () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (dark) {
    document.documentElement.setAttribute('data-theme', 'light');
    prefs.set('theme', 'light');
    say('الوضع النهاري.');
  } else {
    document.documentElement.setAttribute('data-theme', 'dark');
    prefs.set('theme', 'dark');
    say('الوضع الليلي.');
  }
});

/* اختصارات لوحة المفاتيح */
document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
  if (e.code === 'Space' && !e.shiftKey) {
    if (!$('reader').hidden) {
      e.preventDefault();
      tts.play();
    }
  } else if (e.key === 'ArrowRight' && !$('reader').hidden) {
    tts.step(-1);
  } else if (e.key === 'ArrowLeft' && !$('reader').hidden) {
    tts.step(1);
  }
});

/* تركيب التطبيق */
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
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__installEvent = e;
    btn.hidden = false;
  });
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
  const rate = Number(prefs.get('rate', 1)) || 1;
  const rateInput = $('rate');
  if (rateInput) {
    rateInput.value = String(rate);
    $('rate-out').textContent = `${ar(rate.toFixed(1).replace('.', '٫'))}×`;
  }
}

async function main() {
  restorePrefs();
  setupInstall();
  updatePlayButton();
  await loadRecordings();
  await loadHistory();

  if (synth) {
    synth.addEventListener?.('voiceschanged', () => { tts.voice = tts.pickVoice(); });
    tts.voice = tts.pickVoice();
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
      reg.addEventListener('updatefound', () => { /* تحديث صامت */ });
    } catch (err) {
      console.warn('sw', err);
    }
  }

  say('التطبيق جاهز. دوس «افتح ملف» أو «صوّر صفحة».');
}

main();


/* --- حدث GoatCounter: "استُخدم" مرة واحدة بس لكل جهاز --- */
let awUsedSent = false;
function awUsed() {
  try {
    if (awUsedSent) return;
    const KEY = 'aw-used:qaree';
    if (localStorage.getItem(KEY) === '1') { awUsedSent = true; return; }
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({ path: 'programs/qaree/used', event: true });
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
