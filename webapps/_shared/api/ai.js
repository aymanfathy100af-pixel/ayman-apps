/* دالة فيرسل واحدة لخدمات الذكاء الاصطناعي في تطبيقات عالم أيمن.
   المفتاح بيتقرأ من متغير البيئة GEMINI_API_KEY، وعمره ما بيوصل للمتصفح.
   الاستخدام: POST /api/ai  { task: 'translate' | 'read' | 'summarize', text, dir? }
   الرد: { ok: true, text } أو { ok: false, error } */

const MODEL = 'gemini-3.5-flash-lite';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const MAX_CHARS = 8000;
const MAX_PER_HOUR = 40;          // لكل IP، حماية بسيطة من سوء الاستخدام
const ALLOWED_ORIGINS = [
  'https://ayman-world.vercel.app',
  'https://www.ayman-world.vercel.app',
  'https://ayman-world.surge.sh',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];

const PROMPTS = {
  translate: {
    ar: 'أنت مترجم محترف. ترجم النص التالي إلى العربية ترجمة سليمة بلغة طبيعية، وحافظ على الأسماء والأرقام والتواريخ زي ما هي. اكتب الترجمة بس، من غير أي شرح أو تعليق.',
    en: 'You are a professional translator. Translate the text into natural, fluent English, keeping names, numbers and dates as they are. Output only the translation.',
  },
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

  // الطلبات من المتصفح لازم تكون من موقع عالم أيمن. الطلبات من غير Origin (سيرفرات) بتترفض كمان.
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return send(res, 403, { ok: false, error: 'origin' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return send(res, 400, { ok: false, error: 'json' }); }
  }
  if (!body || typeof body !== 'object') return send(res, 400, { ok: false, error: 'json' });

  const task = String(body.task || '');
  if (!PROMPTS[task]) return send(res, 400, { ok: false, error: 'task' });

  const text = String(body.text || '').trim();
  if (!text) return send(res, 400, { ok: false, error: 'empty' });
  if (text.length > MAX_CHARS) return send(res, 413, { ok: false, error: 'long', max: MAX_CHARS });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return send(res, 429, { ok: false, error: 'rate' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return send(res, 503, { ok: false, error: 'nokey' });

  const dir = body.dir === 'ar-en' ? 'en' : 'ar';
  const instruction = PROMPTS[task][dir] || PROMPTS[task].ar;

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
      const status = r.status === 429 ? 429 : 502;
      return send(res, status, { ok: false, error: 'upstream', status: r.status });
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
module.exports.MAX_CHARS = MAX_CHARS;
