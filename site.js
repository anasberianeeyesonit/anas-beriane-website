// Anas Beriane: public site behaviour.
// Content (films, categories, AB clips, text) comes from the backoffice: GET /api/public/site.
// Layout and motion follow the original single-page design.

import { startMonogram } from './monogram.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let FILMS = [];
let list = [];
let filter = 'all';
let cur = 0;
let mode = 'reel';

// ---------- media helpers ----------

const gradient = (f) => `linear-gradient(120deg,${f.colors.join(',')})`;
// Stills: a local copy (npm run assets:thumbs) when present, otherwise straight from Vimeo's image server.
const still = (f, size) =>
  f.still
    ? `<img class="th" src="${esc(f.still)}" alt="" loading="lazy">`
    : f.thumb
      ? `<img class="th" src="https://i.vimeocdn.com/video/${esc(f.thumb)}-d_${size}" alt="" loading="lazy">`
      : '';
// A film with its own loop clip plays it from /assets/media (instant); pCloud films play their file muted;
// Vimeo films use Vimeo's silent background player.
const loop = (f) =>
  f.loop
    ? `<video src="${esc(f.loop)}" muted loop playsinline autoplay preload="auto"></video>`
    : f.source === 'pcloud'
      ? `<video src="${esc(f.stream)}" muted loop playsinline autoplay preload="metadata"></video>`
      : `<iframe src="https://player.vimeo.com/video/${esc(f.id)}?background=1&muted=1&dnt=1" title="" tabindex="-1" allow="autoplay"></iframe>`;
// pCloud files are full-quality masters (often 4K), so: only the centre panel streams one (unless the film has its
// own loop clip), only after the visitor has stopped on it for a moment, and not on phones or with data saver on
// (the still stays and the full film plays when tapped).
const heavy = (f) => f.source === 'pcloud' && !f.loop;
const lite = () => innerWidth < 700 || Boolean(navigator.connection && navigator.connection.saveData);
let pcTimer = 0;
function previewPcloud(f, clip) {
  clearTimeout(pcTimer);
  if (lite()) return;
  pcTimer = setTimeout(async () => {
    if (list[cur] !== f) return;
    const url = await ensureStream(f);
    if (!url || list[cur] !== f || clip.querySelector('video')) return;
    clip.insertAdjacentHTML('beforeend', `<video src="${esc(url)}" muted loop playsinline autoplay preload="metadata"></video>`);
  }, 700);
}

// No right-click "Save video as…" / "Copy video address" on the site's videos.
document.addEventListener('contextmenu', (e) => { if (e.target instanceof HTMLVideoElement) e.preventDefault(); });
// Missing stills are removed so the colour gradient behind them shows instead.
document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement && e.target.classList.contains('th')) e.target.remove(); }, true);
// Fade loops in once they can play.
document.addEventListener('canplay', (e) => {
  const v = e.target;
  if (v instanceof HTMLVideoElement && v.closest('.it')) { v.classList.add('ok'); v.play().catch(() => {}); }
}, true);
document.addEventListener('load', (e) => {
  const f = e.target;
  if (f instanceof HTMLIFrameElement && f.closest('.it')) setTimeout(() => f.classList.add('ok'), 1200);
}, true);

// ---------- intro → reel transition ----------
// The intro shows on every visit; a direct link (#work, #studio, #contact) skips it.
// Entering: the AB flies toward the camera and dissolves while the reel slides in panel by panel.

let leaving = false;
function enter(instant) {
  const i = $('#intro');
  if (i.hidden || leaving) return;
  if (instant === true || reduceMotion) { i.hidden = true; return; }
  leaving = true;
  const b = document.body;
  b.classList.add('pre');
  i.classList.add('leaving');
  setTimeout(() => { b.classList.add('arriving'); b.classList.remove('pre'); reelArrive(); }, 420);
  setTimeout(() => { i.hidden = true; i.classList.remove('leaving'); leaving = false; }, 1050);
  setTimeout(() => b.classList.remove('arriving'), 2200);
}
if (location.hash) enter(true);
$('#enter').addEventListener('click', () => enter());

// ---------- site text from settings ----------

function applySettings(s) {
  if (s.page_title) document.title = s.page_title;
  if (s.meta_description) document.querySelector('meta[name="description"]').setAttribute('content', s.meta_description);
  for (const el of $$('[data-s]')) {
    const v = s[el.dataset.s];
    if (typeof v === 'string') el.textContent = v;
  }
  if (s.name) {
    const words = s.name.trim().split(/\s+/);
    $('#bigname').innerHTML = words.length > 1 ? `${esc(words[0])}<br>${esc(words.slice(1).join(' '))}` : esc(words[0]);
  }
  $('#steps').innerHTML = (s.steps || []).map((st) => `<div><span class="small">Stage</span><b>${esc(st.title)}</b><p>${esc(st.text)}</p></div>`).join('');
  $('#artists').innerHTML = (s.artists || []).map((a) => `<li>${esc(a)}</li>`).join('');
  $('#brands').innerHTML = (s.brands || []).map((a) => `<li>${esc(a)}</li>`).join('');
  if (s.email) { $('#mail').textContent = s.email; $('#mail').href = `mailto:${s.email}`; }
  $('#links').innerHTML = (s.links || []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('');
}

// ---------- filters + reel ----------

function renderFilters(categories) {
  const all = { key: 'all', label: 'All', count: FILMS.length };
  // Empty categories show faded until films are added to them.
  $('#filters').innerHTML = [all, ...categories]
    .map((c) => `<button type="button" data-k="${esc(c.key)}" aria-pressed="${c.key === filter}"${c.count ? '' : ' disabled title="Coming soon"'}>${esc(c.label)}<sup>${c.count}</sup></button>`)
    .join('');
}
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  filter = b.dataset.k;
  $$('#filters button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  build(0);
});

function build(i) {
  list = filter === 'all' ? FILMS : FILMS.filter((f) => f.category === filter);
  pos = [];
  if (!list.length) {
    $('#lane').innerHTML = '<div class="state up">No films yet</div>';
    return;
  }
  $('#lane').innerHTML = list
    .map(
      (f, k) => `<div class="it" style="--g:${gradient(f)};--i:${Math.min(k, 8)}" data-k="${k}" role="button" tabindex="0" aria-label="${esc(f.artist + ' — ' + f.title)}">
  <div class="cap up"><div><h2>${esc(f.artist)}</h2><p>${esc(f.title)}</p></div><p>${esc(f.categoryLabel)}${f.year ? ' · ' + esc(f.year) : ''}</p></div>
  <div class="clip">${still(f, 960)}</div><span class="hint up">Watch the film →</span></div>`
    )
    .join('');
  go(i, true);
}

// ---------- reel motion ----------
// Like the reference: every panel is positioned with transform and sized in px, frame by frame, easing toward its
// target. Nothing triggers a layout of the whole row, a new move can start mid-way without a jump, and players are
// only added once the reel has come to rest.

const GAP = 6;
const TAU = 120; // ms: how quickly panels catch up with their target (smaller = snappier)
let pos = []; // per panel: { x, y, w, h } as currently drawn
let raf = 0;
let lastT = 0;
let settleCb = null;

function sizes() {
  const s = $('#track .probe.s').getBoundingClientRect();
  const b = $('#track .probe.b').getBoundingClientRect();
  return { sw: s.width, sh: s.height, bw: b.width, bh: b.height };
}

function targets() {
  const track = $('#track');
  const W = track.clientWidth;
  const H = track.clientHeight;
  const { sw, sh, bw, bh } = sizes();
  const t = list.map((_, k) => (k === cur ? { w: bw, h: bh } : { w: sw, h: sh }));
  t[cur].x = (W - bw) / 2;
  for (let k = cur - 1; k >= 0; k--) t[k].x = t[k + 1].x - GAP - t[k].w;
  for (let k = cur + 1; k < t.length; k++) t[k].x = t[k - 1].x + t[k - 1].w + GAP;
  t.forEach((p) => (p.y = (H - p.h) / 2));
  return t;
}

function draw(el, p) {
  el.style.transform = `translate3d(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px,0)`;
  el.style.width = `${p.w.toFixed(2)}px`;
  el.style.height = `${p.h.toFixed(2)}px`;
}

function animate(now, onSettled) {
  const its = $$('.it');
  const goal = targets();
  if (pos.length !== goal.length) pos = goal.map((g) => ({ ...g }));
  if (now || reduceMotion) {
    pos = goal.map((g) => ({ ...g }));
    its.forEach((el, k) => draw(el, pos[k]));
    cancelAnimationFrame(raf);
    raf = 0;
    if (onSettled) onSettled();
    return;
  }
  settleCb = onSettled;
  if (raf) return; // the running loop picks up the new targets
  lastT = performance.now();
  const step = (t) => {
    const dt = Math.min(64, t - lastT);
    lastT = t;
    const a = 1 - Math.exp(-dt / TAU);
    const g = targets();
    const els = $$('.it');
    let moving = false;
    els.forEach((el, k) => {
      const p = pos[k];
      const q = g[k];
      if (!p || !q) return;
      for (const key of ['x', 'y', 'w', 'h']) {
        const d = q[key] - p[key];
        if (Math.abs(d) > 0.25) { p[key] += d * a; moving = true; } else p[key] = q[key];
      }
      // Panels far outside the view don't need repainting every frame.
      if (p.x < -innerWidth || p.x > innerWidth * 2) { if (!el.dataset.off) { draw(el, p); el.dataset.off = '1'; } return; }
      delete el.dataset.off;
      draw(el, p);
    });
    if (moving) raf = requestAnimationFrame(step);
    else {
      raf = 0;
      const cb = settleCb;
      settleCb = null;
      if (cb) cb();
    }
  };
  raf = requestAnimationFrame(step);
}

/** Players for the panels around the centre: added after the motion settles, removed when far away. */
function syncMedia() {
  const its = $$('.it');
  const near = innerWidth < 700 ? 1 : 4; // panels around the centre that play their loop
  const keep = near + 2;
  its.forEach((el, k) => {
    const c = el.querySelector('.clip');
    const media = c.querySelector('iframe,video');
    const d = Math.abs(k - cur);
    if (heavy(list[k])) {
      if (d > 0 && media) media.remove();
      if (d === 0 && !media) previewPcloud(list[k], c);
      return;
    }
    if (d <= near && !media) c.insertAdjacentHTML('beforeend', loop(list[k]));
    if (d > keep && media) media.remove();
  });
}

function go(i, now) {
  if (!list.length) return;
  cur = Math.max(0, Math.min(list.length - 1, i));
  $$('.it').forEach((el, k) => el.classList.toggle('on', k === cur));
  // Far-away players go at once (frees the network); new ones come when the reel stops.
  const keep = (innerWidth < 700 ? 1 : 4) + 2;
  $$('.it').forEach((el, k) => {
    const m = el.querySelector('.clip iframe, .clip video');
    if (m && (Math.abs(k - cur) > keep || (heavy(list[k]) && k !== cur))) m.remove();
  });
  animate(now, syncMedia);
  scheduleAuto();
}

/** Intro → reel: panels glide in from the right as the AB leaves. */
function reelArrive() {
  if (!pos.length || reduceMotion) return;
  pos.forEach((p, k) => (p.x += 70 + Math.min(k, 8) * 14));
  $$('.it').forEach((el, k) => draw(el, pos[k]));
  animate(false, syncMedia);
}

// ---------- auto-advance ----------
// If the visitor doesn't touch anything, the reel moves to the next film every few seconds (like the reference)
// and loops back to the first. Moving the mouse, scrolling, swiping, clicking or pressing a key pauses it; it resumes
// after a quiet moment. A mouse that just rests on the page doesn't count. It never runs behind the film player,
// on other pages, in a hidden tab, or with reduced motion.
const AUTO_MS = 5500;
const IDLE_MS = 9000;
let autoTimer = 0;
let lastInput = 0;
function scheduleAuto() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoTick, AUTO_MS);
}
function canAuto() {
  return (
    !reduceMotion &&
    list.length > 1 &&
    !document.hidden &&
    Date.now() - lastInput > IDLE_MS &&
    $('#intro').hidden &&
    !$('#reel').hidden &&
    $('#lb').hidden
  );
}
function autoTick() {
  if (canAuto()) go(cur + 1 >= list.length ? 0 : cur + 1);
  else scheduleAuto();
}
const touched = () => { lastInput = Date.now(); scheduleAuto(); };
for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, touched, { passive: true, capture: true });
// Real mouse movement only (a few pixels), not the events browsers send when panels slide under a resting pointer.
let mx = null;
let my = null;
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (mx !== null && Math.abs(e.screenX - mx) + Math.abs(e.screenY - my) > 4) lastInput = Date.now();
  mx = e.screenX;
  my = e.screenY;
}, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleAuto(); });

$('#lane').addEventListener('click', (e) => {
  const el = e.target.closest('.it');
  if (!el) return;
  const k = +el.dataset.k;
  if (k === cur) film(list[k]);
  else go(k);
});
$('#lane').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const el = e.target.closest('.it');
    if (el) el.click();
  }
});

let lock = 0;
$('#track').addEventListener('wheel', (e) => {
  e.preventDefault();
  if (Date.now() < lock) return;
  const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (Math.abs(d) < 8) return;
  lock = Date.now() + 650;
  go(cur + (d > 0 ? 1 : -1));
}, { passive: false });

let touchX = null;
$('#track').addEventListener('touchstart', (e) => (touchX = e.touches[0].clientX), { passive: true });
$('#track').addEventListener('touchend', (e) => {
  if (touchX == null) return;
  const d = touchX - e.changedTouches[0].clientX;
  if (Math.abs(d) > 40) go(cur + (d > 0 ? 1 : -1));
  touchX = null;
});
addEventListener('resize', () => go(cur, true));

// ---------- grid ----------

function renderGrid() {
  $('#cards').innerHTML = FILMS.map(
    (f, k) => `<button type="button" class="card" data-k="${k}"><div class="im" style="--g:${gradient(f)}">${still(f, 640)}</div>
  <div class="ln up"><span><b>${esc(f.artist)}</b></span><span class="small">${esc(f.categoryLabel)}</span></div>
  <div class="up small" style="margin-top:-6px">${esc(f.title)}</div></button>`
  ).join('');
  $('#gcount').textContent = `${FILMS.length} films`;
}
$('#cards').addEventListener('click', (e) => {
  const b = e.target.closest('.card');
  if (b) film(FILMS[+b.dataset.k]);
});

// ---------- pages ----------

function show(v) {
  const work = v === 'work';
  $('#reel').hidden = !(work && mode === 'reel');
  $('#grid').hidden = !(work && mode === 'grid');
  $('#studio').hidden = v !== 'studio';
  $('#contact').hidden = v !== 'contact';
  $$('nav a').forEach((a) => (a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (work && mode === 'reel') go(cur, true);
  scrollTo(0, 0);
}
const route = () => {
  const h = location.hash.slice(1);
  show(['studio', 'contact'].includes(h) ? h : 'work');
};
addEventListener('hashchange', route);

function setMode(m) {
  mode = m;
  $('#bReel').setAttribute('aria-pressed', m === 'reel');
  $('#bGrid').setAttribute('aria-pressed', m === 'grid');
  if (location.hash && location.hash !== '#work') location.hash = 'work';
  else show('work');
}
$('#bReel').addEventListener('click', () => setMode('reel'));
$('#bGrid').addEventListener('click', () => setMode('grid'));

// ---------- full film player ----------

let back = null;
function film(f) {
  back = document.activeElement;
  $('#lbV').innerHTML =
    f.source === 'pcloud'
      ? `<video controls controlslist="nodownload noremoteplayback" autoplay playsinline preload="auto"${f.still ? ` poster="${esc(f.still)}"` : ''} title="${esc(f.title)}"></video>`
      : `<iframe src="https://player.vimeo.com/video/${esc(f.id)}?autoplay=1&dnt=1&color=0d2c7c&title=0&byline=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(f.title)}"></iframe>`;
  $('#lbT').textContent = `${f.artist} — ${f.title}`;
  $('#lbK').textContent = f.categoryLabel + (f.year ? ` · ${f.year}` : '');
  $('#lb').hidden = false;
  $('#lbX').focus();
  $$('.it video').forEach((x) => x.pause()); // one stream at a time while the full film plays
  if (f.source === 'pcloud') {
    const v = $('#lbV video');
    ensureStream(f).then((url) => {
      if (!v.isConnected) return; // closed meanwhile
      if (url) v.src = url;
      else $('#lbV').innerHTML = '<div class="state up">This film can\'t be loaded right now. Please try again in a moment.</div>';
    });
  }
}
function closeFilm() {
  $('#lb').hidden = true;
  $('#lbV').innerHTML = '';
  $$('.it.on video').forEach((x) => x.play().catch(() => {}));
  if (back) back.focus();
}
$('#lbX').addEventListener('click', closeFilm);

addEventListener('keydown', (e) => {
  if (!$('#lb').hidden) {
    if (e.key === 'Escape') closeFilm();
    return;
  }
  if (!$('#intro').hidden && e.key === 'Enter') { enter(); return; }
  if ($('#reel').hidden) return;
  if (e.key === 'ArrowRight') go(cur + 1);
  if (e.key === 'ArrowLeft') go(cur - 1);
});

// ---------- pCloud in the static copy ----------
// On a plain file host (GitHub Pages) there is no server to fetch pCloud's expiring addresses, so the browser asks
// pCloud's public API itself. pCloud refuses requests that name another website as referrer ("Invalid link referer"),
// so these calls send none. Addresses are cached for the visit and fetched only when a film is about to play.
const PC_TTL = 2 * 60 * 60 * 1000; // pCloud addresses last about 6 h; refresh well before
function pcCache(key, value) {
  try {
    if (value === undefined) {
      const hit = JSON.parse(sessionStorage.getItem(key) || 'null');
      return hit && hit.until > Date.now() ? hit.url : null;
    }
    sessionStorage.setItem(key, JSON.stringify({ url: value, until: Date.now() + PC_TTL }));
  } catch { /* private mode: no cache */ }
  return value;
}
async function pcApi(f, method, extra = '') {
  const key = `pc:${method}:${f.pcloud.fileid}${extra}`;
  const hit = pcCache(key);
  if (hit) return hit;
  try {
    const host = f.pcloud.region === 'us' ? 'api' : 'eapi';
    const r = await fetch(`https://${host}.pcloud.com/${method}?code=${encodeURIComponent(f.pcloud.code)}&fileid=${encodeURIComponent(f.pcloud.fileid)}${extra}`, {
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000),
    });
    const d = await r.json();
    return d.result === 0 ? pcCache(key, `https://${d.hosts[0]}${d.path}`) : null;
  } catch {
    return null;
  }
}
/** Streaming address for a pCloud film: ready at once on the server version, fetched on demand on the static copy. */
function ensureStream(f) {
  if (f.stream) return Promise.resolve(f.stream);
  if (!f.pcloud) return Promise.resolve(null);
  if (!f._stream) f._stream = pcApi(f, 'getpublinkdownload').then((url) => { f.stream = url; if (!url) f._stream = null; return url; });
  return f._stream;
}
/** Boot: only thumbnails (small and quick), in parallel. Videos are resolved when they're needed. */
async function resolvePcloud(films) {
  const todo = films.filter((f) => f.pcloud && !f.still);
  await Promise.all(todo.map(async (f) => { f.still = await pcApi(f, 'getpubthumblink', '&size=1280x720&crop=1'); }));
}

// ---------- boot ----------

async function boot() {
  route();
  let data;
  try {
    // The static (GitHub Pages) copy names its data file in <meta name="site-data">; the server version uses the API.
    const dataUrl = document.querySelector('meta[name="site-data"]')?.content || '/api/public/site';
    const res = await fetch(dataUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    console.error('Could not load site content', err);
    $('#lane').innerHTML = '<div class="state up">Films could not be loaded. Please refresh.</div>';
    return;
  }
  FILMS = data.films;
  await resolvePcloud(FILMS);
  applySettings(data.settings || {});
  renderFilters(data.categories || []);
  renderGrid();
  build(0);
  route();

  const intro = $('#intro');
  if (!intro.hidden) {
    startMonogram({
      intro,
      box: $('#mono'),
      captionEl: $('#nowT'),
      films: FILMS.slice(0, 3),
      clips: data.clips || [],
    });
  }
}

boot();
