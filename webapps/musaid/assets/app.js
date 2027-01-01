/* مساعد اجتماعات أيمن، النسخة الويب.
   بيسجل الاجتماع، بيكتب الكلام نص بمحرك التفريغ اللي في المتصفح،
   بيطلّع ملخص وقايمة مهام بقواعد بسيطة، وبيقرا كل ده بصوت عربي.
   الاجتماعات بتتحفظ على الجهاز بس. */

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
  get(k, d) { try { const v = localStorage.getItem('musaid.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('musaid.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- التخزين ---------- */

const DB_NAME = 'musaid-web';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meetings')) db.createObjectStore('meetings', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(value) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('meetings', 'readwrite');
    tx.objectStore('meetings').put(value);
    tx.oncomplete = () => res(value);
    tx.onerror = () => rej(tx.error);
  });
}
async function dbAll() {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('meetings', 'readonly');
    const req = tx.objectStore('meetings').getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}
async function dbDel(id) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('meetings', 'readwrite');
    tx.objectStore('meetings').delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/* ---------- الكلام ---------- */

const synth = window.speechSynthesis;
const SPEEDS = [
  { label: 'بطيء', rate: 0.8 },
  { label: 'عادي', rate: 1 },
  { label: 'سريع', rate: 1.35 },
];
let speedIndex = Number(prefs.get('speed', 1)) || 1;

const tts = {
  voice: null,
  speaking: false,
  stop() { if (synth) synth.cancel(); this.speaking = false; },
  speak(text, onEnd) {
    if (!text || !text.trim()) { say('مفيش حاجة تتقال.'); return; }
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    this.stop();
    if (!this.voice) {
      const voices = synth.getVoices() || [];
      const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
      this.voice = arabic.find((v) => /maged|majed|laila|mouna|tarik|hoda/i.test(v.name)) || arabic[0] || null;
    }
    const rate = SPEEDS[speedIndex].rate;
    const parts = String(text).match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
    let i = 0;
    this.speaking = true;
    const next = () => {
      if (!this.speaking || i >= parts.length) { this.speaking = false; if (onEnd) onEnd(); return; }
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
};

/* ---------- التسجيل والتفريغ ---------- */

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let current = null;       // الاجتماع الحالي
let elapsed = 0;          // ثواني
let timerId = 0;
let running = false;

function mmss(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${ar(String(m).padStart(2, '0'))}:${ar(String(s).padStart(2, '0'))}`;
}

function newMeeting() {
  const now = new Date();
  return {
    id: `m-${now.getTime()}`,
    title: `اجتماع ${ar(now.getDate())}/${ar(now.getMonth() + 1)} — ${ar(now.getHours())}:${ar(String(now.getMinutes()).padStart(2, '0'))}`,
    startedAt: now.getTime(),
    endedAt: 0,
    pinned: false,
    lines: [],
  };
}

function paintLive() {
  const box = $('live');
  box.textContent = '';
  if (!current || !current.lines.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'لسه مفيش كلام. اضغط «ابدأ الاجتماع» واتكلم.';
    box.appendChild(p);
    return;
  }
  for (const line of current.lines) {
    if (line.kind === 'mark') {
      const d = document.createElement('p');
      d.className = 'marker';
      d.textContent = `علامة عند ${mmss(line.t)}`;
      box.appendChild(d);
      continue;
    }
    const p = document.createElement('p');
    p.className = 'line';
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = mmss(line.t);
    p.appendChild(t);
    p.appendChild(document.createTextNode(line.text));
    box.appendChild(p);
  }
  box.scrollTop = box.scrollHeight;
}

function addLine(text, kind = 'say') {
  if (!current) return;
  current.lines.push({ t: elapsed, text, kind });
  paintLive();
}

function startTimer() {
  clearInterval(timerId);
  timerId = setInterval(() => {
    elapsed += 1;
    $('timer').textContent = mmss(elapsed);
  }, 1000);
}

function startRecognition() {
  if (!SR) return false;
  try {
    rec = new SR();
  } catch { return false; }
  rec.lang = 'ar-EG';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let lastFinal = '';
  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const r = event.results[i];
      const text = (r[0] && r[0].transcript || '').trim();
      if (!text) continue;
      if (r.isFinal) {
        if (text !== lastFinal) { addLine(text); lastFinal = text; awUsed(); }
      } else {
        interim += text + ' ';
      }
    }
    if (interim.trim()) say(`بيكتب: ${interim.trim()}`);
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      warn('المتصفح مش سامح بالمايك. افتح إعدادات المتصفح واسمح بالميكروفون للموقع ده.');
      running = false;
    } else if (e.error === 'no-speech') {
      say('مسمعتش كلام. لسه بيسجل.');
    } else {
      warn(`التفريغ وقف: ${e.error}. التسجيل لسه شغال، واضغط «كمّل» لو وقف.`);
    }
  };
  rec.onend = () => {
    // بعض المتصفحات بتقفل التفريغ لوحده؛ بنشغّله تاني لو لسه بنسجل.
    if (running) {
      try { rec.start(); } catch { /* هيتشغّل مع أول كلمة */ }
    }
  };
  try { rec.start(); return true; } catch { return false; }
}

$('btn-start').addEventListener('click', async () => {
  if (running) return;
  current = newMeeting();
  elapsed = 0;
  running = true;
  $('timer').textContent = mmss(0);
  $('rec-dot').hidden = false;
  $('btn-start').hidden = true;
  $('btn-pause').hidden = false;
  $('btn-resume').hidden = true;
  $('btn-mark').hidden = false;
  $('btn-finish').hidden = false;
  $('result').hidden = true;
  startTimer();
  paintLive();
  const ok = startRecognition();
  if (!ok) warn('المتصفح ده مش بيدعم كتابة الكلام. تقدر تضيف السطور بالكيبورد، والملخص هيتحسب منهم.');
  else say('بدأنا. اتكلم عادي، وأنا بكتب.');
});

$('btn-pause').addEventListener('click', () => {
  running = false;
  clearInterval(timerId);
  $('rec-dot').hidden = true;
  if (rec) { try { rec.stop(); } catch { /* تجاهل */ } }
  $('btn-pause').hidden = true;
  $('btn-resume').hidden = false;
  say('التسجيل وقف. اضغط «كمّل» لما تحب ترجع.');
});

$('btn-resume').addEventListener('click', () => {
  if (!current) return;
  running = true;
  $('rec-dot').hidden = false;
  $('btn-pause').hidden = false;
  $('btn-resume').hidden = true;
  startTimer();
  startRecognition();
  say('كمّلنا التسجيل.');
});

$('btn-mark').addEventListener('click', () => {
  addLine('', 'mark');
  say(`اتعلمت على اللحظة ${mmss(elapsed)}.`);
});

$('btn-manual').addEventListener('click', () => {
  const input = $('manual');
  const text = input.value.trim();
  if (!text) return;
  if (!current) { current = newMeeting(); elapsed = 0; paintLive(); $('btn-finish').hidden = false; $('btn-start').hidden = true; }
  addLine(text);
  input.value = '';
  say('اتضاف.');
});
$('manual').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-manual').click(); });

/* ---------- الملخص والمهام ---------- */

const TASK_CUES = ['لازم', 'ضروري', 'مطلوب', 'هنعمل', 'هيعمل', 'هتعمل', 'قرار', 'اتفقنا', 'مسؤول', 'مسئول', 'الموعد', 'بكرة', 'الأسبوع الجاي', 'قبل نهاية', 'نبعت', 'نراجع', 'نجهز', 'يتعمل', 'يتنفذ'];
const TOPIC_CUES = ['الموضوع', 'بخصوص', 'بالنسبة', 'الفكرة', 'المشكلة', 'الهدف', 'الخطة', 'الميزانية'];

function buildSummary(meeting) {
  const says = meeting.lines.filter((l) => l.kind !== 'mark' && l.text);
  const tasks = [];
  const topics = [];
  for (const l of says) {
    if (TASK_CUES.some((c) => l.text.includes(c))) tasks.push(l.text);
    if (TOPIC_CUES.some((c) => l.text.includes(c))) topics.push(l.text);
  }
  const marks = meeting.lines.filter((l) => l.kind === 'mark').map((l) => mmss(l.t));
  return {
    count: says.length,
    words: says.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0),
    duration: mmss(Math.max(meeting.endedAt ? Math.round((meeting.endedAt - meeting.startedAt) / 1000) : elapsed, 0)),
    tasks: [...new Set(tasks)].slice(0, 12),
    topics: [...new Set(topics)].slice(0, 8),
    marks,
  };
}

function summaryText(meeting) {
  const s = buildSummary(meeting);
  const parts = [];
  parts.push(meeting.title);
  parts.push(`المدة ${s.duration}، والكلام ${ar(s.count)} سطر، حوالي ${ar(s.words)} كلمة.`);
  if (s.topics.length) parts.push(`الموضوعات: ${s.topics.join('. ')}.`);
  if (s.tasks.length) parts.push(`المهام: ${s.tasks.map((t, i) => `${ar(i + 1)}) ${t}`).join(' ')}`);
  else parts.push('مفيش جمل باينة إنها مهمة.');
  if (s.marks.length) parts.push(`علامات عند ${s.marks.join(' و')}.`);
  return parts.join('\n');
}

function paintSummary(meeting) {
  const s = buildSummary(meeting);
  const box = $('summary');
  box.textContent = '';
  const add = (label, value) => {
    const p = document.createElement('p');
    const b = document.createElement('strong');
    b.textContent = `${label}: `;
    p.appendChild(b);
    p.appendChild(document.createTextNode(value));
    box.appendChild(p);
  };
  add('المدة', s.duration);
  add('عدد السطور', ar(s.count));
  add('عدد الكلمات', `حوالي ${ar(s.words)}`);
  if (s.topics.length) add('الموضوعات', s.topics.join(' · '));
  if (s.marks.length) add('علامات', s.marks.join(' · '));
  const h = document.createElement('h3');
  h.textContent = 'المهام';
  box.appendChild(h);
  if (s.tasks.length) {
    const ul = document.createElement('ul');
    for (const t of s.tasks) {
      const li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    }
    box.appendChild(ul);
  } else {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'مفيش جمل باينة إنها مهمة.';
    box.appendChild(p);
  }
  $('m-title').textContent = meeting.title;
  const full = $('full-text');
  full.textContent = meeting.lines.map((l) => (l.kind === 'mark' ? `— علامة عند ${mmss(l.t)} —` : `[${mmss(l.t)}] ${l.text}`)).join('\n');
}

$('btn-finish').addEventListener('click', async () => {
  if (!current) return;
  running = false;
  clearInterval(timerId);
  if (rec) { try { rec.stop(); } catch { /* تجاهل */ } }
  current.endedAt = Date.now();
  if (!current.lines.length) { warn('الاجتماع فاضي. مفيش كلام اتسجل.'); return; }
  await dbPut(current);
  $('rec-dot').hidden = true;
  $('btn-pause').hidden = true;
  $('btn-resume').hidden = true;
  $('btn-mark').hidden = true;
  $('btn-finish').hidden = true;
  $('btn-start').hidden = false;
  $('result').hidden = false;
  paintSummary(current);
  await paintMeetings();
  $('result').scrollIntoView({ block: 'start', behavior: 'smooth' });
  const s = buildSummary(current);
  say(`خلص الاجتماع. ${ar(s.count)} سطر، و${ar(s.tasks.length)} مهمة.`);
});

let aiSummary = '';

$('btn-ai').addEventListener('click', async () => {
  if (!current) { warn('افتح اجتماع الأول.'); return; }
  const transcript = current.lines.filter((l) => l.kind !== 'mark' && l.text).map((l) => l.text).join('\n');
  if (!transcript.trim()) { warn('الاجتماع مفيهوش كلام.'); return; }
  const btn = $('btn-ai');
  btn.disabled = true;
  say('بجهّز الملخص…');
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'summarize', text: transcript.slice(0, 8000) }),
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
    warn('خدمة الملخص مش متاحة دلوقتي. الملخص اللي على الجهاز شغال زي ما هو.');
  } finally {
    btn.disabled = false;
  }
});

$('btn-ai-speak').addEventListener('click', () => { if (aiSummary) { tts.speak(aiSummary); say('بقرا الملخص.'); } });
$('btn-ai-copy').addEventListener('click', async () => {
  if (!aiSummary) return;
  try { await navigator.clipboard.writeText(aiSummary); say('الملخص اتنسخ.'); }
  catch { warn('المتصفح مش سامح بالنسخ.'); }
});

$('btn-read-summary').addEventListener('click', () => { if (current) tts.speak(summaryText(current)); });
$('btn-read-all').addEventListener('click', () => {
  if (current) tts.speak(current.lines.filter((l) => l.text).map((l) => l.text).join('. '));
});
$('btn-copy-summary').addEventListener('click', async () => {
  if (!current) return;
  try { await navigator.clipboard.writeText(summaryText(current)); say('الملخص اتنسخ.'); }
  catch { warn('المتصفح مش سامح بالنسخ. حدّد النص وانسخه بإيدك.'); }
});
$('btn-share-summary').addEventListener('click', async () => {
  if (!current) return;
  if (navigator.share) {
    try { await navigator.share({ title: current.title, text: summaryText(current) }); return; } catch { /* قفل */ }
  }
  $('btn-copy-summary').click();
});

/* ---------- قايمة الاجتماعات ---------- */

let meetings = [];

async function paintMeetings() {
  meetings = (await dbAll()).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.startedAt - a.startedAt);
  const q = ($('q').value || '').trim();
  const box = $('meetings');
  box.textContent = '';
  const shown = meetings.filter((m) => {
    if (!q) return true;
    const text = `${m.title} ${m.lines.map((l) => l.text).join(' ')}`;
    return text.includes(q);
  });
  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = q ? 'مفيش اجتماع فيه الكلمة دي.' : 'لسه مفيش اجتماعات محفوظة.';
    box.appendChild(p);
    return;
  }
  for (const m of shown) {
    const card = document.createElement('div');
    card.className = `card${m.pinned ? ' pinned' : ''}`;

    const h = document.createElement('h3');
    h.textContent = m.title;
    if (m.pinned) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = ' — مثبّت';
      h.appendChild(badge);
    }
    card.appendChild(h);

    const s = buildSummary(m);
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = `${s.duration} · ${ar(s.count)} سطر · ${ar(s.tasks.length)} مهمة`;
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const open = document.createElement('button');
    open.className = 'btn';
    open.type = 'button';
    open.textContent = 'افتح';
    open.addEventListener('click', () => {
      current = m;
      elapsed = Math.round((m.endedAt - m.startedAt) / 1000) || 0;
      $('timer').textContent = mmss(elapsed);
      paintLive();
      $('result').hidden = false;
      paintSummary(m);
      $('result').scrollIntoView({ block: 'start', behavior: 'smooth' });
      say(`فتحت ${m.title}.`);
    });
    actions.appendChild(open);

    const read = document.createElement('button');
    read.className = 'btn';
    read.type = 'button';
    read.textContent = 'اسمع الملخص';
    read.addEventListener('click', () => tts.speak(summaryText(m)));
    actions.appendChild(read);

    const pin = document.createElement('button');
    pin.className = 'btn';
    pin.type = 'button';
    pin.textContent = m.pinned ? 'شيل التثبيت' : 'ثبّت';
    pin.addEventListener('click', async () => {
      m.pinned = !m.pinned;
      await dbPut(m);
      await paintMeetings();
      say(m.pinned ? 'اتثبّت.' : 'اتشال التثبيت.');
    });
    actions.appendChild(pin);

    const del = document.createElement('button');
    del.className = 'btn';
    del.type = 'button';
    del.textContent = 'امسح';
    del.addEventListener('click', async () => {
      if (!confirm(`تمسح «${m.title}»؟`)) return;
      await dbDel(m.id);
      await paintMeetings();
      say('اتمسح.');
    });
    actions.appendChild(del);

    card.appendChild(actions);
    box.appendChild(card);
  }
}

$('q').addEventListener('input', paintMeetings);

$('btn-delete-all').addEventListener('click', async () => {
  const keep = meetings.filter((m) => m.pinned);
  if (!confirm(`هتمسح ${meetings.length - keep.length} اجتماع مش مثبّت. تكمّل؟`)) return;
  for (const m of meetings) if (!m.pinned) await dbDel(m.id);
  await paintMeetings();
  say('اتمسحت الاجتماعات اللي مش مثبتة.');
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

function paintSpeed() { $('btn-speed').textContent = `سرعة الصوت: ${SPEEDS[speedIndex].label}`; }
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
paintSpeed();
paintTheme();
paintText();

$('btn-speed').addEventListener('click', () => {
  speedIndex = (speedIndex + 1) % SPEEDS.length;
  prefs.set('speed', speedIndex);
  paintSpeed();
  say(`سرعة الصوت: ${SPEEDS[speedIndex].label}`);
});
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

/* ---------- التثبيت على الشاشة الرئيسية ---------- */

function setupInstall() {
  const btn = $('btn-install');
  const hint = $('install-hint');
  if (!btn) return;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) {
    if (hint) hint.textContent = 'على الآيفون والآيباد: دوس زر المشاركة في سفاري، وبعدين «إضافة إلى الشاشة الرئيسية».';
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
    if (hint) hint.textContent = 'اتثبّت التطبيق على الشاشة الرئيسية.';
  });
}

/* ---------- التشغيل ---------- */

setupInstall();

$('timer').textContent = mmss(0);
paintLive();
paintMeetings().catch(() => {});
if (!SR) warn('المتصفح ده مش بيدعم كتابة الكلام لوحده. تقدر تضيف السطور بالكيبورد، والملخص والمهام هيتحسبوا منهم.');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch(() => {});
  });
}


/* --- حدث GoatCounter: "استُخدم" مرة واحدة بس لكل جهاز --- */
let awUsedSent = false;
function awUsed() {
  try {
    if (awUsedSent) return;
    const KEY = 'aw-used:musaid';
    if (localStorage.getItem(KEY) === '1') { awUsedSent = true; return; }
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({ path: 'programs/musa3id-ijtima3at/used', event: true });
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
