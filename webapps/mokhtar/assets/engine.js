/* مفتاح أيمن، النسخة الويب — المحرّك.
   استخراج الأرقام والأكواد والتواريخ والمبالغ وأسماء الملفات وأحجامها من نص،
   وكلامها الصح: الأكواد رقم رقم، والمبالغ بعملة عربية، والأحجام بكلام عربي.
   مفيش DOM هنا ومفيش أي حاجة من المتصفح، عشان يتختبر لوحده. */

export const AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** الأرقام بالعربي في أي نص بيتعرض للمستخدم. */
export function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => AR_D[+d]);
}

/** الأرقام الهندية والفارسية لأرقام عادية، بنفس الطول عشان المواضع تفضل صح. */
export function normalizeDigits(s) {
  if (!s) return '';
  let out = '';
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (c >= 0x0660 && c <= 0x0669) out += String.fromCharCode(48 + (c - 0x0660));
    else if (c >= 0x06f0 && c <= 0x06f9) out += String.fromCharCode(48 + (c - 0x06f0));
    else out += ch;
  }
  return out;
}

const TLDS = 'com|net|org|io|me|ly|co|eg|info|link|app|dev|site|online|xyz|tv|cloud|store|shop|pro|tech|ai|so|to|cc|ws|de|uk|us|sa|ae|edu|gov|news|blog|page|space|top|website|live|life|world|today|email|group|network|press|club|art|fun|vip|icu|gl|fm|gg|sh|st|name|mobi|travel|media|studio|design|one|run|ink|works|tools|wiki|zone|city|plus|team';

export const EXTS = 'apk|xapk|apks|zip|rar|7z|tar|gz|tgz|bz2|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|epub|mobi|json|xml|exe|msi|iso|jpg|jpeg|png|gif|webp|bmp|svg|heic|mp3|m4a|opus|ogg|wav|flac|amr|mp4|mkv|avi|mov|webm|3gp|srt|vcf|ipa';

const MONTHS = 'يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر';
const CUR_WORD = 'جنيهًا|جنيها|جنيه|جنية|ريال|درهم|دينار|دولار|يورو|ليرة|شيكل';
const CUR_CODE = 'EGP|USD|SAR|AED|EUR|GBP|QAR|KWD|JOD|OMR|BHD|IQD|LYD|TND|DZD|MAD';

const URL_RE = /(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'«»،؛\][]+/gi;
const DOMAIN_RE = new RegExp(`(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TLDS})(?::\\d{2,5})?(?:/[^\\s<>"'«»،؛\\][\\[]*)?`, 'gi');
const FILE_RE = new RegExp(`([\\w\\u0600-\\u06FF][\\w\\u0600-\\u06FF._-]*\\.(?:${EXTS}))(?![\\w])`, 'gi');
const PHONE_RE = /(?:\+|00)?\(?\d[\d\s\-().]{5,18}\d(?![\w])/g;
const DATE_NUM_RE = /(?:\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2})(?![\w])/g;
const DATE_WORD_RE = new RegExp(`\\d{1,2}\\s*(?:${MONTHS})(?:\\s*\\d{2,4})?(?![\\w])`, 'g');
const AMOUNT_WORD_RE = new RegExp(`(\\d[\\d.,]*)\\s*(${CUR_WORD}|${CUR_CODE})(?![\\w])`, 'gi');
const AMOUNT_SYMBOL_RE = /([$€£])\s*(\d[\d.,]*)/g;
const CODE_LABELED_RE = /(?:مرجع|كود|رمز|رقم\s*الطلب|رقم\s*الفاتورة|رقم\s*العملية|رقم\s*المرجع|رقم\s*التتبع|كود\s*التحقق|رمز\s*التحقق|otp|pin|reference|ref|code|order|invoice|tracking)[\s:#-]{0,6}([A-Za-z0-9][A-Za-z0-9-]{3,19})(?![\w-])/gi;
const CODE_MIX_RE = /([A-Za-z0-9][A-Za-z0-9-]{4,19})(?![\w\-.])/g;
const CODE_DIGITS_RE = /(\d{6,7})(?![\w.])/g;

function overlaps(taken, s, e) {
  for (const r of taken) if (s < r[1] && e > r[0]) return true;
  return false;
}

function trimTail(v) {
  let end = v.length;
  while (end > 0) {
    const c = v[end - 1];
    if ('.،;:!?)\u00BB\u060C\u061B"\'[]'.includes(c)) end -= 1;
    else break;
  }
  return v.slice(0, end);
}

function prev(text, i) {
  return i > 0 ? text[i - 1] : '';
}

export function plausibleDate(v) {
  const parts = v.split(/[/\-.\s]+/);
  if (parts.length !== 3) return false;
  let day, month, year;
  const n = parts.map((p) => Number(p));
  if (n.some((x) => Number.isNaN(x))) return false;
  if (parts[0].length === 4) { [year, month, day] = n; } else { [day, month, year] = n; if (year < 100) year += 2000; }
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900 && year <= 2100;
}

function hasLetterAndDigits(v) {
  let letter = false, digits = 0;
  for (const c of v) {
    if (/\d/.test(c)) digits += 1;
    else if (/\p{L}/u.test(c)) letter = true;
  }
  return letter && digits >= 2;
}

function looksLikeCode(v) {
  if (!v || v.length < 4 || v.length > 20) return false;
  if (v.includes('.')) return false;
  let digits = 0;
  for (const c of v) {
    if (/\d/.test(c)) digits += 1;
    else if (!/\p{L}/u.test(c) && c !== '-') return false;
  }
  return digits >= 1;
}

/**
 * بيدوّر في نص واحد على الروابط والملفات والتليفونات والمبالغ والتواريخ والأكواد.
 * بيرجع [{kind, value, start, end}] مرتبة بمواضعها ومن غير تكرار.
 */
export function scanNumbers(raw) {
  const out = [];
  const taken = [];
  if (!raw) return out;
  const text = normalizeDigits(raw);

  const push = (kind, value, s, e) => {
    if (!value || overlaps(taken, s, e)) return;
    out.push({ kind, value, start: s, end: e });
    taken.push([s, e]);
  };

  // الروابط الأول: أي رقم جوه رابط بيتحسب جزء من الرابط مش رقم لوحده
  for (const m of text.matchAll(URL_RE)) {
    const v = trimTail(m[0]);
    if (v.length >= 4) push('link', v, m.index, m.index + v.length);
  }
  for (const m of text.matchAll(DOMAIN_RE)) {
    const p = prev(text, m.index);
    if (p && /[@\w./-]/.test(p)) continue;
    const v = trimTail(m[0]);
    if (v.length >= 4) push('link', v, m.index, m.index + v.length);
  }

  for (const m of text.matchAll(FILE_RE)) {
    const p = prev(text, m.index);
    if (p && /[\w/]/.test(p)) continue;
    const name = m[1];
    const s = m.index + m[0].length - name.length;
    push('file', name, s, s + name.length);
  }

  for (const m of text.matchAll(DATE_NUM_RE)) {
    const p = prev(text, m.index);
    if (p && /[\w.]/.test(p)) continue;
    if (!plausibleDate(m[0])) continue;
    push('date', m[0], m.index, m.index + m[0].length);
  }
  for (const m of text.matchAll(DATE_WORD_RE)) {
    const p = prev(text, m.index);
    if (p && /\w/.test(p)) continue;
    push('date', m[0], m.index, m.index + m[0].length);
  }

  for (const m of text.matchAll(AMOUNT_SYMBOL_RE)) {
    push('amount', m[1] + m[2], m.index, m.index + m[0].length);
  }
  for (const m of text.matchAll(AMOUNT_WORD_RE)) {
    push('amount', `${m[1]} ${m[2]}`, m.index, m.index + m[0].length);
  }

  for (const m of text.matchAll(PHONE_RE)) {
    const p = prev(text, m.index);
    if (p && /[\w+]/.test(p)) continue;
    const v = trimTail(m[0]);
    const digits = (v.match(/\d/g) || []).length;
    if (digits < 8 || digits > 15) continue;
    if (v.includes('.')) continue;
    const compact = v.replace(/[\s\-()]/g, '');
    push('phone', compact, m.index, m.index + v.length);
  }

  for (const m of text.matchAll(CODE_LABELED_RE)) {
    const v = m[1];
    if (!looksLikeCode(v)) continue;
    const s = m.index + m[0].lastIndexOf(v);
    push('code', v, s, s + v.length);
  }
  for (const m of text.matchAll(CODE_DIGITS_RE)) {
    const p = prev(text, m.index);
    if (p && /[\w.]/.test(p)) continue;
    push('code', m[1], m.index, m.index + m[1].length);
  }
  for (const m of text.matchAll(CODE_MIX_RE)) {
    const p = prev(text, m.index);
    if (p && /[\w\-.]/.test(p)) continue;
    const v = m[1];
    if (!hasLetterAndDigits(v) || !looksLikeCode(v)) continue;
    push('code', v, m.index, m.index + m[1].length);
  }

  out.sort((a, b) => a.start - b.start);
  const seen = new Set();
  return out.filter((it) => {
    const key = `${it.kind}:${it.value.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** الكود بيتقال رقم رقم، عشان ما يتلخبطش مع رقم كبير. */
export function spellDigits(v) {
  if (!v) return '';
  return String(v).split('').filter((c) => /[\p{L}\p{N}]/u.test(c)).join(' ');
}

const CUR_WORDS = {
  $: 'دولار', '€': 'يورو', '£': 'جنيه',
  EGP: 'جنيه', USD: 'دولار', SAR: 'ريال', AED: 'درهم', EUR: 'يورو', GBP: 'جنيه',
  QAR: 'ريال', KWD: 'دينار', JOD: 'دينار', OMR: 'ريال', BHD: 'دينار', IQD: 'دينار',
  LYD: 'دينار', TND: 'دينار', DZD: 'دينار', MAD: 'درهم',
};

/** العملة بكلمة عربية، عشان الجملة تفضل عربي وما يكونش فيها رموز. */
export function currencyWord(token) {
  if (!token) return '';
  const t = String(token).trim();
  if (CUR_WORDS[t]) return CUR_WORDS[t];
  const u = t.toUpperCase();
  if (CUR_WORDS[u]) return CUR_WORDS[u];
  for (const [k, v] of Object.entries(CUR_WORDS)) {
    if (k.length > 2 && t.startsWith(k)) return v;
  }
  return t;
}

/** "1500 EGP" بتبقى "1500 جنيه"، و"$45.99" بتبقى "45.99 دولار". */
export function amountSpeech(value) {
  if (!value) return '';
  const v = String(value).trim();
  if (!v) return '';
  if ('$€£'.includes(v[0])) return `${v.slice(1).trim()} ${currencyWord(v[0])}`;
  let cut = -1;
  for (let i = 0; i < v.length; i += 1) {
    if (!/[0-9., \u066B\u066C]/.test(v[i])) { cut = i; break; }
  }
  if (cut <= 0) return v;
  const num = v.slice(0, cut).trim();
  const word = currencyWord(v.slice(cut).trim());
  return word ? `${num} ${word}` : num;
}

const SIZE_RE = /(\d+(?:[.,\u066B\u066C]\d+)?)\s*(bytes?|b|kb|k|mb|m|gb|g|tb|t|كيلوبايت|كيلو|ميجابايت|ميجا|جيجابايت|جيجا|بايت)/i;

/** حجم الملف من الكلام اللي على الصفحة، وبـ -1 لو مش مكتوب. */
export function parseSize(label) {
  if (!label) return -1;
  const m = SIZE_RE.exec(normalizeDigits(label));
  if (!m) return -1;
  const n = Number(String(m[1]).replace(/[\u066B,\u066C]/g, (c) => (c === ',' ? '.' : c === '\u066C' ? '' : '.')));
  if (!Number.isFinite(n) || n <= 0) return -1;
  const unit = m[2].toLowerCase();
  let mult = 1;
  if (unit.startsWith('ب') || unit === 'b' || unit.startsWith('byte')) mult = 1;
  else if (unit.startsWith('ك') || unit === 'k' || unit === 'kb') mult = 1024;
  else if (unit.startsWith('م') || unit === 'm' || unit === 'mb') mult = 1024 ** 2;
  else if (unit.startsWith('ج') || unit === 'g' || unit === 'gb') mult = 1024 ** 3;
  else mult = 1024 ** 4;
  return Math.round(n * mult);
}

/** حجم واحد بس في النص ده، وبـ -1 لو فيه أكتر من واحد أو مفيش: الحجم الغلط أسوأ من مفيش. */
export function singleSize(text) {
  if (!text) return -1;
  const all = normalizeDigits(text).match(new RegExp(SIZE_RE.source, 'gi')) || [];
  if (all.length !== 1) return -1;
  return parseSize(text);
}

/** ٥٫٢ ميجا / ٦٤٠ كيلو / ١٫٤ جيجا. */
export function humanSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  const one = (x) => {
    if (x >= 10) return ar(Math.round(x));
    let s = String(Math.round(x * 10) / 10);
    if (s.endsWith('.0')) s = s.slice(0, -2);
    return ar(s).replace('.', '\u066B');
  };
  if (bytes < 1024) return `${ar(bytes)} بايت`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${one(kb)} كيلو`;
  const mb = kb / 1024;
  if (mb < 1024) return `${one(mb)} ميجا`;
  return `${one(mb / 1024)} جيجا`;
}

/** نوع الملف من امتداده، عشان الصف يقول «ملف APK» مش «رابط». */
export function fileKind(name) {
  const m = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(String(name || ''));
  if (!m) return '';
  const ext = m[1].toLowerCase();
  const groups = {
    apk: ['apk', 'xapk', 'apks', 'ipa'],
    zip: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2'],
    pdf: ['pdf'],
    doc: ['doc', 'docx', 'txt', 'rtf', 'epub', 'mobi', 'csv', 'xls', 'xlsx', 'ppt', 'pptx', 'srt', 'vcf', 'json', 'xml'],
    image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'heic'],
    audio: ['mp3', 'm4a', 'opus', 'ogg', 'wav', 'flac', 'amr'],
    video: ['mp4', 'mkv', 'avi', 'mov', 'webm', '3gp'],
    app: ['exe', 'msi', 'iso'],
  };
  for (const [kind, list] of Object.entries(groups)) if (list.includes(ext)) return kind;
  return '';
}

export const FILE_KIND_WORD = {
  apk: 'APK', zip: 'ZIP', pdf: 'PDF', doc: 'مستند', image: 'صورة',
  audio: 'صوت', video: 'فيديو', app: 'برنامج', other: 'ملف',
};

/** نص واحد بيتقال جملة جملة، عشان الكلام الطويل ما يتقطعش في نصه. */
export function sentences(text) {
  const out = [];
  if (!text) return out;
  let buf = '';
  for (const c of String(text)) {
    buf += c;
    if ('.!?\u061F\u061B\n'.includes(c)) {
      const s = buf.trim();
      if (/[\p{L}\p{N}]/u.test(s)) out.push(s);
      buf = '';
    }
  }
  const rest = buf.trim();
  if (/[\p{L}\p{N}]/u.test(rest)) out.push(rest);
  return out;
}

/** الجمع العربي: واحد / اتنين / ٣ لـ ١٠ / ١١ وطالع. */
export function countPhrase(n, [one, two, few, many]) {
  if (n <= 0) return '';
  if (n === 1) return `${one} واحد`;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${ar(n)} ${few}`;
  return `${ar(n)} ${many}`;
}

/** البحث في السجل: بيطابق أي كلمة في القيمة أو النوع أو مصدرها. */
export function logMatch(entry, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const words = `${entry.value || ''} ${entry.text || ''} ${entry.action || ''} ${entry.where || ''} ${entry.kind || ''}`.toLowerCase();
  return q.split(/\s+/).every((w) => words.includes(w));
}
