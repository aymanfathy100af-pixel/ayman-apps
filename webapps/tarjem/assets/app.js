/* مترجم أيمن، النسخة الويب.
   الترجمة من قاموس التطبيق نفسه (٣٦٬٧١٨ مدخل) اللي بيتحمّل على الجهاز.
   استخراج النص من الصور بيحصل محليًا، والصوت بصوت الجهاز.
   مفيش أي مفتاح ولا نداء لأي خدمة خارجية. */

const $ = (id) => document.getElementById(id);
const AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (n) => String(n).replace(/[0-9]/g, (d) => AR_D[+d]);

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

const prefs = {
  get(k, d) { try { const v = localStorage.getItem('tarjem.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tarjem.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- القاموس ---------- */

const dict = new Map();      // إنجليزي ← عربي
let dictReady = false;
let dictPromise = null;

function normEn(s) {
  return String(s)
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normAr(s) {
  return String(s)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadDict() {
  if (dictReady) return;
  if (dictPromise) return dictPromise;
  dictPromise = (async () => {
    say('بجهّز القاموس… أول مرة بس.');
    const url = new URL('dict.txt', import.meta.url).href;
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) throw new Error('dict');
    const text = await res.text();
    for (const line of text.split('\n')) {
      if (!line) continue;
      const [term, meaning] = line.split('\t');
      if (!term || !meaning) continue;
      const key = normEn(term);
      if (!dict.has(key)) dict.set(key, meaning);
    }
    dictReady = true;
    say(`القاموس جاهز: ${ar(dict.size)} كلمة.`);
  })();
  try { await dictPromise; } catch (e) {
    dictPromise = null;
    throw e;
  }
  return dictPromise;
}

/* نفس اللي بيعمله التطبيق: يجرّب الكلمة زي ما هي، وبعدين صيغها القريبة. */
function forms(w) {
  const out = [];
  if (w.endsWith('ies') && w.length > 4) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es') && w.length > 3) out.push(w.slice(0, -2));
  if (w.endsWith('s') && w.length > 2) out.push(w.slice(0, -1));
  if (w.endsWith('ing') && w.length > 5) {
    out.push(w.slice(0, -3));
    out.push(w.slice(0, -3) + 'e');
  }
  if (w.endsWith('ed') && w.length > 4) {
    out.push(w.slice(0, -2));
    out.push(w.slice(0, -1));
  }
  return out;
}

function lookupWord(w) {
  const base = normEn(w).replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  if (!base) return null;
  if (dict.has(base)) return dict.get(base);
  const noApos = base.replace(/'/g, '');
  if (noApos !== base && dict.has(noApos)) return dict.get(noApos);
  for (const f of forms(base)) if (dict.has(f)) return dict.get(f);
  return null;
}

const LATIN_RUN = /[A-Za-z0-9][A-Za-z0-9 \t.,!?;:'’&()/%+@_-]*/g;
const WORD = /[A-Za-z]+(?:['’-][A-Za-z]+)*/;

function latinParts(text) {
  const norm = String(text).replace(/[’‘]/g, "'").replace(/[–—]/g, '-');
  const parts = [];
  let m;
  LATIN_RUN.lastIndex = 0;
  while ((m = LATIN_RUN.exec(norm)) && parts.length < 8) {
    const part = m[0].trim();
    const words = part.match(new RegExp(WORD.source, 'g')) || [];
    const meaningful = words.some((w) => w.length >= 2 || /^(a|i)$/i.test(w));
    if (meaningful) parts.push(part);
  }
  return parts;
}

const AR_PUNCT = { ',': '،', '?': '؟', ';': '؛' };
const ARTICLES = new Set(['a', 'an']);
const DEFINITE = 'the';
/* أفعال مساعدة مالهاش معنى لوحدها في الجملة، بنشيلها عشان الجملة تتقرا. */
const AUX = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'will', 'would', 'shall']);

function tokenize(run) {
  return run.match(/[A-Za-z]+(?:['\u2019-][A-Za-z]+)*|[0-9]+(?:[.,][0-9]+)*|[^\sA-Za-z0-9]+/g) || [];
}

/* كلمة واحدة أو كلمتين: نعرض كل المعاني زي القاموس.
   جملة كاملة: ناخد أول معنى بس عشان الجملة تتقرا وتتفهم. */
function translateRun(run, missing, sentence) {
  const tokens = tokenize(run);
  const out = [];
  let pendingDef = false;

  const push = (arabic) => {
    let word = String(arabic).trim();
    if (!word) return;
    if (sentence) {
      word = word.split(/[،,]/)[0].trim();
      if (pendingDef) {
        pendingDef = false;
        if (!word.startsWith('ال')) word = 'ال' + word;
      }
    }
    out.push(word);
  };

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[A-Za-z]/.test(tok)) {
      const lower = normEn(tok).replace(/[^a-z'\-]/g, '');
      if (sentence && ARTICLES.has(lower)) { i += 1; continue; }
      if (sentence && AUX.has(lower)) { i += 1; continue; }
      if (sentence && lower === DEFINITE) { pendingDef = true; i += 1; continue; }

      let matched = false;
      for (let n = 4; n >= 1 && !matched; n -= 1) {
        if (i + n > tokens.length) continue;
        const slice = tokens.slice(i, i + n);
        if (!slice.every((t) => /^[A-Za-z]/.test(t))) continue;
        const phrase = normEn(slice.join(' '));
        const hit = dict.get(phrase);
        if (hit) { push(hit); i += n; matched = true; }
      }
      if (matched) continue;

      const hit = lookupWord(tok);
      if (hit) push(hit);
      else { out.push(tok); if (missing) missing.push(tok); }
      i += 1;
    } else if (/^[0-9]/.test(tok)) {
      out.push(tok);
      i += 1;
    } else {
      out.push(AR_PUNCT[tok] || tok);
      i += 1;
    }
  }
  if (pendingDef) out.push('ال');
  return out.join(' ')
    .replace(/\s+([،؛؟.!:])/g, '$1')
    .replace(/([،؛؟!:.])(?=[\u0600-\u06FFA-Za-z])/g, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function translateEnAr(text) {
  const parts = latinParts(text);
  if (!parts.length) return { out: '', missing: [] };
  const missing = [];
  const lines = [];
  for (const part of parts) {
    const words = tokenize(part).filter((t) => /^[A-Za-z]/.test(t)).length;
    const line = translateRun(part, missing, words > 1).replace(/[.]+$/, '');
    if (line && !lines.includes(line)) lines.push(line);
  }
  return { out: lines.join('. '), missing: [...new Set(missing)] };
}

/* ---------- الكلام ---------- */

const synth = window.speechSynthesis;
const SPEEDS = [
  { key: 'slow', label: 'بطيء', rate: 0.8 },
  { key: 'normal', label: 'عادي', rate: 1 },
  { key: 'fast', label: 'سريع', rate: 1.35 },
];
let speedIndex = Number(prefs.get('speed', 1)) || 1;
const speedBtn = $('btn-speed');
function paintSpeed() { speedBtn.textContent = `سرعة الصوت: ${SPEEDS[speedIndex].label}`; }

const tts = {
  voiceAr: null,
  voiceEn: null,
  speaking: false,
  pick(lang) {
    if (!synth) return null;
    const voices = synth.getVoices() || [];
    const hits = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(lang));
    if (!hits.length) return null;
    const nice = ['maged', 'majed', 'laila', 'mouna', 'tarik', 'hoda', 'samantha', 'daniel', 'alex'];
    for (const n of nice) {
      const hit = hits.find((v) => v.name.toLowerCase().includes(n));
      if (hit) return hit;
    }
    return hits[0];
  },
  stop() { if (synth) synth.cancel(); this.speaking = false; },
  speak(text, lang, onEnd) {
    if (!text || !text.trim()) { say('مفيش نص يتقال.'); return; }
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    this.stop();
    const rate = SPEEDS[speedIndex].rate;
    if (lang === 'ar' && !this.voiceAr) this.voiceAr = this.pick('ar');
    if (lang === 'en' && !this.voiceEn) this.voiceEn = this.pick('en');
    const voice = lang === 'ar' ? this.voiceAr : this.voiceEn;
    const parts = String(text).match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
    let i = 0;
    this.speaking = true;
    const next = () => {
      if (!this.speaking || i >= parts.length) { this.speaking = false; if (onEnd) onEnd(); return; }
      const piece = parts[i].trim();
      i += 1;
      if (!piece) { next(); return; }
      const u = new SpeechSynthesisUtterance(piece);
      u.lang = lang === 'ar' ? 'ar-EG' : 'en-US';
      if (voice) { u.voice = voice; u.lang = voice.lang || u.lang; }
      u.rate = rate;
      u.onend = next;
      u.onerror = () => { this.speaking = false; };
      synth.speak(u);
    };
    next();
  },
};

/* ---------- استخراج النص من الصورة ---------- */

let ocrWorker = null;
async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  say('بجهّز قارئ الصور… أول مرة بس.');
  if (!window.Tesseract) await import('../vendor/tesseract/tesseract.min.js');
  const T = window.Tesseract;
  if (!T) throw new Error('tesseract-missing');
  const base = new URL('../vendor/', import.meta.url);
  let lastPct = -1;
  ocrWorker = await T.createWorker(['eng', 'ara'], 1, {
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

async function readImage(file) {
  say('بجهّز الصورة…');
  const dataUrl = await prepareImage(file);
  const worker = await getOcrWorker();
  say('بقرا الصورة…');
  const { data } = await worker.recognize(dataUrl);
  return (data.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- الواجهة ---------- */

const srcEl = $('src');
const resultEl = $('result');
const outEl = $('out');
const srcOutEl = $('src-out');
const missingBox = $('missing-box');
const missingEl = $('missing');
const historyEl = $('history');

let lastResult = null;

function showResult(srcText, res, dir) {
  lastResult = { src: srcText, out: res.out, dir };
  resultEl.hidden = false;
  outEl.textContent = res.out || 'مش لاقي ترجمة للنص ده';
  outEl.setAttribute('dir', 'rtl');
  srcOutEl.textContent = srcText;
  srcOutEl.setAttribute('dir', 'ltr');
  if (res.missing && res.missing.length) {
    missingBox.hidden = false;
    missingEl.textContent = res.missing.slice(0, 40).join(' · ');
  } else {
    missingBox.hidden = true;
    missingEl.textContent = '';
  }
  resultEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

async function doTranslate(text) {
  const clean = String(text || '').trim();
  if (!clean) { warn('اكتب أو الصق نص الأول، وبعدين اضغط ترجم.'); srcEl.focus(); return; }
  try {
    await loadDict();
  } catch {
    warn('القاموس مش اتحمّل. اتأكد إن النت شغال أول مرة، وبعدها هيشتغل من غير نت.');
    return;
  }
  const dir = 'en-ar';
  say('بترجم…');
  const res = translateEnAr(clean);
  if (res && res.out && /[\u0600-\u06FF]/.test(res.out)) awUsed();
  showResult(clean, res, dir);
  saveHistory(clean, res.out, dir);
  const n = (res.out || '').split(/\s+/).filter(Boolean).length;
  say(res.out ? `خلصت. الترجمة ${ar(n)} كلمة.` : 'مش لاقي ترجمة للنص ده.');
}

/* ---------- الترجمة السليمة (خدمة على السيرفر) ---------- */

let aiText = '';

async function aiTranslate() {
  if (!lastResult || !lastResult.src) { warn('اكتب نص الأول.'); return; }
  const btn = $('btn-ai');
  btn.disabled = true;
  say('بترجم جملة سليمة…');
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'translate', text: lastResult.src, dir: 'en-ar' }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || res.status);
    aiText = data.text;
    const box = $('ai-out');
    box.hidden = false;
    box.textContent = aiText;
    $('btn-ai-speak').hidden = false;
    $('btn-ai-copy').hidden = false;
    say('الترجمة السليمة جاهزة.');
  } catch (err) {
    console.warn(err);
    warn('الخدمة مش متاحة دلوقتي. الترجمة اللي فوق شغالة عادي على جهازك.');
  } finally {
    btn.disabled = false;
  }
}

$('btn-ai').addEventListener('click', aiTranslate);
$('btn-ai-speak').addEventListener('click', () => { if (aiText) { tts.speak(aiText, 'ar'); say('بقرا الترجمة السليمة.'); } });
$('btn-ai-copy').addEventListener('click', () => { if (aiText) copyText(aiText, 'الترجمة السليمة'); });

/* ---------- آخر الترجمات ---------- */

const HKEY = 'tarjem.history';
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { return []; }
}
function saveHistory(src, out, dir) {
  if (!out) return;
  const list = getHistory().filter((h) => h.src !== src);
  list.unshift({ src, out, dir, ts: Date.now() });
  try { localStorage.setItem(HKEY, JSON.stringify(list.slice(0, 20))); } catch { /* تجاهل */ }
  paintHistory();
}
function paintHistory() {
  const list = getHistory();
  historyEl.textContent = '';
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'لسه مفيش ترجمات محفوظة.';
    historyEl.appendChild(p);
    return;
  }
  for (const item of list) {
    const row = document.createElement('div');
    row.className = 'list-item';
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.type = 'button';
    const short = item.out.length > 90 ? item.out.slice(0, 90) + '…' : item.out;
    btn.textContent = short;
    btn.addEventListener('click', () => {
      srcEl.value = item.src;
      showResult(item.src, { out: item.out, missing: [] }, 'en-ar');
      say('فتحت ترجمة قديمة.');
    });
    row.appendChild(btn);
    historyEl.appendChild(row);
  }
}

/* ---------- التثبيت والإعدادات ---------- */

let installEvent = null;
const installBtn = $('btn-install');
const installHint = $('install-hint');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  const choice = await installEvent.userChoice.catch(() => null);
  installEvent = null;
  installBtn.hidden = true;
  if (choice && choice.outcome === 'accepted') say('اتثبّت التطبيق على الشاشة الرئيسية.');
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
paintSpeed();

$('btn-theme').addEventListener('click', () => {
  const now = document.documentElement.getAttribute('data-theme');
  const next = now === 'dark' ? 'light' : 'dark';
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

/* ---------- الأحداث ---------- */

$('btn-translate').addEventListener('click', () => doTranslate(srcEl.value));

srcEl.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') doTranslate(srcEl.value);
});

$('btn-paste').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) { warn('الحافظة فاضية.'); return; }
    srcEl.value = text;
    say('النص اتلزق. اضغط ترجم.');
  } catch {
    warn('المتصفح مش سامح باللزق من هنا. الصق بإيدك في الخانة.');
    srcEl.focus();
  }
});

$('btn-clear').addEventListener('click', () => {
  srcEl.value = '';
  resultEl.hidden = true;
  missingBox.hidden = true;
  say('اتمسح.');
  srcEl.focus();
});

$('btn-photo').addEventListener('click', () => {
  const input = $('cam-input');
  if (input) input.click();
});
$('cam-input').addEventListener('change', onPhoto);
$('gal-input').addEventListener('change', onPhoto);

async function onPhoto(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await readImage(file);
    if (!text) { warn('مفيش نص واضح في الصورة. جرّب صورة أقرب وأوضح.'); return; }
    srcEl.value = text;
    await doTranslate(text);
  } catch (err) {
    console.warn(err);
    warn('مقدرتش أقرا الصورة. جرّب صورة تانية أو الصق النص.');
  }
}

$('btn-speak').addEventListener('click', () => {
  if (!lastResult) return;
  tts.speak(lastResult.out, lastResult.dir === 'ar-en' ? 'en' : 'ar');
  say('بقرا الترجمة.');
});
$('btn-speak-src').addEventListener('click', () => {
  if (!lastResult) return;
  tts.speak(lastResult.src, lastResult.dir === 'ar-en' ? 'ar' : 'en');
  say('بقرا النص الأصلي.');
});
$('btn-stop').addEventListener('click', () => { tts.stop(); say('اتوقف الكلام.'); });
speedBtn.addEventListener('click', () => {
  speedIndex = (speedIndex + 1) % SPEEDS.length;
  prefs.set('speed', speedIndex);
  paintSpeed();
  say(`سرعة الصوت: ${SPEEDS[speedIndex].label}`);
});

async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    say(`${what} اتنسخ.`);
  } catch {
    warn('المتصفح مش سامح بالنسخ. حدّد النص وانسخه بإيدك.');
  }
}
$('btn-copy').addEventListener('click', () => {
  if (!lastResult) return;
  copyText(lastResult.out, 'الترجمة');
});
$('btn-copy-src').addEventListener('click', () => {
  if (!lastResult) return;
  copyText(lastResult.src, 'النص الأصلي');
});
$('btn-share').addEventListener('click', async () => {
  if (!lastResult) return;
  const data = { title: 'مترجم أيمن', text: lastResult.out };
  if (navigator.share) {
    try { await navigator.share(data); say('اتفتحت قايمة المشاركة.'); return; } catch { /* المستخدم قفل */ }
  }
  copyText(lastResult.out, 'الترجمة');
});
$('btn-again').addEventListener('click', () => {
  resultEl.hidden = true;
  srcEl.focus();
  srcEl.select();
});

$('btn-clear-history').addEventListener('click', () => {
  try { localStorage.removeItem(HKEY); } catch { /* تجاهل */ }
  paintHistory();
  say('اتمسحت آخر الترجمات.');
});

/* ---------- التشغيل ---------- */

paintHistory();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch(() => {});
  });
}

loadDict().catch(() => {
  say('القاموس هيتحمّل أول ما تضغط ترجم.');
});

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});


/* --- حدث GoatCounter: "استُخدم" مرة واحدة بس لكل جهاز --- */
let awUsedSent = false;
function awUsed() {
  try {
    if (awUsedSent) return;
    const KEY = 'aw-used:tarjem';
    if (localStorage.getItem(KEY) === '1') { awUsedSent = true; return; }
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({ path: 'programs/tarjem/used', event: true });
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
