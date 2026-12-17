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
// pCloud files are full-quality masters, so only the centre panel streams one (unless the film has its own loop).
const heavy = (f) => f.source === 'pcloud' && !f.loop;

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
  setTimeout(() => { b.classList.add('arriving'); b.classList.remove('pre'); }, 420);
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

function go(i, now) {
  if (!list.length) return;
  cur = Math.max(0, Math.min(list.length - 1, i));
  const its = $$('.it');
  const near = innerWidth < 700 ? 1 : 4; // panels around the centre that play their loop
  const keep = near + 2;
  its.forEach((el, k) => {
    el.classList.toggle('on', k === cur);
    const c = el.querySelector('.clip');
    const media = c.querySelector('iframe,video');
    const d = Math.abs(k - cur);
    const reach = heavy(list[k]) ? 0 : near;
    if (d <= reach && !media) c.insertAdjacentHTML('beforeend', loop(list[k]));
    if (d > (heavy(list[k]) ? 0 : keep) && media) media.remove();
  });
  const lane = $('#lane');
  if (now) lane.style.transition = 'none';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = its[cur];
      const target = el.offsetLeft + el.offsetWidth / 2;
      lane.style.transform = `translateX(${$('#track').clientWidth / 2 - target}px)`;
      if (now) requestAnimationFrame(() => (lane.style.transition = ''));
    })
  );
}

// Re-centre after the centre panel finishes growing.
$('#lane').addEventListener('transitionend', (e) => {
  if (e.propertyName === 'width' && e.target.classList.contains('on')) {
    const el = e.target;
    $('#lane').style.transform = `translateX(${$('#track').clientWidth / 2 - (el.offsetLeft + el.offsetWidth / 2)}px)`;
  }
});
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
      ? `<video src="${esc(f.stream)}" controls autoplay playsinline preload="auto"${f.still ? ` poster="${esc(f.still)}"` : ''} title="${esc(f.title)}"></video>`
      : `<iframe src="https://player.vimeo.com/video/${esc(f.id)}?autoplay=1&dnt=1&color=0d2c7c&title=0&byline=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(f.title)}"></iframe>`;
  $('#lbT').textContent = `${f.artist} — ${f.title}`;
  $('#lbK').textContent = f.categoryLabel + (f.year ? ` · ${f.year}` : '');
  $('#lbA').href = f.link || `https://vimeo.com/${f.id}`;
  $('#lbA').textContent = f.source === 'pcloud' ? 'Open on pCloud →' : 'Open on Vimeo →';
  $('#lb').hidden = false;
  $('#lbX').focus();
}
function closeFilm() {
  $('#lb').hidden = true;
  $('#lbV').innerHTML = '';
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
// On a plain file host (GitHub Pages) there is no server to fetch pCloud's expiring addresses,
// so the browser asks pCloud's public API directly. The server version already sends ready addresses.
async function resolvePcloud(films) {
  const todo = films.filter((f) => f.pcloud && !f.stream);
  if (!todo.length) return;
  const api = (f, method, extra = '') =>
    fetch(`https://${f.pcloud.region === 'us' ? 'api' : 'eapi'}.pcloud.com/${method}?code=${encodeURIComponent(f.pcloud.code)}&fileid=${encodeURIComponent(f.pcloud.fileid)}${extra}`, { signal: AbortSignal.timeout(8000) })
      .then((r) => r.json())
      .then((d) => (d.result === 0 ? `https://${d.hosts[0]}${d.path}` : null))
      .catch(() => null);
  await Promise.all(todo.map(async (f) => {
    const [stream, thumb] = await Promise.all([api(f, 'getpublinkdownload'), f.still ? null : api(f, 'getpubthumblink', '&size=1280x720&crop=1')]);
    f.stream = stream;
    if (thumb) f.still = thumb;
  }));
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
