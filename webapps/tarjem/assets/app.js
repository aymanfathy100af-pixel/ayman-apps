/* مترجم أيمن، النسخة الويب.
   الترجمة من قاموس التطبيق نفسه (٣٦٬٧١٨ مدخل) اللي بيتحمّل على الجهاز.
   الترجمة لباقي اللغات (٥٩ لغة) بتحصل جملة سليمة على /api/ai على السيرفر، ومحتاجة إنترنت.
   استخراج النص من الصور بيحصل محليًا، والصوت بصوت الجهاز.
   مفيش مفتاح في المتصفح: مفتاح جوجل على السيرفر بس. */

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

/* ---------- اللغات ---------- */

/* الـ٥٩ لغة اللي تطبيق الأندرويد بيدعمها (ML Kit). النسخة الويب بتستخدمها كلها
   عن طريق السيرفر، والقاموس اللي على الجهاز إنجليزي–عربي بس. */
const LANGS = [
  { c: 'ar', ar: 'العربية', en: 'Arabic' },
  { c: 'en', ar: 'الإنجليزية', en: 'English' },
  { c: 'af', ar: 'الأفريكانية', en: 'Afrikaans' },
  { c: 'sq', ar: 'الألبانية', en: 'Albanian' },
  { c: 'de', ar: 'الألمانية', en: 'German' },
  { c: 'id', ar: 'الإندونيسية', en: 'Indonesian' },
  { c: 'eo', ar: 'الإسبانتو', en: 'Esperanto' },
  { c: 'es', ar: 'الإسبانية', en: 'Spanish' },
  { c: 'et', ar: 'الإستونية', en: 'Estonian' },
  { c: 'ga', ar: 'الأيرلندية', en: 'Irish' },
  { c: 'is', ar: 'الأيسلندية', en: 'Icelandic' },
  { c: 'it', ar: 'الإيطالية', en: 'Italian' },
  { c: 'uk', ar: 'الأوكرانية', en: 'Ukrainian' },
  { c: 'ur', ar: 'الأردية', en: 'Urdu' },
  { c: 'be', ar: 'البيلاروسية', en: 'Belarusian' },
  { c: 'bg', ar: 'البلغارية', en: 'Bulgarian' },
  { c: 'bn', ar: 'البنغالية', en: 'Bengali' },
  { c: 'pl', ar: 'البولندية', en: 'Polish' },
  { c: 'pt', ar: 'البرتغالية', en: 'Portuguese' },
  { c: 'ta', ar: 'التاميلية', en: 'Tamil' },
  { c: 'th', ar: 'التايلاندية', en: 'Thai' },
  { c: 'tl', ar: 'التاجالوجية', en: 'Tagalog' },
  { c: 'te', ar: 'التلغوية', en: 'Telugu' },
  { c: 'tr', ar: 'التركية', en: 'Turkish' },
  { c: 'cs', ar: 'التشيكية', en: 'Czech' },
  { c: 'ka', ar: 'الجورجية', en: 'Georgian' },
  { c: 'da', ar: 'الدنماركية', en: 'Danish' },
  { c: 'ru', ar: 'الروسية', en: 'Russian' },
  { c: 'ro', ar: 'الرومانية', en: 'Romanian' },
  { c: 'sv', ar: 'السويدية', en: 'Swedish' },
  { c: 'sw', ar: 'السواحيلية', en: 'Swahili' },
  { c: 'sk', ar: 'السلوفاكية', en: 'Slovak' },
  { c: 'sl', ar: 'السلوفينية', en: 'Slovenian' },
  { c: 'zh', ar: 'الصينية', en: 'Chinese' },
  { c: 'fa', ar: 'الفارسية', en: 'Persian' },
  { c: 'fr', ar: 'الفرنسية', en: 'French' },
  { c: 'fi', ar: 'الفنلندية', en: 'Finnish' },
  { c: 'vi', ar: 'الفيتنامية', en: 'Vietnamese' },
  { c: 'cy', ar: 'الويلزية', en: 'Welsh' },
  { c: 'ca', ar: 'الكتالونية', en: 'Catalan' },
  { c: 'hr', ar: 'الكرواتية', en: 'Croatian' },
  { c: 'ko', ar: 'الكورية', en: 'Korean' },
  { c: 'lv', ar: 'اللاتفية', en: 'Latvian' },
  { c: 'lt', ar: 'الليتوانية', en: 'Lithuanian' },
  { c: 'mk', ar: 'المقدونية', en: 'Macedonian' },
  { c: 'mt', ar: 'المالطية', en: 'Maltese' },
  { c: 'mr', ar: 'الماراثية', en: 'Marathi' },
  { c: 'ms', ar: 'الملايوية', en: 'Malay' },
  { c: 'hu', ar: 'المجرية', en: 'Hungarian' },
  { c: 'nl', ar: 'الهولندية', en: 'Dutch' },
  { c: 'hi', ar: 'الهندية', en: 'Hindi' },
  { c: 'ht', ar: 'الهايتية', en: 'Haitian' },
  { c: 'he', ar: 'العبرية', en: 'Hebrew' },
  { c: 'el', ar: 'اليونانية', en: 'Greek' },
  { c: 'ja', ar: 'اليابانية', en: 'Japanese' },
  { c: 'gu', ar: 'الغوجاراتية', en: 'Gujarati' },
  { c: 'gl', ar: 'الجاليكية', en: 'Galician' },
  { c: 'kn', ar: 'الكانادية', en: 'Kannada' },
  { c: 'no', ar: 'النرويجية', en: 'Norwegian' },
];

const RTL = new Set(['ar', 'he', 'fa', 'ur']);
const LANG_BY_CODE = new Map(LANGS.map((l) => [l.c, l]));
const langName = (c) => { const l = LANG_BY_CODE.get(c); return l ? l.ar : String(c || ''); };
const dirOf = (c) => (RTL.has(c) ? 'rtl' : 'ltr');

/* عدّ الكلمات: الصيني والياباني والكوري مابينهمش مسافات، فبنعدّ الحروف. */
const CJK_RE = /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
function countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  if (CJK_RE.test(s)) return s.replace(/\s+/g, '').length;
  return s.split(/\s+/).filter(Boolean).length;
}
const countLabel = (text) => (CJK_RE.test(String(text || '')) ? 'حرف' : 'كلمة');

let langFrom = prefs.get('from', 'auto');
let langTo = prefs.get('to', 'ar');
if (langFrom !== 'auto' && !LANG_BY_CODE.has(langFrom)) langFrom = 'auto';
if (!LANG_BY_CODE.has(langTo)) langTo = 'ar';

/* قوايم اللغات في الواجهة. قارئ الشاشة بيقرا اسم اللغة، والكود جوه القايمة بس. */
function paintLangs() {
  const fromSel = $('sel-from');
  const toSel = $('sel-to');
  if (fromSel && !fromSel.options.length) {
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = 'كشف تلقائي';
    fromSel.appendChild(auto);
    for (const l of LANGS) {
      const o = document.createElement('option');
      o.value = l.c;
      o.textContent = l.ar;
      fromSel.appendChild(o);
    }
  }
  if (toSel && !toSel.options.length) {
    for (const l of LANGS) {
      const o = document.createElement('option');
      o.value = l.c;
      o.textContent = l.ar;
      toSel.appendChild(o);
    }
  }
  if (fromSel) fromSel.value = langFrom;
  if (toSel) toSel.value = langTo;
  paintVoiceHint();
}

/* القراءة بالصوت بتعتمد على الأصوات المثبتة على جهاز المستخدم، مش على الموقع. */
function paintVoiceHint() {
  const el = $('voice-hint');
  if (!el) return;
  if (!synth) { el.textContent = 'المتصفح ده مش بيدعم القراءة بالصوت.'; return; }
  const voices = synth.getVoices() || [];
  if (!voices.length) { el.textContent = ''; return; }
  el.textContent = tts.hasVoice(langTo)
    ? `القراءة بالصوت متاحة للغة ${langName(langTo)} على الجهاز ده.`
    : `مفيش صوت مثبّت للغة ${langName(langTo)} على الجهاز ده. الترجمة هتظهر مكتوبة، وتقدر تقراها بنفسك، أو تضيف صوت اللغة من إعدادات الجهاز.`;
}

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

const FALLBACK_LANG = {
  ar: 'ar-EG', en: 'en-US', af: 'af-ZA', sq: 'sq-AL', de: 'de-DE', id: 'id-ID', eo: 'eo',
  es: 'es-ES', et: 'et-EE', ga: 'ga-IE', is: 'is-IS', it: 'it-IT', uk: 'uk-UA', ur: 'ur-PK',
  be: 'be-BY', bg: 'bg-BG', bn: 'bn-BD', pl: 'pl-PL', pt: 'pt-BR', ta: 'ta-IN', th: 'th-TH',
  tl: 'fil-PH', te: 'te-IN', tr: 'tr-TR', cs: 'cs-CZ', ka: 'ka-GE', da: 'da-DK', ru: 'ru-RU',
  ro: 'ro-RO', sv: 'sv-SE', sw: 'sw-KE', sk: 'sk-SK', sl: 'sl-SI', zh: 'zh-CN', fa: 'fa-IR',
  fr: 'fr-FR', fi: 'fi-FI', vi: 'vi-VN', cy: 'cy-GB', ca: 'ca-ES', hr: 'hr-HR', ko: 'ko-KR',
  lv: 'lv-LV', lt: 'lt-LT', mk: 'mk-MK', mt: 'mt-MT', mr: 'mr-IN', ms: 'ms-MY', hu: 'hu-HU',
  nl: 'nl-NL', hi: 'hi-IN', ht: 'ht-HT', he: 'he-IL', el: 'el-GR', ja: 'ja-JP', gu: 'gu-IN',
  gl: 'gl-ES', kn: 'kn-IN', no: 'nb-NO',
};

const tts = {
  cache: new Map(),
  speaking: false,
  /* بنختار صوت الجهاز حسب كود اللغة، وأي لغة مالهاش صوت بيرجع null. */
  pick(code) {
    if (!synth) return null;
    const key = String(code || '');
    if (this.cache.has(key)) return this.cache.get(key);
    const voices = synth.getVoices() || [];
    const ALIASES = { zh: ['zh', 'cmn'], no: ['no', 'nb'], he: ['he', 'iw'], id: ['id', 'in'], tl: ['tl', 'fil'] };
    const bases = ALIASES[key] || [key];
    const hits = voices.filter((v) => bases.includes(String(v.lang || '').toLowerCase().split('-')[0]));
    let found = null;
    if (hits.length) {
      const nice = ['natural', 'neural', 'google', 'siri', 'enhanced'];
      found = hits.find((v) => nice.some((n) => String(v.name || '').toLowerCase().includes(n))) || hits[0];
    }
    this.cache.set(key, found || null);
    return found || null;
  },
  hasVoice(code) { return !!this.pick(code); },
  stop() { if (synth) synth.cancel(); this.speaking = false; },
  speak(text, code, onEnd) {
    if (!text || !text.trim()) { say('مفيش نص يتقال.'); return; }
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    this.stop();
    const rate = SPEEDS[speedIndex].rate;
    const voice = this.pick(code);
    if (!voice) {
      warn(`مفيش صوت مثبّت للغة ${langName(code)} على الجهاز ده. لو الكلام طلع بلكنة غريبة، ده السبب. تقدر تضيف صوت اللغة من إعدادات الجهاز.`);
    }
    const parts = String(text).match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
    let i = 0;
    this.speaking = true;
    const next = () => {
      if (!this.speaking || i >= parts.length) { this.speaking = false; if (onEnd) onEnd(); return; }
      const piece = parts[i].trim();
      i += 1;
      if (!piece) { next(); return; }
      const u = new SpeechSynthesisUtterance(piece);
      u.lang = voice ? (voice.lang || code) : (FALLBACK_LANG[code] || code);
      if (voice) u.voice = voice;
      u.rate = rate;
      u.onend = next;
      u.onerror = () => { this.speaking = false; };
      synth.speak(u);
    };
    next();
  },
};

if (synth && typeof synth.addEventListener === 'function') {
  synth.addEventListener('voiceschanged', () => { tts.cache.clear(); paintVoiceHint(); });
}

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

/* اتجاه النص حسب اللغة: العربي والعبراني والفارسي والأردي من اليمين للشمال. */
function guessLang(text) {
  const s = String(text || '');
  if (/[\u3040-\u30FF]/.test(s)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(s)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(s)) return 'zh';
  if (/[\u0600-\u06FF]/.test(s)) {
    if (/[ٹڈڑںےھۂۓ]/.test(s)) return 'ur';
    if (/[پچژگ]/.test(s)) return 'fa';
    return 'ar';
  }
  if (/[\u0590-\u05FF]/.test(s)) return 'he';
  if (/[\u0400-\u04FF]/.test(s)) return 'ru';
  if (/[\u0370-\u03FF]/.test(s)) return 'el';
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0980-\u09FF]/.test(s)) return 'bn';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'te';
  if (/[\u0C80-\u0CFF]/.test(s)) return 'kn';
  if (/[\u0A80-\u0AFF]/.test(s)) return 'gu';
  if (/[\u0E00-\u0E7F]/.test(s)) return 'th';
  if (/[\u10A0-\u10FF]/.test(s)) return 'ka';
  if (/[A-Za-z]/.test(s)) return looksEnglish(s) ? 'en' : null;
  return null;
}

const ENGINE_TEXT = {
  dict: 'الترجمة دي من القاموس اللي على جهازك، كلمة بكلمة، وبتشتغل من غير إنترنت.',
  'dict-offline': 'مفيش إنترنت، فالترجمة دي من القاموس اللي على جهازك، كلمة بكلمة.',
  'dict-fallback': 'السيرفر مش متاح دلوقتي، فالترجمة دي من القاموس اللي على جهازك، كلمة بكلمة.',
  'dict-daily': 'الترجمة الجملية مش متاحة دلوقتي، فالترجمة دي من القاموس اللي على جهازك، كلمة بكلمة.',
  server: 'الترجمة دي جملة سليمة من السيرفر، ومحتاجة إنترنت.',
};

function showResult(srcText, res, to, from, engine) {
  lastResult = { src: srcText, out: res.out, to, from, engine };
  resultEl.hidden = false;
  const engineEl = $('engine-note');
  if (engineEl) engineEl.textContent = ENGINE_TEXT[engine] || '';
  outEl.textContent = res.out || 'مش لاقي ترجمة للنص ده';
  outEl.setAttribute('dir', dirOf(to));
  outEl.setAttribute('lang', to);
  srcOutEl.textContent = srcText;
  const sf = (from && from !== 'auto') ? from : guessLang(srcText);
  if (sf) {
    srcOutEl.setAttribute('dir', dirOf(sf));
    srcOutEl.setAttribute('lang', sf);
  } else {
    srcOutEl.setAttribute('dir', 'auto');
    srcOutEl.removeAttribute('lang');
  }
  if (res.missing && res.missing.length) {
    missingBox.hidden = false;
    missingEl.textContent = res.missing.slice(0, 40).join(' · ');
  } else {
    missingBox.hidden = true;
    missingEl.textContent = '';
  }
  resultEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/* هل النص إنجليزي؟ القاموس اللي على الجهاز إنجليزي–عربي، فلو النص مش إنجليزي
   بنروح للسيرفر على طول. الحكم هنا تقريبي، والسيرفر بيكشف اللغة بنفسه. */
function looksEnglish(text) {
  const s = String(text || '');
  if (/[\u0600-\u06FF\u0590-\u05FF\u0400-\u04FF\u0370-\u03FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0900-\u0DFF\u0E00-\u0E7F\u10A0-\u10FF]/.test(s)) return false;
  const words = s.toLowerCase().match(/[a-z']+/g) || [];
  if (!words.length) return false;
  if (words.length <= 2) return true;
  const common = new Set(['the', 'and', 'is', 'are', 'of', 'to', 'a', 'an', 'in', 'that', 'it',
    'for', 'on', 'with', 'you', 'this', 'was', 'not', 'have', 'from', 'at', 'by', 'be', 'or',
    'as', 'but', 'they', 'we', 'i', 'my', 'your', 'his', 'her', 'their', 'what', 'when',
    'where', 'who', 'how', 'all', 'can', 'will', 'would', 'should', 'there', 'here', 'if',
    'so', 'do', 'does', 'did', 'please', 'thank', 'thanks']);
  let hits = 0;
  for (const w of words) if (common.has(w)) hits += 1;
  return hits >= 2 && hits / words.length >= 0.25;
}

/* القاموس اللي على الجهاز إنجليزي–عربي بس، وبيكسب في حالتين بس:
   نص قصير (كلمة أو كلمتين) أو مفيش إنترنت. غير كده الجملة بتروح للسيرفر
   عشان تطلع جملة سليمة، والقاموس بيبقى السقوط التلقائي لو النت قطع أو السيرفر وقع. */
async function runDict(clean, reason) {
  try {
    await loadDict();
  } catch {
    return false;
  }
  say('بترجم من القاموس اللي على جهازك…');
  const res = translateEnAr(clean);
  const gotArabic = !!(res.out && /[\u0600-\u06FF]/.test(res.out));
  if (!gotArabic) return false;
  if (typeof awUsed === 'function') awUsed();
  const from = langFrom === 'auto' ? 'en' : langFrom;
  const engine = reason === 'fallback' ? 'dict-fallback'
    : reason === 'offline' ? 'dict-offline'
    : reason === 'daily' ? 'dict-daily' : 'dict';
  showResult(clean, res, 'ar', from, engine);
  saveHistory(clean, res.out, 'ar', from);
  const n = countWords(res.out);
  say(res.out ? `خلصت. الترجمة ${ar(n)} كلمة من القاموس.` : 'مش لاقي ترجمة للنص ده.');
  return true;
}

async function doTranslate(text) {
  const clean = String(text || '').trim();
  if (!clean) { warn('اكتب أو الصق نص الأول، وبعدين اضغط ترجم.'); srcEl.focus(); return; }

  const dictReady = langTo === 'ar' && (langFrom === 'en' || (langFrom === 'auto' && looksEnglish(clean)));
  const short = !CJK_RE.test(clean) && countWords(clean) <= 2;
  const offline = navigator.onLine === false;

  if (dictReady && (short || offline)) {
    const ok = await runDict(clean, offline && !short ? 'offline' : 'short');
    if (ok) return;
    if (offline) {
      warn('القاموس مش متحمّل على الجهاز ده، ومفيش نت. اتأكد من النت مرة واحدة عشان القاموس يتحمّل.');
      return;
    }
  }
  await serverTranslate(clean, 'out', { dictFallback: dictReady });
}

let aiText = '';

/* نداء /api/ai. على فيرسل الدالة موجودة على نفس الموقع. النسخة المرآة
   (surge) مالهاش دوال سيرفر، فبنجرّب دالة فيرسل بعدها. الاتنين مسموحين في
   ALLOWED_ORIGINS جوه الدالة. */
const API_HOSTS = ['', 'https://ayman-world.vercel.app'];

async function apiTranslate(payload) {
  let lastErr = null;
  for (const base of API_HOSTS) {
    let res;
    try {
      res = await fetch(base + '/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      lastErr = e;
      continue;
    }
    const ctype = String(res.headers.get('content-type') || '');
    if (res.status === 404 && !ctype.includes('json')) { lastErr = new Error('nofunc'); continue; }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || res.status);
    return data;
  }
  throw lastErr || new Error('server');
}

/* الترجمة من السيرفر: كل اللغات، ما عدا مسار القاموس الإنجليزي–العربي.
   where = 'out' بيحط النتيجة في خانة الترجمة الأساسية، و'ai' في خانة «ترجمة سليمة». */
async function serverTranslate(text, where, opts) {
  const clean = String(text || '').trim();
  if (!clean) { warn('اكتب نص الأول.'); return false; }
  const quiet = !!(opts && opts.quiet);
  const btn = where === 'ai' ? $('btn-ai') : $('btn-translate');
  if (btn) btn.disabled = true;
  if (!quiet) say(`بترجم للغة ${langName(langTo)} من السيرفر… محتاج نت.`);
  try {
    const data = await apiTranslate({ task: 'translate', text: clean, to: langTo, from: langFrom });
    const outText = String(data.text || '');
    if (where === 'ai') {
      aiText = outText;
      const box = $('ai-out');
      box.hidden = false;
      box.textContent = aiText;
      box.setAttribute('dir', dirOf(langTo));
      box.setAttribute('lang', langTo);
      $('btn-ai-speak').hidden = false;
      $('btn-ai-copy').hidden = false;
      resultEl.hidden = false;
      say(`الترجمة السليمة جاهزة باللغة ${langName(langTo)}.`);
    } else {
      showResult(clean, { out: outText, missing: [] }, langTo, langFrom, 'server');
      saveHistory(clean, outText, langTo, langFrom);
      const n = countWords(outText);
      say(`خلصت. الترجمة ${ar(n)} ${countLabel(outText)} باللغة ${langName(langTo)}.`);
    }
    return true;
  } catch (err) {
    console.warn(err);
    const code = String((err && err.message) || '');
    /* السقوط التلقائي: القاموس بدل ما المستخدم يشوف عطل. */
    if (opts && opts.dictFallback && code !== 'long') {
      const reason = (code === 'daily' || code === 'rate' || code === '429') ? 'daily'
        : (navigator.onLine === false ? 'offline' : 'fallback');
      const done = await runDict(clean, reason);
      if (done) {
        if (code === 'daily' || code === 'rate' || code === '429') {
          say('الترجمة الجملية مش متاحة دلوقتي، فالترجمة دي من القاموس اللي على جهازك.');
        } else if (navigator.onLine === false) {
          say('مفيش نت، فالترجمة دي من القاموس اللي على جهازك.');
        } else {
          say('السيرفر مش متاح دلوقتي، فالترجمة دي من القاموس اللي على جهازك.');
        }
        return true;
      }
    }
    if (code === 'long') warn('النص أطول من الحد المسموح للسيرفر (٨٠٠٠ حرف). قسّمه وأترجمه على مرتين.');
    else if (code === 'daily') warn('الترجمة الجملية مش متاحة دلوقتي. جرّب بعد شوية.');
    else if (code === 'rate') warn('استخدمت السيرفر كتير في آخر ساعة. جرّب بعد شوية، أو استعمل القاموس الإنجليزي–العربي اللي بيشتغل من غير نت.');
    else if (code === 'lang') warn('اللغة دي مش مدعومة على السيرفر.');
    else if (navigator.onLine === false) warn(`مفيش نت. الترجمة للغة ${langName(langTo)} محتاجة إنترنت، والقاموس الإنجليزي–العربي بس هو اللي بيشتغل من غير نت.`);
    else warn(`السيرفر مش متاح دلوقتي. الترجمة للغة ${langName(langTo)} محتاجة إنترنت.`);
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

$('btn-ai').addEventListener('click', () => {
  const text = srcEl.value.trim() || (lastResult && lastResult.src) || '';
  serverTranslate(text, 'ai');
});
$('btn-ai-speak').addEventListener('click', () => {
  if (aiText) { tts.speak(aiText, langTo); say('بقرا الترجمة السليمة.'); }
});
$('btn-ai-copy').addEventListener('click', () => { if (aiText) copyText(aiText, 'الترجمة السليمة'); });

/* ---------- آخر الترجمات ---------- */

const HKEY = 'tarjem.history';
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { return []; }
}
function saveHistory(src, out, to, from) {
  if (!out) return;
  const list = getHistory().filter((h) => h.src !== src);
  list.unshift({ src, out, to: to || 'ar', from: from || 'en', ts: Date.now() });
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
    const out = String(item.out || '');
    const short = out.length > 90 ? out.slice(0, 90) + '…' : out;
    const to = item.to || (item.dir === 'ar-en' ? 'en' : 'ar');
    btn.textContent = short;
    btn.setAttribute('lang', to);
    btn.setAttribute('dir', dirOf(to));
    btn.addEventListener('click', () => {
      srcEl.value = item.src;
      showResult(item.src, { out: item.out, missing: [] }, to, item.from || 'auto');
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

/* اختيار اللغات. */
const fromSelEl = $('sel-from');
const toSelEl = $('sel-to');
if (fromSelEl) {
  fromSelEl.addEventListener('change', () => {
    const v = fromSelEl.value;
    langFrom = (v === 'auto' || LANG_BY_CODE.has(v)) ? v : 'auto';
    prefs.set('from', langFrom);
    say(langFrom === 'auto' ? 'لغة النص: كشف تلقائي.' : `لغة النص: ${langName(langFrom)}.`);
  });
}
if (toSelEl) {
  toSelEl.addEventListener('change', () => {
    langTo = LANG_BY_CODE.has(toSelEl.value) ? toSelEl.value : 'ar';
    prefs.set('to', langTo);
    say(`هتترجم للغة ${langName(langTo)}.`);
    paintVoiceHint();
  });
}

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
  tts.speak(lastResult.out, lastResult.to || 'ar');
  say(`بقرا الترجمة باللغة ${langName(lastResult.to || 'ar')}.`);
});
$('btn-speak-src').addEventListener('click', () => {
  if (!lastResult) return;
  const code = (lastResult.from && lastResult.from !== 'auto') ? lastResult.from : (guessLang(lastResult.src) || 'en');
  tts.speak(lastResult.src, code);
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

paintLangs();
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
