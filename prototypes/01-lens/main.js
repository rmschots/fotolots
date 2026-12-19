// Boot, content, routing and the home page controls.
import { gsap } from 'gsap';
import { Iris } from './iris.js';
import { sound } from './sound.js';
import { SHARED, clamp, coarsePointer, escapeHtml, reducedMotion, wait } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const ROUTES = {
  home: { title: 'Fotolots · Fotografie door Charlotte Mangelschots, Brugge', mode: 'lens' },
  diensten: { title: 'Diensten & prijzen · Fotolots', mode: 'ambient' },
  portfolio: { title: 'Portfolio · Fotolots', mode: 'viewfinder' },
  over: { title: 'Over mij · Fotolots', mode: 'ambient' },
  contact: { title: 'Contact · Fotolots', mode: 'ambient' },
};

const iris = new Iris($('.iris'));
const loader = $('.loader');
const progressEl = $('[data-progress]');
let progress = 0;
let progressShown = 0;
const bump = (n) => { progress = Math.min(100, progress + n); };
const progressTimer = setInterval(() => {
  progressShown += (progress - progressShown) * 0.25;
  progressEl.textContent = String(Math.round(progressShown));
  loader.style.setProperty('--p', (progressShown / 100).toFixed(3));
}, 50);

/* ------------------------------------------------------------------ content */

const text = (s) => escapeHtml(s).replace(/\n/g, '<br>').replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');

function renderContent(c) {
  $('[data-bind="tagline"]').textContent = c.brand.tagline;
  $('meta[name="description"]').setAttribute('content', c.brand.tagline);

  // services
  const total = String(c.services.length).padStart(2, '0');
  $('.services').innerHTML = c.services.map((s, i) => {
    const n = String(i + 1).padStart(2, '0');
    let label = 'prijs';
    let price = s.price;
    if (!price) { label = 'cadeaubon'; price = 'Op maat'; }
    else if (/^vanaf\s/i.test(price)) { label = 'vanaf'; price = price.replace(/^vanaf\s/i, ''); }
    return `
      <article class="service" data-reveal>
        <figure class="service-photo frame">
          <img src="${SHARED}${s.photo.small}" srcset="${SHARED}${s.photo.small} 600w, ${SHARED}${s.photo.large} 1920w"
               sizes="(max-width: 899px) 92vw, 42vw" alt="${escapeHtml(s.name)}: sfeerbeeld" loading="lazy" decoding="async">
          <span class="frame-corners" aria-hidden="true"></span>
          <span class="frame-af" aria-hidden="true"></span>
          <figcaption class="frame-label mono" aria-hidden="true"><span class="rec"></span>${n} · ${escapeHtml(s.name.toUpperCase())}</figcaption>
        </figure>
        <div class="service-body">
          <p class="service-index mono">${n} / ${total}</p>
          <h3 class="service-name">${escapeHtml(s.name)}</h3>
          <p class="service-desc">${text(s.description)}</p>
          <ul class="service-incl">${s.inclusions.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
          <div class="service-foot">
            <p class="service-price"><span class="mono">${label}</span><span class="price">${escapeHtml(price)}</span></p>
            <a class="btn btn-primary" href="#/contact"><span>Contacteer mij</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
          </div>
        </div>
      </article>`;
  }).join('');

  // about: first line becomes the heading, the photo credit moves under the photo
  const paras = c.about.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const heading = paras.shift();
  const creditIdx = paras.findIndex((p) => /^foto:/i.test(p));
  const credit = creditIdx >= 0 ? paras.splice(creditIdx, 1)[0] : `Foto: ${c.about.photoCredit}`;
  $('.about-title').innerHTML = escapeHtml(heading).replace('Charlotte', '<em>Charlotte</em>');
  $('.about-text').innerHTML = paras.map((p, i) => `<p data-reveal${i === 0 ? ' class="lead"' : ''}>${text(p)}</p>`).join('');
  const img = $('.about-photo img');
  img.src = SHARED + c.about.photo.small;
  img.srcset = `${SHARED}${c.about.photo.small} 600w, ${SHARED}${c.about.photo.large} 1920w`;
  img.alt = c.about.photoAlt;
  $('.about-photo figcaption').textContent = credit;

  // contact
  const k = c.contact;
  $('.contact-intro').textContent = k.intro;
  const rows = [
    { href: k.phoneHref, label: 'Bel', value: k.phone, hint: 'Telefoon' },
    { href: k.whatsappHref, label: 'WhatsApp', value: 'Stuur een bericht', hint: k.phone, ext: true },
    { href: `mailto:${k.email}`, label: 'E-mail', value: k.email, hint: 'Ook voor cadeaubonnen' },
    { href: k.instagramHref, label: 'Instagram', value: `@${k.instagram}`, hint: 'Recent werk', ext: true },
  ];
  $('.contact-list').innerHTML = rows.map((r, i) => `
    <li data-reveal>
      <a class="contact-row" href="${escapeHtml(r.href)}"${r.ext ? ' target="_blank" rel="noopener"' : ''}>
        <span class="contact-label mono"><span class="contact-no">0${i + 1}</span>${escapeHtml(r.label)}</span>
        <span class="contact-value">${escapeHtml(r.value)}</span>
        <span class="contact-hint mono">${escapeHtml(r.hint)}</span>
        <svg class="contact-arrow" aria-hidden="true" viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>
      </a>
    </li>`).join('');

  // footer (cloned into every text page)
  const year = new Date().getFullYear();
  const footer = `
    <footer class="site-footer">
      <img class="footer-logo" src="${SHARED}logo.svg" alt="Fotolots, Charlotte Mangelschots" width="160" height="80" loading="lazy">
      <div class="footer-meta">
        <p>© ${year} ${escapeHtml(c.brand.name)} · ${escapeHtml(c.brand.photographer)} · ${escapeHtml(c.brand.city)}</p>
        <p>Ondernemingsnummer ${escapeHtml(k.vatNumber)}</p>
      </div>
      <ul class="footer-links">
        <li><a href="${k.phoneHref}">${escapeHtml(k.phone)}</a></li>
        <li><a href="mailto:${k.email}">${escapeHtml(k.email)}</a></li>
        <li><a href="${k.instagramHref}" target="_blank" rel="noopener">Instagram</a></li>
      </ul>
    </footer>`;
  $$('[data-footer]').forEach((el) => { el.outerHTML = footer; });
  $('.home-legal').textContent = `© ${year} Fotolots · Ondernemingsnummer ${k.vatNumber}`;
}

/* ------------------------------------------------------------------ reveal on scroll (focus pull) */

const revealObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('is-sharp');
    revealObserver.unobserve(e.target);
    if (e.target.classList.contains('service')) setTimeout(() => sound.beep(), 650);
  }
}, { threshold: 0.25, rootMargin: '0px 0px -8% 0px' });

function observeReveals(view) {
  $$('[data-reveal]', view).forEach((el) => {
    if (reducedMotion()) el.classList.add('is-sharp');
    else if (!el.classList.contains('is-sharp')) revealObserver.observe(el);
  });
}

/* ------------------------------------------------------------------ header */

const menuBtn = $('.menu-toggle');
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.querySelector('.menu-text').textContent = open ? 'Sluit' : 'Menu';
}
menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) setMenu(false); });

const soundBtn = $('.sound-toggle');
function setSound(on) {
  sound.enabled = on;
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.querySelector('.sound-text').textContent = on ? 'Geluid aan' : 'Geluid uit';
  try { localStorage.setItem('fotolots-lens-sound', on ? '1' : '0'); } catch { /* private mode */ }
}
soundBtn.addEventListener('click', () => {
  setSound(!sound.enabled);
  if (sound.enabled) sound.shutter();
});
try { if (localStorage.getItem('fotolots-lens-sound') === '1') soundBtn.dataset.wasOn = '1'; } catch { /* ignore */ }

addEventListener('scroll', () => document.body.classList.toggle('is-scrolled', scrollY > 24), { passive: true });

/* ------------------------------------------------------------------ router */

let stage = null;
let lens = null;
let portfolio = null;
let current = null;
let navigating = false;
let queued = null;

const routeFromHash = () => {
  const r = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ROUTES[r] ? r : 'home';
};

function swapTo(route) {
  current = route;
  $$('.view').forEach((v) => { v.hidden = v.dataset.view !== route; });
  $$('.nav a').forEach((a) => {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.body.dataset.route = route;
  document.title = ROUTES[route].title;
  scrollTo(0, 0);
  setMenu(false);
  if (route === 'portfolio') portfolio?.enter();
  else portfolio?.exit();
  stage?.setMode(ROUTES[route].mode);
  const view = $(`.view[data-view="${route}"]`);
  observeReveals(view);
  if (route === 'home') homeEntered();
  return view;
}

async function go(route, { first = false, close, onClosed } = {}) {
  if (route === current) return;
  if (navigating) { queued = route; return; }
  navigating = true;
  let view;
  if (first) {
    view = swapTo(route);
  } else {
    sound.shutter();
    await iris.transition(() => { view = swapTo(route); }, { close, onClosed });
  }
  if (!first) view.querySelector('[data-focus-target]')?.focus({ preventScroll: true });
  navigating = false;
  if (queued && queued !== current) {
    const q = queued;
    queued = null;
    go(q);
  }
  queued = null;
}

addEventListener('hashchange', () => go(routeFromHash()));

/* ------------------------------------------------------------------ home controls */

const home = $('.view-home');
const focusScale = $('.focus-scale');
const focusTrack = $('.focus-track');
const afBox = $('.af-box');
const hud = {
  dist: $('[data-hud="dist"]'),
  f: $('[data-hud="f"]'),
  s: $('[data-hud="s"]'),
};
let lensApi = null; // module exports of lens.js
let trackW = 0;
let lastDefocus = -1;
let hintTimer = 0;
let interacted = false;

function fmtDist(d) {
  if (!isFinite(d)) return '∞';
  return d >= 10 ? `${Math.round(d)} m` : `${d.toFixed(d < 1 ? 2 : 1).replace(/\.?0+$/, '')} m`;
}
function shutterFor(N) {
  const t = 2000 * (1.4 / N) ** 2;
  const steps = [4000, 2000, 1000, 500, 250, 125, 60, 30, 15];
  return `1/${steps.reduce((a, b) => (Math.abs(Math.log(b / t)) < Math.abs(Math.log(a / t)) ? b : a))}`;
}

function buildFocusScale() {
  trackW = innerWidth < 760 ? 520 : 760;
  focusScale.style.setProperty('--track', `${trackW}px`);
  const { distToRing, SUBJECT } = lensApi;
  const marks = [[Infinity, '∞'], [5, '5'], [3, '3'], [2, '2'], [1.5, '1.5'], [1.2, '1.2'], [1, '1'], [0.8, '.8'], [0.7, '.7'], [0.6, '.6'], [0.5, '.5'], [0.45, '.45']];
  let html = '';
  for (let p = 0; p <= 1.0001; p += 0.025) html += `<span class="tick" style="left:${(p * trackW).toFixed(1)}px"></span>`;
  for (const [d, l] of marks) {
    const p = distToRing(d);
    html += `<span class="num${d === 1.2 ? ' is-subject' : ''}" style="left:${(p * trackW).toFixed(1)}px">${l}</span>`;
  }
  html += `<span class="subject-dot" style="left:${(SUBJECT * trackW).toFixed(1)}px"></span>`;
  focusTrack.innerHTML = html;
}

function markInteracted() {
  interacted = true;
  clearTimeout(hintTimer);
  home.classList.remove('is-hinting');
}

function homeEntered() {
  home.classList.remove('is-flying');
  clearTimeout(hintTimer);
  if (!interacted) hintTimer = setTimeout(() => home.classList.add('is-hinting'), 5200);
}

function setupHome() {
  buildFocusScale();
  addEventListener('resize', buildFocusScale);

  // drag anywhere on the hero to turn the focus ring; a click autofocuses
  let drag = null;
  home.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('a, button, .focus-scale, .hud-aperture')) return;
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    home.setPointerCapture(e.pointerId);
    home.classList.add('is-dragging');
    lens.setDragging(true);
  });
  home.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    const d = Math.abs(dx) >= Math.abs(dy) ? dx : -dy;
    lens.nudgeFocus(d * (coarsePointer ? 0.0028 : 0.0018));
    if (drag.moved > 6) markInteracted();
  });
  const endDrag = () => {
    if (!drag) return;
    if (drag.moved < 6) { lens.autofocus(); markInteracted(); }
    drag = null;
    home.classList.remove('is-dragging');
    lens.setDragging(false);
  };
  home.addEventListener('pointerup', endDrag);
  home.addEventListener('pointercancel', endDrag);
  home.addEventListener('wheel', (e) => {
    if (current !== 'home') return;
    e.preventDefault();
    const d = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 16 : 1);
    lens.nudgeFocus(clamp(d, -80, 80) * 0.0011);
    markInteracted();
  }, { passive: false });

  // the visible distance scale is the accessible slider
  let sdrag = null;
  focusScale.addEventListener('pointerdown', (e) => {
    sdrag = { x: e.clientX };
    focusScale.setPointerCapture(e.pointerId);
    lens.setDragging(true);
    markInteracted();
  });
  focusScale.addEventListener('pointermove', (e) => {
    if (!sdrag) return;
    lens.nudgeFocus(-(e.clientX - sdrag.x) / trackW);
    sdrag.x = e.clientX;
  });
  const endS = () => { sdrag = null; lens.setDragging(false); };
  focusScale.addEventListener('pointerup', endS);
  focusScale.addEventListener('pointercancel', endS);
  focusScale.addEventListener('keydown', (e) => {
    const map = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 };
    if (e.key in map) lens.nudgeFocus(map[e.key]);
    else if (e.key === 'Home') lens.setFocusTarget(0);
    else if (e.key === 'End') lens.setFocusTarget(1);
    else if (e.key === 'Enter' || e.key === ' ') lens.autofocus();
    else return;
    e.preventDefault();
    markInteracted();
  });

  // aperture
  const apt = $('.hud-aperture');
  apt.innerHTML = lensApi.FSTOPS.map((N, i) => `<button type="button" role="radio" aria-checked="${i === 0}" data-n="${N}" tabindex="${i === 0 ? 0 : -1}"><span class="mono">${N}</span></button>`).join('');
  const choose = (b) => {
    $$('button', apt).forEach((x) => { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
    lens.setAperture(+b.dataset.n);
    sound.tick();
    markInteracted();
  };
  apt.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(b); });
  apt.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const bs = $$('button', apt);
    const i = clamp(bs.findIndex((b) => b.getAttribute('aria-checked') === 'true') + d, 0, bs.length - 1);
    choose(bs[i]);
    bs[i].focus();
  });

  // fly into the lens on the way to the portfolio
  $$('[data-flyin]').forEach((a) => a.addEventListener('click', async (e) => {
    if (reducedMotion() || current !== 'home' || navigating) return;
    e.preventDefault();
    home.classList.add('is-flying');
    sound.tick();
    const reset = await lens.flyIn();
    history.pushState(null, '', '#/portfolio');
    go('portfolio', { close: 0.22, onClosed: reset });
  }));
}

/** Per-frame DOM sync for the home HUD. */
function homeFrame() {
  if (current !== 'home' || !lens) return;
  const st = lens.state;
  focusTrack.style.transform = `translate3d(${(-st.focus * trackW).toFixed(2)}px,0,0)`;
  const d = lensApi.ringToDist(st.focus);
  const dist = fmtDist(d);
  if (hud.dist.textContent !== dist) {
    hud.dist.textContent = dist;
    focusScale.setAttribute('aria-valuenow', String(Math.round(st.focus * 100)));
    focusScale.setAttribute('aria-valuetext', isFinite(d) ? `${dist.replace(' m', '')} meter` : 'oneindig');
  }
  const N = Math.min(st.aperture, 16);
  const f = `f/${N < 10 ? N.toFixed(1).replace(/\.0$/, '') : Math.round(N)}`;
  if (hud.f.textContent !== f) {
    hud.f.textContent = f;
    hud.s.textContent = shutterFor(N);
  }
  const blur = lens.blur;
  if (Math.abs(blur - lastDefocus) > 0.004) {
    lastDefocus = blur;
    home.style.setProperty('--defocus', blur.toFixed(3));
  }
  const r = lens.subjectRect(innerWidth, innerHeight);
  afBox.style.transform = `translate3d(${r.x.toFixed(1)}px,${r.y.toFixed(1)}px,0)`;
  afBox.style.width = `${r.w.toFixed(1)}px`;
  afBox.style.height = `${r.h.toFixed(1)}px`;
}

/* ------------------------------------------------------------------ boot */

async function boot() {
  const contentP = fetch(`${SHARED}content.json`).then((r) => {
    if (!r.ok) throw new Error('content.json');
    return r.json();
  }).then((c) => { bump(20); return c; });
  const fontsP = Promise.all([
    document.fonts.load('600 40px Manrope'),
    document.fonts.load('400 40px "Instrument Serif"'),
    document.fonts.load('italic 400 40px "Instrument Serif"'),
    document.fonts.load('400 14px "JetBrains Mono"'),
  ]).catch(() => {}).then(() => bump(10));

  const content = await contentP;
  renderContent(content);

  let gl = true;
  let mods = {};
  try {
    const [three, stageMod, lensMod, vfMod] = await Promise.all([
      import('three'), import('./stage.js'), import('./lens.js'), import('./viewfinder.js'),
    ]);
    bump(25);
    mods = { three, stageMod, lensMod, vfMod };
    const test = document.createElement('canvas');
    gl = !!test.getContext('webgl2');
  } catch (e) {
    console.warn('3D niet beschikbaar', e);
    gl = false;
  }

  await fontsP;
  let vf = null;
  if (gl) {
    try {
      const { stageMod, lensMod, vfMod } = mods;
      lensApi = lensMod;
      stage = new stageMod.Stage($('#stage'));
      lens = await lensMod.createLensScene(stage.renderer, {
        heroUrl: `${SHARED}${content.brand.heroPhoto}`,
        logoUrl: `${SHARED}${content.brand.logo}`,
        onLock: () => {
          afBox.classList.add('is-locked');
          home.classList.add('is-locked');
          sound.beep();
        },
        onUnlock: () => {
          afBox.classList.remove('is-locked');
          home.classList.remove('is-locked');
        },
      });
      bump(30);
      stage.add('lens', { ...lens, enter: () => lens.playIntro() });
      const ambient = stageMod.createAmbient();
      stage.add('ambient', ambient);
      vf = vfMod.createViewfinder();
      stage.add('viewfinder', vf);
      stage.onFrame = homeFrame;
      addEventListener('pointermove', (e) => {
        const x = (e.clientX / innerWidth) * 2 - 1;
        const y = -((e.clientY / innerHeight) * 2 - 1);
        lens.setPointer(x, y);
        ambient.setPointer(x, y);
      }, { passive: true });
      setupHome();
    } catch (e) {
      console.error(e);
      gl = false;
      stage = null;
      lens = null;
      vf = null;
    }
  }
  if (!gl) document.body.classList.add('no-webgl');

  const { createPortfolio } = await import('./portfolio.js');
  portfolio = createPortfolio({ root: $('.view-portfolio'), content, vf, iris, sound });
  bump(100);

  await go(routeFromHash(), { first: true });
  stage?.start();
  // let a couple of frames render behind the closed iris before revealing
  await wait(reducedMotion() ? 50 : 350);
  clearInterval(progressTimer);
  progressEl.textContent = '100';
  loader.classList.add('is-done');
  document.body.classList.remove('is-loading');
  if (soundBtn.dataset.wasOn) setSound(true);
  await wait(reducedMotion() ? 0 : 250);
  if (current === 'home') lens?.playIntro();
  sound.shutter();
  await iris.open(reducedMotion() ? 0.3 : 1.25);
  loader.hidden = true;
}

boot().catch((e) => {
  console.error(e);
  loader.classList.add('is-error');
  $('.loader-label').textContent = 'Er ging iets mis bij het laden. Vernieuw de pagina.';
});
