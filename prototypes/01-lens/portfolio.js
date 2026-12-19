// Portfolio "through the viewfinder": a mode dial picks the shoot, the filmstrip and arrows
// pick the photo, and pressing the frame opens the photo large (playback).
import { gsap } from 'gsap';
import { SHARED, clamp, escapeHtml, loadTexture, reducedMotion, wait } from './util.js';

const TYPES = ['Alle', 'Huwelijk', 'Familie', 'Feest', 'Passie'];
const F = ['1.8', '2', '2.2', '2.8', '3.2', '4', '5.6'];
const S = ['1/125', '1/160', '1/200', '1/250', '1/320', '1/500', '1/800'];
const ISO = ['100', '200', '320', '400', '640', '800', '1250'];
const hash = (a, b) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};

/* ------------------------------------------------------------------ mode dial */

class Dial {
  constructor(el, { onMove, onSettle, tick }) {
    this.el = el;
    this.drum = el.querySelector('.dial-drum');
    this.onMove = onMove;
    this.onSettle = onSettle;
    this.tick = tick;
    this.items = [];
    this.pos = 0;
    this.shown = -1;
    this.mq = matchMedia('(max-width: 899px)');
    this.mq.addEventListener('change', () => this.render());
    this.bind();
  }

  get horizontal() { return this.mq.matches; }
  get spacing() { return this.horizontal ? 150 : 46; }
  get angle() { return this.horizontal ? 26 : 22; }

  setItems(items, active) {
    this.drum.innerHTML = items
      .map((it, i) => `<li><button type="button" class="dial-item" data-i="${i}" aria-label="${escapeHtml(it.label)}, ${escapeHtml(it.sub)}"><span class="dial-label">${escapeHtml(it.label)}</span><span class="dial-sub mono">${escapeHtml(it.sub)}</span></button></li>`)
      .join('');
    this.items = [...this.drum.querySelectorAll('.dial-item')];
    this.pos = active;
    this.shown = Math.round(active);
    this.render();
  }

  render() {
    const A = this.angle;
    const R = (this.spacing / 2) / Math.tan(((A / 2) * Math.PI) / 180);
    const active = Math.round(this.pos);
    this.items.forEach((b, i) => {
      const ang = (i - this.pos) * A;
      const vis = Math.abs(ang) < 88;
      b.parentElement.style.visibility = vis ? 'visible' : 'hidden';
      if (!vis) return;
      const rot = this.horizontal ? `rotateY(${ang}deg)` : `rotateX(${-ang}deg)`;
      b.style.transform = `translate(-50%, -50%) translateZ(${-R}px) ${rot} translateZ(${R}px)`;
      b.style.opacity = String(clamp(1 - Math.abs(ang) / 95, 0, 1) ** 1.4);
      b.classList.toggle('is-active', i === active);
      b.setAttribute('aria-current', i === active ? 'true' : 'false');
    });
    this.el.style.setProperty('--knurl', `${(-this.pos * this.spacing * 0.5).toFixed(1)}px`);
    if (active !== this.shown) {
      this.shown = active;
      this.tick?.();
      this.onMove?.(active);
    }
  }

  setPos(p) {
    this.pos = clamp(p, -0.45, this.items.length - 0.55);
    this.render();
  }

  snapTo(i, notify = true) {
    i = clamp(Math.round(i), 0, this.items.length - 1);
    gsap.to(this, {
      pos: i,
      duration: reducedMotion() ? 0 : 0.5,
      ease: 'power3.out',
      overwrite: true,
      onUpdate: () => this.render(),
      onComplete: () => notify && this.onSettle?.(i),
    });
  }

  bind() {
    let start = null;
    let moved = 0;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      gsap.killTweensOf(this);
      start = { x: e.clientX, y: e.clientY, pos: this.pos };
      moved = 0;
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('is-dragging');
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const d = this.horizontal ? e.clientX - start.x : e.clientY - start.y;
      moved = Math.max(moved, Math.abs(d));
      this.setPos(start.pos - d / this.spacing);
    });
    const end = (e) => {
      if (!start) return;
      start = null;
      this.el.classList.remove('is-dragging');
      if (moved < 5) {
        const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.dial-item');
        this.snapTo(b ? +b.dataset.i : this.pos);
      } else {
        this.snapTo(this.pos);
      }
    };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
    let wheelTimer = 0;
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault();
      gsap.killTweensOf(this);
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      this.setPos(this.pos + d / (e.deltaMode === 1 ? 3 : 120));
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => this.snapTo(this.pos), 140);
    }, { passive: false });
    this.el.addEventListener('keydown', (e) => {
      const next = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      const i = clamp(Math.round(this.pos) + next, 0, this.items.length - 1);
      this.snapTo(i);
      requestAnimationFrame(() => this.items[i]?.focus({ preventScroll: true }));
    });
    // clicks via keyboard (Enter/Space on a focused item)
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('.dial-item');
      if (b && e.detail === 0) this.snapTo(+b.dataset.i);
    });
  }
}

/* ------------------------------------------------------------------ portfolio */

export function createPortfolio({ root, content, vf, iris, sound }) {
  const shoots = content.portfolio.map((s, index) => ({ ...s, index }));
  const $ = (sel) => root.querySelector(sel);
  const stage = $('.vf-stage');
  const overlay = $('.vf-overlay');
  const hit = $('.vf-hit');
  const strip = $('.filmstrip');
  const status = $('.vf-status');
  const nameEl = $('.vf-shoot-name');
  const metaEl = $('.vf-shoot-meta');
  const lcd = Object.fromEntries([...root.querySelectorAll('[data-lcd]')].map((n) => [n.dataset.lcd, n]));
  const fallbackImg = $('.vf-fallback');
  const afGrid = $('.af-grid');
  const lb = document.querySelector('.lightbox');
  const lbImg = lb.querySelector('.lb-img');
  const lbCap = lb.querySelector('.lb-caption');
  const lbCount = lb.querySelector('.lb-count');

  let filter = 'Alle';
  let visible = shoots;
  let shoot = shoots[0];
  let photo = 0;
  let seq = 0;
  let busy = false;
  let active = false;
  let lastFocus = null;

  // texture cache (GL only)
  const cache = new Map();
  const tex = (url) => {
    if (!cache.has(url)) {
      cache.set(url, loadTexture(SHARED + url, 2048).catch((e) => { cache.delete(url); throw e; }));
    }
    return cache.get(url);
  };
  function prune() {
    const keep = new Set(shoot.photos.flatMap((p) => [p.small, p.large]));
    for (const [url, p] of cache) {
      if (!keep.has(url)) {
        cache.delete(url);
        p.then((t) => { if (t !== vf?.texture) t.dispose(); }).catch(() => {});
      }
    }
  }

  // AF points: a 5×3 grid like a DSLR viewfinder
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 5; c++) {
      const s = document.createElement('span');
      s.className = 'af-pt';
      s.style.left = `${22 + c * 14}%`;
      s.style.top = `${32 + r * 18}%`;
      afGrid.appendChild(s);
    }
  }
  const afPts = [...afGrid.children];
  let afActive = afPts[7];
  afActive.classList.add('is-active');

  // filter chips
  const filterEl = $('.vf-filter');
  filterEl.innerHTML = TYPES.map((t) => {
    const n = t === 'Alle' ? shoots.length : shoots.filter((s) => s.type === t).length;
    return `<button type="button" class="chip" aria-pressed="${t === 'Alle'}" data-type="${t}">${t} <span class="mono">${n}</span></button>`;
  }).join('');
  filterEl.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b || b.dataset.type === filter) return;
    filter = b.dataset.type;
    filterEl.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    visible = filter === 'Alle' ? shoots : shoots.filter((s) => s.type === filter);
    const keepCurrent = visible.includes(shoot);
    dial.setItems(dialItems(), keepCurrent ? visible.indexOf(shoot) : 0);
    if (!keepCurrent) selectShoot(visible[0]);
  });

  const dialItems = () => visible.map((s) => ({ label: s.name, sub: `${s.type} · ${s.totalPhotos}` }));
  const dial = new Dial($('.dial'), {
    tick: () => sound.tick(),
    onMove: (i) => previewInfo(visible[i]),
    onSettle: (i) => selectShoot(visible[i]),
  });
  dial.setItems(dialItems(), 0);

  function previewInfo(s) {
    if (!s) return;
    nameEl.textContent = s.name;
    metaEl.textContent = `${s.type} · ${s.totalPhotos} foto's in de reportage`;
  }

  function renderStrip() {
    strip.innerHTML = shoot.photos
      .map((p, i) => `<li><button type="button" class="frame-btn" data-i="${i}" aria-label="Foto ${i + 1} van ${shoot.photos.length}"><span class="frame-no mono">${String(i + 1).padStart(2, '0')}</span><img src="${SHARED}${p.small}" alt="" loading="lazy" decoding="async" width="${p.width}" height="${p.height}"></button></li>`)
      .join('');
  }
  strip.addEventListener('click', (e) => {
    const b = e.target.closest('.frame-btn');
    if (b) showPhoto(+b.dataset.i);
  });

  function readout() {
    const h = hash(shoot.index + 1, photo + 1);
    lcd.f.textContent = `f/${F[h % F.length]}`;
    lcd.s.textContent = S[(h >>> 3) % S.length];
    lcd.iso.textContent = `ISO ${ISO[(h >>> 6) % ISO.length]}`;
    lcd.count.textContent = `${String(photo + 1).padStart(2, '0')}/${String(shoot.photos.length).padStart(2, '0')}`;
    lcd.ev.style.setProperty('--ev', String(((h >>> 9) % 5) - 2));
  }

  /** Position the DOM viewfinder overlay over the photo's contain-fit rectangle. */
  function layoutFrame() {
    const r = stage.getBoundingClientRect();
    vf?.setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    const p = shoot.photos[photo];
    const ia = p.width / p.height;
    const fa = r.width / r.height;
    const w = ia > fa ? r.width : r.height * ia;
    const h = ia > fa ? r.width / ia : r.height;
    const x = (r.width - w) / 2;
    const y = (r.height - h) / 2;
    for (const el of [overlay, hit]) {
      el.style.setProperty('--x', `${x}px`);
      el.style.setProperty('--y', `${y}px`);
      el.style.setProperty('--w', `${w}px`);
      el.style.setProperty('--h', `${h}px`);
    }
  }

  function setLocked(on) {
    lcd.lock.classList.toggle('is-on', on);
    overlay.classList.toggle('is-locked', on);
    if (on) {
      afActive.classList.remove('is-locked');
      void afActive.offsetWidth;
      afActive.classList.add('is-locked');
      sound.beep();
    }
  }

  async function showPhoto(i, { cut = false } = {}) {
    const n = shoot.photos.length;
    photo = (i + n) % n;
    const token = ++seq;
    const p = shoot.photos[photo];
    strip.querySelectorAll('.frame-btn').forEach((b, j) => {
      b.classList.toggle('is-active', j === photo);
      b.setAttribute('aria-current', j === photo ? 'true' : 'false');
    });
    strip.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    readout();
    layoutFrame();
    status.textContent = `${shoot.name}, foto ${photo + 1} van ${n}`;
    setLocked(false);
    if (!lb.hidden) updateLightbox();

    if (!vf) {
      fallbackImg.src = SHARED + p.large;
      fallbackImg.alt = `${shoot.name}, foto ${photo + 1}`;
      setLocked(true);
      return;
    }
    try {
      const small = await tex(p.small);
      if (token !== seq) return;
      await vf.show(small, { blur: 7, cut });
      if (token !== seq) return;
      const large = await tex(p.large).catch(() => null);
      if (token !== seq) return;
      if (large) vf.show(large, { sameImage: true });
      await vf.focusTo(0, 0.6);
      if (token !== seq) return;
      setLocked(true);
      // warm up the neighbours
      tex(shoot.photos[(photo + 1) % n].small).catch(() => {});
      tex(shoot.photos[(photo + n - 1) % n].small).catch(() => {});
    } catch (e) {
      console.warn(e);
    }
  }

  async function selectShoot(s, { animate = true } = {}) {
    if (!s || busy) return;
    if (s === shoot && animate) return;
    busy = true;
    const swap = async () => {
      shoot = s;
      photo = 0;
      previewInfo(s);
      renderStrip();
      if (vf) await Promise.race([tex(s.photos[0].small).catch(() => {}), wait(1500)]);
      showPhoto(0, { cut: true });
    };
    if (animate) {
      sound.shutter();
      await iris.transition(swap, { close: 0.3, open: 0.55, hold: 40 });
    } else {
      await swap();
    }
    busy = false;
    prune();
    if (visible.includes(shoot) && Math.round(dial.pos) !== visible.indexOf(shoot)) dial.snapTo(visible.indexOf(shoot), false);
  }

  function stepShoot(d) {
    const i = clamp(visible.indexOf(shoot) + d, 0, visible.length - 1);
    dial.snapTo(i);
  }

  /* ---- interaction on the frame: click = playback, swipe / wheel = next photo */
  let down = null;
  let swiped = false;
  hit.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    swiped = false;
  });
  hit.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - down.y)) {
      swiped = true;
      showPhoto(photo + (dx < 0 ? 1 : -1));
    }
    down = null;
  });
  hit.addEventListener('click', (e) => {
    if (swiped) {
      e.preventDefault();
      return;
    }
    openLightbox();
  });
  let wheelAcc = 0;
  let wheelLock = 0;
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now < wheelLock) return;
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(wheelAcc) > 60) {
      showPhoto(photo + Math.sign(wheelAcc));
      wheelAcc = 0;
      wheelLock = now + 420;
    }
  }, { passive: false });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const rects = afPts.map((p) => p.getBoundingClientRect());
    let best = 0;
    let bd = Infinity;
    rects.forEach((r, i) => {
      const d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
      if (d < bd) { bd = d; best = i; }
    });
    if (afPts[best] !== afActive) {
      afActive.classList.remove('is-active', 'is-locked');
      afActive = afPts[best];
      afActive.classList.add('is-active');
    }
  });
  $('.vf-nav.prev').addEventListener('click', () => showPhoto(photo - 1));
  $('.vf-nav.next').addEventListener('click', () => showPhoto(photo + 1));

  /* ---- playback (lightbox) */
  function updateLightbox() {
    const p = shoot.photos[photo];
    lbImg.classList.remove('is-sharp');
    lbImg.src = SHARED + p.small;
    lbImg.width = p.width;
    lbImg.height = p.height;
    lbImg.alt = `${shoot.name} (${shoot.type}), foto ${photo + 1} van ${shoot.photos.length}`;
    lbCap.textContent = `${shoot.name} · ${shoot.type}`;
    lbCount.textContent = `${String(photo + 1).padStart(2, '0')} / ${String(shoot.photos.length).padStart(2, '0')}`;
    const big = new Image();
    big.decoding = 'async';
    big.src = SHARED + p.large;
    const token = seq;
    big.decode().then(() => {
      if (token !== seq || lb.hidden) return;
      lbImg.src = big.src;
      lbImg.classList.add('is-sharp');
    }).catch(() => {});
  }

  function openLightbox() {
    lastFocus = document.activeElement;
    sound.shutter();
    updateLightbox();
    lb.hidden = false;
    document.body.classList.add('lb-open');
    requestAnimationFrame(() => lb.classList.add('is-open'));
    lb.querySelector('.lb-close').focus({ preventScroll: true });
  }

  function closeLightbox() {
    lb.classList.remove('is-open');
    document.body.classList.remove('lb-open');
    setTimeout(() => { lb.hidden = true; }, reducedMotion() ? 0 : 300);
    lastFocus?.focus?.({ preventScroll: true });
  }

  lb.querySelector('.lb-close').addEventListener('click', closeLightbox);
  lb.querySelector('.lb-prev').addEventListener('click', () => showPhoto(photo - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => showPhoto(photo + 1));
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target.classList.contains('lb-stage')) closeLightbox(); });
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') showPhoto(photo + 1);
    else if (e.key === 'ArrowLeft') showPhoto(photo - 1);
    else if (e.key === 'Tab') {
      // keep focus inside the dialog
      const f = [...lb.querySelectorAll('button')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  let lbDown = null;
  lb.addEventListener('pointerdown', (e) => { lbDown = e.clientX; });
  lb.addEventListener('pointerup', (e) => {
    if (lbDown == null) return;
    const dx = e.clientX - lbDown;
    if (Math.abs(dx) > 50) showPhoto(photo + (dx < 0 ? 1 : -1));
    lbDown = null;
  });

  /* ---- keyboard in the view */
  addEventListener('keydown', (e) => {
    if (!active || !lb.hidden || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target.closest?.('.dial')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); showPhoto(photo + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); showPhoto(photo - 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); stepShoot(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); stepShoot(-1); }
  });

  addEventListener('resize', () => { if (active) layoutFrame(); });

  previewInfo(shoot);
  renderStrip();

  let started = false;
  return {
    enter() {
      active = true;
      layoutFrame();
      if (!started) {
        started = true;
        showPhoto(0, { cut: true });
      }
    },
    exit() {
      active = false;
      if (!lb.hidden) closeLightbox();
    },
    layout: layoutFrame,
  };
}
