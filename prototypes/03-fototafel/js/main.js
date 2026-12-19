// Fotolots · Fototafel: a tabletop of prints, envelopes and notes you can grab, toss, stack and flip.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { World } from './world.js';
import { UI, src } from './ui.js';
import { Interaction } from './interaction.js';
import {
  createPrint, hiResFront, createEnvelope, createVoucher, createLetter, createCard,
  createStamp, createDecal, createPencil, createMug,
} from './objects.js';
import { rng } from './textures.js';

const mq = (q) => window.matchMedia(q).matches;
const REDUCED = mq('(prefers-reduced-motion: reduce)');
const SMALL = () => window.innerWidth <= 760 || window.innerWidth / window.innerHeight < 0.8;
const MOBILE = SMALL() || (mq('(pointer: coarse)') && Math.min(window.innerWidth, window.innerHeight) < 820);
const LOW_POWER = (navigator.hardwareConcurrency || 8) <= 4;

const Yax = new THREE.Vector3(0, 1, 0);
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const qYaw = (yaw) => new THREE.Quaternion().setFromAxisAngle(Yax, yaw);

// ---------- loading helpers ----------

const loaderEl = document.getElementById('loader');
const pctEl = document.getElementById('loader-pct');
const polaroid = loaderEl.querySelector('.loader-polaroid');
let shownPct = 0;
function setProgress(p) {
  const v = Math.max(shownPct, Math.min(1, p));
  shownPct = v;
  pctEl.textContent = Math.round(v * 100) + '%';
  polaroid.style.setProperty('--p', v.toFixed(3));
}

async function loadImage(path, maxW = 0) {
  const url = src(path);
  try {
    const blob = await (await fetch(url)).blob();
    if (maxW) {
      const probe = await createImageBitmap(blob);
      if (probe.width <= maxW) return probe;
      const h = Math.round(probe.height * (maxW / probe.width));
      probe.close();
      return await createImageBitmap(blob, { resizeWidth: maxW, resizeHeight: h, resizeQuality: 'high' });
    }
    return await createImageBitmap(blob);
  } catch {
    return await new Promise((res) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => res(img);
      img.onerror = () => res(null);
      img.src = url;
    });
  }
}

async function loadLogo() {
  const txt = await (await fetch(src('logo.svg'))).text();
  const sized = txt.replace('<svg ', '<svg width="1500" height="750" ');
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

// ---------- layout ----------
// Normalised positions (-1..1 across the layout rect). v = -1 is the top of the screen.

function layoutFor(world) {
  const wide = world.rect.w / world.rect.h >= 1.15;
  if (wide) {
    return {
      wide,
      scale: { hero: 1, env: 1, letter: 1, card: 1, print: 1, stamp: 0.8, pencil: 1, mug: 1 },
      decal: { u: 0.0, v: -0.68, w: 3.0, h: 1.5, yaw: -0.02 },
      stampRest: { u: 0.42, v: -0.76, yaw: 0.1 },
      hero: { u: -0.04, v: 0.02, yaw: -0.045 },
      letter: { u: 0.79, v: -0.28, yaw: 0.07 },
      card: { u: 0.7, v: 0.3, yaw: -0.14 },
      mug: { u: 0.935, v: 0.07 },
      pencil: { u: -0.52, v: 0.42, yaw: 0.35 },
      services: [{ u: -0.76, v: 0.72, yaw: 0.05 }, { u: -0.39, v: 0.74, yaw: -0.04 }, { u: -0.02, v: 0.71, yaw: 0.03 }, { u: 0.35, v: 0.74, yaw: -0.06 }, { u: 0.74, v: 0.72, yaw: 0.06 }],
      prints: { u0: -0.7, u1: 0.58, v0: -0.46, v1: 0.48, avoidTextUntilV: 0.24, textU: -0.22 },
      piles: [{ u: -0.58, v: 0.24 }, { u: -0.33, v: 0.3 }, { u: 0.32, v: -0.02 }, { u: 0.32, v: 0.38 }],
      tidyPencil: { u: 0.02, v: 0.5, yaw: 0 },
    };
  }
  return {
    wide,
    scale: { hero: 0.78, env: 0.74, letter: 0.7, card: 0.8, print: 0.86, stamp: 0.74, pencil: 0.8, mug: 0.8 },
    decal: { u: 0.0, v: -0.6, w: 3.0, h: 1.5, yaw: -0.03 },
    stampRest: null,
    hero: { u: 0.02, v: -0.24, yaw: -0.05 },
    letter: { u: -0.5, v: 0.36, yaw: 0.06 },
    card: { u: 0.5, v: 0.33, yaw: -0.12 },
    mug: null,
    pencil: { u: 0.1, v: 0.5, yaw: 0.25 },
    services: [{ u: -0.62, v: 0.66, yaw: 0.05 }, { u: 0.0, v: 0.67, yaw: -0.05 }, { u: 0.62, v: 0.65, yaw: 0.04 }, { u: -0.33, v: 0.88, yaw: -0.04 }, { u: 0.36, v: 0.88, yaw: 0.06 }],
    prints: { u0: -0.82, u1: 0.82, v0: -0.44, v1: 0.48, avoidTextUntilV: -1, textU: -2 },
    piles: [{ u: -0.72, v: 0.06 }, { u: -0.24, v: 0.06 }, { u: 0.24, v: 0.06 }, { u: 0.72, v: 0.06 }],
    tidyPencil: { u: 0, v: 0.52, yaw: 0 },
  };
}

// ---------- app ----------

class App {
  constructor() {
    this.state = 'loading';
    this.presented = new Set();
    this.pointerNdc = new THREE.Vector2();
    this.firstTouched = false;
    this.decals = [];
  }

  async boot() {
    setProgress(0.02);
    const contentP = fetch(src('content.json')).then((r) => r.json());
    const fontsP = withTimeout(Promise.all([
      document.fonts.load('600 40px "Caveat"'),
      document.fonts.load('700 40px "Caveat"'),
      document.fonts.load('italic 330 40px "Fraunces"'),
      document.fonts.load('400 40px "Fraunces"'),
      document.fonts.load('500 20px "DM Sans"'),
      document.fonts.load('600 20px "DM Sans"'),
    ]), 3500);

    const content = await contentP;
    this.content = content;

    this.ui = new UI(content, {
      onNav: (name, el) => this.onNav(name, el),
      onService: (i) => this.openService(i),
      onPanelClose: () => this.closeAll(),
      onEscape: () => this.onEscape(),
      onFocusAction: (a) => this.onFocusAction(a),
      onHome: () => this.closeAll(),
      onLightbox: () => {},
    });

    // WebGL available?
    const test = document.createElement('canvas');
    if (!(test.getContext('webgl2') || test.getContext('webgl'))) return this.noWebGL();

    this.world = new World(document.getElementById('scene'), { mobile: MOBILE, reduced: REDUCED, lowPower: LOW_POWER });
    try {
      await this.world.init((p) => setProgress(p));
    } catch (err) {
      console.error(err);
      return this.noWebGL();
    }
    await fontsP;
    setProgress(0.25);

    await this.buildTable(content);
    this.interaction = new Interaction(this);
    window.addEventListener('resize', () => this.onResize());
    document.getElementById('btn-shake').addEventListener('click', () => this.shake());
    document.getElementById('btn-tidy').addEventListener('click', () => this.tidy());

    this.last = performance.now();
    this.world.renderer.setAnimationLoop((t) => this.frame(t));
    // compile shaders before revealing
    this.world.renderer.compile(this.world.scene, this.world.camera);
    setProgress(1);
    await new Promise((r) => setTimeout(r, 250));
    this.intro();
  }

  noWebGL() {
    document.getElementById('webgl-fallback').hidden = false;
    loaderEl.classList.add('is-done');
    document.body.classList.remove('is-loading');
    document.getElementById('toolbar').hidden = true;
    this.state = 'table';
    this.ui.openSheet('diensten');
  }

  // ---------- building ----------

  async buildTable(content) {
    const world = this.world;
    const L = (this.layout = layoutFor(world));
    const S = L.scale;
    const portfolio = content.portfolio;

    // which photos lie on the table
    const pick = MOBILE ? (si) => (si % 2 === 0 ? [0, 3] : [0]) : () => [0, 3, 6];
    const printsSpec = [];
    portfolio.forEach((shoot, si) => {
      pick(si).forEach((pi, k) => {
        if (shoot.photos[pi]) printsSpec.push({ shoot, si, pi, k });
      });
    });
    // envelope inner prints: service photo + two photos of a matching shoot
    const envSpec = content.services.map((s) => {
      if (!s.price) return [];
      const match = portfolio.find((p) => p.type === s.name);
      const extra = match ? [match.photos[1], match.photos[2]].filter(Boolean).map((p) => p.small) : [];
      return [s.photo.small, ...extra];
    });

    const jobs = [];
    const total = printsSpec.length + envSpec.flat().length + 3;
    let done = 0;
    const tick = () => { done++; setProgress(0.25 + (done / total) * 0.6); };
    const imgs = new Map();
    const want = (path, maxW = 0) => {
      if (!imgs.has(path)) imgs.set(path, loadImage(path, maxW).then((b) => { tick(); return b; }));
      return imgs.get(path);
    };
    const logoP = loadLogo().then((l) => { tick(); return l; });
    const heroP = want(content.brand.heroPhoto, MOBILE ? 1200 : 1800);
    const charP = want(content.about.photo.small);
    printsSpec.forEach((p) => jobs.push(want(p.shoot.photos[p.pi].small)));
    envSpec.flat().forEach((p) => jobs.push(want(p)));
    await Promise.all([logoP, heroP, charP, ...jobs]);
    const logo = await logoP;
    this.logo = logo;

    const rnd = rng(2026);
    const at = (p) => world.at(p.u, p.v);

    // --- stamp + decal
    const dpos = at(L.decal);
    this.decalSpec = { ...L.decal, x: dpos.x, z: dpos.z };
    const stamp = createStamp(world, { logo, scale: S.stamp });
    this.stamp = stamp;
    this.decal = createDecal(world, stamp.inkCanvas, { w: L.decal.w, h: L.decal.h, x: dpos.x, z: dpos.z, yaw: L.decal.yaw });
    stamp.pickable = true;
    world.addItem(stamp);
    const sr = L.stampRest ? at(L.stampRest) : { x: dpos.x, z: dpos.z };
    stamp.home = { x: sr.x, z: sr.z, yaw: L.stampRest?.yaw || 0 };
    world.createBody(stamp, { x: sr.x, y: stamp.restY, z: sr.z, yaw: stamp.home.yaw, colliders: stamp.colliders(), density: 0.5, friction: 0.6, linDamp: 0.3, angDamp: 0.8 });

    // --- hero print
    const heroImg = await heroP;
    this.heroImg = heroImg;
    const hp = at(L.hero);
    const hero = createPrint(world, {
      img: heroImg, photo: { width: 3, height: 2 }, style: 'border', scale: 2.8 * S.hero, ppu: MOBILE ? 260 : 330,
      title: 'Welkom aan mijn tafel', type: 'Fotolots', index: 1, total: 1, seed: 1, note: 'neem gerust een kijkje',
    });
    Object.assign(hero, { kind: 'print', isHero: true, title: 'Welkom aan mijn tafel', seed: 1, caption: 'Welkom aan mijn tafel', home: { x: hp.x, z: hp.z, yaw: L.hero.yaw } });
    world.addItem(hero);
    world.createBody(hero, { x: hp.x, y: hero.half.y, z: hp.z, yaw: L.hero.yaw, colliders: hero.colliders(), density: 1.2, friction: 0.5, linDamp: 0.5, angDamp: 1.2, ccd: true });
    this.hero = hero;

    // --- envelopes + voucher
    this.serviceItems = [];
    for (let i = 0; i < content.services.length; i++) {
      const s = content.services[i];
      const pos = at(L.services[i]);
      let item;
      if (s.price) {
        const photos = await Promise.all(envSpec[i].map(async (p) => ({ img: await imgs.get(p) })));
        item = createEnvelope(world, { service: s, index: i, photos, scale: S.env });
      } else {
        item = createVoucher(world, { service: s, index: i, logo, scale: S.env });
      }
      item.home = { x: pos.x, z: pos.z, yaw: L.services[i].yaw };
      world.addItem(item);
      world.createBody(item, { x: pos.x, y: item.half.y, z: pos.z, yaw: item.home.yaw, colliders: item.colliders(), density: 2.2, friction: 0.55, linDamp: 0.5, angDamp: 1.2 });
      this.serviceItems.push(item);
    }

    // --- letter + card
    const charImg = await charP;
    const lp = at(L.letter);
    const letter = createLetter(world, { photo: charImg, about: content.about.text, scale: S.letter });
    letter.home = { x: lp.x, z: lp.z, yaw: L.letter.yaw };
    world.addItem(letter);
    world.createBody(letter, { x: lp.x, y: letter.half.y + 0.002, z: lp.z, yaw: letter.home.yaw, colliders: letter.colliders(), density: 1.2, friction: 0.5, linDamp: 0.6, angDamp: 1.4 });
    this.letter = letter;

    const cp = at(L.card);
    const card = createCard(world, { logo, contact: content.contact, scale: S.card });
    card.home = { x: cp.x, z: cp.z, yaw: L.card.yaw };
    world.addItem(card);
    world.createBody(card, { x: cp.x, y: card.half.y, z: cp.z, yaw: card.home.yaw, colliders: card.colliders(), density: 1.5, friction: 0.5, linDamp: 0.5, angDamp: 1.2 });
    this.card = card;

    // --- props
    if (L.mug) {
      const mp = at(L.mug);
      const mug = createMug(world, { scale: S.mug });
      mug.draggable = false;
      mug.pickable = false;
      world.addItem(mug);
      world.createBody(mug, { x: mp.x, y: 0, z: mp.z, kind: 'fixed', colliders: mug.colliders() });
      this.mug = mug;
    }
    const pp = at(L.pencil);
    const pencil = createPencil(world, { scale: S.pencil });
    pencil.home = { x: pp.x, z: pp.z, yaw: L.pencil.yaw };
    world.addItem(pencil);
    world.createBody(pencil, { x: pp.x, y: pencil.half.y + 0.01, z: pp.z, yaw: pencil.home.yaw, colliders: pencil.colliders(), density: 0.9, friction: 0.6, restitution: 0.15, linDamp: 0.25, angDamp: 0.6 });
    this.pencil = pencil;

    // --- portfolio prints
    const homes = this.samplePrintHomes(printsSpec.length, rnd);
    this.prints = [];
    for (let n = 0; n < printsSpec.length; n++) {
      const { shoot, si, pi, k } = printsSpec[n];
      const photo = shoot.photos[pi];
      const img = await imgs.get(photo.small);
      const style = (si + k) % 3 === 0 ? 'polaroid' : (si + k) % 3 === 1 ? 'border' : (photo.width > photo.height ? 'border' : 'full');
      const seed = si * 10 + pi + 3;
      const item = createPrint(world, {
        img, photo, style, scale: S.print, ppu: MOBILE ? 240 : 300,
        title: shoot.name, type: shoot.type, index: pi + 1, total: shoot.photos.length, seed,
      });
      Object.assign(item, { shoot, shootIndex: si, photoIndex: pi, title: shoot.name, seed });
      item.home = homes[n];
      world.addItem(item);
      world.createBody(item, { x: item.home.x, y: 0.02 + n * 0.025, z: item.home.z, yaw: item.home.yaw, colliders: item.colliders(), density: 1, friction: 0.42, linDamp: 0.55, angDamp: 1.1, ccd: true });
      this.prints.push(item);
    }

    // free decoded bitmaps we no longer need (the textures hold their own copies)
    for (const [path, p] of imgs) {
      if (path === content.brand.heroPhoto) continue;
      const b = await p;
      if (b && b.close) b.close();
    }
  }

  samplePrintHomes(n, rnd) {
    const world = this.world;
    const P = this.layout.prints;
    const hero = world.at(this.layout.hero.u, this.layout.hero.v);
    const hw = this.hero ? this.hero.w * 0.42 : 1.6, hh = this.hero ? this.hero.h * 0.4 : 1.0;
    const out = [];
    let tries = 0;
    let minD = MOBILE ? 1.0 : 1.3;
    while (out.length < n && tries < 4000) {
      tries++;
      if (tries % 600 === 0) minD *= 0.9;
      const u = P.u0 + rnd() * (P.u1 - P.u0), v = P.v0 + rnd() * (P.v1 - P.v0);
      if (u < P.textU && v < P.avoidTextUntilV) continue;
      const p = world.at(u, v);
      if (Math.abs(p.x - hero.x) < hw && Math.abs(p.z - hero.z) < hh) continue;
      if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < minD)) continue;
      out.push({ x: p.x, z: p.z, yaw: (rnd() - 0.5) * 1.1 });
    }
    while (out.length < n) { const p = world.at((rnd() - 0.5) * 1.2, (rnd() - 0.5) * 0.8); out.push({ x: p.x, z: p.z, yaw: rnd() * 6 }); }
    return out;
  }

  // ---------- intro ----------

  async intro() {
    const world = this.world;
    loaderEl.classList.add('is-done');
    document.body.classList.remove('is-loading');
    this.state = 'intro';
    const others = world.items.filter((it) => it !== this.stamp && it !== this.mug);

    // hero text
    const lines = document.querySelectorAll('.hero-title .line > *');
    if (!REDUCED) {
      gsap.from('.hero-kicker', { y: 12, opacity: 0, duration: 0.9, delay: 0.5, ease: 'power3.out', clearProps: 'all' });
      gsap.from(lines, { yPercent: 110, duration: 1.1, stagger: 0.09, delay: 0.6, ease: 'power4.out', clearProps: 'transform' });
      gsap.from('.hero-sub', { y: 14, opacity: 0, duration: 1, delay: 1.0, ease: 'power3.out', clearProps: 'all' });
    }

    if (REDUCED) {
      this.decal.material.opacity = 0.9;
      if (!this.layout.stampRest) this.hideStamp();
      this.state = 'table';
      this.afterIntro();
      return;
    }

    // hide everything, then bring it in
    for (const it of others) { it.body.setEnabled(false); it.mesh.visible = false; }
    const st = this.stamp;
    st.body.setEnabled(true);
    world.setKinematic(st);
    const d = this.decalSpec;
    const pose = { x: d.x, y: 9, z: d.z, yaw: d.yaw };
    const applyStamp = () => {
      st.body.setNextKinematicTranslation({ x: pose.x, y: pose.y, z: pose.z });
      const q = qYaw(pose.yaw);
      st.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    };
    st.body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
    const tl = gsap.timeline({ onUpdate: applyStamp });
    tl.to(pose, { y: st.restY + 0.001, duration: 0.6, ease: 'power3.in', delay: 0.35 })
      .add(() => {
        world.shake = 0.55;
        gsap.to(this.decal.material, { opacity: 0.9, duration: 0.12, ease: 'power1.out' });
      })
      .to(pose, { y: st.restY - 0.012, duration: 0.12, ease: 'power1.out' })
      .to(pose, { y: 2.6, duration: 0.55, ease: 'power3.out' }, '+=0.12');
    if (this.layout.stampRest) {
      tl.to(pose, { x: st.home.x, z: st.home.z, yaw: st.home.yaw, duration: 0.7, ease: 'power2.inOut' }, '-=0.15')
        .to(pose, { y: st.restY + 0.25, duration: 0.45, ease: 'power2.in' }, '-=0.25')
        .add(() => { world.setDynamic(st); st.body.setLinvel({ x: 0, y: -1, z: 0 }, true); });
    } else {
      tl.to(pose, { y: 22, duration: 0.7, ease: 'power3.in' }).add(() => this.hideStamp());
    }

    // slide in the big objects
    const t0 = 1.15;
    const slideIn = (it, delay, fromDir) => {
      const h = it.home;
      const off = fromDir === 'left' ? { x: -world.rect.w * 0.9, z: 0 } : fromDir === 'right' ? { x: world.rect.w * 0.9, z: 0 } : { x: 0, z: world.rect.h * 1.0 };
      setTimeout(() => {
        it.mesh.visible = true;
        it.body.setEnabled(true);
        const from = { pos: new THREE.Vector3(h.x + off.x, it.half.y + 0.05, h.z + off.z), quat: qYaw(h.yaw + (fromDir === 'right' ? 0.5 : -0.5)) };
        it.body.setTranslation(from.pos, true);
        this.glide(it, from, { pos: new THREE.Vector3(h.x, it.half.y + 0.004, h.z), quat: qYaw(h.yaw) }, { duration: 1.1, ease: 'power4.out', arc: 0.15 });
      }, delay * 1000);
    };
    slideIn(this.hero, t0, 'bottom');
    this.serviceItems.forEach((it, i) => slideIn(it, t0 + 0.25 + i * 0.08, 'bottom'));
    slideIn(this.letter, t0 + 0.35, this.layout.wide ? 'right' : 'left');
    slideIn(this.card, t0 + 0.5, 'right');
    slideIn(this.pencil, t0 + 0.6, 'left');

    // then it rains prints
    const rainAt = t0 + 0.9;
    const R = rng(77);
    this.prints.forEach((it, i) => {
      setTimeout(() => {
        const h = it.home;
        it.mesh.visible = true;
        it.body.setEnabled(true);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 0.9, h.yaw, (R() - 0.5) * 0.9));
        it.body.setTranslation({ x: h.x + (R() - 0.5) * 0.6, y: 3.5 + R() * 4, z: h.z + (R() - 0.5) * 0.6 }, true);
        it.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        it.body.setLinvel({ x: (R() - 0.5) * 1.5, y: -2, z: (R() - 0.5) * 1.5 }, true);
        it.body.setAngvel({ x: (R() - 0.5) * 3, y: (R() - 0.5) * 3, z: (R() - 0.5) * 3 }, true);
        it.body.setLinearDamping(3.2); // paper floats down
        setTimeout(() => it.body.setLinearDamping(0.55), 1300);
      }, (rainAt + i * (MOBILE ? 0.07 : 0.045)) * 1000);
    });

    const end = (rainAt + this.prints.length * (MOBILE ? 0.07 : 0.045) + 0.6) * 1000;
    setTimeout(() => { this.state = 'table'; this.afterIntro(); }, end);
  }

  hideStamp() {
    const st = this.stamp;
    st.body.setEnabled(false);
    st.mesh.visible = false;
    st.pickable = false;
    st.gone = true;
  }

  afterIntro() {
    const hint = document.getElementById('hint');
    hint.classList.add('is-visible');
    this.hintTimer = setTimeout(() => hint.classList.remove('is-visible'), 9000);
    const hash = location.hash.replace('#', '');
    if (['diensten', 'portfolio', 'over-mij', 'contact'].includes(hash)) this.onNav(hash);
  }

  firstInteraction() {
    if (this.firstTouched) return;
    this.firstTouched = true;
    clearTimeout(this.hintTimer);
    setTimeout(() => document.getElementById('hint').classList.remove('is-visible'), 600);
  }

  // Move a body along an eased arc as kinematic, then hand it back to physics.
  glide(it, from, to, { duration = 0.9, ease: e = 'power3.inOut', delay = 0, arc = 1 } = {}) {
    return new Promise((resolve) => {
      const world = this.world;
      world.setKinematic(it);
      const p = { t: 0 };
      const pos = new THREE.Vector3(), q = new THREE.Quaternion();
      gsap.to(p, {
        t: 1, duration: REDUCED ? Math.min(duration, 0.3) : duration, delay, ease: e,
        onUpdate: () => {
          pos.lerpVectors(from.pos, to.pos, p.t);
          pos.y += Math.sin(p.t * Math.PI) * arc;
          q.slerpQuaternions(from.quat, to.quat, p.t);
          it.body.setNextKinematicTranslation(pos);
          it.body.setNextKinematicRotation(q);
        },
        onComplete: () => {
          // one more step at rest, then dynamic
          requestAnimationFrame(() => {
            world.setDynamic(it);
            it.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            it.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            resolve();
          });
        },
      });
    });
  }

  // ---------- state ----------

  canInteract() { return this.state === 'table'; }

  setBodyState() {
    document.body.classList.toggle('is-focused', this.state === 'focus');
    document.body.classList.toggle('is-presenting', this.state === 'present');
  }

  onTap(item) {
    if (!this.canInteract()) return;
    switch (item.kind) {
      case 'print': this.pickUp(item); break;
      case 'envelope': this.openService(item.index); break;
      case 'voucher': this.openService(item.index); break;
      case 'letter': this.openAbout(); break;
      case 'card': this.openContact(); break;
      case 'stamp': this.restamp(); break;
      case 'pencil': item.body.setLinvel({ x: 0, y: 2.5, z: 0 }, true); item.body.setAngvel({ x: 6, y: 1, z: 0 }, true); break;
      default: break;
    }
  }

  onPresentedTap(item) {
    if (this.state === 'focus' && item === this.focusItem) this.onFocusAction('flip');
  }

  onBlankTap() {
    if (this.state === 'focus') this.putBack();
    else if (this.state === 'present') this.closeAll();
  }

  onDragStart() { this.firstInteraction(); }
  onDragEnd() {}

  onEscape() {
    if (this.state === 'focus') this.putBack();
    else if (this.state === 'present' || this.ui.current) this.closeAll();
  }

  onNav(name, el) {
    if (this.state === 'loading') return;
    const go = () => {
      if (name === 'over-mij') return this.openAbout(el);
      if (name === 'contact') return this.openContact(el);
      this.ui.openSheet(name, { returnFocus: el || null });
      if (name === 'diensten') this.hop(this.serviceItems);
      if (name === 'portfolio') this.hop(this.prints);
    };
    if (this.state === 'intro') { this.ui.openSheet(name === 'over-mij' || name === 'contact' ? name : name); return; }
    if (this.state === 'focus') return this.putBack().then(go);
    if (this.presented.size) return this.closeAll({ keepPanel: true }).then(go);
    go();
  }

  hop(items) {
    if (!this.world) return;
    items.forEach((it, i) => setTimeout(() => {
      if (it.detached || !it.body) return;
      if (REDUCED) { it.hoverTarget = 0.12; setTimeout(() => { it.hoverTarget = 0; }, 500); return; }
      it.body.setLinvel({ x: 0, y: 3.2 + Math.random(), z: 0 }, true);
      it.body.setAngvel({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: (Math.random() - 0.5) * 2 }, true);
    }, i * 45));
  }

  // ---------- presenting (holding something up to the camera) ----------

  present(item, params) {
    const world = this.world;
    item.detached = true;
    item.hoverTarget = 0;
    item.hover = 0;
    world.setKinematic(item);
    item.pres = { params, t: 0, from: { pos: item.mesh.position.clone(), quat: item.mesh.quaternion.clone() } };
    this.presented.add(item);
    world.veil.visible = true;
    gsap.to(world.veil.material, { opacity: params.veil ?? 0.5, duration: 0.7, ease: 'power2.out' });
    gsap.to(world.presentLight, { intensity: 1.5, duration: 0.7 });
    return new Promise((resolve) => {
      gsap.to(item.pres, { t: 1, duration: REDUCED ? 0.3 : 0.95, ease: 'power3.inOut', onComplete: resolve });
    });
  }

  unpresent(item) {
    const world = this.world;
    return new Promise((resolve) => {
      if (!item.pres) return resolve();
      gsap.killTweensOf(item.pres);
      gsap.to(item.pres, {
        t: 0, duration: REDUCED ? 0.3 : 0.8, ease: 'power3.inOut',
        onComplete: () => {
          const tr = item.body.translation();
          item.body.setTranslation({ x: tr.x, y: tr.y + 0.12, z: tr.z }, true);
          item.detached = false;
          item.pres = null;
          this.presented.delete(item);
          world.setDynamic(item);
          item.body.setLinvel({ x: 0, y: -0.5, z: 0 }, true);
          if (!this.presented.size) {
            gsap.to(world.veil.material, { opacity: 0, duration: 0.5, onComplete: () => { if (!this.presented.size) world.veil.visible = false; } });
            gsap.to(world.presentLight, { intensity: 0, duration: 0.5 });
          }
          resolve();
        },
      });
    });
  }

  updatePresented(dt, time) {
    const world = this.world;
    for (const item of this.presented) {
      const p = item.pres;
      const pr = p.params;
      if (pr.follow && !REDUCED) {
        const k = 1 - Math.exp(-dt * 4);
        pr.tiltX += (-this.pointerNdc.y * 0.14 - pr.tiltX) * k;
        pr.tiltY += (this.pointerNdc.x * 0.22 - pr.tiltY) * k;
        pr.bob = Math.sin(time * 1.3) * 0.035;
      }
      const lift = pr.lift;
      pr.lift = (lift || 0) + (pr.bob || 0);
      world.presentPose(pr, tmpPos, tmpQuat);
      pr.lift = lift;
      const e = p.t;
      item.mesh.position.lerpVectors(p.from.pos, tmpPos, e);
      item.mesh.position.y += Math.sin(e * Math.PI) * (pr.arc ?? 1.2);
      item.mesh.quaternion.slerpQuaternions(p.from.quat, tmpQuat, e);
    }
    if (this.presented.size) {
      // light from just above the camera onto the held object
      const cam = world.baseCam;
      world.presentLight.position.copy(cam.pos).add(new THREE.Vector3(-3, 6, 2));
      world.presentLight.target.position.copy(cam.pos).add(new THREE.Vector3(0, -6, -6));
    }
  }

  // ---------- a print in hand ----------

  pickUp(item) {
    this.state = 'focus';
    this.setBodyState();
    this.focusItem = item;
    const params = {
      width: item.w, height: item.h,
      frac: MOBILE ? (item.h > item.w ? 0.5 : 0.36) : (item.h > item.w ? 0.66 : 0.56),
      fracW: MOBILE ? 0.86 : 0.62,
      ndcY: MOBILE ? 0.1 : 0.08,
      flip: 0, tiltX: 0, tiltY: 0, roll: (Math.random() - 0.5) * 0.06,
      follow: true, veil: 0.6, arc: 1.4,
    };
    this.present(item, params);
    const caption = item.isHero ? 'Welkom aan mijn tafel' : `${item.shoot.name} · foto ${item.photoIndex + 1} van ${item.shoot.photos.length}`;
    this.ui.showFocus(caption);
    document.querySelector('[data-focus="large"]').hidden = false;
    // sharper texture while it's in hand
    const token = (this.hiToken = (this.hiToken || 0) + 1);
    const imgP = item.isHero ? Promise.resolve(this.heroImg) : loadImage(item.photo.large, 2048);
    imgP.then((img) => {
      if (!img || token !== this.hiToken || this.focusItem !== item) { if (img && img !== this.heroImg && img.close) img.close(); return; }
      const tex = hiResFront(item, img);
      if (img !== this.heroImg && img.close) img.close();
      item.hiTex = tex;
      item.frontMat.map = tex;
      item.frontMat.needsUpdate = true;
    });
  }

  putBack() {
    const item = this.focusItem;
    if (!item) return Promise.resolve();
    this.focusItem = null;
    this.ui.hideFocus();
    this.state = 'closing';
    return this.unpresent(item).then(() => {
      if (item.hiTex) {
        item.frontMat.map = item.front;
        item.frontMat.needsUpdate = true;
        item.hiTex.dispose();
        item.hiTex = null;
      }
      this.state = 'table';
      this.setBodyState();
    });
  }

  onFocusAction(a) {
    const item = this.focusItem;
    if (!item) return;
    const pr = item.pres?.params;
    if (a === 'flip' && pr) {
      const to = pr.flip > 1 ? 0 : Math.PI;
      gsap.to(pr, { flip: to, duration: REDUCED ? 0.01 : 0.95, ease: 'power3.inOut' });
      if (!REDUCED) gsap.fromTo(pr, { lift: 0 }, { lift: 0.9, duration: 0.47, yoyo: true, repeat: 1, ease: 'sine.inOut' });
    } else if (a === 'large') {
      if (item.isHero) this.ui.openLightbox({ name: 'Fotolots', type: 'Welkom', photos: [{ small: this.content.brand.heroPhoto, large: this.content.brand.heroPhoto, width: 5000, height: 3327 }] }, 0);
      else this.ui.openLightbox(item.shootIndex, item.photoIndex);
    } else if (a === 'close') {
      this.putBack();
    }
  }

  // ---------- services ----------

  async openService(i) {
    if (!this.world) { this.ui.openSheet('dienst', { index: i }); return; }
    const item = this.serviceItems[i];
    if (this.state === 'focus') await this.putBack();
    if (this.presented.has(item)) { this.ui.openSheet('dienst', { index: i }); return; }
    if (this.presented.size || this.state === 'present') await this.closeAll({ keepPanel: true });
    if (this.state !== 'table') return;
    this.state = 'present';
    this.setBodyState();
    this.ui.openSheet('dienst', { index: i });
    if (item.kind === 'voucher' && item.tied) await this.untie(item, false);
    const extra = item.kind === 'envelope' ? item.h * 1.0 : 0;
    const params = MOBILE
      ? { width: item.w, height: item.h + extra, frac: 0.2, fracW: 0.6, ndcY: 0.6, lift: 0, veil: 0.45, arc: 1 }
      : { width: item.w, height: item.h + extra, frac: 0.58, fracW: 0.4, ndcX: -0.4, ndcY: 0, veil: 0.45, follow: true, tiltX: 0, tiltY: 0, arc: 1.2 };
    // envelopes: shift so the fanned prints have room above
    if (extra) params.ndcY -= (extra * params.frac) / (item.h + extra);
    await this.present(item, params);
    if (item.kind === 'envelope' && this.presented.has(item)) this.openFlap(item);
  }

  openFlap(item) {
    if (item.tl) item.tl.kill();
    const h = item.h;
    const tl = gsap.timeline();
    item.tl = tl;
    const dur = REDUCED ? 0.01 : 1;
    tl.to(item.flap.rotation, { x: -Math.PI * 1.04, duration: 0.65 * dur, ease: 'power2.inOut' });
    const fan = [
      { x: 0.02, z: -h * 0.86, ry: 0.03 },
      { x: -item.w * 0.2, z: -h * 0.66, ry: 0.2 },
      { x: item.w * 0.21, z: -h * 0.7, ry: -0.17 },
    ];
    item.inner.forEach((m, k) => {
      m.visible = true;
      const f = fan[k] || fan[0];
      const depth = [0.034, 0.022, 0.01][k] ?? 0.01;
      m.position.y = -item.t / 2 + depth * (item.t / 0.06) * 0.95;
      tl.to(m.position, { x: f.x, z: f.z, duration: 0.85 * dur, ease: 'power3.out' }, k === 0 ? '-=0.2' : '<0.1');
      tl.to(m.rotation, { y: f.ry, duration: 0.85 * dur, ease: 'power3.out' }, '<');
    });
  }

  closeFlap(item) {
    return new Promise((resolve) => {
      if (item.tl) item.tl.kill();
      const tl = gsap.timeline({ onComplete: resolve });
      const dur = REDUCED ? 0.01 : 1;
      item.inner.forEach((m) => {
        tl.to(m.position, { x: 0, z: 0.05, duration: 0.4 * dur, ease: 'power2.in' }, 0);
        tl.to(m.rotation, { y: 0, duration: 0.4 * dur, ease: 'power2.in' }, 0);
      });
      tl.add(() => item.inner.forEach((m) => { m.visible = false; }));
      tl.to(item.flap.rotation, { x: 0, duration: 0.45 * dur, ease: 'power2.inOut' });
    });
  }

  untie(v, thenOpen) {
    if (!v.tied) return Promise.resolve();
    v.tied = false;
    const dur = REDUCED ? 0.01 : 1;
    const tl = gsap.timeline();
    tl.to(v.bow.position, { y: v.bowHome.y + 0.9, x: v.bowHome.x + 0.8, duration: 0.5 * dur, ease: 'power2.out' }, 0)
      .to(v.bow.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.45 * dur, ease: 'power2.in' }, 0.1)
      .to(v.stripA.position, { x: v.w * 1.3, duration: 0.6 * dur, ease: 'power3.in' }, 0.12)
      .to(v.stripB.position, { z: v.h * 1.4, duration: 0.6 * dur, ease: 'power3.in' }, 0.18)
      .to(v.ribbonMat, { opacity: 0, duration: 0.3 * dur }, 0.45)
      .add(() => { v.ribbon.visible = false; v.bow.visible = false; });
    if (thenOpen) tl.add(() => { this.openService(v.index); }, 0.35 * dur);
    return new Promise((r) => tl.eventCallback('onComplete', r));
  }

  retie(v) {
    v.tied = true;
    gsap.killTweensOf([v.bow.position, v.bow.scale, v.stripA.position, v.stripB.position, v.ribbonMat]);
    v.ribbon.visible = v.bow.visible = true;
    v.bow.position.copy(v.bowHome);
    v.bow.rotation.set(0, 0, 0);
    v.stripA.position.x = 0;
    v.stripB.position.z = 0;
    v.stripA.scale.y = v.stripB.scale.y = 1;
    v.bow.scale.set(0.01, 0.01, 0.01);
    v.ribbonMat.opacity = 1;
    gsap.to(v.bow.scale, { x: 1, y: 1, z: 1, duration: REDUCED ? 0.01 : 0.7, ease: 'back.out(2)', delay: 0.2 });
  }

  // ---------- about + contact ----------

  async openAbout(el) {
    if (!this.world) { this.ui.openSheet('over-mij', { returnFocus: el }); return; }
    if (this.presented.has(this.letter)) return this.ui.openSheet('over-mij');
    if (this.state === 'focus') await this.putBack();
    if (this.presented.size) await this.closeAll({ keepPanel: true });
    if (this.state !== 'table') return;
    this.state = 'present';
    this.setBodyState();
    this.ui.openSheet('over-mij', { returnFocus: el || null });
    const L = this.letter;
    await this.present(L, MOBILE
      ? { width: L.w, height: L.h, frac: 0.22, fracW: 0.5, ndcY: 0.58, veil: 0.45, arc: 1 }
      : { width: L.w, height: L.h, frac: 0.74, fracW: 0.42, ndcX: -0.42, ndcY: -0.02, veil: 0.45, follow: true, tiltX: 0, tiltY: 0, roll: -0.03, arc: 1.2 });
  }

  async openContact(el) {
    if (!this.world) { this.ui.openSheet('contact', { returnFocus: el }); return; }
    if (this.presented.has(this.card)) return this.ui.openSheet('contact');
    if (this.state === 'focus') await this.putBack();
    if (this.presented.size) await this.closeAll({ keepPanel: true });
    if (this.state !== 'table') return;
    this.state = 'present';
    this.setBodyState();
    this.ui.openSheet('contact', { returnFocus: el || null });
    const C = this.card;
    await this.present(C, MOBILE
      ? { width: C.w, height: C.h, frac: 0.15, fracW: 0.6, ndcY: 0.62, veil: 0.45, arc: 1 }
      : { width: C.w, height: C.h, frac: 0.42, fracW: 0.4, ndcX: -0.42, ndcY: 0.02, veil: 0.45, follow: true, tiltX: 0, tiltY: 0, roll: 0.04, arc: 1.2 });
  }

  async closeAll({ keepPanel = false } = {}) {
    if (!keepPanel) this.ui.closePanel();
    if (!this.world) return;
    if (this.state === 'focus') { await this.putBack(); return; }
    if (!this.presented.size) { if (this.state === 'present') { this.state = 'table'; this.setBodyState(); } return; }
    this.state = 'closing';
    const items = [...this.presented];
    await Promise.all(items.map(async (it) => {
      if (it.kind === 'envelope') await this.closeFlap(it);
      await this.unpresent(it);
      if (it.kind === 'voucher') this.retie(it);
    }));
    this.state = 'table';
    this.setBodyState();
  }

  // ---------- table actions ----------

  shake() {
    if (this.state !== 'table') return;
    this.firstInteraction();
    const btn = document.getElementById('btn-shake');
    btn.classList.add('is-busy');
    setTimeout(() => btn.classList.remove('is-busy'), 1000);
    const k = REDUCED ? 0.35 : 1;
    if (!REDUCED) this.world.shake = 1.2;
    for (const it of this.world.items) {
      if (!it.body || it.detached || it.static || it.gone || it.body.isFixed()) continue;
      const heavy = it.kind === 'stamp' ? 0.45 : it.kind === 'envelope' || it.kind === 'voucher' ? 0.8 : 1;
      it.body.setLinvel({ x: (Math.random() - 0.5) * 7 * k, y: (5 + Math.random() * 5) * k * heavy, z: (Math.random() - 0.5) * 7 * k }, true);
      it.body.setAngvel({ x: (Math.random() - 0.5) * 9 * k * heavy, y: (Math.random() - 0.5) * 6 * k, z: (Math.random() - 0.5) * 9 * k * heavy }, true);
    }
  }

  tidy() {
    if (this.state !== 'table') return;
    this.firstInteraction();
    this.state = 'tidy';
    const btn = document.getElementById('btn-tidy');
    btn.classList.add('is-busy');
    const world = this.world;
    const L = this.layout;
    const types = ['Huwelijk', 'Familie', 'Feest', 'Passie'];
    const counts = [0, 0, 0, 0];
    const R = rng(Math.floor(Math.random() * 1e6));
    const jobs = [];
    let n = 0;
    const send = (it, x, y, z, yaw) => {
      if (!it.body || it.detached || it.gone) return;
      const tr = it.body.translation(), r = it.body.rotation();
      const from = { pos: new THREE.Vector3(tr.x, tr.y, tr.z), quat: new THREE.Quaternion(r.x, r.y, r.z, r.w) };
      const to = { pos: new THREE.Vector3(x, y, z), quat: qYaw(yaw) };
      jobs.push(this.glide(it, from, to, { duration: 1.0, delay: n++ * 0.022, ease: 'power3.inOut', arc: 1.1 + R() * 0.5 }));
    };
    const homeOf = (it) => send(it, it.home.x, it.half.y + 0.003, it.home.z, it.home.yaw * 0.35);
    homeOf(this.hero);
    this.serviceItems.forEach(homeOf);
    homeOf(this.letter);
    homeOf(this.card);
    const tp = world.at(L.tidyPencil.u, L.tidyPencil.v);
    send(this.pencil, tp.x, this.pencil.half.y + 0.01, tp.z, L.tidyPencil.yaw);
    if (!this.stamp.gone) send(this.stamp, this.stamp.home.x, this.stamp.restY + 0.003, this.stamp.home.z, this.stamp.home.yaw);
    for (const it of this.prints) {
      const ti = Math.max(0, types.indexOf(it.shoot.type));
      const pile = world.at(L.piles[ti].u, L.piles[ti].v);
      const k = counts[ti]++;
      send(it, pile.x + (R() - 0.5) * 0.08, 0.011 + k * 0.022, pile.z + (R() - 0.5) * 0.06, (R() - 0.5) * 0.1 + (k % 2 ? 0.03 : -0.03));
    }
    Promise.all(jobs).then(() => {
      btn.classList.remove('is-busy');
      this.state = 'table';
    });
  }

  restamp() {
    const st = this.stamp;
    if (this.state !== 'table' || st.gone) return;
    this.state = 'stamping';
    const world = this.world;
    world.setKinematic(st);
    const tr = st.body.translation(), r = st.body.rotation();
    const q0 = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q0);
    const pose = { x: tr.x, y: tr.y, z: tr.z, yaw: Math.atan2(-ax.z, ax.x), blend: 0 };
    // a free-ish spot
    const R = Math.random;
    const spot = world.at((R() - 0.5) * 1.3, (R() - 0.5) * 0.9);
    const yaw = (R() - 0.5) * 0.8;
    const apply = () => {
      const q = qYaw(pose.yaw);
      if (pose.blend < 1) q.slerpQuaternions(q0, q, pose.blend);
      st.body.setNextKinematicTranslation({ x: pose.x, y: pose.y, z: pose.z });
      st.body.setNextKinematicRotation(q);
    };
    const tl = gsap.timeline({ onUpdate: apply });
    tl.to(pose, { y: 3, blend: 1, duration: 0.45, ease: 'power2.out' })
      .to(pose, { x: spot.x, z: spot.z, yaw, duration: 0.55, ease: 'power2.inOut' }, '-=0.1')
      .to(pose, { y: st.restY + 0.001, duration: 0.32, ease: 'power3.in' })
      .add(() => {
        world.shake = 0.45;
        // nudge whatever is nearby
        for (const it of world.items) {
          if (!it.body || it === st || it.detached || it.body.isFixed() || it.gone) continue;
          const p = it.body.translation();
          const dd = Math.hypot(p.x - spot.x, p.z - spot.z);
          if (dd < 3.2) it.body.setLinvel({ x: (p.x - spot.x) * 0.6, y: 2.4 * (1 - dd / 3.2), z: (p.z - spot.z) * 0.6 }, true);
        }
        const S = this.layout.decal;
        const m = createDecal(world, st.inkCanvas, { w: S.w, h: S.h, x: spot.x, z: spot.z, yaw });
        m.material.opacity = 0.85;
        this.decals.push(m);
        if (this.decals.length > 3) {
          const old = this.decals.shift();
          gsap.to(old.material, { opacity: 0, duration: 0.8, onComplete: () => { world.scene.remove(old); old.geometry.dispose(); old.material.map.dispose(); old.material.dispose(); } });
        }
      })
      .to(pose, { y: 2.2, duration: 0.5, ease: 'power3.out' }, '+=0.1')
      .to(pose, { x: st.home.x, z: st.home.z, yaw: st.home.yaw, duration: 0.6, ease: 'power2.inOut' }, '-=0.1')
      .to(pose, { y: st.restY + 0.2, duration: 0.35, ease: 'power2.in' })
      .add(() => { world.setDynamic(st); st.body.setLinvel({ x: 0, y: -1, z: 0 }, true); this.state = 'table'; });
  }

  // ---------- loop ----------

  respawn(it) {
    const p = this.world.at((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.6);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.6, Math.random() * 6, (Math.random() - 0.5) * 0.6));
    it.body.setTranslation({ x: p.x, y: 6 + Math.random() * 2, z: p.z }, true);
    it.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    it.body.setLinvel({ x: 0, y: -3, z: 0 }, true);
    it.body.setAngvel({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 2 }, true);
    if (it.kind === 'print') {
      it.body.setLinearDamping(2.5);
      setTimeout(() => it.body.setLinearDamping(0.55), 1200);
    }
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const time = now / 1000;
    const world = this.world;
    this.interaction?.update(dt);
    world.step(dt);
    for (const it of world.items) {
      if (!it.body || it.detached || it.gone || !it.body.isEnabled()) continue;
      const t = it.body.translation();
      if (t.y < -2.5 || Math.abs(t.x) > 60 || Math.abs(t.z) > 60) this.respawn(it);
    }
    world.sync(dt);
    this.updatePresented(dt, time);
    world.updateCamera(dt, time);
    world.render();
  }

  onResize() {
    clearTimeout(this.resizeT);
    this.resizeT = setTimeout(() => {
      this.world.resize();
    }, 120);
  }
}

const app = new App();
app.boot().catch((err) => {
  console.error(err);
  document.getElementById('loader').classList.add('is-done');
  document.body.classList.remove('is-loading');
  document.getElementById('webgl-fallback').hidden = false;
});
window.__fototafel = app;
