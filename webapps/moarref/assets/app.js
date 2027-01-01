/* معرّف أيمن، النسخة الويب.
   تعرّف بالوجه على الجهاز: تحط صورة لكل واحد، وتفتح الكاميرا، وهو يقول الاسم بصوت عالي.
   الصور والأسماء بتتحفظ على الجهاز بس، ومفيش أي حاجة بتتبعت لأي مكان. */

const $ = (id) => document.getElementById(id);
const AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (n) => String(n).replace(/[0-9]/g, (d) => AR_D[+d]);

const statusEl = $('status');
const alertEl = $('alert');
const camNote = $('cam-note');
let alertTimer = 0;
function say(msg) { statusEl.textContent = msg; }
function note(msg) { camNote.textContent = msg; }
function warn(msg) {
  alertEl.hidden = false;
  alertEl.textContent = msg;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { alertEl.hidden = true; alertEl.textContent = ''; }, 12000);
}

const prefs = {
  get(k, d) { try { const v = localStorage.getItem('moarref.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('moarref.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- التخزين: الناس وملامح الوش ---------- */

const PKEY = 'moarref.people';
function getPeople() {
  try { return JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch { return []; }
}
function setPeople(list) {
  try { localStorage.setItem(PKEY, JSON.stringify(list)); } catch { warn('مساحة التخزين اتملّت.'); }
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
  last: '',
  lastAt: 0,
  pick() {
    const voices = synth ? (synth.getVoices() || []) : [];
    const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
    return arabic.find((v) => /maged|majed|laila|mouna|tarik|hoda/i.test(v.name)) || arabic[0] || null;
  },
  speak(text) {
    if (!text) return;
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    synth.cancel();
    if (!this.voice) this.voice = this.pick();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-EG';
    if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang || 'ar-EG'; }
    u.rate = SPEEDS[speedIndex].rate;
    synth.speak(u);
  },
};

/* ---------- موديل الوجه ---------- */

let faceapi = null;
let modelsReady = false;

async function loadModels() {
  if (modelsReady) return;
  say('بجهّز التعرّف على الوجوه… أول مرة بس.');
  faceapi = window.faceapi;
  if (!faceapi) throw new Error('faceapi-missing');
  const base = new URL('./models', import.meta.url).href;
  await faceapi.nets.tinyFaceDetector.loadFromUri(base);
  await faceapi.nets.faceLandmark68Net.loadFromUri(base);
  await faceapi.nets.faceRecognitionNet.loadFromUri(base);
  modelsReady = true;
  say('التعرّف جاهز.');
}

const OPTIONS = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });

/* بيطلع ملامح الوش من صورة أو فيديو. لو مفيش وش واضح بيرجع null. */
async function descriptorOf(source) {
  await loadModels();
  const res = await faceapi.detectSingleFace(source, OPTIONS()).withFaceLandmarks().withFaceDescriptor();
  return res ? Array.from(res.descriptor) : null;
}

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) { const d = a[i] - b[i]; sum += d * d; }
  return Math.sqrt(sum);
}

/* أحسن تطابق: بيرجع {name, dist} أو null. الحد ٠٫٥٥ (أقل = أقرب). */
function bestMatch(desc, list) {
  let best = null;
  for (const person of list) {
    for (const saved of person.descriptors || []) {
      if (!saved || saved.length !== desc.length) continue;
      const d = distance(desc, saved);
      if (!best || d < best.dist) best = { name: person.name, dist: d };
    }
  }
  if (best && best.dist <= 0.55) return best;
  return null;
}

/* ---------- ضيف شخص ---------- */

$('btn-photo').addEventListener('click', () => $('photo-input').click());

$('photo-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const name = ($('name').value || '').trim();
  if (!name) { warn('اكتب اسم الشخص الأول، وبعدين اختار الصورة.'); $('name').focus(); return; }
  try {
    say('بقرا الصورة…');
    const img = await loadImage(file);
    const desc = await descriptorOf(img);
    if (!desc) { warn('مفيش وش واضح في الصورة. جرّب صورة تانية الوش فيها واضح.'); return; }
    const people = getPeople();
    const existing = people.find((p) => p.name === name);
    if (existing) {
      existing.descriptors = [...(existing.descriptors || []), desc].slice(0, 5);
      if (!existing.photo) existing.photo = await thumb(img);
    } else {
      people.push({ name, descriptors: [desc], photo: await thumb(img), at: Date.now() });
    }
    setPeople(people);
    $('name').value = '';
    paintPeople();
    say(`اتضاف ${name}.`);
    note(`اتعرفنا على ${name}.`);
  } catch (err) {
    console.warn(err);
    warn('مقدرتش أقرا الصورة. جرّب صورة تانية.');
  }
});

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

async function thumb(img) {
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  ctx.drawImage(img, 0, 0, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/* ---------- قايمة الناس ---------- */

function paintPeople() {
  const box = $('people');
  box.textContent = '';
  const people = getPeople();
  if (!people.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'لسه مفيش حد. اكتب الاسم، واختار صورة.';
    box.appendChild(p);
    return;
  }
  for (const person of people) {
    const card = document.createElement('div');
    card.className = 'card';
    if (person.photo) {
      const im = document.createElement('img');
      im.className = 'face';
      im.src = person.photo;
      im.alt = '';
      card.appendChild(im);
    }
    const h = document.createElement('h3');
    h.textContent = person.name;
    card.appendChild(h);
    const meta = document.createElement('p');
    meta.className = 'meta';
    const n = (person.descriptors || []).length;
    meta.textContent = n === 1 ? 'صورة واحدة' : `${ar(n)} صور`;
    card.appendChild(meta);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const more = document.createElement('button');
    more.className = 'btn';
    more.type = 'button';
    more.textContent = 'ضيف صورة كمان';
    more.addEventListener('click', () => { $('name').value = person.name; $('photo-input').click(); });
    actions.appendChild(more);
    const del = document.createElement('button');
    del.className = 'btn';
    del.type = 'button';
    del.textContent = 'امسح';
    del.addEventListener('click', () => {
      if (!confirm(`تمسح ${person.name}؟`)) return;
      setPeople(getPeople().filter((p) => p.name !== person.name));
      paintPeople();
      say('اتمسح.');
    });
    actions.appendChild(del);
    card.appendChild(actions);
    box.appendChild(card);
  }
}

/* ---------- الكاميرا والتعرّف ---------- */

let stream = null;
let loop = 0;
let lastName = '';
let lastSpokenAt = 0;

async function startCam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    warn('المتصفح ده مش بيدعم الكاميرا. جرّب Safari أو Chrome، واتأكد إن الموقع مفتوح بـ https.');
    return;
  }
  try {
    await loadModels();
  } catch (err) {
    console.warn(err);
    warn('موديل التعرّف مش اتحمّل. اتأكد إن النت شغال أول مرة.');
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
  } catch (err) {
    warn('مقدرتش أفتح الكاميرا. لازم تسمح للموقع بالكاميرا من إعدادات المتصفح.');
    return;
  }
  const video = $('video');
  video.hidden = false;
  video.srcObject = stream;
  await video.play().catch(() => {});
  $('btn-start').hidden = true;
  $('btn-stop').hidden = false;
  $('btn-again').hidden = false;
  note('الكاميرا شغالة. وجّه الكاميرا ناحية اللي قدامك.');
  say('الكاميرا شغالة.');
  clearInterval(loop);
  loop = setInterval(tick, 900);
}

async function tick() {
  const video = $('video');
  if (!video.videoWidth || !stream) return;
  try {
    const desc = await descriptorOf(video);
    if (!desc) { note('مش شايف وش واضح دلوقتي.'); return; }
    const hit = bestMatch(desc, getPeople());
    if (!hit) { note('الوش ده مش معروف. تقدر تضيفه من تحت.'); return; }
    note(`اللي قدامك: ${hit.name}`);
    const now = Date.now();
    if (hit.name !== lastName || now - lastSpokenAt > 10000) {
      lastName = hit.name;
      lastSpokenAt = now;
      tts.speak(hit.name);
    }
  } catch { /* تجاهل الإطار ده */ }
}

function stopCam() {
  clearInterval(loop);
  loop = 0;
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }
  const video = $('video');
  video.srcObject = null;
  video.hidden = true;
  $('btn-start').hidden = false;
  $('btn-stop').hidden = true;
  $('btn-again').hidden = true;
  note('الكاميرا مقفولة.');
  say('الكاميرا اتقفلت.');
}

$('btn-start').addEventListener('click', startCam);
$('btn-stop').addEventListener('click', stopCam);
$('btn-again').addEventListener('click', () => {
  if (lastName) tts.speak(lastName);
  else say('لسه مفيش حد اتعرّفنا عليه.');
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

paintPeople();
note('الكاميرا مقفولة.');

/* أدوات الاختبار: بتشتغل بس لو الصفحة اتفتحت بـ ?test=1 */
if (new URLSearchParams(location.search).get('test') === '1') {
  window.__moarref = { descriptorOf, bestMatch, distance, loadModels, getPeople, setPeople };
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch(() => {});
  });
}
