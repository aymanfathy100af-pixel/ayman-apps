/* دالة فيرسل واحدة لخدمات الذكاء الاصطناعي في تطبيقات عالم أيمن.
   المفتاح بيتقرأ من متغير البيئة GEMINI_API_KEY، وعمره ما بيوصل للمتصفح.
   الاستخدام: POST /api/ai  { task: 'translate' | 'read' | 'summarize', text, to?, from?, dir? }
   وقراية الصور: POST /api/ai  { task: 'see', mode: 'read' | 'doc' | 'official', image: '<base64 jpeg>', stream? }
   to: كود اللغة اللي بيتترجم لها (٥٩ لغة)، from: كود لغة النص أو 'auto'. dir قديم ومتوافق معاه.
   الرد: { ok: true, text } أو { ok: false, error } */

const MODEL = 'gemini-3.5-flash-lite';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const STREAM_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent`;

const MAX_CHARS = 8000;
const MAX_PER_HOUR = Number(process.env.AI_MAX_PER_HOUR || 300);   // لكل IP في الساعة
const MAX_PER_DAY = Number(process.env.AI_DAILY_MAX || 800);        // سقف يومي للموقع كله (تقديري)

/* قراية الصور: سقف حجم الصورة، وسقف استخدام منفصل لأن نداء الصورة أغلى من نداء النص.
   الصورة بتتصغّر على التليفون قبل ما تتبعت، فالمقاس اللي بيوصل عادة أقل من 300 كيلوبايت. */
const MAX_IMAGE_BASE64 = Number(process.env.AI_MAX_IMAGE_BASE64 || 2000000); // ٢ ميجا حرف = حوالي ١٫٥ ميجا صورة
const VISION_PER_HOUR = Number(process.env.AI_VISION_PER_HOUR || 40);        // لكل IP في الساعة
const VISION_DAILY_MAX = Number(process.env.AI_VISION_DAILY_MAX || 200);     // سقف يومي للموقع كله

/* البرومبتات دي هي نفسها اللي كانت جوه التطبيق. مكانها بقى على السيرفر عشان
   التطبيق مابقاش فيه أي حاجة سرية، وعشان محدش يقدر يبعت برومبت من عنده. */
const VISION_PROMPTS = {
  read:
    "شوف الصورة واكتب الرد بالشكل ده بالظبط، من غير أي كلام قبله أو بعده:\n" +
    "الوصف: (وصف في ٣ لـ٥ جمل: إيه الحاجة اللي في الصورة، شكلها ولونها، واللي حواليها من خلفية وإضاءة وأشخاص. " +
    "لو دي علبة منتج قول نوعه واسمه التجاري لو مكتوب)\n" +
    "النص: (كل النص المكتوب اللي باين في الصورة بالحرف، سطراً بسطر زي ما هو، بدون ترجمة وبدون تعليق. " +
    "لو مفيش نص خالص اكتب كلمة: مفيش)\n" +
    "ممنوع تماماً تخترع أي كلمة أو رقم أو اسم غير ظاهر في الصورة.",
  doc:
    "شوف الصورة دي كفاتورة أو مستند (فاتورة، إيصال، عقد، عرض سعر) وارجع بالشكل ده بالظبط:\n" +
    "الوصف: (سطر واحد: نوع المستند واسم الجهة لو مكتوب)\n" +
    "الإجمالي: (اكتب الرقم اللي جنبه إجمالي/المجموع/المستحق/Total زي ما هو مطبوع بالظبط، " +
    "وبعده الكلمة اللي جنبه، وبعده الرقم اللي فوقه لو فيه رقم تاني زي قبل الضريبة أو الضريبة، " +
    "بالشكل ده: الإجمالي ٢٤٥ جنيه، واللي قبله ٢١٠ قبل الضريبة. " +
    "ولو فيه أكتر من إجمالي اكتبهم كلهم ورا بعض، ولو مش ظاهر اكتب: مش واضح)\n" +
    "التاريخ: (التاريخ زي ما هو مطبوع، ولو مش ظاهر اكتب: مش واضح)\n" +
    "رقم المستند: (رقم الفاتورة أو الإيصال أو المرجع لو مطبوع، ولو مش ظاهر اكتب: مش واضح)\n" +
    "تاريخ الانتهاء: (لو المستند فيه تاريخ انتهاء زي بطاقة أو رخصة أو تأمين أو إقامة، اكتبه زي ما هو مطبوع. ولو مفيش اكتب: مفيش)\n" +
    "الطرف التاني: (اسم الشركة أو الجهة أو الشخص اللي بيطالب بالمبلغ، ولو مش ظاهر: مش واضح)\n" +
    "أهم البنود: (أهم ٣ لـ٥ بنود أو خدمات بالأسعار زي ما هي مطبوعة، كل بند في سطر)\n" +
    "تحذيرات: (أي حاجة غريبة: رسم مش متوقع، ضريبة غريبة، تاريخ قديم، بند غرامة، مجموع مش مطابق، " +
    "صورة مقطوعة. لو مفيش اكتب: مفيش تحذيرات. وممنوع تخترع تحذير مش مبني على حاجة في الصورة)\n" +
    "النص: (كل النص المطبوع بالحرف سطراً بسطر)\n" +
    "ممنوع تماماً تخترع أي رقم أو تاريخ أو اسم غير ظاهر. اللي مش واضح اكتبه: مش واضح",
  official:
    "شوف الصورة دي كورقة رسمية أو مستند حكومي (بطاقة رقم قومي، شهادة ميلاد، عقد، وثيقة، " +
    "ورقة من مصلحة حكومية أو جهة رسمية) وارجع بالشكل ده بالظبط:\n" +
    "الوصف: (سطر واحد: نوع الورقة زي ما هو مكتوب عليها)\n" +
    "الجهة: (اسم الجهة أو المصلحة اللي أصدرت الورقة، ولو مش ظاهر اكتب: مش واضح)\n" +
    "التاريخ: (التاريخ المطبوع زي ما هو، ولو مش ظاهر اكتب: مش واضح)\n" +
    "تاريخ الانتهاء: (لو الورقة لها تاريخ انتهاء زي بطاقة أو رخصة أو جواز أو تأشيرة أو إقامة أو تأمين، " +
    "اكتبه زي ما هو مطبوع. ولو مفيش اكتب: مفيش)\n" +
    "الأرقام: (كل رقم رسمي مطبوع زي الرقم القومي أو رقم الوثيقة أو رقم القيد أو رقم الكارنيه، " +
    "كل واحد في سطر لوحده بالشكل ده: الرقم القومي: ٢٩٩٠١٢٣٤٥٦٧٨٩. لو مفيش أرقام اكتب: مفيش)\n" +
    "البيانات: (باقي البيانات المهمة سطراً بسطر: الاسم، العنوان، الحالة الاجتماعية، أي حقل مطبوع وقيمته. " +
    "ولو مش واضح اكتب: مش واضح)\n" +
    "النص: (كل النص المطبوع بالحرف سطراً بسطر)\n" +
    "ممنوع تماماً تخترع أي رقم أو اسم أو تاريخ غير ظاهر. اللي مش واضح اكتبه: مش واضح",
};
const ALLOWED_ORIGINS = [
  'https://ayman-world.vercel.app',
  'https://www.ayman-world.vercel.app',
  'https://ayman-world.surge.sh',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];

/* الـ٥٩ لغة اللي تطبيق الأندرويد بيدعمها (ML Kit). السيرفر بياخد الكود بس،
   والاسم الإنجليزي هو اللي بيتكتب في البرومبت. أي كود برّه القايمة بيترفض،
   عشان محدش يقدر يكتب حاجة في البرومبت من خلال خانة اللغة. */
const LANGS = {
  ar: 'Arabic',
  en: 'English',
  af: 'Afrikaans',
  sq: 'Albanian',
  de: 'German',
  id: 'Indonesian',
  eo: 'Esperanto',
  es: 'Spanish',
  et: 'Estonian',
  ga: 'Irish',
  is: 'Icelandic',
  it: 'Italian',
  uk: 'Ukrainian',
  ur: 'Urdu',
  be: 'Belarusian',
  bg: 'Bulgarian',
  bn: 'Bengali',
  pl: 'Polish',
  pt: 'Portuguese',
  ta: 'Tamil',
  th: 'Thai',
  tl: 'Tagalog',
  te: 'Telugu',
  tr: 'Turkish',
  cs: 'Czech',
  ka: 'Georgian',
  da: 'Danish',
  ru: 'Russian',
  ro: 'Romanian',
  sv: 'Swedish',
  sw: 'Swahili',
  sk: 'Slovak',
  sl: 'Slovenian',
  zh: 'Chinese',
  fa: 'Persian',
  fr: 'French',
  fi: 'Finnish',
  vi: 'Vietnamese',
  cy: 'Welsh',
  ca: 'Catalan',
  hr: 'Croatian',
  ko: 'Korean',
  lv: 'Latvian',
  lt: 'Lithuanian',
  mk: 'Macedonian',
  mt: 'Maltese',
  mr: 'Marathi',
  ms: 'Malay',
  hu: 'Hungarian',
  nl: 'Dutch',
  hi: 'Hindi',
  ht: 'Haitian',
  he: 'Hebrew',
  el: 'Greek',
  ja: 'Japanese',
  gu: 'Gujarati',
  gl: 'Galician',
  kn: 'Kannada',
  no: 'Norwegian',
};

function translateInstruction(from, to) {
  const target = LANGS[to];
  const source = (from && from !== 'auto') ? LANGS[from] : null;
  const open = source
    ? `النص مكتوب باللغة ${source}.`
    : 'اكتشف لغة النص بنفسك الأول، وبعدها ترجمه.';
  return `أنت مترجم محترف. ${open} ترجم النص إلى اللغة ${target} ترجمة سليمة بلغة طبيعية، وحافظ على الأسماء والأرقام والتواريخ زي ما هي. اكتب الترجمة بس، من غير أي شرح أو تعليق.`;
}

const PROMPTS = {
  read: {
    ar: 'أنت تقرا نص مستخرج من صورة أو ملف لشخص كفيف. لخّص المهم في خمس جمل قصيرة على الأكثر، واذكر المبالغ والتواريخ والأرقام والمواعيد بالظبط زي ما هي في النص. لو النص فاتورة، اذكر الإجمالي والتاريخ والجهة. اكتب عربي بسيط من غير رموز ولا تعداد معقّد.',
    en: 'You read text extracted from an image or file for a blind person. Summarize the key points in at most five short sentences, and state amounts, dates, numbers and appointments exactly as they appear. Write plain text with no markup.',
  },
  summarize: {
    ar: 'ده تفريغ اجتماع. اكتب ملخص قصير في حدود ست جمل، وبعده قايمة المهام المتفق عليها (كل مهمة في سطر لوحدها، وابدأ كل سطر بـ«مهمة:»). متألّفش حاجة مش موجودة في النص.',
    en: 'This is a meeting transcript. Write a short summary of at most six sentences, then a list of agreed tasks (one per line, each starting with "Task:"). Do not invent anything that is not in the text.',
  },
};

/* حماية بسيطة: عدّاد في الذاكرة للنسخة اللي شغالة. مش دقيق بين النسخ،
   بس بيمنع الطلبات المتكررة من نفس الجهاز. */
const hits = new Map();

/* سقف يومي للموقع كله على نداءات جوجل. العدّاد في ذاكرة النسخة الواحدة،
   فلو فيرسل شغّل أكتر من نسخة في نفس الوقت، الرقم الحقيقي ممكن يبقى أعلى
   من السقف بمقدار عدد النسخ. الهدف إننا مانعديش حصة جوجل المجانية، والسقف
   بيتظبط من غير نشر بمتغير البيئة AI_DAILY_MAX. */
let dayKey = '';
let dayCount = 0;

function dayOfCairo() {
  return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
}

function dailyBudget() {
  const d = dayOfCairo();
  if (d !== dayKey) { dayKey = d; dayCount = 0; }
  if (dayCount >= MAX_PER_DAY) return false;
  dayCount += 1;
  return true;
}

/* عدادات قراية الصور: منفصلة عن عدادات النص، لأن كل صورة بتحسب على جوجل أغلى. */
const visionHits = new Map();
let visionDayKey = '';
let visionDayCount = 0;

function visionDailyBudget() {
  const d = dayOfCairo();
  if (d !== visionDayKey) { visionDayKey = d; visionDayCount = 0; }
  if (visionDayCount >= VISION_DAILY_MAX) return false;
  visionDayCount += 1;
  return true;
}

function visionRateLimited(ip) {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const list = (visionHits.get(ip) || []).filter((t) => now - t < hour);
  if (list.length >= VISION_PER_HOUR) { visionHits.set(ip, list); return true; }
  list.push(now);
  visionHits.set(ip, list);
  if (visionHits.size > 5000) visionHits.clear();
  return false;
}

function rateLimited(ip) {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => now - t < hour);
  if (list.length >= MAX_PER_HOUR) { hits.set(ip, list); return true; }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function originOf(req) {
  const o = req.headers.origin || '';
  return String(o).replace(/\/$/, '');
}

/* قراية صورة: التطبيق بيبعت الصورة، والسيرفر هو اللي بيكلّم جوجل بمفتاحه.
   الرد: { ok: true, text } أو SSE وقت ما stream: true. */
async function handleSee(req, res, body) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return send(res, 503, { ok: false, error: 'nokey' });

  const mode = String(body.mode || 'read');
  if (!VISION_PROMPTS[mode]) return send(res, 400, { ok: false, error: 'mode' });

  let image = typeof body.image === 'string' ? body.image.trim() : '';
  if (image.startsWith('data:')) {
    const comma = image.indexOf(',');
    image = comma >= 0 ? image.slice(comma + 1) : '';
  }
  if (!image) return send(res, 400, { ok: false, error: 'image' });
  if (image.length > MAX_IMAGE_BASE64) {
    return send(res, 413, { ok: false, error: 'image-long', max: MAX_IMAGE_BASE64 });
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(image)) return send(res, 400, { ok: false, error: 'image' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (visionRateLimited(ip)) return send(res, 429, { ok: false, error: 'rate' });
  if (!visionDailyBudget()) return send(res, 503, { ok: false, error: 'daily' });

  const payload = {
    contents: [{
      role: 'user',
      parts: [
        { text: VISION_PROMPTS[mode] },
        { inline_data: { mime_type: 'image/jpeg', data: image } },
      ],
    }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
  };

  const stream = body.stream === true;
  const url = `${stream ? STREAM_ENDPOINT : ENDPOINT}?key=${encodeURIComponent(key)}` +
    (stream ? '&alt=sse' : '');

  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'network' });
  }

  if (!r.ok) {
    if (r.status === 429) return send(res, 429, { ok: false, error: 'daily', status: 429 });
    return send(res, 502, { ok: false, error: 'upstream', status: r.status });
  }

  if (!stream) {
    const data = await r.json().catch(() => null);
    const out = (data && data.candidates && data.candidates[0] && data.candidates[0].content
      && data.candidates[0].content.parts || []).map((p) => p.text || '').join('').trim();
    if (!out) return send(res, 502, { ok: false, error: 'empty-reply' });
    return send(res, 200, { ok: true, text: out });
  }

  /* الستريم: بنمرر أجزاء جوجل زي ما هي، والتطبيق بيقرا كل جزء ويكمّل عليه. */
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  try {
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  } catch (e) {
    /* العميل قفل الاتصال أو جوجل قطع: اللي اتكتب خلاص اتكتب. */
  }
  res.end();
}

module.exports = async function handler(req, res) {
  const origin = originOf(req);
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method' });

  /* الطلبات من المتصفح لازم تكون من موقع عالم أيمن.
     تطبيق الأندرويد مش متصفح، ومابيبعتش Origin (جافا بتشيل الهيدر ده من الطلبات)،
     فبنتعرف عليه بهيدر X-Ayman-Client: eye. ده مش سر ومش بديل عن الحدود:
     الحماية الحقيقية هي سقف الاستخدام لكل IP والسقف اليومي وحجم الصورة.
     طلبات النص من غير Origin لسه بتترفض زي الأول. */
  const nativeApp = !origin && String(req.headers['x-ayman-client'] || '') === 'eye';
  if (!nativeApp && (!origin || !ALLOWED_ORIGINS.includes(origin))) {
    return send(res, 403, { ok: false, error: 'origin' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return send(res, 400, { ok: false, error: 'json' }); }
  }
  if (!body || typeof body !== 'object') return send(res, 400, { ok: false, error: 'json' });

  const task = String(body.task || '');
  if (nativeApp && task !== 'see') return send(res, 403, { ok: false, error: 'origin' });
  if (task === 'see') return handleSee(req, res, body);
  if (task !== 'translate' && !PROMPTS[task]) return send(res, 400, { ok: false, error: 'task' });

  const text = String(body.text || '').trim();
  if (!text) return send(res, 400, { ok: false, error: 'empty' });
  if (text.length > MAX_CHARS) return send(res, 413, { ok: false, error: 'long', max: MAX_CHARS });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return send(res, 503, { ok: false, error: 'nokey' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return send(res, 429, { ok: false, error: 'rate' });
  /* السقف اليومي: رسالة واضحة للتطبيق عشان يستخدم القاموس بدله من غير ما يبان عطل. */
  if (!dailyBudget()) return send(res, 503, { ok: false, error: 'daily' });

  const dir = body.dir === 'ar-en' ? 'en' : 'ar';

  /* لغة الهدف ولغة المصدر: كود من قايمة اللغات بس، أو 'auto' للمصدر. */
  const rawTo = String(body.to || '').toLowerCase().slice(0, 8);
  const rawFrom = String(body.from || '').toLowerCase().slice(0, 8);
  if (rawTo && !LANGS[rawTo]) return send(res, 400, { ok: false, error: 'lang' });
  if (rawFrom && rawFrom !== 'auto' && !LANGS[rawFrom]) return send(res, 400, { ok: false, error: 'lang' });

  let instruction;
  if (task === 'translate') {
    const to = LANGS[rawTo] ? rawTo : (body.dir === 'ar-en' ? 'en' : 'ar');
    const from = rawFrom === 'auto' ? 'auto'
      : LANGS[rawFrom] ? rawFrom
      : (body.dir === 'ar-en' ? 'ar' : body.dir === 'en-ar' ? 'en' : 'auto');
    instruction = translateInstruction(from, to);
  } else {
    instruction = PROMPTS[task][dir] || PROMPTS[task].ar;
  }

  try {
    const payload = {
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
    };
    const r = await fetch(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      /* 429 من جوجل معناها إن الحصة خلصت: بنقول للتطبيق «مش متاحة دلوقتي» بدل «عطل». */
      if (r.status === 429) return send(res, 429, { ok: false, error: 'daily', status: 429 });
      return send(res, 502, { ok: false, error: 'upstream', status: r.status });
    }
    const out = (data && data.candidates && data.candidates[0] && data.candidates[0].content
      && data.candidates[0].content.parts || []).map((p) => p.text || '').join('').trim();
    if (!out) return send(res, 502, { ok: false, error: 'empty-reply' });
    return send(res, 200, { ok: true, text: out });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'network' });
  }
};

module.exports.config = { maxDuration: 60 };
module.exports.PROMPTS = PROMPTS;
module.exports.LANGS = LANGS;
module.exports.translateInstruction = translateInstruction;
module.exports.MAX_CHARS = MAX_CHARS;
module.exports.MAX_PER_HOUR = MAX_PER_HOUR;
module.exports.MAX_PER_DAY = MAX_PER_DAY;
module.exports.VISION_PROMPTS = VISION_PROMPTS;
module.exports.MAX_IMAGE_BASE64 = MAX_IMAGE_BASE64;
module.exports.VISION_PER_HOUR = VISION_PER_HOUR;
module.exports.VISION_DAILY_MAX = VISION_DAILY_MAX;
module.exports.handleSee = handleSee;
