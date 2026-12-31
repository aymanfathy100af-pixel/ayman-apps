/* استخراج الروابط والمفاتيح، النسخة الويب.
   بيقرا صفحة محفوظة أو الصفحة اللي انت عليها، ويطلع الروابط والأزرار والعناوين
   وخانات الكتابة في قايمة واحدة. كل حاجة على الجهاز: مفيش صفحة بتتبعت لأي مكان. */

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
  get(k, d) { try { const v = localStorage.getItem('mokhtar.' + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mokhtar.' + k, String(v)); } catch { /* تجاهل */ } },
};

/* ---------- استخراج العناصر ---------- */

const MAX_ITEMS = 400;
const TYPES = { link: 'رابط', button: 'زرار', heading: 'عنوان', field: 'خانة' };

function textOf(el) {
  const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  if (t) return t;
  const label = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt');
  if (label) return label.trim();
  const img = el.querySelector('img[alt]');
  if (img) return img.getAttribute('alt').trim();
  return '';
}

function extract(root, baseUrl) {
  const items = [];
  const push = (type, el, href) => {
    if (items.length >= MAX_ITEMS) return;
    const text = textOf(el) || (href ? href : '');
    if (!text) return;
    items.push({ type, text, href: href || '', level: el.tagName && /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0 });
  };

  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (!href || href.startsWith('javascript:')) continue;
    let abs = href;
    if (baseUrl !== null && baseUrl !== undefined) {
      try { abs = new URL(href, baseUrl || location.href).href; } catch { /* سيبه زي ما هو */ }
    }
    push('link', a, abs);
  }
  for (const b of root.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]')) {
    push('button', b);
  }
  for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')) {
    push('heading', h);
  }
  for (const f of root.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')) {
    const label = f.labels && f.labels.length ? f.labels[0].innerText : '';
    const name = (label || f.getAttribute('aria-label') || f.getAttribute('placeholder') || f.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
    if (name) items.push({ type: 'field', text: name, href: '', level: 0 });
  }
  return items;
}

function countBy(items) {
  const c = { link: 0, button: 0, heading: 0, field: 0 };
  for (const it of items) c[it.type] += 1;
  return c;
}

function countsSentence(items) {
  const c = countBy(items);
  const parts = [];
  if (c.link) parts.push(`${ar(c.link)} رابط`);
  if (c.button) parts.push(`${ar(c.button)} زرار`);
  if (c.heading) parts.push(`${ar(c.heading)} عنوان`);
  if (c.field) parts.push(`${ar(c.field)} خانة كتابة`);
  if (!parts.length) return 'مالقيتش حاجة في الصفحة دي.';
  const tail = items.length >= MAX_ITEMS ? ` (وقفت عند أول ${ar(MAX_ITEMS)} عنصر)` : '';
  return `الصفحة فيها ${parts.join(' و')}${tail}.`;
}

/* ---------- العرض ---------- */

let allItems = [];
let pageName = '';

const listEl = $('list');
const resultEl = $('result');

function render() {
  if (allItems.length) awUsed();
  const filter = $('filter').value;
  const q = ($('q').value || '').trim().toLowerCase();
  const shown = allItems.filter((it) => {
    if (filter !== 'all' && it.type !== filter) return false;
    if (q && !(`${it.text} ${it.href}`.toLowerCase().includes(q))) return false;
    return true;
  });

  listEl.textContent = '';
  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'مفيش عناصر مطابقة.';
    listEl.appendChild(p);
    return;
  }

  let index = 0;
  for (const it of shown) {
    index += 1;
    const card = document.createElement('div');
    card.className = 'card';

    const h = document.createElement('h3');
    h.textContent = `${ar(index)}. ${it.text}`;
    if (it.type === 'heading' && it.level) h.setAttribute('aria-label', `عنوان ${ar(it.level)}: ${it.text}`);
    card.appendChild(h);

    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = it.type === 'link' ? `رابط: ${it.href}` : TYPES[it.type];
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'actions';

    if (it.type === 'link' && /^https?:/i.test(it.href)) {
      const open = document.createElement('a');
      open.className = 'btn';
      open.href = it.href;
      open.textContent = 'افتح الرابط';
      actions.appendChild(open);
    }

    const copy = document.createElement('button');
    copy.className = 'btn';
    copy.type = 'button';
    copy.textContent = it.type === 'link' ? 'انسخ الرابط' : 'انسخ النص';
    copy.addEventListener('click', () => copyText(it.type === 'link' ? it.href : it.text, 'العنصر'));
    actions.appendChild(copy);

    const speak = document.createElement('button');
    speak.className = 'btn';
    speak.type = 'button';
    speak.textContent = 'اسمع';
    speak.addEventListener('click', () => tts.speak(it.type === 'link' ? `${it.text}. ${it.href}` : it.text));
    actions.appendChild(speak);

    if (navigator.share) {
      const share = document.createElement('button');
      share.className = 'btn';
      share.type = 'button';
      share.textContent = 'شارك';
      share.addEventListener('click', async () => {
        try { await navigator.share({ title: pageName || 'قايمة الصفحة', text: it.type === 'link' ? `${it.text}\n${it.href}` : it.text }); } catch { /* قفل */ }
      });
      actions.appendChild(share);
    }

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
  render();
  resultEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
  say(countsSentence(items));
}

/* ---------- الكلام ---------- */

const synth = window.speechSynthesis;
const tts = {
  voice: null,
  stop() { if (synth) synth.cancel(); },
  speak(text) {
    if (!text) return;
    if (!synth) { warn('المتصفح ده مش بيدعم القراءة بالصوت. جرّب Safari أو Chrome.'); return; }
    this.stop();
    if (!this.voice) {
      const voices = synth.getVoices() || [];
      const arabic = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('ar'));
      this.voice = arabic.find((v) => /maged|majed|laila|mouna|tarik|hoda/i.test(v.name)) || arabic[0] || null;
    }
    const u = new SpeechSynthesisUtterance(String(text));
    u.lang = 'ar-EG';
    if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang || 'ar-EG'; }
    synth.speak(u);
  },
};

async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    say(`${what} اتنسخ.`);
  } catch {
    warn('المتصفح مش سامح بالنسخ. حدّد النص وانسخه بإيدك.');
  }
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
    if (!items.length) { warn('الملف ده مفيهوش روابط ولا أزرار ولا عناوين.'); return; }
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

$('btn-read-counts').addEventListener('click', () => {
  tts.speak(countsSentence(allItems));
});

$('btn-copy-all').addEventListener('click', () => {
  if (!allItems.length) return;
  const lines = [pageName, countsSentence(allItems), ''];
  let n = 0;
  for (const it of allItems) {
    n += 1;
    lines.push(`${ar(n)}. [${TYPES[it.type]}] ${it.text}${it.href ? ` — ${it.href}` : ''}`);
  }
  copyText(lines.join('\n'), 'القايمة');
});

$('filter').addEventListener('change', render);
$('q').addEventListener('input', render);

/* ---------- المفتاح على أي صفحة ---------- */

const KEY_CODE = `(function(){var T={a:'رابط',b:'زرار',h:'عنوان',f:'خانة'};var out=[];var t=function(e){return (e.innerText||e.textContent||e.getAttribute('aria-label')||e.getAttribute('title')||e.getAttribute('alt')||'').replace(/\\s+/g,' ').trim()};document.querySelectorAll('a[href]').forEach(function(a){var h=a.href;if(!h||h.indexOf('javascript:')===0)return;var x=t(a);if(x)out.push([T.a,x,h])});document.querySelectorAll('button,[role=button]').forEach(function(b){var x=t(b);if(x)out.push([T.b,x,''])});document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function(h){var x=t(h);if(x)out.push([T.h,x,''])});document.querySelectorAll('input:not([type=hidden]),select,textarea').forEach(function(f){var l=(f.labels&&f.labels[0]?f.labels[0].innerText:'')||f.getAttribute('aria-label')||f.getAttribute('placeholder')||f.getAttribute('name')||'';l=l.replace(/\\s+/g,' ').trim();if(l)out.push([T.f,l,''])});var w=window.open('','_blank');if(!w){alert('المتصفح قفل النافذة. جرّب تاني واضغط على المفتاح مرة واحدة.');return}var d=w.document;d.title='قايمة الصفحة';d.documentElement.lang='ar';d.documentElement.dir='rtl';d.body.style.cssText='font-family:system-ui,sans-serif;font-size:20px;line-height:1.8;padding:16px;max-width:900px;margin:auto';var c={};out.forEach(function(o){c[o[0]]=(c[o[0]]||0)+1});var s=Object.keys(c).map(function(k){return c[k]+' '+k}).join(' و ');d.body.innerHTML='<h1>اللي في الصفحة</h1><p>'+s+'</p><ol>'+out.map(function(o){return '<li>['+o[0]+'] '+(o[2]?'<a href="'+o[2].replace(/"/g,'&quot;')+'">'+o[1].replace(/</g,'&lt;')+'</a>':o[1].replace(/</g,'&lt;'))+'</li>'}).join('')+'</ol>'})();`;

function bookmarkletHref() {
  return 'javascript:' + encodeURIComponent(KEY_CODE);
}

$('btn-copy-key').addEventListener('click', () => copyText(bookmarkletHref(), 'كود المفتاح'));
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


/* --- حدث GoatCounter: "استُخدم" مرة واحدة بس لكل جهاز --- */
let awUsedSent = false;
function awUsed() {
  try {
    if (awUsedSent) return;
    const KEY = 'aw-used:mokhtar';
    if (localStorage.getItem(KEY) === '1') { awUsedSent = true; return; }
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({ path: 'programs/screenlist/used', event: true });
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
