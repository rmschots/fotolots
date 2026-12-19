import { gsap } from 'gsap';
import { MemoryField } from './engine.js';
import {
  loadPixels, loadLogoPixels, photoForm, logoForm, dustForm, constellationForm, fibonacciSphere,
} from './forms.js';

const SHARED = '../shared/';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const body = document.body;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const isMobile = () => window.innerWidth <= 860;

const state = {
  content: null,
  key: null,
  pendingKey: null,
  pendingSince: 0,
  intro: true,
  shoot: null, // { i, p }
  filter: 'Alle',
  list: false,
  hover: { current: -1, target: -1, mix: 0, lastActive: 0, idleUntil: 0 },
  drag: null,
  yawVel: 0,
  lightbox: null,
  offset: { x: 0, y: 0 },
  scatter: 0,
  dims: new Float32Array(10),
  lastScrollY: window.scrollY,
};

let engine = null;
let pixels = {}; // url -> pixel data
let logoPixels = null;
let unitCenters = null;

/* ------------------------------------------------------------------------ */
/* Content → DOM                                                             */
/* ------------------------------------------------------------------------ */

function splitWords(el, keyWords = []) {
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words
    .map((w, i) => {
      const key = keyWords.some((k) => w.toLowerCase().startsWith(k));
      return `<span class="w${key ? ' is-key' : ''}" style="--i:${i}">${esc(w)}</span>`;
    })
    .join(' ');
  return $$('.w', el);
}

function renderContent(c) {
  $('[data-bind="tagline"]').textContent = c.brand.tagline;

  // Services
  const svcRoot = $('[data-services]');
  svcRoot.innerHTML = c.services
    .map((s, i) => {
      const desc = esc(s.description).replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');
      const price = s.price
        ? `<p class="service__price"><small>Prijs</small><strong>${esc(s.price)}</strong></p>`
        : `<p class="service__price"><small>Cadeaubon</small><strong>Bedrag naar keuze</strong></p>`;
      return `
      <article class="service" data-form="service-${i}" id="dienst-${i}" aria-labelledby="dienst-${i}-title">
        <div class="service__card">
          <p class="service__index">${String(i + 1).padStart(2, '0')} <small>/ ${String(c.services.length).padStart(2, '0')}</small></p>
          <h3 id="dienst-${i}-title">${esc(s.name)}</h3>
          <p class="service__desc">${desc}</p>
          <ul class="service__list">${s.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <div class="service__foot">
            ${price}
            <a class="btn btn--glow" href="#contact"><span>Contacteer mij</span></a>
          </div>
          <img class="fallback-img service__fallback" src="${SHARED}${s.photo.small}" alt="${esc(s.name)}" loading="lazy">
        </div>
      </article>`;
    })
    .join('');

  // About: the whole text, with the memory sentence highlighted
  const parts = c.about.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const aboutRoot = $('[data-about]');
  aboutRoot.innerHTML = parts
    .map((p, i) => {
      if (i === 0) return `<h2 id="about-title">${esc(p)}</h2>`;
      if (/^Foto:/.test(p)) return `<p class="about__credit">${esc(p)}</p>`;
      if (/^Tot snel/.test(p)) return `<p class="about__sign">${p.split('\n').map((l) => esc(l.trim())).join('<br>')}</p>`;
      if (/geheugen/.test(p)) {
        const html = esc(p).replace(/(Omdat mijn geheugen me vaak in de steek laat)/, '<em>$1</em>');
        return `<p class="about__memory">${html}</p>`;
      }
      return `<p>${esc(p)}</p>`;
    })
    .join('');
  const aboutImg = $('[data-about-img]');
  aboutImg.src = SHARED + c.about.photo.small;
  aboutImg.alt = c.about.photoAlt;

  // Portfolio: filters, star labels, list
  const types = ['Alle', ...new Set(c.portfolio.map((s) => s.type))];
  $('[data-filters]').innerHTML = types
    .map((t) => {
      const n = t === 'Alle' ? c.portfolio.length : c.portfolio.filter((s) => s.type === t).length;
      return `<button class="chip" type="button" data-filter="${esc(t)}" aria-pressed="${t === 'Alle'}">${esc(t)}<sup>${n}</sup></button>`;
    })
    .join('');
  $('[data-labels]').innerHTML = c.portfolio
    .map((s, i) => `<button class="star-label" type="button" data-shoot="${i}" aria-label="${esc(s.name)}, ${esc(s.type)}: bekijk de foto's"><span class="star-label__name">${esc(s.name)}</span><span class="star-label__type">${esc(s.type)}</span></button>`)
    .join('');
  $('[data-list]').innerHTML = c.portfolio
    .map((s, i) => `<button class="shoot-card" type="button" data-shoot="${i}"><img src="${SHARED}${s.photos[0].small}" alt="" loading="lazy"><strong>${esc(s.name)}</strong><span>${esc(s.type)} · ${s.totalPhotos} foto's</span></button>`)
    .join('');

  // Contact
  const ct = c.contact;
  $('[data-contact-intro]').textContent = ct.intro;
  const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>';
  const links = [
    { label: 'Telefoon', value: ct.phone, href: ct.phoneHref },
    { label: 'WhatsApp', value: 'Stuur een bericht', href: ct.whatsappHref, ext: true },
    { label: 'E-mail', value: ct.email, href: `mailto:${ct.email}` },
    { label: 'Instagram', value: `@${ct.instagram}`, href: ct.instagramHref, ext: true },
  ];
  $('[data-contact]').innerHTML = links
    .map((l) => `<li><a class="contact__link" href="${esc(l.href)}"${l.ext ? ' target="_blank" rel="noopener"' : ''}><small>${l.label}</small><strong>${esc(l.value)}</strong>${arrow}</a></li>`)
    .join('');
  $('[data-vat]').textContent = ct.vatNumber;
  $('[data-year]').textContent = new Date().getFullYear();
}

/* ------------------------------------------------------------------------ */
/* Loading                                                                   */
/* ------------------------------------------------------------------------ */

async function load() {
  const pctEl = $('.loader__pct');
  const barEl = $('.loader__bar span');
  let done = 0;
  let total = 1;
  const tick = () => {
    done++;
    const p = clamp(done / total);
    pctEl.textContent = `${Math.round(p * 100)}%`;
    barEl.style.setProperty('--p', p);
  };
  const track = (p) => p.then((v) => { tick(); return v; });

  const content = await track(fetch(SHARED + 'content.json').then((r) => r.json()));
  state.content = content;
  renderContent(content);

  if (!engine) {
    total = 2;
    await track(document.fonts.ready);
    return;
  }
  const urls = [
    SHARED + content.brand.heroPhoto,
    ...content.services.map((s) => SHARED + s.photo.small),
    SHARED + content.about.photo.small,
    ...content.portfolio.map((s) => SHARED + s.photos[0].small),
  ];
  total = urls.length + 3;
  const jobs = urls.map((u) => track(loadPixels(u, u.includes('home-background') ? 520 : 420).then((px) => { pixels[u] = px; })));
  jobs.push(track(loadLogoPixels(SHARED + 'logo.svg').then((l) => { logoPixels = l; })));
  jobs.push(track(document.fonts.ready));
  await Promise.all(jobs);
}

/* ------------------------------------------------------------------------ */
/* Forms per section                                                          */
/* ------------------------------------------------------------------------ */

function constellationLayout() {
  const view = engine.viewSize();
  const m = isMobile();
  const radius = m ? Math.min(view.w * 0.36, view.h * 0.2) : Math.min(view.h * 0.32, view.w * 0.2);
  return { radius, base: { x: m ? 0 : view.w * 0.14, y: m ? -view.h * 0.1 : -0.06 }, thumb: radius * (m ? 0.8 : 0.66) };
}

function shootRect() {
  const view = engine.viewSize();
  return isMobile()
    ? { cx: 0, cy: -view.h * 0.03, w: view.w * 0.94, h: view.h * 0.46 }
    : { cx: 0, cy: -view.h * 0.02, w: view.w * 0.6, h: view.h * 0.56 };
}

function buildForm(key) {
  const c = state.content;
  const N = engine.N;
  const view = engine.viewSize();
  const m = isMobile();

  if (key === 'logo' || key === 'contact') {
    const rect = key === 'logo'
      ? { cx: 0, cy: m ? view.h * 0.05 : 0.08, w: Math.min(view.w * (m ? 0.86 : 0.6), 5.2), h: view.h * 0.4 }
      : m ? { cx: 0, cy: view.h * 0.35, w: view.w * 0.72, h: view.h * 0.17 } : { cx: view.w * 0.25, cy: 0.05, w: view.w * 0.36, h: view.h * 0.5 };
    return { data: logoForm(N, logoPixels, rect), ambient: 0.05, spring: 12 };
  }
  if (key === 'dust') return { data: dustForm(N, view), ambient: 0.4, spring: 6 };
  if (key === 'hero') {
    const rect = m
      ? { cx: 0, cy: view.h * 0.19, w: view.w * 0.98, h: view.h * 0.56 }
      : { cx: view.w * 0.2, cy: 0.02, w: view.w * 0.56, h: view.h * 0.8 };
    return { data: photoForm(N, pixels[SHARED + c.brand.heroPhoto], rect, { cover: m, focus: [0.47, 0.62], brightness: 0.92 }), ambient: 0.035 };
  }
  if (key.startsWith('service-')) {
    const s = c.services[+key.split('-')[1]];
    const rect = m
      ? { cx: 0, cy: view.h * 0.25, w: view.w * 0.96, h: view.h * 0.42 }
      : { cx: view.w * 0.22, cy: 0, w: view.w * 0.44, h: view.h * 0.72 };
    return { data: photoForm(N, pixels[SHARED + s.photo.small], rect, { cover: m, brightness: 0.95 }), ambient: 0.035 };
  }
  if (key === 'about') {
    const rect = m
      ? { cx: 0, cy: view.h * 0.17, w: view.w * 0.8, h: view.h * 0.5 }
      : { cx: -view.w * 0.24, cy: -0.05, w: view.w * 0.38, h: view.h * 0.78 };
    return { data: photoForm(N, pixels[SHARED + c.about.photo.small], rect, { brightness: 0.95 }), ambient: 0.035 };
  }
  if (key === 'constellation') {
    const L = constellationLayout();
    const covers = c.portfolio.map((s) => pixels[SHARED + s.photos[0].small]);
    const centers = unitCenters.map((p) => p.map((v) => v * L.radius));
    return { data: constellationForm(N, covers, { radius: L.radius, thumb: L.thumb, centers }), ambient: 0.14, spring: 10 };
  }
  if (key.startsWith('shoot-')) {
    const [, i, p] = key.split('-').map(Number);
    const url = SHARED + c.portfolio[i].photos[p].small;
    return { data: photoForm(N, pixels[url], shootRect(), { brightness: 0.97 }), ambient: 0.03 };
  }
  return null;
}

function keyReady(key) {
  if (!key.startsWith('shoot-')) return true;
  const [, i, p] = key.split('-').map(Number);
  return !!pixels[SHARED + state.content.portfolio[i].photos[p].small];
}

function applyForm(key, opts = {}) {
  if (!engine) return;
  state.key = key;
  const f = buildForm(key);
  if (!f) return;
  engine.morph(f.data, { dur: 1.5, maxDelay: 0.8, ambient: f.ambient, spring: f.spring, ...opts });
}

/* ------------------------------------------------------------------------ */
/* Scroll-driven state                                                       */
/* ------------------------------------------------------------------------ */

const els = {};
function cacheEls() {
  els.formSections = $$('[data-form]');
  els.hero = $('.hero');
  els.statement = $('.statement');
  els.statementWords = splitWords($('[data-words]'), ['geheugen', 'foto', 'betekenis']);
  els.statementMeter = $('.statement .memory-meter');
  els.about = $('.about');
  els.aboutMeter = $('.about__meter');
  els.portfolio = $('.portfolio');
  els.sticky = $('.portfolio__sticky');
  els.labels = $$('.star-label');
  els.navLinks = $$('.nav a');
  els.services = $$('.service');
  els.shoot = $('[data-shoot-view]');
  els.hit = $('[data-shoot-hit]');
}

function activeSection() {
  const vh = window.innerHeight;
  let active = els.formSections[0];
  for (const s of els.formSections) {
    if (s.getBoundingClientRect().top <= vh * 0.52) active = s;
  }
  return active;
}

function keyFor(section) {
  const f = section.dataset.form;
  if (f === 'portfolio') return state.shoot ? `shoot-${state.shoot.i}-${state.shoot.p}` : 'constellation';
  return f;
}

const VEIL = { hero: 'left', dust: 'none', portfolio: 'soft', about: 'right', contact: 'left' };

function updateScroll(dt, now) {
  const vh = window.innerHeight;
  const y = window.scrollY;
  body.classList.toggle('is-scrolled', y > 40);

  const section = activeSection();
  const form = section.dataset.form;
  body.dataset.veil = form.startsWith('service') ? 'left' : state.shoot && form === 'portfolio' ? 'none' : VEIL[form] || 'left';
  els.services.forEach((s) => s.classList.toggle('is-active', s === section));

  // nav highlight
  const navId = section.closest('#diensten') ? 'diensten' : section.id;
  els.navLinks.forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === `#${navId}` ? 'true' : 'false'));

  // statement: words come into focus as you scroll (vergeten → herinneren)
  const sr = els.statement.getBoundingClientRect();
  const sp = clamp(-sr.top / Math.max(1, sr.height - vh));
  const n = els.statementWords.length;
  const q = smooth(0.0, 0.8, sp) * (n + 3);
  els.statementWords.forEach((w, i) => {
    const f = clamp((q - i) / 3);
    w.style.setProperty('--b', `${((1 - f) * 12).toFixed(2)}px`);
    w.style.setProperty('--o', (0.1 + f * 0.9).toFixed(3));
  });
  els.statementMeter.style.setProperty('--m', smooth(0, 0.8, sp).toFixed(3));

  // about: the portrait condenses from dust while you read
  const ar = els.about.getBoundingClientRect();
  const ap = clamp((vh - ar.top) / (ar.height + vh));
  const aboutScatter = 1 - smooth(0.08, isMobile() ? 0.3 : 0.36, ap);
  els.aboutMeter.style.setProperty('--m', (1 - aboutScatter).toFixed(3));

  if (!engine) return;

  // which form should be showing
  if (!state.intro) {
    const key = keyFor(section);
    if (key !== state.key) {
      if (state.pendingKey !== key) {
        state.pendingKey = key;
        state.pendingSince = now;
      } else if (now - state.pendingSince > 140 && keyReady(key)) {
        state.pendingKey = null;
        applyForm(key);
      }
    } else {
      state.pendingKey = null;
    }
  }

  // forgetting on scroll
  let scatter = 0;
  if (state.key === 'hero') scatter = smooth(0.05, 0.9, y / vh) * 0.6;
  if (state.key === 'about') scatter = aboutScatter;
  state.scatter += (scatter - state.scatter) * Math.min(1, dt * 5);
  engine.simUniforms.uScatter.value = reducedMotion ? state.scatter * 0.3 : state.scatter;

  // offsets: the hero drifts up, the constellation scrolls in with its section
  const view = engine.viewSize();
  let tx = 0;
  let ty = 0;
  if (state.key === 'hero') ty = (y / vh) * view.h * 0.35;
  if (state.key === 'constellation' || state.key?.startsWith('shoot-')) {
    const top = els.sticky.getBoundingClientRect().top;
    const L = constellationLayout();
    ty = -(top / vh) * view.h + (state.shoot ? 0 : L.base.y);
    tx = state.shoot ? 0 : L.base.x;
  }
  const k = Math.min(1, dt * 9);
  state.offset.x += (tx - state.offset.x) * k;
  state.offset.y += (ty - state.offset.y) * k;
  engine.shared.uOffset.value.set(state.offset.x, state.offset.y, 0);

  // scrolling through the pinned sky turns it
  const dy = y - state.lastScrollY;
  state.lastScrollY = y;
  if (state.key === 'constellation' && !reducedMotion) engine.rot.yaw += dy * 0.0012;

  engine.backdropUniforms.uWarm.value += ((state.key === 'about' || state.key === 'contact' ? 1 : 0) - engine.backdropUniforms.uWarm.value) * Math.min(1, dt);
}

/* ------------------------------------------------------------------------ */
/* Portfolio: the constellation                                              */
/* ------------------------------------------------------------------------ */

function clusterScreen(i) {
  const L = constellationLayout();
  const p = unitCenters[i];
  const w = engine.rotated([p[0] * L.radius, p[1] * L.radius, p[2] * L.radius]);
  const s = engine.project(w);
  const edge = engine.project(w.clone().add({ x: L.radius * 0.2, y: 0, z: 0 }));
  return { x: s.x, y: s.y, front: w.z / L.radius, r: Math.max(26, Math.abs(edge.x - s.x) * 1.2), world: w };
}

function pickCluster(x, y) {
  let best = -1;
  let bestD = Infinity;
  state.content.portfolio.forEach((s, i) => {
    if (state.dims[i] > 0.5) return;
    const c = clusterScreen(i);
    if (c.front < -0.25) return;
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < Math.max(c.r * 1.4, 48) && d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function setHover(i) {
  state.hover.target = i;
  state.hover.lastActive = performance.now();
  els.labels.forEach((l, j) => l.classList.toggle('is-hover', j === i));
  if (i >= 0) {
    const s = state.content.portfolio[i];
    loadPixels(SHARED + s.photos[0].small).then((px) => { pixels[SHARED + s.photos[0].small] = px; });
  }
}

function updatePortfolio(dt, now) {
  if (!engine) return;
  const inSky = state.key === 'constellation';
  const hs = state.hover;

  // idle: let a memory surface by itself now and then
  if (inSky && !state.drag && !state.list) {
    if (hs.target < 0 && now - hs.lastActive > 3200 && now > hs.idleUntil) {
      let best = -1;
      let bestZ = -Infinity;
      state.content.portfolio.forEach((s, i) => {
        if (state.dims[i] > 0.5 || i === hs.lastIdle) return;
        const c = clusterScreen(i);
        const score = c.front + Math.random() * 0.5;
        if (c.front > 0.3 && score > bestZ) { bestZ = score; best = i; }
      });
      if (best >= 0) {
        hs.target = best;
        hs.lastIdle = best;
        hs.idle = true;
        hs.idleUntil = now + 3000;
      }
    } else if (hs.idle && now > hs.idleUntil) {
      hs.target = -1;
      hs.idle = false;
      hs.lastActive = now;
      hs.idleUntil = now + 1500;
    }
  }
  if (!inSky && hs.target >= 0) hs.target = -1;
  if (!inSky) hs.lastActive = now;

  if (hs.current !== hs.target) {
    hs.mix -= dt * 2.4;
    if (hs.mix <= 0) {
      hs.mix = 0;
      hs.current = hs.target;
    }
  } else if (hs.current >= 0) {
    hs.mix = Math.min(1, hs.mix + dt * 0.9);
  }
  engine.shared.uHover.value = hs.current;
  const e = hs.mix;
  engine.shared.uHoverMix.value = e * e * (3 - 2 * e);

  // rotation: drag inertia + slow drift
  if (!state.drag) {
    engine.rot.yaw += state.yawVel * dt;
    state.yawVel *= Math.pow(0.05, dt);
    if (inSky && !reducedMotion) engine.rot.yaw += dt * (hs.current < 0 ? 0.05 : hs.idle ? 0.02 : 0);
  }

  // filter dimming
  const types = state.content.portfolio.map((s) => s.type);
  const dimU = engine.pointUniforms.uClusterDim.value;
  types.forEach((t, i) => {
    const target = state.filter === 'Alle' || state.filter === t ? 0 : 1;
    state.dims[i] += (target - state.dims[i]) * Math.min(1, dt * 4);
    dimU[i] = state.dims[i];
  });
  engine.pointUniforms.uAlpha.value += ((state.list && inSky ? 0.4 : 1) - engine.pointUniforms.uAlpha.value) * Math.min(1, dt * 3);

  // star labels follow their clusters
  const visible = inSky && !state.list;
  els.sticky.classList.toggle('is-sky', inSky);
  if (visible) {
    const top = els.sticky.getBoundingClientRect().top;
    const L = constellationLayout();
    const pxPerUnit = engine.height / engine.viewSize().h;
    els.labels.forEach((l, i) => {
      const c = clusterScreen(i);
      const thumbLift = i === hs.current ? engine.shared.uHoverMix.value * L.thumb * 0.42 * pxPerUnit : 0;
      const yy = c.y - top + c.r * 0.7 + thumbLift + 6;
      const a = clamp((c.front + 0.35) / 0.8) * (1 - state.dims[i] * 0.8);
      l.style.transform = `translate3d(${c.x.toFixed(1)}px, ${yy.toFixed(1)}px, 0) translateX(-50%)`;
      l.style.opacity = a.toFixed(3);
      l.style.pointerEvents = a > 0.35 ? 'auto' : 'none';
      l.style.zIndex = String(Math.round(c.front * 10 + 10));
    });
  }

  if (state.shoot && engine && state.key?.startsWith('shoot-')) placeHit();
}

function placeHit() {
  const view = engine.viewSize();
  const r = state.shootRectWorld;
  if (!r) return;
  const top = els.sticky.getBoundingClientRect().top;
  const W = engine.width;
  const H = engine.height;
  const ox = state.offset.x;
  const oy = state.offset.y;
  const left = (0.5 + (r.cx - r.w / 2 + ox) / view.w) * W;
  const tp = (0.5 - (r.cy + r.h / 2 + oy) / view.h) * H - top;
  els.hit.style.cssText = `left:${left.toFixed(1)}px;top:${tp.toFixed(1)}px;width:${((r.w / view.w) * W).toFixed(1)}px;height:${((r.h / view.h) * H).toFixed(1)}px`;
}

function initPortfolio() {
  const sticky = els.sticky;

  sticky.addEventListener('pointerdown', (e) => {
    if (!engine || state.shoot || state.list || state.key !== 'constellation') return;
    if (e.target.closest('button, a')) return;
    state.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, id: e.pointerId, type: e.pointerType };
    state.yawVel = 0;
  });
  window.addEventListener('pointermove', (e) => {
    const d = state.drag;
    if (d && e.pointerId === d.id) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      const nowT = performance.now();
      const dtt = Math.max(0.008, (nowT - d.t) / 1000);
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (d.moved > 6) {
        sticky.classList.add('is-dragging');
        engine.rot.yaw += dx * 0.006;
        if (d.type === 'mouse') engine.rot.pitch = clamp(engine.rot.pitch + dy * 0.004, -0.75, 0.75);
        state.yawVel = state.yawVel * 0.5 + (dx * 0.006) / dtt * 0.5;
      }
      d.x = e.clientX;
      d.y = e.clientY;
      d.t = nowT;
      return;
    }
    if (engine && state.key === 'constellation' && !state.list && e.pointerType === 'mouse' && sticky.contains(e.target)) {
      if (e.target.closest('.star-label, .portfolio__head')) return;
      const i = pickCluster(e.clientX, e.clientY);
      if (i !== state.hover.target || i >= 0) {
        state.hover.idle = false;
        if (i !== state.hover.target) setHover(i);
        else state.hover.lastActive = performance.now();
      }
      sticky.style.cursor = i >= 0 ? 'pointer' : '';
    }
  });
  const endDrag = (e) => {
    const d = state.drag;
    if (!d || e.pointerId !== d.id) return;
    state.drag = null;
    sticky.classList.remove('is-dragging');
    if (d.moved <= 6 && e.type === 'pointerup') {
      const i = pickCluster(e.clientX, e.clientY);
      if (i >= 0) openShoot(i, 0);
    }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // labels: hover, focus and click
  els.labels.forEach((l, i) => {
    l.addEventListener('mouseenter', () => { state.hover.idle = false; setHover(i); });
    l.addEventListener('mouseleave', () => setHover(-1));
    l.addEventListener('focus', () => {
      state.hover.idle = false;
      setHover(i);
      if (engine) {
        const c = clusterScreen(i);
        if (c.front < 0.2) rotateTo(i, 0.9);
      }
    });
    l.addEventListener('blur', () => setHover(-1));
    l.addEventListener('click', () => openShoot(i, 0));
  });

  // filters
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    state.filter = b.dataset.filter;
    $$('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    els.labels.forEach((l, i) => l.classList.toggle('is-dim', state.filter !== 'Alle' && state.content.portfolio[i].type !== state.filter));
    $$('.shoot-card').forEach((card, i) => { card.hidden = state.filter !== 'Alle' && state.content.portfolio[i].type !== state.filter; });
  }));

  // list view
  const toggle = $('[data-view-toggle]');
  const setList = (on) => {
    state.list = on;
    sticky.classList.toggle('is-list', on);
    $('[data-list]').hidden = !on;
    toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? 'Toon als sterrenhemel' : 'Toon als lijst';
  };
  toggle.addEventListener('click', () => setList(!state.list));
  $$('.shoot-card').forEach((card) => card.addEventListener('click', () => openShoot(+card.dataset.shoot, 0)));
  if (!engine) {
    setList(true);
    toggle.hidden = true;
    $('[data-shoot-back] span').textContent = 'Terug naar het overzicht';
  }
  state.setList = setList;

  // shoot view controls
  $('[data-shoot-back]').addEventListener('click', closeShoot);
  $('[data-shoot-prev]').addEventListener('click', () => stepShoot(-1));
  $('[data-shoot-next]').addEventListener('click', () => stepShoot(1));
  els.hit.addEventListener('click', () => openLightbox());
  $('[data-shoot-thumbs]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]');
    if (b && state.shoot) setShootPhoto(+b.dataset.p, +b.dataset.p > state.shoot.p ? 1 : -1);
  });
  els.shoot.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { stepShoot(1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { stepShoot(-1); e.preventDefault(); }
    if (e.key === 'Escape') closeShoot();
  });
  // swipe between photos on touch
  let sw = null;
  els.shoot.addEventListener('touchstart', (e) => { sw = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  els.shoot.addEventListener('touchend', (e) => {
    if (!sw) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sw.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - sw.y) * 1.4) stepShoot(dx < 0 ? 1 : -1);
    sw = null;
  });
}

function rotateTo(i, dur = 1.1) {
  const p = unitCenters[i];
  const yaw = Math.atan2(-p[0], p[2]);
  const pitch = Math.atan2(p[1], Math.hypot(p[0], p[2]));
  let dyaw = yaw - engine.rot.yaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  state.yawVel = 0;
  return gsap.to(engine.rot, { yaw: engine.rot.yaw + dyaw, pitch, duration: reducedMotion ? 0.01 : dur, ease: 'power3.inOut' });
}

async function openShoot(i, p = 0) {
  const s = state.content.portfolio[i];
  const url = SHARED + s.photos[p].small;
  const fromSky = !state.shoot;
  state.shoot = { i, p };
  state.setList?.(false);
  setHover(-1);
  fillShootUI();
  els.sticky.classList.add('is-shoot');
  els.shoot.hidden = false;

  // make sure the section is fully in view
  const top = els.portfolio.getBoundingClientRect().top;
  if (Math.abs(els.sticky.getBoundingClientRect().top) > 4 || top > 0) {
    window.scrollTo({ top: window.scrollY + top, behavior: reducedMotion ? 'auto' : 'smooth' });
  }
  setTimeout(() => $('[data-shoot-back]').focus({ preventScroll: true }), 60);

  if (!engine) return;
  pixels[url] = await loadPixels(url);
  state.shootRectWorld = shootRect();
  const key = `shoot-${i}-${p}`;
  if (fromSky && state.key === 'constellation') {
    const L = constellationLayout();
    const c = unitCenters[i];
    rotateTo(i, 1.0);
    if (!reducedMotion) {
      gsap.timeline()
        .to(engine.cam, { z: 4.4, duration: 0.95, ease: 'power2.in' })
        .to(engine.cam, { z: 6.5, duration: 1.8, ease: 'power3.out' });
    }
    await wait(reducedMotion ? 0 : 420);
    // particles nearest to the chosen cluster condense first
    const focus = { x: state.offset.x, y: state.offset.y, z: L.radius * Math.hypot(...c) };
    applyForm(key, { dur: 1.9, maxDelay: 1.3, focus, focusMix: 1, focusRadius: L.radius * 2.6 });
  } else {
    applyForm(key, { dur: 1.6, maxDelay: 1.0 });
  }
  preloadShoot(i);
}

function preloadShoot(i) {
  state.content.portfolio[i].photos.forEach((ph) => {
    const u = SHARED + ph.small;
    loadPixels(u).then((px) => { pixels[u] = px; });
  });
}

function fillShootUI() {
  const { i, p } = state.shoot;
  const s = state.content.portfolio[i];
  $('[data-shoot-type]').textContent = s.type;
  $('[data-shoot-name]').textContent = s.name;
  $('[data-shoot-meta]').textContent = `Een greep uit ${s.totalPhotos} foto's`;
  $('[data-shoot-count]').textContent = `${p + 1} / ${s.photos.length}`;
  const thumbs = $('[data-shoot-thumbs]');
  if (thumbs.dataset.for !== String(i)) {
    thumbs.dataset.for = String(i);
    thumbs.innerHTML = s.photos.map((ph, j) => `<button class="thumb" type="button" data-p="${j}" aria-label="Foto ${j + 1}"><img src="${SHARED}${ph.small}" alt="" loading="lazy"></button>`).join('');
  }
  $$('.thumb', thumbs).forEach((t, j) => t.setAttribute('aria-current', String(j === p)));
  const fb = $('[data-shoot-fallback]');
  fb.src = SHARED + s.photos[p].small;
  fb.alt = `${s.name}, foto ${p + 1}`;
  els.hit.setAttribute('aria-label', `Bekijk foto ${p + 1} van ${s.name} scherp`);
}

function stepShoot(dir) {
  if (!state.shoot) return;
  const n = state.content.portfolio[state.shoot.i].photos.length;
  setShootPhoto((state.shoot.p + dir + n) % n, dir);
}

async function setShootPhoto(p, dir = 1) {
  if (!state.shoot || p === state.shoot.p) return;
  state.shoot.p = p;
  fillShootUI();
  if (!engine) return;
  const url = SHARED + state.content.portfolio[state.shoot.i].photos[p].small;
  pixels[url] = await loadPixels(url);
  if (!state.shoot || state.shoot.p !== p) return;
  const r = shootRect();
  state.shootRectWorld = r;
  // the old photo dissolves from one edge, like turning a page of memories
  applyForm(`shoot-${state.shoot.i}-${p}`, {
    dur: 1.4, maxDelay: 0.9, focusMix: 1,
    focus: { x: r.cx - Math.sign(dir) * r.w * 0.6 + state.offset.x, y: r.cy + state.offset.y, z: 0 },
    focusRadius: r.w * 1.25,
  });
}

function closeShoot() {
  if (!state.shoot) return;
  const i = state.shoot.i;
  state.shoot = null;
  els.sticky.classList.remove('is-shoot');
  els.shoot.hidden = true;
  if (!engine) state.setList(true);
  if (engine && state.key?.startsWith('shoot-')) {
    applyForm('constellation', { dur: 1.8, maxDelay: 1.1, focusMix: 1, focus: { x: 0, y: 0, z: 0 }, focusRadius: 3 });
  }
  setTimeout(() => (engine ? els.labels[i] : $$('.shoot-card')[i]).focus({ preventScroll: true }), 50);
}

/* ------------------------------------------------------------------------ */
/* Lightbox: the photo, sharp                                                 */
/* ------------------------------------------------------------------------ */

const lb = {};
function initLightbox() {
  lb.dialog = $('[data-lightbox]');
  lb.img = $('[data-lb-img]');
  lb.cap = $('[data-lb-cap]');
  $('[data-lb-close]').addEventListener('click', () => lb.dialog.close());
  $('[data-lb-prev]').addEventListener('click', () => stepLightbox(-1));
  $('[data-lb-next]').addEventListener('click', () => stepLightbox(1));
  lb.dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') stepLightbox(1);
    if (e.key === 'ArrowLeft') stepLightbox(-1);
  });
  lb.dialog.addEventListener('click', (e) => { if (e.target === lb.dialog || e.target.classList.contains('lightbox__figure')) lb.dialog.close(); });
  lb.dialog.addEventListener('close', () => {
    if (engine) engine.paused = false;
    els.hit.focus({ preventScroll: true });
  });
  let sw = null;
  lb.dialog.addEventListener('touchstart', (e) => { sw = e.touches[0].clientX; }, { passive: true });
  lb.dialog.addEventListener('touchend', (e) => {
    if (sw == null) return;
    const dx = e.changedTouches[0].clientX - sw;
    if (Math.abs(dx) > 50) stepLightbox(dx < 0 ? 1 : -1);
    sw = null;
  });
}

function showLightboxPhoto() {
  const { i, p } = state.shoot;
  const s = state.content.portfolio[i];
  const ph = s.photos[p];
  const token = Symbol('lb');
  lb.token = token;
  lb.img.classList.remove('is-sharp');
  lb.img.width = ph.width;
  lb.img.height = ph.height;
  lb.img.src = SHARED + ph.small;
  lb.img.alt = `${s.name} (${s.type}), foto ${p + 1} van ${s.photos.length}`;
  lb.cap.textContent = `${s.name} — ${p + 1} / ${s.photos.length}`;
  const big = new Image();
  big.src = SHARED + ph.large;
  big.decode().catch(() => {}).then(() => {
    if (lb.token !== token) return;
    lb.img.src = big.src;
    requestAnimationFrame(() => lb.img.classList.add('is-sharp'));
  });
}

function openLightbox() {
  if (!state.shoot) return;
  showLightboxPhoto();
  lb.dialog.showModal();
  if (engine) engine.paused = true;
}

function stepLightbox(dir) {
  stepShoot(dir);
  showLightboxPhoto();
}

/* ------------------------------------------------------------------------ */
/* Pointer, menu, misc                                                       */
/* ------------------------------------------------------------------------ */

function initInput() {
  window.addEventListener('pointermove', (e) => {
    if (engine && e.pointerType !== 'touch') engine.pointer(e.clientX, e.clientY);
  }, { passive: true });
  const touch = (e) => { if (engine && e.touches[0]) engine.pointer(e.touches[0].clientX, e.touches[0].clientY); };
  window.addEventListener('touchstart', touch, { passive: true });
  window.addEventListener('touchmove', touch, { passive: true });
  window.addEventListener('touchend', () => engine?.pointerLeave(), { passive: true });
  document.addEventListener('mouseleave', () => engine?.pointerLeave());

  const btn = $('.menu-btn');
  const setMenu = (open) => {
    body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.querySelector('.menu-btn__label').textContent = open ? 'Sluit' : 'Menu';
  };
  btn.addEventListener('click', () => setMenu(!body.classList.contains('menu-open')));
  $$('.nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && body.classList.contains('menu-open')) { setMenu(false); btn.focus(); } });

  // a soft glow that follows the cursor over the contact links
  document.addEventListener('pointermove', (e) => {
    const a = e.target.closest?.('.contact__link');
    if (a) {
      const r = a.getBoundingClientRect();
      a.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    }
  });

  // leaving the intro early when the visitor starts scrolling
  window.addEventListener('scroll', () => { if (state.intro && window.scrollY > window.innerHeight * 0.25) endIntro(); }, { passive: true });

  let lastW = window.innerWidth;
  let lastH = window.innerHeight;
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (!engine) return;
      engine.resize();
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w !== lastW || Math.abs(h - lastH) > 120) {
        lastW = w;
        lastH = h;
        if (state.key && !state.intro) {
          if (state.shoot) state.shootRectWorld = shootRect();
          applyForm(state.key, { dur: 1.0, maxDelay: 0.3 });
        }
      }
    }, 160);
  });
}

/* ------------------------------------------------------------------------ */
/* Intro                                                                     */
/* ------------------------------------------------------------------------ */

let introEnded = false;
function endIntro() {
  if (introEnded) return;
  introEnded = true;
  state.intro = false;
  body.classList.remove('is-intro');
  body.classList.add('is-revealed');
}

async function runIntro() {
  body.classList.add('is-loaded');
  body.classList.remove('is-loading');
  if (!engine) {
    endIntro();
    return;
  }
  const atTop = window.scrollY < window.innerHeight * 0.3;
  if (reducedMotion || !atTop) {
    endIntro();
    if (atTop) applyForm('hero', { dur: 1, maxDelay: 0.2 });
    return;
  }
  body.classList.add('is-intro');
  // the logo gathers out of the dust…
  applyForm('logo', { dur: 1.7, maxDelay: 0.8 });
  await wait(4000);
  if (introEnded) return;
  // …then dissolves outwards into the first memory
  applyForm('hero', { dur: 1.9, maxDelay: 1.2, focusMix: 1, focus: { x: 0, y: 0, z: 0 }, focusRadius: 3.2 });
  await wait(500);
  endIntro();
}

/* ------------------------------------------------------------------------ */
/* Boot                                                                      */
/* ------------------------------------------------------------------------ */

function particleTextureSize() {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'low') return 128;
  if (q === 'high') return 320;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || Math.min(screen.width, screen.height) < 600;
  if (small) return (navigator.hardwareConcurrency || 4) <= 4 ? 128 : 160;
  if (coarse) return 200;
  return 256;
}

async function boot() {
  const hero = $('.hero__title');
  $$('.line', hero).forEach((line) => splitWords(line));
  $$('.w', hero).forEach((w, i) => w.style.setProperty('--i', i));

  try {
    if (!window.WebGL2RenderingContext || new URLSearchParams(location.search).has('nogl')) throw new Error('WebGL2 not available');
    engine = new MemoryField($('.field'), { size: particleTextureSize(), reducedMotion, coarse });
    unitCenters = fibonacciSphere(10, 1);
    // start as drifting dust while the memories load
    engine.morph(dustForm(engine.N, engine.viewSize()), { dur: 0.6, maxDelay: 0, ambient: 0.4, spring: 6 });
    state.key = 'dust';
  } catch (err) {
    console.warn('Memory field disabled, falling back to plain images:', err);
    engine = null;
    body.classList.add('no-webgl');
    $('.field').style.display = 'none';
  }

  try {
    await load();
  } catch (err) {
    console.error(err);
    $('.loader__text').textContent = 'Er ging iets mis bij het laden.';
    return;
  }

  cacheEls();
  initPortfolio();
  initLightbox();
  initInput();

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    updateScroll(dt, now);
    updatePortfolio(dt, now);
    if (engine) engine.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  await wait(300);
  runIntro();
}

boot();
