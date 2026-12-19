// The 3D photo album: scene, book construction, page bending, physics and interaction.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { PW, PH, CARD, POCKET, pocketCanvas, cardCanvas, drawLogo, logoAspect } from './pages.js';
import { getImage, peekImage } from './assets.js';

/* ------------------------------------------------------------------ */
/* dimensions (1 unit = page width)                                    */
/* ------------------------------------------------------------------ */
const W = 1;
const H = 1.3;
const EPS = 0.0052;          // thickness of one leaf (album pages are thick)
const TAU = 0.03;            // board thickness
const WC = W + 0.035;        // cover width (fore-edge overhang)
const HC = H + 0.05;         // cover height
const SEG_X = 40;
const SEG_Y = 10;
const PI = Math.PI;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

/* ------------------------------------------------------------------ */
/* procedural textures                                                 */
/* ------------------------------------------------------------------ */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function linenCanvas(size = 512, base = '#cbbca6') {
  const c = canvas(size, size), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  // woven threads
  for (let i = 0; i < size; i += 2) {
    g.fillStyle = `rgba(255,248,236,${0.05 + Math.random() * 0.07})`;
    g.fillRect(0, i, size, 1);
    g.fillStyle = `rgba(70,52,36,${0.04 + Math.random() * 0.06})`;
    g.fillRect(i, 0, 1, size);
  }
  // slubs
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * size, y = Math.random() * size, l = 4 + Math.random() * 18;
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,240,.12)' : 'rgba(60,44,30,.10)';
    if (Math.random() > 0.5) g.fillRect(x, y, l, 1); else g.fillRect(x, y, 1, l);
  }
  return c;
}

function linenBump(size = 512) {
  const c = canvas(size, size), g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 2) {
    g.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.1})`; g.fillRect(0, i, size, 1);
    g.fillStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`; g.fillRect(i, 0, 1, size);
  }
  return c;
}

function pageEdgeCanvas() {
  const c = canvas(4, 16), g = c.getContext('2d');
  g.fillStyle = '#f3ede2'; g.fillRect(0, 0, 4, 16);
  g.fillStyle = '#d9cfbf'; g.fillRect(0, 14, 4, 2);
  g.fillStyle = '#fbf8f2'; g.fillRect(0, 0, 4, 2);
  return c;
}

function blobCanvas() {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.filter = 'blur(18px)';
  g.fillStyle = '#000';
  g.fillRect(40, 40, 176, 176);
  return c;
}

/** Cover artwork: linen with a debossed, copper-foil Fotolots logo. Returns colour, roughness/metal and bump maps. */
function coverMaps() {
  const w = 1024, h = Math.round(1024 * HC / WC);
  const lw = 560, lh = lw * logoAspect;
  const lx = (w - lw) / 2 + 10, ly = h * 0.40 - lh / 2;
  const linen = linenCanvas(512, '#a09381');

  const col = canvas(w, h), g = col.getContext('2d');
  g.fillStyle = g.createPattern(linen, 'repeat'); g.fillRect(0, 0, w, h);
  // soft vignette from handling
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.75);
  vg.addColorStop(0, 'rgba(255,250,240,0.06)'); vg.addColorStop(1, 'rgba(60,40,24,0.12)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  // hinge groove near the spine
  g.fillStyle = 'rgba(60,44,30,.16)'; g.fillRect(34, 0, 3, h);
  g.fillStyle = 'rgba(255,250,240,.14)'; g.fillRect(38, 0, 2, h);
  // deboss: dark inner edge top-left, light bottom-right
  drawLogo(g, lx - 2, ly - 2, lw, 'rgba(50,34,20,.55)');
  drawLogo(g, lx + 2, ly + 2, lw, 'rgba(255,246,232,.32)');
  // copper foil
  const foil = canvas(w, h), fg = foil.getContext('2d');
  drawLogo(fg, lx, ly, lw, '#000');
  fg.globalCompositeOperation = 'source-in';
  const grad = fg.createLinearGradient(lx, ly, lx + lw, ly + lh);
  grad.addColorStop(0, '#c99a74'); grad.addColorStop(0.45, '#f0caa4'); grad.addColorStop(0.6, '#b98260'); grad.addColorStop(1, '#d9ab84');
  fg.fillStyle = grad; fg.fillRect(0, 0, w, h);
  // the foil is a separate metallic decal; a hint of it in the linen for the low-angle look
  g.globalAlpha = 0.35; g.drawImage(foil, 0, 0); g.globalAlpha = 1;
  // blind-debossed frame
  g.strokeStyle = 'rgba(60,44,30,.22)'; g.lineWidth = 3;
  g.strokeRect(96, 96, w - 160, h - 192);
  g.strokeStyle = 'rgba(255,248,236,.18)'; g.lineWidth = 2;
  g.strokeRect(99, 99, w - 160, h - 192);
  g.fillStyle = 'rgba(60,44,30,.35)';
  g.font = '500 19px "Jost", sans-serif';
  if ('letterSpacing' in g) g.letterSpacing = '12px';
  g.textAlign = 'center';
  g.fillText('BRUGGE', w / 2 + 24, h - 150);

  // roughness (G) / metalness (B)
  const rm = canvas(w, h), rg = rm.getContext('2d');
  rg.fillStyle = 'rgb(0,235,0)'; rg.fillRect(0, 0, w, h);
  drawLogo(rg, lx, ly, lw, 'rgb(0,80,255)');

  // bump: linen weave + logo pressed in
  const bm = canvas(w, h), bg = bm.getContext('2d');
  bg.fillStyle = bg.createPattern(linenBump(512), 'repeat'); bg.fillRect(0, 0, w, h);
  bg.filter = 'blur(2px)';
  drawLogo(bg, lx, ly, lw, 'rgba(0,0,0,.85)');
  bg.strokeStyle = 'rgba(0,0,0,.6)'; bg.lineWidth = 4;
  bg.strokeRect(96, 96, w - 160, h - 192);
  bg.filter = 'none';
  return { col, rm, bm, foil };
}

/* ------------------------------------------------------------------ */
/* Leaf: one sheet = two pages, bent on the CPU                        */
/* ------------------------------------------------------------------ */
class Leaf {
  constructor(i, n) {
    this.i = i;
    this.n = n;
    this.geo = new THREE.PlaneGeometry(W, H, SEG_X, SEG_Y);
    this.geo.rotateX(-PI / 2);
    this.geo.translate(W / 2, 0, 0);
    this.frontMat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, side: THREE.FrontSide });
    this.frontMat.shadowSide = THREE.DoubleSide;
    this.backMat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, side: THREE.BackSide });
    this.front = new THREE.Mesh(this.geo, this.frontMat);
    this.back = new THREE.Mesh(this.geo, this.backMat);
    this.front.castShadow = true;
    this.front.receiveShadow = true;
    this.back.receiveShadow = true;
    this.front.userData = { kind: 'leafFront', leaf: this };
    this.back.userData = { kind: 'leafBack', leaf: this };
    this.group = new THREE.Group();
    this.group.add(this.front, this.back);
    // state
    this.theta = 0;    // angle of the free edge (0 = lying right, PI = lying left)
    this.omega = 0;
    this.cs = 0;       // curl: how far the edge leads (+) or lags (-) the root
    this.ds = 0;       // twist: extra curl towards the grabbed corner
    this.n0 = -1;      // grabbed row (-1 bottom … +1 top)
    this.mode = 'rest';
    this.target = 0;
    this.lead = 0;
    this.fast = false;
    this.peek = 0; this.peekTarget = 0; this.peekCorner = -1; this.peekDir = 1;
    this.dirty = true;
    this.visible = true;
  }
  get restRightY() { return TAU + (this.n - this.i) * EPS; }
  get restLeftY() { return TAU + (this.i + 1) * EPS; }
  isRestRight() { return this.mode === 'rest' && this.theta <= 1e-4; }
  isRestLeft() { return this.mode === 'rest' && this.theta >= PI - 1e-4; }

  deform() {
    let th = this.theta, cs = this.cs, ds = this.ds, n0 = this.n0;
    if (this.mode === 'rest' && this.peek > 0.001) {
      const p = this.peek, d = this.peekDir;
      th = d > 0 ? 0.72 * p : PI - 0.72 * p;
      cs = d * 1.0 * p; ds = d * 0.95 * p; n0 = this.peekCorner;
    }
    const pos = this.geo.attributes.position.array;
    const t = th / PI;
    const pivotY = lerp(this.restRightY, this.restLeftY, smooth(0.08, 0.92, t));
    const base = th - (cs + ds * n0 * n0);
    const du = W / SEG_X;
    for (let j = 0; j <= SEG_Y; j++) {
      const v = -H / 2 + (j / SEG_Y) * H;
      const n = -v / (H / 2);
      const c = cs + ds * n * n0;
      let x = 0, y = 0;
      for (let i = 0; i <= SEG_X; i++) {
        const k = (j * (SEG_X + 1) + i) * 3;
        pos[k] = x; pos[k + 1] = pivotY + y; pos[k + 2] = v;
        const phi = clamp(base + c * ((i + 0.5) / SEG_X), 0, PI);
        x += du * Math.cos(phi);
        y += du * Math.sin(phi);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
    this.dirty = false;
  }

  update(dt) {
    if (this.mode === 'rest') {
      const prev = this.peek;
      this.peek = damp(this.peek, this.peekTarget, 9, dt);
      if (Math.abs(this.peek - prev) > 1e-5) this.dirty = true;
      return;
    }
    if (this.mode !== 'fly') return;
    // spring towards the target angle; the free edge lags behind because of air drag
    const K = this.fast ? 150 : 52, D = 2 * Math.sqrt(K) * 0.9;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      const acc = K * (this.target - this.theta) - D * this.omega;
      this.omega += acc * h;
      this.theta += this.omega * h;
      if (this.theta < 0) { this.theta = 0; this.omega = Math.max(0, this.omega) * 0; }
      if (this.theta > PI) { this.theta = PI; this.omega = Math.min(0, this.omega) * 0; }
    }
    const prog = this.target > 0 ? this.theta / PI : 1 - this.theta / PI;
    const leadNow = this.lead * Math.max(0, 1 - prog * 1.7);
    const csT = clamp(leadNow - 0.085 * this.omega, -0.75, 0.75);
    this.cs = damp(this.cs, csT, 9, dt);
    this.ds = damp(this.ds, 0, 3.2, dt);
    this.dirty = true;
    if (Math.abs(this.target - this.theta) < 0.002 && Math.abs(this.omega) < 0.06 && Math.abs(this.cs) < 0.02) {
      this.theta = this.target; this.omega = 0; this.cs = 0; this.ds = 0;
      this.mode = 'rest';
    }
  }

  /** start a programmatic turn towards `target` (0 or PI) */
  launch(target, fast) {
    const dir = target > this.theta ? 1 : -1;
    this.target = target;
    this.fast = fast;
    this.mode = 'fly';
    this.omega = dir * (fast ? 7.5 : 3.2);
    this.lead = dir * (fast ? 0.35 : 0.7);
    this.cs = dir * 0.15;
    this.ds = dir * (fast ? 0.12 : 0.3);
    this.n0 = -0.85;
    this.peek = 0; this.peekTarget = 0;
    this.dirty = true;
  }

  dispose() {
    this.geo.dispose(); this.frontMat.dispose(); this.backMat.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* textures for the pages, rendered lazily at two resolutions          */
/* ------------------------------------------------------------------ */
class PageTextures {
  constructor(book, hiWidth) {
    this.book = book;
    this.hiW = hiWidth;
    this.loW = 200;
    this.entries = new Map();
    this.queue = [];
    this.busy = false;
    this.aniso = Math.min(8, book.renderer.capabilities.getMaxAnisotropy());
  }
  entry(side) {
    let e = this.entries.get(side.key);
    if (!e) {
      e = { side, mat: null, kind: null, lo: null, hi: null, hiLive: null, hotspots: [], hotspotsLive: null, loading: false };
      this.entries.set(side.key, e);
    }
    return e;
  }
  attach(side, mat, kind) {
    const e = this.entry(side);
    e.mat = mat; e.kind = kind;
    this.apply(e);
  }
  makeTex(cv, kind) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.aniso;
    if (kind === 'leafBack') { t.repeat.set(-1, 1); t.offset.set(1, 0); }
    if (kind === 'insideFront') { t.center.set(0.5, 0.5); t.rotation = PI; }
    return t;
  }
  render(side, width, env) {
    const cv = canvas(width, Math.round(width * PH / PW));
    const g = cv.getContext('2d');
    g.scale(width / PW, width / PW);
    const hotspots = side.draw(g, env) || [];
    return { cv, hotspots };
  }
  lo(e) {
    if (!e.lo) {
      const { cv, hotspots } = this.render(e.side, this.loW, { low: true, img: (p, m) => peekImage(p, m), cardLive: false });
      e.lo = this.makeTex(cv, e.kind);
      if (!e.hotspots.length) e.hotspots = hotspots;
    }
    return e.lo;
  }
  apply(e) {
    if (!e.mat) return;
    let tex;
    if (e.hi) tex = e.side.cadeau && this.book.cardLive && e.hiLive ? e.hiLive : e.hi;
    else tex = this.lo(e);
    if (e.mat.map !== tex) {
      const first = !e.mat.map;
      e.mat.map = tex;
      if (first) e.mat.needsUpdate = true;
    }
  }
  hotspots(side) {
    const e = this.entry(side);
    if (e.side.cadeau && this.book.cardLive && e.hotspotsLive) return e.hotspotsLive;
    return e.hotspots;
  }
  /** keep high-res textures for the given sides (in priority order), drop the rest */
  want(sides) {
    const keep = new Set(sides.map((s) => s.key));
    for (const e of this.entries.values()) {
      if (e.hi && !keep.has(e.side.key) && !this.isOnScreen(e)) {
        if (e.mat) e.mat.map = this.lo(e);
        e.hi.dispose(); e.hi = null;
        if (e.hiLive) { e.hiLive.dispose(); e.hiLive = null; }
      }
    }
    this.queue = sides.filter((s) => !this.entry(s).hi);
    this.pump();
  }
  isOnScreen(e) {
    for (const leaf of this.book.leaves) {
      if (!leaf.group.visible) continue;
      if (leaf.frontMat === e.mat || leaf.backMat === e.mat) return true;
    }
    return false;
  }
  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const side = this.queue.shift();
        const e = this.entry(side);
        if (e.hi) continue;
        await Promise.all((side.images || []).map((im) => getImage(im.path, im.max)));
        await new Promise((r) => requestAnimationFrame(r));
        const env = { low: false, img: (p, m) => peekImage(p, m), cardLive: false };
        const r = this.render(side, this.hiW, env);
        e.hi = this.makeTex(r.cv, e.kind);
        e.hotspots = r.hotspots;
        if (side.cadeau) {
          const r2 = this.render(side, this.hiW, { ...env, cardLive: true });
          e.hiLive = this.makeTex(r2.cv, e.kind);
          e.hotspotsLive = r2.hotspots;
          this.book.renderer.initTexture(e.hiLive);
        }
        this.book.renderer.initTexture(e.hi);
        this.apply(e);
        await new Promise((r) => requestAnimationFrame(r));
      }
    } finally {
      this.busy = false;
    }
  }
  refreshCadeau() {
    for (const e of this.entries.values()) if (e.side.cadeau) this.apply(e);
  }
}

/* ------------------------------------------------------------------ */
/* the book                                                            */
/* ------------------------------------------------------------------ */
export class Book {
  constructor(canvasEl, album, opts = {}) {
    this.canvas = canvasEl;
    this.album = album;
    this.opts = opts;
    this.reduced = !!opts.reducedMotion;
    this.N = album.leaves;
    this.targetSpread = -1;
    this.focus = 'right';
    this.cardLive = false;
    this.cardState = 'pocket'; // pocket | moving | presented
    this.locked = false;
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerSmooth = new THREE.Vector2(0, 0);
    this.hasHover = matchMedia('(hover: hover)').matches;
    this.lastStart = 0;
    this.listeners = {};
    this.intro = { t: this.reduced ? 1 : 0 };
    this.camState = null;

    this.initRenderer();
    this.initScene();
    this.buildBook();
    this.bindEvents();
    this.resize();
    this.clock = performance.now();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...a) { (this.listeners[name] || []).forEach((f) => f(...a)); }

  /* ---------------- setup ---------------- */
  initRenderer() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x000000, 0);
    r.autoClear = false;
    this.renderer = r;
    const small = Math.min(screen.width, screen.height) < 700;
    this.textures = new PageTextures(this, small ? 1024 : 1280);
  }

  initScene() {
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose?.();
    pmrem.dispose();
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.32;

    const hemi = new THREE.HemisphereLight(0xfff8ef, 0xa8957e, 1.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff5ea, 2.35);
    key.position.set(-1.7, 4.6, 2.1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -1.9; sc.right = 1.9; sc.top = 1.6; sc.bottom = -1.6; sc.near = 1; sc.far = 10;
    key.shadow.radius = 4;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.012;
    scene.add(key, key.target);
    this.key = key;

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-PI / 2), new THREE.ShadowMaterial({ color: 0x3a2818, opacity: 0.2 }));
    ground.receiveShadow = true;
    ground.position.y = -0.001;
    scene.add(ground);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
    this.scene = scene;

    // overlay scene for things lifted out of the book (photos, gift card)
    const overlay = new THREE.Scene();
    overlay.environment = this.envMap;
    overlay.environmentIntensity = 0.35;
    overlay.add(new THREE.HemisphereLight(0xfffaf2, 0xb8a58e, 1.7));
    const ok = new THREE.DirectionalLight(0xfff4e8, 2.1);
    ok.position.set(-1.2, 4, 3);
    overlay.add(ok);
    overlay.add(this.camera);
    this.dim = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshBasicMaterial({ color: 0x1c1612, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.dim.position.z = -1;
    this.dim.renderOrder = -10;
    this.camera.add(this.dim);
    this.overlay = overlay;
    this.raycaster = new THREE.Raycaster();
  }

  buildBook() {
    const N = this.N;
    this.root = new THREE.Group();     // intro + horizontal shift
    this.tilt = new THREE.Group();     // hover tilt (pivot)
    this.inner = new THREE.Group();
    this.root.add(this.tilt); this.tilt.add(this.inner);
    this.scene.add(this.root);

    // linen + paper materials
    const linenTex = new THREE.CanvasTexture(linenCanvas(512, '#9a8c78'));
    linenTex.colorSpace = THREE.SRGBColorSpace;
    linenTex.wrapS = linenTex.wrapT = THREE.RepeatWrapping;
    linenTex.repeat.set(2, 2);
    const linenBumpTex = new THREE.CanvasTexture(linenBump(256));
    linenBumpTex.wrapS = linenBumpTex.wrapT = THREE.RepeatWrapping;
    linenBumpTex.repeat.set(4, 4);
    const linen = new THREE.MeshStandardMaterial({ map: linenTex, bumpMap: linenBumpTex, bumpScale: 0.6, roughness: 0.92 });
    this.linen = linen;

    // back board + spine
    const boardGeo = new THREE.BoxGeometry(WC, TAU, HC);
    boardGeo.translate(WC / 2, TAU / 2, 0);
    this.backBoard = new THREE.Mesh(boardGeo, linen);
    this.backBoard.castShadow = true; this.backBoard.receiveShadow = true;
    this.inner.add(this.backBoard);

    const spineGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, false, PI, PI);
    spineGeo.rotateX(PI / 2);
    this.spine = new THREE.Mesh(spineGeo, linen);
    this.spine.castShadow = true;
    this.inner.add(this.spine);

    // front cover on a hinge
    this.coverPivot = new THREE.Group();
    this.inner.add(this.coverPivot);
    this.frontBoard = new THREE.Mesh(boardGeo, linen);
    this.frontBoard.castShadow = true; this.frontBoard.receiveShadow = true;
    this.frontBoard.userData = { kind: 'cover' };
    this.coverPivot.add(this.frontBoard);
    const maps = coverMaps();
    const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    const bumpTex = tex(maps.bm, false);
    this.coverMat = new THREE.MeshStandardMaterial({ map: tex(maps.col, true), roughness: 0.93, metalness: 0, bumpMap: bumpTex, bumpScale: 1.4 });
    this.foilMat = new THREE.MeshStandardMaterial({ map: tex(maps.foil, true), transparent: true, roughness: 0.28, metalness: 1, bumpMap: bumpTex, bumpScale: 0.8, envMap: this.envMap, envMapIntensity: 2.2, depthWrite: false });
    const faceGeo = new THREE.PlaneGeometry(WC, HC).rotateX(-PI / 2).translate(WC / 2, TAU + 0.0006, 0);
    this.coverFace = new THREE.Mesh(faceGeo, this.coverMat);
    this.coverFace.receiveShadow = true;
    this.coverFace.userData = { kind: 'cover' };
    this.coverPivot.add(this.coverFace);
    const foilGeo = new THREE.PlaneGeometry(WC, HC).rotateX(-PI / 2).translate(WC / 2, TAU + 0.0011, 0);
    this.foil = new THREE.Mesh(foilGeo, this.foilMat);
    this.coverPivot.add(this.foil);

    const pasteW = WC - 0.016, pasteH = HC - 0.03;
    const insideFrontGeo = new THREE.PlaneGeometry(pasteW, pasteH).rotateX(PI / 2).translate(WC / 2 + 0.004, -0.0006, 0);
    this.insideFrontMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.insideFront = new THREE.Mesh(insideFrontGeo, this.insideFrontMat);
    this.insideFront.receiveShadow = true;
    this.insideFront.userData = { kind: 'insideFront', side: this.album.insideFront };
    this.coverPivot.add(this.insideFront);
    this.textures.attach(this.album.insideFront, this.insideFrontMat, 'insideFront');

    const insideBackGeo = new THREE.PlaneGeometry(pasteW, pasteH).rotateX(-PI / 2).translate(WC / 2 + 0.004, TAU + 0.0006, 0);
    this.insideBackMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.insideBack = new THREE.Mesh(insideBackGeo, this.insideBackMat);
    this.insideBack.receiveShadow = true;
    this.insideBack.userData = { kind: 'insideBack', side: this.album.insideBack };
    this.inner.add(this.insideBack);
    this.textures.attach(this.album.insideBack, this.insideBackMat, 'insideBack');

    // page blocks (the stacks of leaves that aren't individually visible)
    const edge = new THREE.CanvasTexture(pageEdgeCanvas());
    edge.colorSpace = THREE.SRGBColorSpace;
    edge.wrapS = edge.wrapT = THREE.RepeatWrapping;
    const mkBlock = (sign) => {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(sign * 0.5, 0.5, 0);
      const t = edge.clone(); t.needsUpdate = true;
      const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, color: 0xf6f0e6 });
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.position.set(sign * 0.002, TAU, 0);
      this.inner.add(mesh);
      return mesh;
    };
    this.blockR = mkBlock(1);
    this.blockL = mkBlock(-1);

    // leaves
    this.leaves = [];
    for (let i = 0; i < N; i++) {
      const leaf = new Leaf(i, N);
      this.textures.attach(this.album.sides[2 * i], leaf.frontMat, 'leafFront');
      this.textures.attach(this.album.sides[2 * i + 1], leaf.backMat, 'leafBack');
      leaf.front.userData.side = this.album.sides[2 * i];
      leaf.back.userData.side = this.album.sides[2 * i + 1];
      this.inner.add(leaf.group);
      this.leaves.push(leaf);
    }

    // soft contact shadow
    const blobTex = new THREE.CanvasTexture(blobCanvas());
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x2e1f12, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    this.blob.position.y = 0.0004;
    this.blob.renderOrder = -1;
    this.root.add(this.blob);

    // cover state
    this.cover = { theta: 0 };

    this.buildCard();
    this.buildSlot();
    this.buildRibbon();
  }

  buildRibbon() {
    // satin bookmark ribbon hanging out of the bottom of the book, near the gutter
    const segs = 56;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const uv = new Float32Array((segs + 1) * 2 * 2);
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      uv.set([0, i / segs, 1, i / segs], i * 4);
      if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // V-cut tail via alpha
    const c = canvas(32, 256), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 256);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(16, 14); g.lineTo(32, 0); g.closePath(); g.fill();
    const alpha = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7f3a2a, roughness: 0.36, metalness: 0.05, alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide, envMap: this.envMap, envMapIntensity: 0.8 });
    this.ribbon = new THREE.Mesh(geo, mat);
    this.ribbon.castShadow = true;
    this.ribbon.userData = { kind: 'ribbon' };
    this.inner.add(this.ribbon);
    this.ribbonY = -1;
  }

  updateRibbon(yTop) {
    if (Math.abs(yTop - this.ribbonY) < 1e-5) return;
    this.ribbonY = yTop;
    const x = 0.034, w = 0.025, segs = 56;
    const zEdge = H / 2, zBoard = HC / 2;
    const pts = [
      new THREE.Vector3(x - 0.012, yTop, -H / 2 + 0.03),
      new THREE.Vector3(x - 0.004, yTop, -0.1),
      new THREE.Vector3(x, yTop, zEdge - 0.03),
      new THREE.Vector3(x + 0.002, yTop - 0.008, zEdge + 0.004),
      new THREE.Vector3(x + 0.004, Math.max(TAU + 0.004, yTop * 0.55), zBoard + 0.004),
      new THREE.Vector3(x + 0.006, 0.006, zBoard + 0.03),
      new THREE.Vector3(x + 0.012, 0.0012, zBoard + 0.09),
      new THREE.Vector3(x + 0.03, 0.0012, zBoard + 0.2),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const pos = this.ribbon.geometry.attributes.position.array;
    const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t);
      side.crossVectors(t, up).normalize();
      if (side.lengthSq() < 0.5) side.set(1, 0, 0);
      const twist = Math.sin(u * PI) * 0.15;
      side.applyAxisAngle(t, twist);
      pos.set([p.x - side.x * w / 2, p.y - side.y * w / 2, p.z - side.z * w / 2, p.x + side.x * w / 2, p.y + side.y * w / 2, p.z + side.z * w / 2], i * 6);
    }
    const g = this.ribbon.geometry;
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }

  buildCard() {
    const cw = CARD.w / PW * W, ch = CARD.h / PH * H;
    const mkTex = (c, rot) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rot) { t.center.set(0.5, 0.5); t.rotation = PI; } return t; };
    const rig = new THREE.Group();
    const front = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch).rotateX(-PI / 2).translate(0, 0.0009, 0), new THREE.MeshStandardMaterial({ map: mkTex(cardCanvas('front')), roughness: 0.6 }));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch).rotateX(PI / 2).translate(0, -0.0009, 0), new THREE.MeshStandardMaterial({ map: mkTex(cardCanvas('back'), true), roughness: 0.6 }));
    const edge = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.0016, ch), new THREE.MeshStandardMaterial({ color: 0xe9dccb, roughness: 0.8 }));
    [front, back, edge].forEach((m) => { m.castShadow = true; m.userData = { kind: 'card' }; rig.add(m); });
    this.card = rig;
    this.cardMeshes = [front, back, edge];
    this.cardSize = { w: cw, h: ch };

    const pw = (POCKET.w + 40) / PW * W, ph = (POCKET.h + 40) / PH * H;
    const pt = mkTex(pocketCanvas());
    this.pocket = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: pt, transparent: true, roughness: 0.9, depthWrite: false }));
    this.pocket.userData = { kind: 'pocket' };
    this.cardGroup = new THREE.Group();
    this.cardGroup.add(this.card, this.pocket);
    this.cardGroup.visible = false;
    this.inner.add(this.cardGroup);
    this.cardPeek = 0;
    const cadeauIdx = this.album.cadeauSide;
    this.cadeauLeaf = cadeauIdx >= 0 ? this.leaves[cadeauIdx / 2] : null;
  }

  cardRestLocal() {
    const leaf = this.cadeauLeaf;
    const y = leaf ? leaf.restRightY : TAU;
    return {
      card: new THREE.Vector3((CARD.x + CARD.w / 2) / PW * W, y + 0.0016, -H / 2 + (CARD.y + CARD.h / 2) / PH * H),
      pocket: new THREE.Vector3((POCKET.x + POCKET.w / 2) / PW * W, y + 0.0036, -H / 2 + (POCKET.y + POCKET.h / 2) / PH * H),
    };
  }

  buildSlot() {
    const c = canvas(64, 64), g = c.getContext('2d');
    g.fillStyle = '#f3eee5'; g.fillRect(0, 0, 64, 64);
    const grd = g.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, 'rgba(80,60,40,.16)'); grd.addColorStop(0.15, 'rgba(80,60,40,0)'); grd.addColorStop(1, 'rgba(80,60,40,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(80,60,40,.12)'; g.strokeRect(1, 1, 62, 62);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.slot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    this.slot.visible = false;
    this.slot.receiveShadow = true;
    this.inner.add(this.slot);
  }

  /* ---------------- sizing & camera ---------------- */
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.portrait = w / h < 0.85;
    this.vw = w; this.vh = h;
  }

  coverP() { return smooth(0, 1, this.cover.theta / PI); }

  desiredCamera() {
    const p = this.coverP();
    const cam = this.camera;
    const vfov = cam.fov * PI / 180;
    const aspect = cam.aspect;
    const tanV = Math.tan(vfov / 2), tanH = tanV * aspect;
    const fit = (w, h, el, uiFrac) => {
      const dw = (w / 2) / tanH;
      const dh = (h * Math.sin(el) / 2) / (tanV * (1 - uiFrac));
      return Math.max(dw, dh);
    };
    let tx, tz, d, el;
    if (this.portrait) {
      const elC = 0.98, elO = 1.36;
      const dC = fit(WC * 1.22, HC * 2.05, elC, 0.05);
      const turning = this.leaves.find((l) => l.mode !== 'rest' && l.group.visible);
      let fx = this.focus === 'right' ? W / 2 : -W / 2;
      if (turning) fx = lerp(W / 2, -W / 2, turning.theta / PI);
      if (this.panOffset) fx += this.panOffset;
      const dO = fit(W + 0.08, HC + 0.16, elO, 0.16);
      tx = lerp(0, fx, p);
      tz = lerp(0.33, 0.03, p);
      d = lerp(dC, dO, p);
      el = lerp(elC, elO, p);
    } else {
      const elC = 0.92, elO = 1.14;
      const dC = fit(WC * 2.35, HC * 1.55, elC, 0.1);
      const dO = fit(2 * WC + 0.4, HC + 0.3, elO, 0.24);
      d = lerp(dC, dO, p);
      // closed: push the book to the right of the hero text
      const visW = 2 * dC * tanH;
      tx = lerp(-visW * 0.13, 0, p);
      tz = lerp(0.02, 0.035, p);
      el = lerp(elC, elO, p);
    }
    // intro: start further away and lower
    const it = this.intro.t;
    d *= lerp(1.6, 1, it);
    el = lerp(el - 0.35, el, it);
    return { tx, tz, d, el };
  }

  updateCamera(dt, snap = false) {
    const want = this.desiredCamera();
    if (!this.camState || snap) this.camState = { ...want };
    const s = this.camState;
    const k = this.portrait ? 5 : 3.2;
    for (const key of ['tx', 'tz', 'd', 'el']) s[key] = damp(s[key], want[key], k, dt);
    // gentle parallax towards the pointer
    const par = this.reduced || !this.hasHover ? 0 : 1;
    const yaw = -this.pointerSmooth.x * 0.05 * par;
    const pitch = this.pointerSmooth.y * 0.03 * par;
    const el = s.el + pitch;
    const pos = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(s.d);
    pos.x += s.tx; pos.z += s.tz;
    this.camera.position.copy(pos);
    this.camera.lookAt(s.tx, 0.02, s.tz);
    this.camera.updateMatrixWorld();
  }

  /* ---------------- per-frame ---------------- */
  tick() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.clock) / 1000);
    this.clock = now;
    this.pointerSmooth.x = damp(this.pointerSmooth.x, this.pointer.x, 4, dt);
    this.pointerSmooth.y = damp(this.pointerSmooth.y, this.pointer.y, 4, dt);

    for (const leaf of this.leaves) leaf.update(dt);
    this.pump(now);
    // once everything has settled, drop high-res pages that are no longer near the open spread
    const busy = this.leaves.some((l) => l.mode !== 'rest');
    if (this.wasBusy && !busy) this.scheduleTextures();
    this.wasBusy = busy;
    this.layout(dt);
    for (const leaf of this.leaves) if (leaf.dirty && leaf.group.visible) leaf.deform();
    this.updateCamera(dt);

    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.overlayActive) {
      r.clearDepth();
      r.render(this.overlay, this.camera);
    }
  }

  layout(dt) {
    const N = this.N, p = this.coverP(), th = this.cover.theta;
    // book shift: closed book centred on its cover, open book centred on the spine
    this.root.position.x = lerp(-WC / 2, 0, p);
    const it = this.intro.t;
    this.root.position.y = lerp(0.18, 0, it);
    this.root.rotation.y = lerp(-0.5, 0, it);

    // hover tilt when closed
    const closedAmt = 1 - p;
    const tiltOn = this.reduced || !this.hasHover ? 0 : closedAmt;
    const tx = this.pointerSmooth.y * 0.09 * tiltOn, tz = -this.pointerSmooth.x * 0.1 * tiltOn;
    const cx = lerp(WC / 2, 0, p);
    this.tilt.position.set(cx, 0.06 + (Math.abs(tx) + Math.abs(tz)) * 0.45, 0);
    this.inner.position.set(-cx, -0.06, 0);
    this.tilt.rotation.set(-tx, 0, tz);

    // front cover hinge
    const closedY = TAU + (N + 1) * EPS;
    const pivotY = lerp(closedY, TAU, smooth(0.35, 1, th / PI));
    this.coverPivot.position.set(0, pivotY, 0);
    this.coverLift = damp(this.coverLift || 0, this.coverHover && this.targetSpread < 0 && !this.coverDrag ? 0.075 : 0, 7, dt);
    this.coverPivot.rotation.z = th + this.coverLift * (1 - th / PI);
    const spineH = pivotY + TAU;
    this.spine.scale.set(0.036 * (1 - 0.85 * p) + 0.004, spineH / 2, HC);
    this.spine.position.set(0, spineH / 2, 0);

    // leaf visibility & stacks
    let r0 = -1, l0 = -1;
    for (let i = 0; i < N; i++) if (this.leaves[i].isRestRight()) { r0 = i; break; }
    for (let i = N - 1; i >= 0; i--) if (this.leaves[i].isRestLeft()) { l0 = i; break; }
    this.r0 = r0; this.l0 = l0;
    for (const leaf of this.leaves) {
      const vis = leaf.i === r0 || leaf.i === l0 || leaf.mode !== 'rest';
      if (vis !== leaf.group.visible) { leaf.group.visible = vis; if (vis) leaf.dirty = true; }
    }
    if (r0 >= 0) {
      const h = (N - r0) * EPS - EPS * 0.6;
      this.blockR.visible = h > 0.0005;
      this.blockR.scale.set(W - 0.004, Math.max(h, 0.0001), H - 0.004);
      this.blockR.material.map.repeat.set(1, Math.max(1, N - r0 - 1));
    } else this.blockR.visible = false;
    if (l0 >= 0) {
      const h = (l0 + 1) * EPS - EPS * 0.6;
      this.blockL.visible = h > 0.0005 && th > PI * 0.5;
      this.blockL.scale.set(W - 0.004, Math.max(h, 0.0001), H - 0.004);
      this.blockL.material.map.repeat.set(1, Math.max(1, l0));
    } else this.blockL.visible = false;

    const openish = this.targetSpread >= 0 || th > PI * 0.3;
    if (openish !== this.openish) { this.openish = openish; this.emit('openstate', openish); }

    this.updateRibbon(r0 >= 0 ? this.leaves[r0].restRightY + 0.0016 : TAU + 0.0016);
    // contact shadow footprint
    this.blob.scale.set(lerp(WC, 2 * WC, p) * 1.22, 1, HC * 1.18);
    this.blob.position.x = lerp(WC / 2, 0, p);

    // gift card in its pocket
    const cl = this.cadeauLeaf;
    const live = !!cl && th > PI * 0.98 && cl.isRestRight() && cl.peek < 0.01 && this.cardState !== 'gone';
    if (live !== this.cardLive) {
      this.cardLive = live;
      this.textures.refreshCadeau();
    }
    this.cardGroup.visible = live || this.cardState !== 'pocket';
    if (this.cardState === 'pocket' && live) {
      const rest = this.cardRestLocal();
      this.cardPeek = damp(this.cardPeek, this.hoverCard ? 1 : 0, 8, dt);
      this.card.position.copy(rest.card).add(new THREE.Vector3(0, this.cardPeek * 0.004, -this.cardPeek * 0.045));
      this.card.quaternion.identity();
      this.card.scale.setScalar(1);
      this.pocket.position.copy(rest.pocket);
    }
  }

  /* ---------------- navigation ---------------- */
  get spread() { return this.targetSpread; }

  setTarget(k, { silent = false } = {}) {
    k = clamp(k, -1, this.N);
    if (this.cardState !== 'pocket') return;
    const changed = k !== this.targetSpread;
    this.targetSpread = k;
    if (this.reduced) this.crossfadeTo(k);
    if (changed && !silent) this.emit('spread', k);
    this.scheduleTextures();
  }

  goTo(k) {
    this.focus = k <= 0 ? 'right' : 'left';
    this.setTarget(k);
  }

  next() {
    if (this.locked) return;
    if (this.portrait && this.targetSpread >= 0) {
      if (this.focus === 'left') { this.focus = 'right'; this.emit('spread', this.targetSpread); return; }
      if (this.targetSpread >= this.N) return;
      this.focus = 'left';
      this.setTarget(this.targetSpread + 1);
      return;
    }
    if (this.targetSpread === -1) this.focus = 'right';
    this.setTarget(this.targetSpread + 1);
  }

  prev() {
    if (this.locked) return;
    if (this.portrait && this.targetSpread > 0) {
      if (this.focus === 'right') { this.focus = 'left'; this.emit('spread', this.targetSpread); return; }
      this.focus = 'right';
      this.setTarget(this.targetSpread - 1);
      return;
    }
    if (this.portrait && this.targetSpread === 0) { this.setTarget(-1); return; }
    this.setTarget(this.targetSpread - 1);
  }

  open() { if (this.targetSpread < 0) { this.focus = 'right'; this.setTarget(0); } }

  /** advance leaves / cover towards targetSpread, one step at a time */
  pump(now) {
    if (this.reduced) return;
    const k = this.targetSpread;
    const N = this.N;
    const wantOpen = k >= 0;
    const leaves = this.leaves;
    for (const l of leaves) {
      if (l.mode === 'drag' && (!this.ptr || this.ptr.leaf !== l)) { l.mode = 'fly'; l.target = l.theta > PI / 2 ? PI : 0; l.omega = 0; l.lead = 0; }
    }
    // retarget leaves already in flight
    for (const l of leaves) {
      if (l.mode === 'fly') {
        const t = l.i < k ? PI : 0;
        if (t !== l.target) { l.target = t; l.lead = 0; }
      }
    }
    if (!this.coverTween && !this.coverDrag) {
      const coverTarget = wantOpen ? PI : 0;
      if (Math.abs(this.cover.theta - coverTarget) > 1e-4) {
        if (wantOpen) this.tweenCover(PI);
        else if (leaves.every((l) => l.isRestRight())) this.tweenCover(0);
      }
    }
    if (!wantOpen) {
      // flip everything back first
      this.flipStep(now, -1, 0);
      return;
    }
    if (this.cover.theta < PI * 0.6) return;
    let remaining = 0;
    for (const l of leaves) if ((l.i < k) !== (l.theta > PI / 2)) remaining++;
    const fast = remaining > 1;
    if (leaves.some((l) => l.isRestRight() && l.i < k)) this.flipStep(now, 1, k, fast);
    else if (leaves.some((l) => l.isRestLeft() && l.i >= k)) this.flipStep(now, -1, k, fast);
  }

  flipStep(now, dir, k, fast = true) {
    const stagger = fast ? 70 : 0;
    if (now - this.lastStart < stagger) return;
    const leaves = this.leaves;
    if (dir > 0) {
      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        if (!(l.isRestRight() && i < k)) continue;
        const prev = leaves[i - 1];
        if (prev && prev.mode === 'drag') return;
        if (prev && prev.mode === 'fly' && prev.theta < PI * (fast ? 0.12 : 0.3) && prev.target > 0) return;
        l.launch(PI, fast);
        this.lastStart = now;
        return;
      }
    } else {
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i];
        if (!(l.isRestLeft() && i >= k)) continue;
        const nx = leaves[i + 1];
        if (nx && nx.mode === 'drag') return;
        if (nx && nx.mode === 'fly' && nx.theta > PI * (fast ? 0.88 : 0.7) && nx.target === 0) return;
        l.launch(0, fast);
        this.lastStart = now;
        return;
      }
    }
  }

  tweenCover(target, duration) {
    const from = this.cover.theta;
    const dist = Math.abs(target - from) / PI;
    this.coverTween = gsap.to(this.cover, {
      theta: target,
      duration: duration ?? lerp(0.5, 1.7, dist),
      ease: dist > 0.6 ? 'power3.inOut' : 'power2.out',
      onComplete: () => { this.coverTween = null; },
    });
  }

  crossfadeTo(k) {
    // reduced motion: no curling pages, just a calm crossfade between states
    clearTimeout(this.fadeTimer);
    this.canvas.classList.add('fade');
    this.fadeTimer = setTimeout(() => {
      this.cover.theta = k >= 0 ? PI : 0;
      for (const l of this.leaves) {
        l.theta = l.i < k ? PI : 0; l.mode = 'rest'; l.omega = 0; l.cs = 0; l.ds = 0; l.dirty = true;
      }
      this.updateCamera(0, true);
      requestAnimationFrame(() => this.canvas.classList.remove('fade'));
    }, 230);
  }

  /* ---------------- textures ---------------- */
  sidesForSpread(k) {
    const s = this.album.spreads[k];
    return s ? [s.left, s.right] : [];
  }
  scheduleTextures() {
    const k = Math.max(0, this.targetSpread);
    const list = [...this.sidesForSpread(k), ...this.sidesForSpread(k + 1), ...this.sidesForSpread(k - 1)];
    if (this.targetSpread < 0) list.unshift(...this.sidesForSpread(0));
    this.textures.want(list);
  }

  /* ---------------- picking ---------------- */
  setPointerFromEvent(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const objs = [];
    for (const l of this.leaves) if (l.group.visible) objs.push(l.front, l.back);
    objs.push(this.coverFace, this.frontBoard, this.insideFront, this.insideBack, this.ribbon);
    if (this.cardGroup.visible && this.cardState === 'pocket') objs.push(...this.cardMeshes);
    const hits = this.raycaster.intersectObjects(objs, false);
    if (!hits.length) return null;
    const h = hits[0];
    const ud = h.object.userData;
    const res = { kind: ud.kind, leaf: ud.leaf, side: ud.side, point: h.point, uv: h.uv };
    if (h.uv) {
      if (ud.kind === 'leafFront' || ud.kind === 'insideBack') { res.cx = h.uv.x * PW; res.cy = (1 - h.uv.y) * PH; }
      else if (ud.kind === 'leafBack') { res.cx = (1 - h.uv.x) * PW; res.cy = (1 - h.uv.y) * PH; }
      else if (ud.kind === 'insideFront') { res.cx = (1 - h.uv.x) * PW; res.cy = h.uv.y * PH; }
    }
    return res;
  }

  hotspotAt(hit) {
    if (!hit || !hit.side || hit.cx == null) return null;
    const usable = (hit.kind === 'leafFront' && hit.leaf.isRestRight()) || (hit.kind === 'leafBack' && hit.leaf.isRestLeft()) || hit.kind === 'insideBack';
    if (!usable || this.cover.theta < PI * 0.95) return null;
    const hs = this.textures.hotspots(hit.side);
    for (const h of hs) if (hit.cx >= h.x && hit.cx <= h.x + h.w && hit.cy >= h.y && hit.cy <= h.y + h.h) return h;
    return null;
  }

  /** pointer ray hit with the horizontal plane through the page stack, in book-local coords */
  planePoint() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.inner.updateMatrixWorld();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TAU + this.N * EPS * 0.5));
    plane.applyMatrix4(this.inner.matrixWorld);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, p)) return null;
    return this.inner.worldToLocal(p);
  }

  /* ---------------- events ---------------- */
  bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', (e) => this.onUp(e, true));
    c.addEventListener('pointerleave', () => { if (!this.ptr) this.clearHover(); });
    window.addEventListener('resize', () => this.resize());
  }

  onDown(e) {
    if (this.ptr && this.ptr.mode) this.endDrag(this.ptr, e); // e.g. a second finger: finish the first gesture
    this.ptr = null;
    if (this.locked) return;
    if (e.button !== undefined && e.button !== 0) return;
    this.setPointerFromEvent(e);
    if (this.cardState === 'presented') { this.ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, presented: true, moved: false }; return; }
    if (this.cardState !== 'pocket') return;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false, hit: this.pick(), mode: null, hist: [] };
    this.clearPeek();
  }

  onMove(e) {
    this.setPointerFromEvent(e);
    const ptr = this.ptr;
    if (!ptr) { this.hover(); return; }
    if (ptr.presented) return;
    const dx = e.clientX - ptr.x0, dy = e.clientY - ptr.y0;
    if (!ptr.moved && Math.hypot(dx, dy) > 7) { ptr.moved = true; this.beginDrag(ptr, dx, dy); }
    if (ptr.mode) this.dragMove(ptr, e);
  }

  onUp(e, cancelled = false) {
    const ptr = this.ptr;
    this.ptr = null;
    document.body.classList.remove('grabbing');
    if (!ptr) return;
    this.setPointerFromEvent(e);
    if (ptr.presented) {
      if (!cancelled) { const hit = this.pickCard(); if (hit) this.flipCard(); else this.tuckCard(); }
      return;
    }
    if (!ptr.moved && !cancelled) this.click(ptr.hit);
    else if (ptr.mode) this.endDrag(ptr, e);
    this.hover();
  }

  click(hit) {
    if (this.targetSpread < 0 || this.cover.theta < PI * 0.5) {
      if (hit && (hit.kind === 'cover' || this.cover.theta < 0.1)) { this.open(); return; }
      if (!hit) return;
    }
    if (!hit) return;
    if (hit.kind === 'card' && this.cardLive) { this.pullCard(); return; }
    if (hit.kind === 'ribbon') { this.goTo(1); return; }
    const hs = this.hotspotAt(hit);
    if (hs) { this.emit('action', hs.action, hit); return; }
    // tap near the outer edges to turn
    if (hit.cx != null) {
      if (hit.kind === 'leafFront' && hit.leaf.isRestRight() && hit.cx > PW * 0.72) this.next();
      else if ((hit.kind === 'leafBack' || hit.kind === 'insideFront') && hit.cx < PW * 0.28) this.prev();
      else if (this.portrait && hit.kind === 'leafFront' && this.focus === 'left') this.next();
    }
  }

  beginDrag(ptr, dx, dy) {
    const hit = ptr.hit;
    const horizontal = Math.abs(dx) > Math.abs(dy) * 0.6;
    const open = this.cover.theta > PI * 0.98 && !this.coverTween;
    const closed = this.cover.theta < 0.02 && !this.coverTween;
    const canPage = !this.reduced;
    if (closed && hit && hit.kind === 'cover' && canPage) { ptr.mode = 'cover'; ptr.dir = 1; }
    else if (open && hit && hit.kind === 'insideFront' && canPage && dx > 0 && !this.portrait) { ptr.mode = 'cover'; ptr.dir = -1; }
    else if (open && hit && canPage) {
      if (hit.kind === 'leafFront' && hit.leaf.isRestRight() && hit.leaf.i === this.r0 && (!this.portrait || (this.focus === 'right' && dx < 0))) {
        ptr.mode = 'leaf'; ptr.leaf = hit.leaf; ptr.dir = 1;
      } else if (hit.kind === 'leafBack' && hit.leaf.isRestLeft() && hit.leaf.i === this.l0 && (!this.portrait || (this.focus === 'left' && dx > 0))) {
        ptr.mode = 'leaf'; ptr.leaf = hit.leaf; ptr.dir = -1;
      }
    }
    if (!ptr.mode && horizontal) ptr.mode = this.portrait && this.targetSpread >= 0 ? 'pan' : 'swipe';
    if (ptr.mode === 'leaf') {
      const lp = this.planePoint() || new THREE.Vector3(ptr.dir * W, 0, 0);
      const leaf = ptr.leaf;
      ptr.s0 = clamp(Math.abs(lp.x), W * 0.55, W);
      leaf.n0 = clamp(-lp.z / (H / 2), -1, 1);
      leaf.mode = 'drag';
      leaf.peek = 0; leaf.peekTarget = 0;
      if (this.portrait) this.focus = ptr.dir > 0 ? 'right' : 'left';
      document.body.classList.add('grabbing');
    }
    if (ptr.mode === 'cover') {
      this.coverDrag = true;
      document.body.classList.add('grabbing');
    }
  }

  dragMove(ptr, e) {
    const now = performance.now();
    if (ptr.mode === 'leaf') {
      const lp = this.planePoint();
      if (!lp) return;
      const leaf = ptr.leaf;
      const th = Math.acos(clamp(lp.x / ptr.s0, -1, 1));
      leaf.theta = th;
      const s = Math.sin(th);
      leaf.cs = ptr.dir * (0.95 * s + 0.15);
      leaf.ds = ptr.dir * 0.42 * s;
      leaf.dirty = true;
      ptr.hist.push({ t: now, v: th });
      while (ptr.hist.length > 2 && now - ptr.hist[0].t > 110) ptr.hist.shift();
    } else if (ptr.mode === 'cover') {
      const lp = this.planePoint();
      if (!lp) return;
      this.cover.theta = Math.acos(clamp(lp.x / (WC * 0.9), -1, 1));
      ptr.hist.push({ t: now, v: this.cover.theta });
      while (ptr.hist.length > 2 && now - ptr.hist[0].t > 110) ptr.hist.shift();
    } else if (ptr.mode === 'pan') {
      const dx = e.clientX - ptr.x0;
      // in portrait we see one page: dragging the "wrong" way slides the camera to the other page
      this.panOffset = clamp(-dx / this.vw * W * 1.2, -W, W);
    }
  }

  velocity(hist) {
    if (hist.length < 2) return 0;
    const a = hist[0], b = hist[hist.length - 1];
    const dt = (b.t - a.t) / 1000;
    return dt > 0.005 ? (b.v - a.v) / dt : 0;
  }

  endDrag(ptr, e) {
    const dx = e.clientX - ptr.x0;
    if (ptr.mode === 'leaf') {
      const leaf = ptr.leaf;
      const w = clamp(this.velocity(ptr.hist), -16, 16);
      let complete;
      if (ptr.dir > 0) complete = leaf.theta > PI / 2 ? w > -2.5 : w > 2.8;
      else complete = leaf.theta < PI / 2 ? w < 2.5 : w < -2.8;
      leaf.mode = 'fly';
      leaf.fast = false;
      leaf.omega = w;
      leaf.lead = 0;
      leaf.target = (ptr.dir > 0) === complete ? PI : 0;
      if (complete) {
        if (this.portrait) this.focus = ptr.dir > 0 ? 'left' : 'right';
        this.setTarget(ptr.dir > 0 ? leaf.i + 1 : leaf.i);
      } else if (this.portrait) this.focus = ptr.dir > 0 ? 'right' : 'left';
      this.hideHint();
    } else if (ptr.mode === 'cover') {
      this.coverDrag = false;
      const w = this.velocity(ptr.hist);
      const th = this.cover.theta;
      const open = th > PI / 2 ? w > -2.5 : w > 2.8;
      if (open) { this.focus = 'right'; this.setTarget(Math.max(0, this.targetSpread)); this.tweenCover(PI, lerp(0.35, 1, 1 - th / PI)); }
      else { this.setTarget(-1); this.tweenCover(0, lerp(0.35, 1, th / PI)); }
    } else if (ptr.mode === 'pan') {
      const off = this.panOffset || 0;
      this.panOffset = 0;
      if (dx < -50) this.next();
      else if (dx > 50) this.prev();
      else if (Math.abs(off) > 0) { /* spring back */ }
    } else if (ptr.mode === 'swipe') {
      if (dx < -60) this.next();
      else if (dx > 60) this.prev();
    }
  }

  hover() {
    if (!this.hasHover || this.locked || this.cardState !== 'pocket') { document.body.classList.remove('pointer', 'grab'); return; }
    const hit = this.pick();
    let cursor = null;
    this.hoverCard = false;
    this.coverHover = false;
    let peekLeaf = null, corner = 0, dir = 1;
    if (hit) {
      if (this.targetSpread < 0 && hit.kind === 'cover') cursor = 'pointer';
      else if (hit.kind === 'card' && this.cardLive) { cursor = 'pointer'; this.hoverCard = true; }
      else if (hit.kind === 'ribbon' && this.targetSpread >= 0) cursor = 'pointer';
      else {
        const hs = this.hotspotAt(hit);
        if (hs) cursor = 'pointer';
        else if ((hit.kind === 'leafFront' && hit.leaf.i === this.r0) || (hit.kind === 'leafBack' && hit.leaf.i === this.l0)) {
          cursor = 'grab';
          const edgeX = hit.kind === 'leafFront' ? hit.cx / PW : 1 - hit.cx / PW;
          const vy = hit.cy / PH;
          if (edgeX > 0.8 && (vy < 0.2 || vy > 0.8) && !this.reduced) {
            peekLeaf = hit.leaf; corner = vy < 0.5 ? 1 : -1; dir = hit.kind === 'leafFront' ? 1 : -1;
          }
        }
      }
      if (hit.kind === 'cover' && this.targetSpread < 0) this.coverHover = true;
    }
    for (const l of this.leaves) {
      if (l === peekLeaf) { l.peekTarget = 1; l.peekCorner = corner; l.peekDir = dir; }
      else l.peekTarget = 0;
    }
    document.body.classList.toggle('pointer', cursor === 'pointer');
    document.body.classList.toggle('grab', cursor === 'grab');
  }
  clearHover() {
    this.pointer.set(0, 0);
    this.coverHover = false;
    this.clearPeek();
    this.hoverCard = false;
    document.body.classList.remove('pointer', 'grab');
  }
  clearPeek() { for (const l of this.leaves) l.peekTarget = 0; }

  /** a one-off corner lift that teaches the drag gesture */
  teasePeek() {
    if (this.reduced || this.targetSpread < 0) return;
    const l = this.leaves[this.r0];
    if (!l || this.ptr) return;
    l.peekCorner = -1; l.peekDir = 1; l.peekTarget = 0.85;
    setTimeout(() => { if (l.peekTarget > 0.8) l.peekTarget = 0; }, 700);
  }
  hideHint() { this.emit('turned'); }

  /* ---------------- lifting photos ---------------- */
  /** world-space centre/size of a rect (logical page coords) on the page shown at `hit` */
  pageRectToLocal(hit, rect) {
    const leaf = hit.leaf;
    let x0, y;
    if (hit.kind === 'leafFront') { x0 = 0; y = leaf.restRightY; } else { x0 = -W; y = leaf.restLeftY; }
    const cx = x0 + (rect.x + rect.w / 2) / PW * W;
    const cz = -H / 2 + (rect.y + rect.h / 2) / PH * H;
    return { center: new THREE.Vector3(cx, y + 0.0012, cz), w: rect.w / PW * W, h: rect.h / PH * H };
  }

  presentPose(worldW, worldH, screenFracW, screenFracH, flip = 0) {
    // place an object of the given size facing the camera so it covers the given screen fraction
    const cam = this.camera;
    const vfov = cam.fov * PI / 180;
    const tanV = Math.tan(vfov / 2);
    const d = Math.max((worldH / screenFracH) / (2 * tanV), (worldW / screenFracW) / (2 * tanV * cam.aspect));
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const pos = cam.position.clone().addScaledVector(dir, d);
    const q = cam.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PI / 2));
    if (flip) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), flip));
    return { pos, q, d };
  }

  fly(obj, to, { duration = 0.9, ease = 'power3.inOut', arc = 0, scale = null, onUpdate } = {}) {
    const fromP = obj.position.clone(), fromQ = obj.quaternion.clone(), fromS = obj.scale.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const st = { t: 0 };
    return new Promise((resolve) => {
      gsap.to(st, {
        t: 1, duration: this.reduced ? 0.01 : duration, ease,
        onUpdate: () => {
          obj.position.lerpVectors(fromP, to.pos, st.t).addScaledVector(up, Math.sin(st.t * PI) * arc);
          obj.quaternion.slerpQuaternions(fromQ, to.q, st.t);
          if (scale) obj.scale.lerpVectors(fromS, scale, st.t);
          onUpdate?.(st.t);
        },
        onComplete: resolve,
      });
    });
  }

  /** lift a photo off the page; resolves when it's in lightbox position */
  async liftPhoto(action, hit, meta) {
    const rect = action.rect;
    const img = await getImage(meta.large, meta.max || 1600);
    if (!img) return false;
    this.locked = true;
    this.emit('overlay', true);
    const local = this.pageRectToLocal(hit, rect);
    const cv = canvas(img.width, img.height);
    cv.getContext('2d').drawImage(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // start with the crop shown on the page, "uncrop" while flying
    const iw = img.width, ih = img.height, ar = rect.w / rect.h, iar = iw / ih;
    const focus = action.focus || [0.5, 0.5];
    let rep = [1, 1], off = [0, 0];
    if (iar > ar) { rep[0] = ar / iar; off[0] = (1 - rep[0]) * focus[0]; } else { rep[1] = iar / ar; off[1] = (1 - rep[1]) * (1 - focus[1]); }
    tex.repeat.set(rep[0], rep[1]); tex.offset.set(off[0], off[1]);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), mat);
    mesh.renderOrder = 2;
    this.inner.updateMatrixWorld();
    mesh.position.copy(this.inner.localToWorld(local.center.clone()));
    mesh.quaternion.copy(this.inner.getWorldQuaternion(new THREE.Quaternion()));
    mesh.scale.set(local.w, 1, local.h);
    this.overlay.add(mesh);
    this.overlayActive = true;
    // empty mount left behind on the page
    this.slot.position.copy(local.center).add(new THREE.Vector3(0, -0.0004, 0));
    this.slot.scale.set(local.w, 1, local.h);
    this.slot.visible = true;

    // target: the size the DOM lightbox will show the image at
    const maxW = this.vw * 0.9, maxH = this.vh * 0.78;
    const s = Math.min(maxW / iw, maxH / ih);
    const pxW = iw * s, pxH = ih * s;
    const worldH = 0.8;
    const worldW = worldH * iar;
    const pose = this.presentPose(worldW, worldH, pxW / this.vw, pxH / this.vh);
    this.lift = { mesh, tex, mat, local, hit, action, rep, off };
    const st = { r0: rep[0], r1: rep[1], o0: off[0], o1: off[1] };
    gsap.to(this.dim.material, { opacity: 0.86, duration: this.reduced ? 0.01 : 0.8, ease: 'power2.out' });
    gsap.to(st, { r0: 1, r1: 1, o0: 0, o1: 0, duration: this.reduced ? 0.01 : 0.9, ease: 'power3.inOut', onUpdate: () => { tex.repeat.set(st.r0, st.r1); tex.offset.set(st.o0, st.o1); } });
    await this.fly(mesh, pose, { duration: 0.95, arc: 0.12, scale: new THREE.Vector3(worldW, 1, worldH) });
    return true;
  }

  /** after the DOM lightbox closes: put the photo back (if it's the same one), or fade */
  async dropPhoto(sameIndex) {
    const L = this.lift;
    if (!L) return;
    if (sameIndex && !this.reduced) {
      const to = { pos: this.inner.localToWorld(L.local.center.clone()), q: this.inner.getWorldQuaternion(new THREE.Quaternion()) };
      const st = { r0: 1, r1: 1, o0: 0, o1: 0 };
      gsap.to(st, { r0: L.rep[0], r1: L.rep[1], o0: L.off[0], o1: L.off[1], duration: 0.8, ease: 'power3.inOut', onUpdate: () => { L.tex.repeat.set(st.r0, st.r1); L.tex.offset.set(st.o0, st.o1); } });
      gsap.to(this.dim.material, { opacity: 0, duration: 0.8, ease: 'power2.inOut' });
      await this.fly(L.mesh, to, { duration: 0.85, arc: 0.08, scale: new THREE.Vector3(L.local.w, 1, L.local.h), ease: 'power3.inOut' });
    } else {
      gsap.to(this.dim.material, { opacity: 0, duration: 0.45 });
      await new Promise((r) => gsap.to(L.mat, { opacity: 0, duration: 0.4, onComplete: r }));
    }
    this.overlay.remove(L.mesh);
    L.mesh.geometry.dispose(); L.mat.dispose(); L.tex.dispose();
    this.slot.visible = false;
    this.lift = null;
    this.overlayActive = false;
    this.locked = false;
    this.emit('overlay', false);
  }
  hideLiftMesh(h) { if (this.lift) this.lift.mesh.visible = !h; }

  /* ---------------- gift card ---------------- */
  pickCard() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects(this.cardMeshes, false)[0] || null;
  }

  async pullCard() {
    if (this.cardState !== 'pocket' || !this.cardLive) return;
    this.cardState = 'moving';
    this.locked = true;
    this.emit('overlay', true);
    this.hoverCard = false;
    document.body.classList.remove('pointer');
    const c = this.card;
    // slide it up out of the pocket
    const out = c.position.clone().add(new THREE.Vector3(0, 0.03, -this.cardSize.h * 0.78));
    await this.fly(c, { pos: out, q: c.quaternion.clone() }, { duration: 0.55, ease: 'power2.out' });
    this.overlay.attach(c);
    this.overlayActive = true;
    this.cardFlip = 0;
    const portraitFrac = this.portrait ? [0.86, 0.5] : [0.5, 0.56];
    const pose = this.presentPose(this.cardSize.w, this.cardSize.h, portraitFrac[0], portraitFrac[1]);
    pose.pos.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion), this.portrait ? 0.02 : 0.03);
    gsap.to(this.dim.material, { opacity: 0.5, duration: 0.9 });
    await this.fly(c, pose, { duration: 1.0, arc: 0.1, ease: 'power3.inOut' });
    this.cardState = 'presented';
    this.locked = false;
    this.emit('card', true);
  }

  async flipCard() {
    if (this.cardState !== 'presented' || this.cardFlipping) return;
    this.cardFlipping = true;
    const c = this.card;
    const base = this.camera.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PI / 2));
    const from = this.cardFlip, to = from + PI;
    const p0 = c.position.clone();
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const zAxis = new THREE.Vector3(0, 0, 1);
    const st = { a: from };
    await new Promise((r) => gsap.to(st, {
      a: to, duration: this.reduced ? 0.01 : 0.9, ease: 'power3.inOut',
      onUpdate: () => {
        c.quaternion.copy(base).multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, st.a));
        const k = Math.sin(((st.a - from) / PI) * PI);
        c.position.copy(p0).addScaledVector(fwd, -k * 0.1);
      },
      onComplete: r,
    }));
    this.cardFlip = to % (2 * PI);
    this.cardFlipping = false;
    this.emit('cardflip', this.cardFlip);
  }

  async tuckCard() {
    if (this.cardState !== 'presented') return;
    this.cardState = 'moving';
    this.locked = true;
    this.emit('card', false);
    const c = this.card;
    const rest = this.cardRestLocal();
    this.inner.updateMatrixWorld();
    const above = this.inner.localToWorld(rest.card.clone().add(new THREE.Vector3(0, 0.03, -this.cardSize.h * 0.78)));
    const q = this.inner.getWorldQuaternion(new THREE.Quaternion());
    gsap.to(this.dim.material, { opacity: 0, duration: 0.9 });
    await this.fly(c, { pos: above, q }, { duration: 0.9, arc: 0.08, ease: 'power3.inOut' });
    this.cardGroup.attach(c);
    this.overlayActive = false;
    await this.fly(c, { pos: rest.card.clone(), q: new THREE.Quaternion() }, { duration: 0.5, ease: 'power2.inOut' });
    this.cardState = 'pocket';
    this.locked = false;
    this.emit('overlay', false);
  }

  /* ---------------- intro ---------------- */
  playIntro() {
    if (this.reduced) { this.intro.t = 1; this.updateCamera(0, true); return; }
    this.updateCamera(0, true);
    gsap.to(this.intro, { t: 1, duration: 2.4, ease: 'power3.out' });
    // a little settle of the cover as the book lands
    this.cover.theta = 0.2;
    this.coverTween = gsap.to(this.cover, { theta: 0, duration: 1.5, delay: 0.8, ease: 'power2.inOut', onComplete: () => { this.coverTween = null; } });
  }
}
