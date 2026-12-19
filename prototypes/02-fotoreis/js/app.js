// Fotoreis: DOM, scroll mapping, navigation and UI around the 3D world.
import { Color } from 'three';
import { gsap } from 'gsap';
import Lenis from 'lenis';
import { World, easeInOutSine, clamp, lerp } from './world.js';

const SHARED = '../shared/';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const isMobile = () => innerWidth < 760 || coarse;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, attrs = {}, html = '') => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
  }
  if (html) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => s.toLowerCase().replace(/&/g, '-en-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad = (n) => String(n).padStart(2, '0');

// Colour grading per station: sky top, sky bottom, tint.
const PALETTES = {
  hero: ['#c4d9e7', '#f5f0e7', '#f0dcc0'],
  diensten: ['#e8ddcf', '#f8f4ee', '#e9cfae'],
  Huwelijk: ['#eed8d3', '#faf4f1', '#ecc4bb'],
  Familie: ['#d7e3d3', '#f5f6ef', '#c7d9bf'],
  Feest: ['#f1dbc2', '#fbf4ea', '#f0c99b'],
  Passie: ['#dbdbea', '#f6f5f9', '#c9c8e2'],
  Cadeau: ['#eee1c2', '#faf7ee', '#e8cf95'],
  portfolio: ['#dbe4ea', '#f6f4ef', '#c9d8e2'],
  about: ['#f0dacb', '#fbf5f0', '#eec3a6'],
  contact: ['#c8dceb', '#f4efe6', '#e8d6bb'],
};
const palette = (key) => {
  const [top, bot, tint] = PALETTES[key] || PALETTES.portfolio;
  return { top: new Color(top), bot: new Color(bot), tint: new Color(tint) };
};

/* ------------------------------------------------------------------ boot */

const loader = { bar: $('#loaderBar'), pct: $('#loaderPct'), value: 0, shown: 0 };
function setProgress(v) { loader.value = Math.max(loader.value, v); }
gsap.ticker.add(() => {
  loader.shown += (loader.value - loader.shown) * 0.12;
  if (loader.bar) loader.bar.style.transform = `scaleX(${loader.shown})`;
  if (loader.pct) loader.pct.textContent = Math.round(loader.shown * 100);
});

let content, stations, world, lenis;
const state = { metrics: [], vh: innerHeight, vw: innerWidth, current: 0, progress: 0, navigating: false, ready: false };

boot().catch((err) => {
  console.error(err);
  document.body.classList.remove('is-loading');
  document.body.classList.add('no-webgl');
  $('#loader')?.remove();
});

async function boot() {
  const t0 = performance.now();
  content = await (await fetch(SHARED + 'content.json')).json();
  setProgress(0.1);
  stations = buildStations(content);
  buildDom(stations, content);

  // Fonts influence layout (flow vs sticky panels), wait for them.
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  setProgress(0.18);

  let webgl = true;
  try {
    world = new World($('#webgl'), { reduced, mobile: isMobile() });
  } catch (e) {
    console.warn('WebGL niet beschikbaar', e);
    webgl = false;
  }

  if (webgl) {
    world.build(stations, content);
    world.resize(innerWidth, innerHeight);
    world.onHover = onHover;
    world.onFocusChange = onFocusChange;
  } else {
    document.body.classList.add('no-webgl');
    $$('img[data-src]').forEach((img) => { img.src = img.dataset.src; });
  }

  measure();
  buildJourney();
  setupReveals();
  setupLenis();
  setupNav();
  setupPointer();
  setupFocusDialog();
  setupResize();

  // Start on a deep link if there is one.
  const startId = location.hash.slice(1);
  const startIdx = stations.findIndex((s) => s.id === startId);
  if (startIdx > 0) window.scrollTo(0, targetScrollFor(startIdx));
  if (startIdx <= 0 && 'scrollRestoration' in history) { history.scrollRestoration = 'manual'; window.scrollTo(0, 0); }

  if (webgl) {
    const scroll = currentScroll();
    const map = scrollToS(scroll);
    world.setScroll(map.s, map.veil);
    await world.preload(map.s, 60, (p) => setProgress(0.18 + p * 0.82));
  }
  setProgress(1);
  const wait = Math.max(0, 1100 - (performance.now() - t0));
  await new Promise((r) => setTimeout(r, wait + 350));

  gsap.ticker.lagSmoothing(0);
  gsap.ticker.add(tick);
  reveal();
  // Small debug handle for testing in the console.
  window.__fotoreis = { goto, state, stations, world, targetScrollFor, lenis };
}

function reveal() {
  document.body.classList.remove('is-loading');
  document.body.classList.add('is-ready');
  const ld = $('#loader');
  ld.classList.add('is-out');
  setTimeout(() => ld.remove(), 1400);
  if (world) world.intro();
  state.ready = true;
}

/* ------------------------------------------------------------------ data → stations */

function buildStations(c) {
  const list = [];
  list.push({ id: 'start', kind: 'hero', label: 'Start', group: 'start', palette: palette('hero'), h: 150 });
  list.push({ id: 'diensten', kind: 'intro', label: 'Diensten', group: 'diensten', palette: palette('diensten'), h: 150 });
  c.services.forEach((sv, i) => list.push({
    id: 'dienst-' + slug(sv.name), kind: 'service', label: sv.name, group: 'diensten', data: sv, serviceIndex: i,
    side: i % 2 === 0 ? 1 : -1, palette: palette(sv.name), h: 175,
  }));
  list.push({ id: 'portfolio', kind: 'portfolio', label: 'Portfolio', group: 'portfolio', palette: palette('portfolio'), h: 165 });
  c.portfolio.forEach((sh, i) => list.push({
    id: 'reportage-' + slug(sh.name), kind: 'shoot', label: sh.name, group: 'portfolio', data: sh, shootIndex: i,
    palette: palette(sh.type), h: 135,
  }));
  list.push({ id: 'over-mij', kind: 'about', label: 'Over mij', group: 'over-mij', palette: palette('about'), h: 190 });
  list.push({ id: 'contact', kind: 'contact', label: 'Contact', group: 'contact', palette: palette('contact'), h: 150 });
  list.forEach((s, i) => { s.index = i; });
  return list;
}

/* ------------------------------------------------------------------ DOM */

function rv(i) { return `class="rv" style="--i:${i}"`; }

function buildDom(list, c) {
  const main = $('#main');
  const services = c.services;
  for (const st of list) {
    const sec = el('section', { class: `station station--${st.kind}${st.side < 0 ? ' is-flip' : ''}`, id: st.id, 'data-index': st.index, style: `--h:${st.h}`, 'aria-labelledby': st.id + '-title' });
    const panel = el('div', { class: 'panel' });
    sec.append(panel);
    let html = '';

    if (st.kind === 'hero') {
      html = `
        <div class="hero card card--bare">
          <p ${rv(0)}><span class="eyebrow">Fotografie · ${esc(c.brand.city)}</span></p>
          <h1 id="start-title" ${rv(1)}><img class="hero__logo" src="${SHARED + c.brand.logo}" alt="${esc(c.brand.name)}" width="375" height="187"></h1>
          <p class="hero__lead" ${rv(2)}>Een reis langs <em>momenten</em> die blijven.</p>
          <p class="hero__tag" ${rv(3)}>${esc(c.brand.tagline)}</p>
          <p class="hero__cta" ${rv(4)}>
            <a class="btn btn--ink" href="#diensten" data-goto="diensten">Vertrek <span aria-hidden="true">→</span></a>
            <a class="btn btn--ghost" href="#contact" data-goto="contact">Contacteer mij</a>
          </p>
        </div>
        <div class="scrollcue" aria-hidden="true"><span>Scroll en reis mee</span><i></i></div>`;
    }

    if (st.kind === 'intro') {
      html = `
        <div class="intro card card--bare">
          <p ${rv(0)}><span class="eyebrow">Halte 01 · Diensten</span></p>
          <h2 id="diensten-title" class="display" ${rv(1)} tabindex="-1">Diensten</h2>
          <p class="intro__lead" ${rv(2)}>Van de eerste koffie op jullie trouwdag tot een cadeaubon: vijf manieren om samen iets moois vast te leggen.</p>
          <ol class="index index--services" ${rv(3)}>
            ${services.map((sv, i) => `
              <li><a href="#dienst-${slug(sv.name)}" data-goto="dienst-${slug(sv.name)}">
                <span class="index__no">${pad(i + 1)}</span><span class="index__name">${esc(sv.name)}</span>
                <span class="index__meta">${sv.price ? esc(sv.price) : 'Cadeaubon'}</span></a></li>`).join('')}
          </ol>
        </div>`;
    }

    if (st.kind === 'service') {
      const sv = st.data;
      const desc = esc(sv.description).replace(/\n/g, '<br>')
        .replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');
      html = `
        <article class="service card ${st.side > 0 ? 'card--left' : 'card--right'}">
          <p ${rv(0)}><span class="eyebrow">Dienst ${pad(st.serviceIndex + 1)} / ${pad(services.length)}</span></p>
          <h3 id="${st.id}-title" class="display display--md" ${rv(1)} tabindex="-1">${esc(sv.name)}</h3>
          <p class="service__desc" ${rv(2)}>${desc}</p>
          <ul class="service__incl" ${rv(3)}>${sv.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <div class="service__foot" ${rv(4)}>
            <p class="price">${sv.price ? `<span class="price__label">Prijs</span><span class="price__value">${esc(sv.price)}</span>`
              : `<span class="price__label">Cadeaubon</span><span class="price__value price__value--sm">Bedrag naar keuze</span>`}</p>
            <a class="btn btn--ink" href="#contact" data-goto="contact">Contacteer mij <span aria-hidden="true">→</span></a>
          </div>
          <img class="fallback-img" data-src="${SHARED + sv.photo.small}" alt="${esc(sv.name)}" loading="lazy">
        </article>`;
    }

    if (st.kind === 'portfolio') {
      html = `
        <div class="intro card card--bare">
          <p ${rv(0)}><span class="eyebrow">Halte 02 · Portfolio</span></p>
          <h2 id="portfolio-title" class="display" ${rv(1)} tabindex="-1">Portfolio</h2>
          <p class="intro__lead" ${rv(2)}>Tien reportages, elk een tunnel van beelden. Vlieg erdoorheen, of kies er meteen één. Klik op een foto om ze groot te bekijken.</p>
          <ol class="index index--shoots" ${rv(3)}>
            ${c.portfolio.map((sh, i) => `
              <li><a href="#reportage-${slug(sh.name)}" data-goto="reportage-${slug(sh.name)}">
                <span class="index__no">${pad(i + 1)}</span><span class="index__name">${esc(sh.name)}</span>
                <span class="index__meta">${esc(sh.type)}</span></a></li>`).join('')}
          </ol>
        </div>`;
    }

    if (st.kind === 'shoot') {
      const sh = st.data;
      html = `
        <div class="shoot card card--caption">
          <p ${rv(0)}><span class="eyebrow">Reportage ${pad(st.shootIndex + 1)} / ${pad(c.portfolio.length)} · ${esc(sh.type)}</span></p>
          <h3 id="${st.id}-title" class="display display--sm" ${rv(1)} tabindex="-1">${esc(sh.name)}</h3>
          <p class="shoot__row" ${rv(2)}>
            <button class="btn btn--ink btn--sm" data-open-shoot="${st.shootIndex}">Bekijk de foto's <span aria-hidden="true">↗</span></button>
            <span class="shoot__count">${sh.photos.length} van ${sh.totalPhotos} beelden</span>
          </p>
          <div class="fallback-grid">${sh.photos.slice(0, 4).map((p, k) =>
            `<a href="${SHARED + p.large}"><img data-src="${SHARED + p.small}" alt="${esc(sh.name)}, foto ${k + 1}" loading="lazy"></a>`).join('')}</div>
        </div>`;
    }

    if (st.kind === 'about') {
      const paras = c.about.text.trim().split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
      const credit = paras.length && /^Foto:/i.test(paras[paras.length - 1]) ? paras.pop() : `Foto: ${c.about.photoCredit}`;
      const [first, ...rest] = paras;
      html = `
        <article class="about card card--left">
          <p ${rv(0)}><span class="eyebrow">Halte 03 · Over mij</span></p>
          <h2 id="over-mij-title" class="display display--md" ${rv(1)} tabindex="-1">Over mij</h2>
          <p class="about__first" ${rv(2)}>${esc(first)}</p>
          <div class="about__text" ${rv(3)}>
            ${rest.map((p) => `<p>${esc(p).replace(/\s*\n\s*/g, '<br>')}</p>`).join('')}
            <p class="about__credit">${esc(credit)}</p>
          </div>
          <img class="fallback-img" data-src="${SHARED + c.about.photo.small}" alt="${esc(c.about.photoAlt)}" loading="lazy">
        </article>`;
    }

    if (st.kind === 'contact') {
      const ct = c.contact;
      const year = new Date().getFullYear();
      html = `
        <div class="contact card card--center">
          <p ${rv(0)}><span class="eyebrow">Eindhalte · Contact</span></p>
          <h2 id="contact-title" class="display display--xl" ${rv(1)} tabindex="-1">Tot <em>snel?</em></h2>
          <p class="contact__intro" ${rv(2)}>${esc(ct.intro)}</p>
          <ul class="contact__links" ${rv(3)}>
            <li><a href="${ct.phoneHref}"><span class="contact__k">Bel</span><span class="contact__v">${esc(ct.phone)}</span><span class="contact__arrow" aria-hidden="true">↗</span></a></li>
            <li><a href="${ct.whatsappHref}" target="_blank" rel="noopener"><span class="contact__k">WhatsApp</span><span class="contact__v">Stuur een bericht</span><span class="contact__arrow" aria-hidden="true">↗</span></a></li>
            <li><a href="mailto:${ct.email}"><span class="contact__k">E-mail</span><span class="contact__v">${esc(ct.email)}</span><span class="contact__arrow" aria-hidden="true">↗</span></a></li>
            <li><a href="${ct.instagramHref}" target="_blank" rel="noopener"><span class="contact__k">Instagram</span><span class="contact__v">@${esc(ct.instagram)}</span><span class="contact__arrow" aria-hidden="true">↗</span></a></li>
          </ul>
          <button class="backstart" id="backToStart" ${rv(4)}><span class="backstart__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg></span>Terug naar start</button>
          <footer class="footer" ${rv(5)}>
            <span>© ${year} ${esc(c.brand.name)} · ${esc(c.brand.photographer)}, ${esc(c.brand.city)}</span>
            <span>Ondernemingsnummer ${esc(ct.vatNumber)}</span>
          </footer>
        </div>`;
    }

    panel.innerHTML = html;
    main.append(sec);
    st.el = sec;
    st.card = $('.card', sec);
  }
}

/* ------------------------------------------------------------------ measuring + scroll mapping */

function decideFlow() {
  const vh = state.vh;
  const portrait = state.vw / vh < 0.95;
  for (const st of stations) {
    st.el.classList.remove('station--flow');
    if (st.kind === 'hero' || st.kind === 'shoot') continue;
    const card = st.card;
    const avail = portrait && (st.kind === 'service' || st.kind === 'about') ? vh * 0.5 : vh - 150;
    if (card.offsetHeight > avail) st.el.classList.add('station--flow');
  }
}

function measure() {
  state.vh = innerHeight;
  state.vw = innerWidth;
  decideFlow();
  const vh = state.vh;
  let y = 0;
  state.metrics = stations.map((st) => {
    const top = st.el.offsetTop;
    const h = st.el.offsetHeight;
    const flow = st.el.classList.contains('station--flow');
    const ds = top, de = Math.max(top + 1, top + h - vh);
    y = top + h;
    // Camera drift during the dwell: a little push-in, longer for long sections.
    const drift = clamp(((de - ds) / vh) * 1.6, 1.2, 4.5);
    return { st, top, h, ds, de, flow, drift };
  });
  state.docEnd = y;
  if (world) world.layout();
}

function currentScroll() { return lenis ? lenis.scroll : window.scrollY; }

function scrollToS(y) {
  const m = state.metrics;
  if (!m.length) return { s: 0, veil: 0, i: 0 };
  if (y <= m[0].ds) return { s: m[0].st.s - m[0].drift, veil: 0, i: 0 };
  for (let i = 0; i < m.length; i++) {
    const a = m[i];
    if (y <= a.de || i === m.length - 1) {
      const t = clamp((y - a.ds) / (a.de - a.ds), 0, 1);
      return { s: a.st.s - a.drift + 2 * a.drift * t, veil: 0, i };
    }
    const b = m[i + 1];
    if (y < b.ds) {
      const t = (y - a.de) / (b.ds - a.de);
      const from = a.st.s + a.drift, to = b.st.s - b.drift;
      if (reduced) {
        // Calm crossfade through the fog instead of a flight.
        return { s: t < 0.5 ? from : to, veil: 1 - Math.abs(2 * t - 1), i: t < 0.5 ? i : i + 1 };
      }
      return { s: lerp(from, to, easeInOutSine(t)), veil: 0, i: t < 0.5 ? i : i + 1 };
    }
  }
  return { s: 0, veil: 0, i: 0 };
}

function targetScrollFor(i) {
  const m = state.metrics[i];
  if (!m) return 0;
  if (i === 0) return 0;
  if (i === state.metrics.length - 1) return Math.max(m.ds, document.documentElement.scrollHeight - state.vh);
  if (m.flow) {
    const portrait = state.vw / state.vh < 0.95;
    return m.ds + state.vh * (portrait && ['service', 'about'].includes(m.st.kind) ? 0.42 : 0.82);
  }
  return m.ds + (m.de - m.ds) * 0.4;
}

const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function updatePanels(y) {
  const last = state.metrics.length - 1;
  state.metrics.forEach((m, i) => {
    const st = m.st;
    if (m.flow) {
      const vis = y > m.ds - state.vh && y < m.de + state.vh;
      st.el.classList.toggle('is-visible', vis);
      return;
    }
    const p = (y - m.ds) / (m.de - m.ds);
    if (p < -1.5 || p > 2.5) {
      if (st._in !== 0) { st._in = 0; st.el.style.setProperty('--in', 0); st.el.classList.remove('is-visible'); }
      return;
    }
    const inV = i === 0 ? 1 : smooth01(0.0, 0.28, p);
    const outV = i === last ? 1 : 1 - smooth01(0.78, 1.0, p);
    if (Math.abs((st._in ?? -1) - inV) > 0.001 || Math.abs((st._out ?? -1) - outV) > 0.001) {
      st._in = inV; st._out = outV;
      st.el.style.setProperty('--in', inV.toFixed(4));
      st.el.style.setProperty('--out', outV.toFixed(4));
    }
    st.el.classList.toggle('is-visible', inV * outV > 0.35);
  });
}

// Reveal-on-enter for stations that scroll normally (long content, small screens).
function setupReveals() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('is-in'); });
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.rv').forEach((n) => io.observe(n));
}

/* ------------------------------------------------------------------ frame */

let lastNavGroup = '';
function tick(time, deltaMs) {
  const dt = Math.min(0.05, deltaMs / 1000);
  if (lenis) lenis.raf(time * 1000);
  const y = currentScroll();
  const map = scrollToS(y);
  updatePanels(y);
  document.body.classList.toggle('is-scrolled', y > 30);

  if (map.i !== state.current) {
    state.current = map.i;
    const st = stations[map.i];
    $('#stationName').textContent = st.label;
    if (st.group !== lastNavGroup) {
      lastNavGroup = st.group;
      $$('[data-nav]').forEach((a) => a.classList.toggle('is-active', a.dataset.nav === st.group));
      $$('.journey__stop').forEach((b) => b.classList.toggle('is-active', b.dataset.group === st.group));
    }
  }

  if (world) {
    world.setScroll(map.s, map.veil);
    world.update(dt, time);
    updateJourney(world.camS);
  } else {
    updateJourney(null, y);
  }
  updateCursor(dt);
}

/* ------------------------------------------------------------------ lenis + navigation */

function setupLenis() {
  if (reduced) return;
  lenis = new Lenis({ autoRaf: false, lerp: 0.085, wheelMultiplier: 0.95, smoothWheel: true, syncTouch: false });
}

function goto(id, { focusHeading = true } = {}) {
  const i = stations.findIndex((s) => s.id === id);
  if (i < 0) return;
  closeMenu();
  const y = targetScrollFor(i);
  const dist = Math.abs(state.current - i);
  const done = () => {
    state.navigating = false;
    if (focusHeading) {
      const h = $(`#${id}-title`) || $('h2,h3', stations[i].el);
      if (h && i > 0) h.focus({ preventScroll: true });
    }
  };
  state.navigating = true;
  history.replaceState(null, '', i === 0 ? location.pathname : '#' + id);
  if (lenis) {
    const duration = clamp(1.1 + dist * 0.3, 1.2, 5);
    lenis.scrollTo(y, { duration, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), force: true, onComplete: done });
  } else {
    window.scrollTo({ top: y, behavior: 'auto' });
    setTimeout(done, 50);
  }
}

function setupNav() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-goto]');
    if (!a) return;
    e.preventDefault();
    goto(a.dataset.goto);
  });
  $('#backToStart')?.addEventListener('click', () => {
    goto('start', { focusHeading: false });
    setTimeout(() => $('.header__logo').focus({ preventScroll: true }), 300);
  });
  $$('[data-open-shoot]').forEach((b) => b.addEventListener('click', () => {
    if (!world) return;
    const g = world.items.filter((it) => it.group === `shoot-${b.dataset.openShoot}` && it.interactive).sort((x, y) => x.index - y.index);
    lastFocusOrigin = b;
    world.focus(g[0]);
  }));

  // Keyboard users tabbing into a hidden panel: bring that station into view.
  document.addEventListener('focusin', (e) => {
    if (state.navigating || !state.ready) return;
    const sec = e.target.closest('.station');
    if (!sec) return;
    const i = +sec.dataset.index;
    const m = state.metrics[i];
    if (m.flow) return;
    const st = stations[i];
    if ((st._in ?? 0) * (st._out ?? 1) > 0.6) return;
    const y = targetScrollFor(i);
    if (lenis) lenis.scrollTo(y, { duration: 0.9, force: true }); else window.scrollTo(0, y);
  });

  // Mobile menu
  const btn = $('#menuBtn'), menu = $('#menu');
  btn.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); btn.focus(); } });
}

function openMenu() {
  const btn = $('#menuBtn'), menu = $('#menu');
  menu.hidden = false;
  requestAnimationFrame(() => menu.classList.add('is-open'));
  btn.setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-open');
  lenis?.stop();
  $('a', menu).focus({ preventScroll: true });
}
function closeMenu() {
  const btn = $('#menuBtn'), menu = $('#menu');
  if (menu.hidden) return;
  menu.classList.remove('is-open');
  btn.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-open');
  lenis?.start();
  setTimeout(() => { if (!menu.classList.contains('is-open')) menu.hidden = true; }, 450);
}

/* ------------------------------------------------------------------ journey map */

const journey = { majors: [], ticks: [], H: 0 };
function buildJourney() {
  const svg = $('#journeySvg');
  const stops = $('#journeyStops');
  stops.innerHTML = '';
  const H = Math.round(Math.min(520, innerHeight * 0.56));
  const W = 44;
  journey.H = H;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);

  let s0, s1, samples;
  if (world) ({ samples, s0, s1 } = world.mapSamples(160));
  else {
    s0 = 0; s1 = stations.length - 1;
    samples = Array.from({ length: 161 }, (_, i) => ({ s: (i / 160) * s1, x: Math.sin(i * 0.12) * 5 }));
  }
  const xs = samples.map((p) => p.x);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const toX = (x) => 8 + ((x - minX) / (maxX - minX || 1)) * (W - 16);
  const toY = (s) => 6 + ((s - s0) / (s1 - s0)) * (H - 12);
  journey.toY = toY; journey.s0 = s0; journey.s1 = s1;
  journey.pts = samples.map((p) => [toX(p.x), toY(p.s)]);
  const d = journey.pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

  const stS = (st) => (world ? st.s : st.index);
  const tickMarks = stations.map((st) => {
    const y = toY(stS(st));
    const x = xAtY(y);
    const major = ['hero', 'intro', 'portfolio', 'about', 'contact'].includes(st.kind);
    return `<circle class="journey__tick${major ? ' is-major' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${major ? 3.2 : 1.6}"/>`;
  }).join('');

  svg.innerHTML = `
    <defs><clipPath id="jclip"><rect id="jclipRect" x="0" y="0" width="${W}" height="0"/></clipPath></defs>
    <path class="journey__path" d="${d}"/>
    <path class="journey__done" d="${d}" clip-path="url(#jclip)"/>
    ${tickMarks}
    <circle class="journey__dot-halo" id="jdotHalo" r="9" cx="0" cy="0"/>
    <circle class="journey__dot" id="jdot" r="4" cx="0" cy="0"/>`;
  journey.clip = $('#jclipRect');
  journey.dot = $('#jdot');
  journey.halo = $('#jdotHalo');

  stations.filter((st) => ['hero', 'intro', 'portfolio', 'about', 'contact'].includes(st.kind)).forEach((st) => {
    const li = el('li');
    const b = el('a', { class: 'journey__stop', href: '#' + st.id, 'data-goto': st.id, 'data-group': st.group, style: `top:${toY(stS(st))}px` });
    b.innerHTML = `<span>${esc(st.label)}</span>`;
    li.append(b);
    stops.append(li);
  });
  $('#journey').style.setProperty('--jh', H + 'px');
  journey.lastY = -1;
}

function xAtY(y) {
  const pts = journey.pts;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][1] >= y) {
      const a = pts[i - 1], b = pts[i];
      const t = (y - a[1]) / (b[1] - a[1] || 1);
      return a[0] + (b[0] - a[0]) * t;
    }
  }
  return pts[pts.length - 1][0];
}

function updateJourney(camS, scrollY) {
  let prog;
  let y;
  if (camS != null) {
    const s = clamp(camS, journey.s0, journey.s1);
    y = journey.toY(s);
    prog = (s - journey.s0) / (journey.s1 - journey.s0);
  } else {
    prog = clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight), 0, 1);
    y = 6 + prog * (journey.H - 12);
  }
  if (Math.abs(y - journey.lastY) < 0.05) return;
  journey.lastY = y;
  const x = xAtY(y);
  journey.clip.setAttribute('height', y.toFixed(2));
  journey.dot.setAttribute('cx', x.toFixed(2)); journey.dot.setAttribute('cy', y.toFixed(2));
  journey.halo.setAttribute('cx', x.toFixed(2)); journey.halo.setAttribute('cy', y.toFixed(2));
  $('#progressBar').style.transform = `scaleX(${prog.toFixed(4)})`;
}

/* ------------------------------------------------------------------ pointer, hover, cursor */

const cursor = { el: $('#cursor'), x: -100, y: -100, tx: -100, ty: -100, on: false };
let downAt = null;
let lastFocusOrigin = null;

const isUi = (t) => !!t.closest('a, button, input, .card:not(.card--bare), .hero, .intro .index, .header, .journey, .menu, .focus__top, .focus__nav');

function setupPointer() {
  if (!world) return;
  window.addEventListener('pointermove', (e) => {
    cursor.tx = e.clientX; cursor.ty = e.clientY;
    if (e.pointerType === 'mouse') {
      world.setSteer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
      if (isUi(e.target)) world.clearHover();
      else world.setPointer(e.clientX, e.clientY, true);
    }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { world.clearHover(); world.setSteer(0, 0); });
  window.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
  window.addEventListener('click', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 10 || isUi(e.target) || $('#menu').classList.contains('is-open')) return;
    if (world.focused) {
      if (!e.target.closest('.focus__top, .focus__nav')) closeFocus();
      return;
    }
    world.setPointer(e.clientX, e.clientY, true);
    const it = world.hovered || world.pick();
    if (it) { lastFocusOrigin = null; world.focus(it); }
    if (e.pointerType !== 'mouse') world.pointerActive = false;
  });

  // Gentle gyro steering where it is available without a permission prompt.
  if (coarse && !reduced && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    let base = null;
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      if (!base) base = { b: e.beta, g: e.gamma };
      world.setSteer(clamp((e.gamma - base.g) / 25, -1, 1), clamp((e.beta - base.b) / 25, -1, 1) * -1);
    }, { passive: true });
  }
}

function onHover(it) {
  cursor.on = !!it;
  cursor.el.classList.toggle('is-on', !!it);
  document.body.style.cursor = it ? 'pointer' : '';
}

function updateCursor(dt) {
  if (coarse) return;
  const k = 1 - Math.exp(-dt * 14);
  cursor.x += (cursor.tx - cursor.x) * k;
  cursor.y += (cursor.ty - cursor.y) * k;
  cursor.el.style.transform = `translate3d(${cursor.x.toFixed(1)}px, ${cursor.y.toFixed(1)}px, 0)`;
}

/* ------------------------------------------------------------------ focus dialog */

let focusReturn = null;
function setupFocusDialog() {
  const dlg = $('#focus');
  $('#focusClose').addEventListener('click', closeFocus);
  $('#focusPrev').addEventListener('click', () => world?.focusStep(-1));
  $('#focusNext').addEventListener('click', () => world?.focusStep(1));
  document.addEventListener('keydown', (e) => {
    if (!world || !world.focused) return;
    if (e.key === 'Escape') { e.preventDefault(); closeFocus(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); world.focusStep(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); world.focusStep(-1); }
    else if (e.key === 'Tab') {
      const f = $$('button', dlg).filter((b) => !b.hidden);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
  // Swipe between photos on touch screens.
  let sx = null, sy = null;
  window.addEventListener('touchstart', (e) => { if (world?.focused) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (sx == null || !world?.focused) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { downAt = null; world.focusStep(dx < 0 ? 1 : -1); }
  }, { passive: true });
}

function onFocusChange(it) {
  const dlg = $('#focus');
  if (it) {
    if (dlg.hidden) {
      focusReturn = lastFocusOrigin || document.activeElement;
      dlg.hidden = false;
      requestAnimationFrame(() => dlg.classList.add('is-open'));
      lenis?.stop();
      document.body.classList.add('is-focus');
      setTimeout(() => $('#focusClose').focus({ preventScroll: true }), 60);
    }
    const g = world.groupOf(it);
    $('#focusKicker').textContent = it.kicker || '';
    $('#focusTitle').textContent = it.title || '';
    $('#focusCount').textContent = g.length > 1 ? `${pad(g.indexOf(it) + 1)} / ${pad(g.length)}` : '';
    $('#focusPrev').hidden = $('#focusNext').hidden = g.length < 2;
  } else {
    dlg.classList.remove('is-open');
    document.body.classList.remove('is-focus');
    lenis?.start();
    setTimeout(() => { if (!dlg.classList.contains('is-open')) dlg.hidden = true; }, 500);
    if (focusReturn && focusReturn.focus) focusReturn.focus({ preventScroll: true });
    focusReturn = null;
  }
}

function closeFocus() { world?.unfocus(); }

/* ------------------------------------------------------------------ resize */

function setupResize() {
  let raf = 0;
  let lastW = innerWidth, lastH = innerHeight;
  const apply = () => {
    raf = 0;
    const w = innerWidth, h = innerHeight;
    // Ignore small height changes from mobile browser chrome showing/hiding.
    if (coarse && w === lastW && Math.abs(h - lastH) < 140) return;
    lastW = w; lastH = h;
    world?.resize(w, h);
    measure();
    buildJourney();
    lenis?.resize();
  };
  window.addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(apply); });
  // Fonts or images changing card heights.
  const ro = new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); });
  stations.forEach((st) => st.card && ro.observe(st.card));
}
