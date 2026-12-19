// Fotoreis: the 3D journey. A camera flies along a spline through floating photos.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { TextureStore } from './textures.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const LOOK_AHEAD = 9;
const SHARED_GEOMETRY = new THREE.PlaneGeometry(1, 1, 24, 16);

// Distance along the path from one station to the next, by station kind.
const GAP = { hero: 40, intro: 36, service: 38, portfolio: 34, shoot: 32, about: 38, contact: 0 };

/* ------------------------------------------------------------------ shaders */

const SKY_GLSL = /* glsl */`
  uniform vec3 uSkyTop; uniform vec3 uSkyBot; uniform vec2 uRes;
  vec3 skyColor(vec2 fc) {
    float t = clamp(fc.y / uRes.y, 0.0, 1.0);
    return mix(uSkyBot, uSkyTop, smoothstep(0.05, 1.0, t));
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
`;

const PHOTO_VERT = /* glsl */`
  uniform float uVel; uniform float uHover; uniform float uTime; uniform float uSeed;
  varying vec2 vUv; varying float vDepth;
  void main() {
    vUv = uv;
    vec3 p = position;
    float r2 = p.x * p.x * 2.2 + p.y * p.y;
    // Scroll-velocity bend: the print curves like paper in a head wind.
    p.z -= r2 * uVel * 1.5;
    p.z += sin(p.x * 6.0 + uTime * 3.0 + uSeed) * 0.07 * abs(uVel);
    // Hover: a gentle bulge toward the viewer.
    p.z += uHover * 0.22 * (1.0 - r2 * 1.2);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const PHOTO_FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform float uReveal; uniform float uHover; uniform float uVel; uniform float uTime;
  uniform float uFogNear; uniform float uFogFar; uniform float uFocusDim; uniform float uIsFocus;
  uniform float uVeil; uniform vec3 uTint; uniform float uSeed;
  varying vec2 vUv; varying float vDepth;
  ${SKY_GLSL}
  void main() {
    float zoom = 1.0 - 0.07 * (1.0 - uHover);
    vec2 uv = (vUv - 0.5) * zoom + 0.5;
    vec2 dir = (vUv - 0.5) * abs(uVel) * 0.05;
    vec3 col;
    col.r = texture2D(uMap, uv + dir).r;
    col.g = texture2D(uMap, uv).g;
    col.b = texture2D(uMap, uv - dir).b;

    // Airy editorial grade: lifted blacks, a touch of the section tint, softer saturation.
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 0.84 + 0.16 * uHover);
    col = col * 0.93 + 0.05;
    col = mix(col, col * (0.75 + 0.35 * uTint), 0.35);

    vec3 fogC = skyColor(gl_FragCoord.xy);

    // Reveal: a soft wipe from the bottom with a feathered, grainy edge.
    float n = hash12(floor(vUv * vec2(90.0, 60.0)) + uSeed) * 0.06;
    float m = smoothstep(vUv.y - 0.18, vUv.y, uReveal * 1.25 - 0.06 + n);
    vec3 ph = fogC;
    col = mix(ph, col, m);

    float f = smoothstep(uFogNear, uFogFar, vDepth);
    col = mix(col, fogC, f);
    col = mix(col, fogC, uFocusDim * (1.0 - uIsFocus) * 0.88);
    col = mix(col, fogC, uVeil);
    col += (hash12(gl_FragCoord.xy + fract(uTime * 7.0) * 311.0) - 0.5) * 0.028;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SKYBOX_VERT = /* glsl */`
  void main() { gl_Position = vec4(position.xy * 2.0, 0.99999, 1.0); }
`;
const SKYBOX_FRAG = /* glsl */`
  uniform float uTime; uniform vec3 uSun;
  ${SKY_GLSL}
  void main() {
    vec2 st = gl_FragCoord.xy / uRes;
    vec3 col = skyColor(gl_FragCoord.xy);
    vec2 d = (st - vec2(0.76, 0.95)) * vec2(uRes.x / uRes.y, 1.0);
    col += uSun * exp(-dot(d, d) * 3.2) * 0.22;      // soft sun bloom
    col += uSun * exp(-dot(d, d) * 18.0) * 0.12;
    col += (hash12(gl_FragCoord.xy + fract(uTime * 7.0) * 311.0) - 0.5) * 0.028;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const DUST_VERT = /* glsl */`
  uniform vec3 uCam; uniform float uTime; uniform float uBox; uniform float uSize; uniform float uPx;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p += vec3(sin(uTime * 0.21 + aSeed * 6.0), cos(uTime * 0.17 + aSeed * 4.0), sin(uTime * 0.13 + aSeed * 9.0)) * 0.6;
    p = mod(p - uCam + uBox, uBox * 2.0) - uBox + uCam;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = -mv.z;
    vAlpha = smoothstep(0.5, 3.0, d) * (1.0 - smoothstep(uBox * 0.5, uBox, d));
    gl_PointSize = uSize * (0.6 + aSeed) * uPx / max(d, 0.1);
    gl_Position = projectionMatrix * mv;
  }
`;
const DUST_FRAG = /* glsl */`
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(vec3(1.0, 0.985, 0.95), a * a * vAlpha * 0.75);
  }
`;

/* ------------------------------------------------------------------ helpers */

const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ world */

export class World {
  constructor(canvas, { reduced = false, mobile = false } = {}) {
    this.reduced = reduced;
    this.mobile = mobile;
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, powerPreference: 'high-performance',
    });
    this.maxDpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
    this.dpr = this.maxDpr;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(0xf3f1ec, 1);

    this.textures = new TextureStore(this.renderer, { maxSize: mobile ? 2048 : 2560 });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.baseFov = 50;

    this.shared = {
      uTime: { value: 0 },
      uVel: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uSkyTop: { value: new THREE.Color('#c7dbe8') },
      uSkyBot: { value: new THREE.Color('#f5f0e8') },
      uTint: { value: new THREE.Color('#f3e6d6') },
      uFogNear: { value: 12 },
      uFogFar: { value: 58 },
      uFocusDim: { value: 0 },
      uVeil: { value: 1 },
    };
    this.blank = new THREE.DataTexture(new Uint8Array([240, 238, 232, 255]), 1, 1);
    this.blank.needsUpdate = true;

    this.items = [];
    this.stations = [];
    this.camS = 0;
    this.targetS = 0;
    this.introOffset = 0;
    this.steer = new THREE.Vector2();
    this.steerTarget = new THREE.Vector2();
    this.vel = 0;
    this.roll = 0;
    this.prevCamPos = new V3();
    this.pointer = new THREE.Vector2(-9, -9);
    this.pointerActive = false;
    this.raycaster = new THREE.Raycaster();
    this.hovered = null;
    this.onHover = () => {};
    this.onFocusChange = () => {};

    // Camera blending between the scroll-driven pose and the focus pose.
    this.mode = 'scroll'; // scroll | toFocus | focus | toScroll
    this.fromPose = { pos: new V3(), quat: new THREE.Quaternion() };
    this.toPose = { pos: new V3(), quat: new THREE.Quaternion() };
    this.flight = { t: 0, swoop: 0 };
    this.focused = null;

    this.frameTimes = [];
    this.lastDprCheck = 0;

    this.#addSky();
    this.#addDust();
  }

  /* ---------- building */

  build(stations, content) {
    // Assign path distances to stations.
    let s = 34;
    stations.forEach((st) => { st.s = s; s += GAP[st.kind] ?? 36; });
    this.stations = stations;
    this.totalS = s + 40;
    this.#buildPath(this.totalS);

    // Pool of portfolio photos for decorative scatter.
    const pool = content.portfolio.flatMap((shoot) => shoot.photos.map((p) => ({ ...p, shoot })));
    const rand = rng(20251219);
    const shuffled = pool.slice().sort(() => rand() - 0.5);
    let poolIdx = 0;
    const nextPool = () => shuffled[(poolIdx++) % shuffled.length];

    const base = '../shared/';
    stations.forEach((st, si) => {
      const r = rng(1000 + si * 77);
      if (st.kind === 'hero') {
        this.#addItem({ station: st, role: 'hero', small: base + content.brand.heroPhoto, large: base + content.brand.heroPhoto,
          aspect: 5000 / 3327, interactive: true, group: 'hero', index: 0, kicker: 'Fotolots', title: 'Brugge, in het veld', drift: 0.04 });
      }
      if (st.kind === 'service') {
        const sv = st.data;
        this.#addItem({ station: st, role: 'service', small: base + sv.photo.small, large: base + sv.photo.large,
          aspect: sv.name === 'Passie' ? 1 : 1920 / 1278, interactive: true, group: 'services', index: st.serviceIndex,
          kicker: `Dienst ${String(st.serviceIndex + 1).padStart(2, '0')}`, title: sv.name, drift: 0.04, side: st.side });
      }
      if (st.kind === 'about') {
        this.#addItem({ station: st, role: 'about', small: base + content.about.photo.small, large: base + content.about.photo.large,
          aspect: 2 / 3, interactive: true, group: 'about', index: 0, kicker: 'Over mij', title: 'Charlotte Mangelschots', drift: 0.04 });
      }
      if (st.kind === 'shoot') {
        const shoot = st.data;
        shoot.photos.forEach((p, k) => {
          this.#addItem({ station: st, role: 'tunnel', k, small: base + p.small, large: base + p.large, aspect: p.width / p.height,
            interactive: true, group: `shoot-${st.shootIndex}`, index: k, kicker: shoot.type, title: shoot.name, drift: 0.1,
            rnd: [r(), r(), r(), r()] });
        });
      }
      if (st.kind === 'contact') {
        content.portfolio.forEach((shoot, k) => {
          const p = shoot.photos[1] || shoot.photos[0];
          this.#addItem({ station: st, role: 'ring', k, count: content.portfolio.length, small: base + p.small, large: base + p.large,
            aspect: p.width / p.height, interactive: false, drift: 0 });
        });
      }
      if (['hero', 'intro', 'service', 'portfolio', 'about'].includes(st.kind)) {
        const n = this.mobile ? 4 : (st.kind === 'intro' || st.kind === 'portfolio' ? 9 : 7);
        for (let j = 0; j < n; j++) {
          const p = nextPool();
          this.#addItem({ station: st, role: 'scatter', k: j, count: n, small: base + p.small, large: base + p.large,
            aspect: p.width / p.height, interactive: false, drift: 0.28, rnd: [r(), r(), r(), r(), r()] });
        }
      }
    });
  }

  #addItem(opts) {
    const uniforms = {
      ...this.shared,
      uMap: { value: this.blank },
      uHover: { value: 0 },
      uReveal: { value: 0 },
      uIsFocus: { value: 0 },
      uSeed: { value: Math.random() * 10 },
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: PHOTO_VERT, fragmentShader: PHOTO_FRAG });
    const mesh = new THREE.Mesh(SHARED_GEOMETRY, material);
    mesh.matrixAutoUpdate = true;
    const item = {
      ...opts, mesh, uniforms, s: opts.station.s, base: new V3(), quat: new THREE.Quaternion(), w: 1, h: 1,
      hover: 0, loaded: false, wanted: false, seed: Math.random() * 100, largeLoaded: false,
    };
    mesh.userData.item = item;
    this.scene.add(mesh);
    this.items.push(item);
    return item;
  }

  #buildPath(len) {
    const pts = [];
    const step = 15;
    const n = Math.ceil((len * 1.1) / step) + 6;
    for (let i = -4; i < n; i++) {
      pts.push(new V3(
        Math.sin(i * 0.52) * 6.5 + Math.sin(i * 0.19 + 1.3) * 9,
        Math.sin(i * 0.37) * 2.0 + Math.cos(i * 0.13) * 1.6,
        -i * step,
      ));
    }
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.curve.arcLengthDivisions = 3000;
    const L = this.curve.getLength();
    // Shift so that s = 0 lies at the 4th control point (leaving room behind the start).
    const lengths = this.curve.getLengths();
    const idx = Math.round((4 / (pts.length - 1)) * this.curve.arcLengthDivisions);
    this.sOffset = lengths[idx];
    this.pathLength = L;
  }

  pointAt(s, target = new V3()) {
    const u = clamp((s + this.sOffset) / this.pathLength, 0, 1);
    return this.curve.getPointAt(u, target);
  }

  frameAt(s, out = {}) {
    const p = this.pointAt(s, out.p || new V3());
    const t = this.pointAt(s + LOOK_AHEAD, out.t || new V3());
    const f = (out.f || new V3()).subVectors(t, p).normalize();
    const r = (out.r || new V3()).crossVectors(f, UP).normalize();
    const u = (out.u || new V3()).crossVectors(r, f);
    const m = new THREE.Matrix4().makeBasis(r, u, f.clone().negate());
    const q = (out.q || new THREE.Quaternion()).setFromRotationMatrix(m);
    return Object.assign(out, { p, t, f, r, u, q });
  }

  /* ---------- layout (depends on viewport aspect) */

  layout() {
    const aspect = this.width / this.height;
    const portrait = aspect < 0.95;
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
    const view = (d) => ({ hh: d * tanH, hw: d * tanH * aspect });
    const fr = {};
    const tmp = new V3();

    for (const it of this.items) {
      const st = it.station;
      it.drift = it.drift ?? 0;
      if (it.role === 'hero') {
        this.frameAt(st.s, fr);
        const d = 10, { hh, hw } = view(d);
        let h, x, y;
        if (portrait) { const w = hw * 2 * 0.86; h = w / it.aspect; x = 0; y = hh * 0.44; }
        else { h = hh * 2 * 0.66; x = hw * 0.27; y = hh * 0.08; if (h * it.aspect > hw * 1.3) h = (hw * 1.3) / it.aspect; }
        this.#place(it, fr, d, x, y, h);
      } else if (it.role === 'service' || it.role === 'about') {
        this.frameAt(st.s, fr);
        const d = 9, { hh, hw } = view(d);
        let h, x, y;
        const side = it.role === 'about' ? 1 : (it.side || 1);
        if (portrait) {
          let w = hw * 2 * 0.84; h = w / it.aspect;
          const maxH = hh * (it.role === 'about' ? 0.95 : 0.78);
          if (h > maxH) { h = maxH; }
          x = 0; y = hh * (it.role === 'about' ? 0.42 : 0.5);
        } else {
          h = hh * 2 * (it.role === 'about' ? 0.72 : 0.62);
          const maxW = hw * (it.role === 'about' ? 0.48 : 0.86);
          if (h * it.aspect > maxW) h = maxW / it.aspect;
          x = side * hw * (it.role === 'about' ? 0.6 : 0.42); y = 0;
        }
        this.#place(it, fr, d, x, y, h);
      } else if (it.role === 'tunnel') {
        const sk = st.s + 6 + it.k * 2.7;
        this.frameAt(sk, fr);
        const side = it.k % 2 === 0 ? 1 : -1;
        const spread = 0.42 + 0.58 * Math.min(1, aspect);
        const [a, b, c] = it.rnd;
        const x = side * (2.5 + a * 1.3) * spread;
        const y = portrait ? (b * 2 - 1) * 2.1 + 0.9 : (b * 2 - 1) * 1.3;
        const h = (it.aspect >= 1 ? 2.1 : 2.9) * (0.9 + c * 0.25) * (portrait ? 0.8 : 1);
        it.base.copy(fr.p).addScaledVector(fr.r, x).addScaledVector(fr.u, y);
        it.h = h; it.w = h * it.aspect;
        // Face back along the path, slightly turned toward its centre line.
        const look = this.pointAt(sk - 8, tmp).addScaledVector(fr.u, y * 0.4);
        const m = new THREE.Matrix4().lookAt(it.base, look, UP);
        it.quat.setFromRotationMatrix(m);
        // Object3D.lookAt points +z at the target; Matrix4.lookAt points -z, so flip.
        it.quat.multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI));
        it.s = sk;
      } else if (it.role === 'scatter') {
        this.frameAt(st.s, fr);
        const [a, b, c, e, g] = it.rnd;
        const far = it.k % 3 === 2;
        const d = far ? 18 + a * 6 : 7 + (it.k / it.count) * 13 + a * 2;
        const { hh, hw } = view(d);
        // Keep the side where the DOM text sits clear; photos there stay out at the edge.
        const textSide = st.kind === 'service' ? -(st.side || 1) : -1;
        const side = it.k % 2 === 0 ? 1 : -1;
        let x, y;
        if (portrait) {
          x = far ? (b * 2 - 1) * hw * 0.6 : side * hw * (1.0 + b * 0.35);
          y = (0.15 + c * 0.85) * hh * (far ? 0.5 : 0.85);
        } else if (far) {
          x = -textSide * hw * (0.05 + b * 0.55);
          y = (c * 2 - 1) * hh * 0.4;
        } else {
          x = side * hw * (side === textSide ? 1.1 + b * 0.3 : 0.8 + b * 0.3);
          y = (c * 2 - 1) * hh * 0.7;
        }
        const h = (far ? 2.6 : 1.5 + e * 1.1) * (portrait ? 0.75 : 1);
        this.#place(it, fr, d, x, y, h);
        it.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((g - 0.5) * 0.25, -side * (0.15 + e * 0.3), 0)));
      } else if (it.role === 'ring') {
        this.frameAt(st.s, fr);
        const d = 15, { hh, hw } = view(d);
        it.ringCenter = new V3().copy(fr.p).addScaledVector(fr.f, d);
        it.ringR = portrait ? [hw * 1.0, hh * 0.9] : [hw * 0.74, hh * 0.8];
        it.ringFrame = { r: fr.r.clone(), u: fr.u.clone(), f: fr.f.clone() };
        it.quat.copy(fr.q);
        const h = portrait ? 1.7 : 2.4;
        it.h = h; it.w = h * it.aspect;
        it.s = st.s;
      }
      it.mesh.scale.set(it.w, it.h, 1);
      it.mesh.quaternion.copy(it.quat);
    }
  }

  #place(it, fr, d, x, y, h) {
    it.base.copy(fr.p).addScaledVector(fr.f, d).addScaledVector(fr.r, x).addScaledVector(fr.u, y);
    it.quat.copy(fr.q);
    it.h = h; it.w = h * it.aspect;
    it.s = it.station.s + d;
  }

  resize(w, h) {
    this.width = w; this.height = h;
    const portrait = w / h < 0.95;
    this.baseFov = portrait ? 58 : 50;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.shared.uRes.value.set(w * this.dpr, h * this.dpr);
    this.dust.material.uniforms.uPx.value = h * this.dpr * 0.5;
    if (this.items.length) this.layout();
  }

  /* ---------- sky + dust */

  #addSky() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uSun: { value: new THREE.Color('#fff6e4') } },
      vertexShader: SKYBOX_VERT, fragmentShader: SKYBOX_FRAG, depthTest: false, depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);
  }

  #addDust() {
    const count = this.reduced ? 160 : this.mobile ? 320 : 850;
    const box = 22;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * box;
      pos[i * 3 + 1] = (Math.random() * 2 - 1) * box;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * box;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCam: { value: new V3() }, uTime: this.shared.uTime, uBox: { value: box }, uSize: { value: 0.09 }, uPx: { value: 400 } },
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.scene.add(this.dust);
  }

  /* ---------- loading */

  // Promise that resolves when textures around the given path distance are ready (for the loader).
  preload(s0, range, onProgress) {
    const near = this.items.filter((it) => it.s - s0 > -10 && it.s - s0 < range);
    let done = 0;
    return Promise.all(near.map((it) => this.#want(it).then(() => onProgress(++done / near.length), () => onProgress(++done / near.length))));
  }

  #want(it) {
    if (it.wanted) return it.promise;
    it.wanted = true;
    it.promise = this.textures.acquire(it.small).then((tex) => {
      if (!it.wanted) return;
      it.loaded = true;
      if (!it.largeLoaded) it.uniforms.uMap.value = tex;
      const a = tex.userData.width / tex.userData.height;
      if (Math.abs(a - it.aspect) > 0.02) { it.aspect = a; this.layout(); }
      gsap.to(it.uniforms.uReveal, { value: 1, duration: this.reduced ? 0.6 : 1.4, ease: 'power2.out', delay: Math.random() * 0.25 });
    }).catch((err) => console.warn(err));
    return it.promise;
  }

  #unwant(it) {
    if (!it.wanted) return;
    it.wanted = false;
    it.loaded = false;
    it.uniforms.uMap.value = this.blank;
    it.uniforms.uReveal.value = 0;
    gsap.killTweensOf(it.uniforms.uReveal);
    this.textures.release(it.small);
  }

  /* ---------- scroll + steering */

  setScroll(s, veil = 0) {
    this.targetS = s;
    if (this.reduced) this.shared.uVeil.value = veil;
  }

  setSteer(x, y) { this.steerTarget.set(x, y); }

  setPointer(x, y, active = true) {
    this.pointer.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.pointerActive = active;
  }

  intro(onDone) {
    this.camS = this.targetS - 30;
    this.introOffset = -30;
    const tl = gsap.timeline({ onComplete: onDone });
    if (this.reduced) {
      this.introOffset = 0;
      tl.to(this.shared.uVeil, { value: 0, duration: 0.8, ease: 'power1.out' });
    } else {
      tl.to(this, { introOffset: 0, duration: 3.2, ease: 'power3.inOut' }, 0)
        .to(this.shared.uVeil, { value: 0, duration: 1.6, ease: 'power1.out' }, 0);
    }
    return tl;
  }

  /* ---------- picking */

  pick() {
    if (!this.pointerActive || this.mode !== 'scroll') return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const cands = this.items.filter((it) => it.interactive && it.mesh.visible && it.loaded && it.camDist < 40);
    const hits = this.raycaster.intersectObjects(cands.map((c) => c.mesh), false);
    return hits.length ? hits[0].object.userData.item : null;
  }

  #setHovered(it) {
    if (this.hovered === it) return;
    if (this.hovered) gsap.to(this.hovered, { hover: 0, duration: 0.7, ease: 'power3.out' });
    this.hovered = it;
    if (it) gsap.to(it, { hover: 1, duration: 0.7, ease: 'power3.out' });
    this.onHover(it);
  }

  clearHover() { this.pointerActive = false; this.#setHovered(null); }

  /* ---------- focus (fly to a photo) */

  groupOf(it) { return this.items.filter((o) => o.interactive && o.group === it.group).sort((a, b) => a.index - b.index); }

  #focusPose(it, out) {
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
    const aspect = this.width / this.height;
    const fitH = this.width < 700 ? 0.78 : 0.8;
    const fitW = this.width < 700 ? 0.94 : 0.8;
    const dist = Math.max((it.h / 2) / (tanH * fitH), (it.w / 2) / (tanH * aspect * fitW));
    const n = new V3(0, 0, 1).applyQuaternion(it.quat);
    out.pos.copy(it.base).addScaledVector(n, dist);
    out.quat.copy(it.quat);
    return out;
  }

  focus(it) {
    if (!it) return;
    const prev = this.focused;
    this.#setHovered(null);
    if (prev && prev !== it) this.#dropLarge(prev);
    this.focused = it;
    this.items.forEach((o) => { o.uniforms.uIsFocus.value = o === it ? 1 : 0; });
    this.#want(it);
    this.fromPose.pos.copy(this.camera.position);
    this.fromPose.quat.copy(this.camera.quaternion);
    this.#focusPose(it, this.toPose);
    gsap.killTweensOf(this.flight);
    this.flight.t = 0;
    this.flight.swoop = prev ? 1.6 : 0.8;
    this.mode = 'toFocus';
    const dur = this.reduced ? 0.01 : prev ? 1.25 : 1.5;
    if (this.reduced) {
      gsap.timeline()
        .to(this.shared.uVeil, { value: 1, duration: 0.25 })
        .set(this.flight, { t: 1 })
        .to(this.shared.uVeil, { value: 0, duration: 0.4 });
    } else {
      gsap.to(this.flight, { t: 1, duration: dur, ease: 'power3.inOut', onComplete: () => { this.mode = 'focus'; } });
    }
    gsap.to(this.shared.uFocusDim, { value: 1, duration: 1.0, ease: 'power2.out' });
    // Swap in the large texture once it arrives.
    if (it.large && it.large !== it.small) {
      const want = it;
      this.textures.acquire(it.large).then((tex) => {
        if (this.focused === want) { want.uniforms.uMap.value = tex; want.largeLoaded = true; want.largeHeld = true; }
        else this.textures.release(it.large);
      }).catch(() => {});
    }
    this.onFocusChange(it);
  }

  #dropLarge(it) {
    if (!it.largeLoaded) return;
    it.largeLoaded = false;
    const small = this.textures.entries.get(it.small);
    if (small && small.texture) it.uniforms.uMap.value = small.texture;
    this.textures.release(it.large);
  }

  focusStep(dir) {
    if (!this.focused) return;
    const g = this.groupOf(this.focused);
    const i = g.indexOf(this.focused);
    this.focus(g[(i + dir + g.length) % g.length]);
  }

  unfocus() {
    if (!this.focused) return;
    const it = this.focused;
    this.fromPose.pos.copy(this.camera.position);
    this.fromPose.quat.copy(this.camera.quaternion);
    gsap.killTweensOf(this.flight);
    this.flight.t = 0;
    this.flight.swoop = 0.6;
    this.mode = 'toScroll';
    const done = () => {
      this.mode = 'scroll';
      this.focused = null;
      this.items.forEach((o) => { o.uniforms.uIsFocus.value = 0; });
      setTimeout(() => this.#dropLarge(it), 400);
    };
    if (this.reduced) {
      gsap.timeline({ onComplete: done })
        .to(this.shared.uVeil, { value: 1, duration: 0.25 })
        .set(this.flight, { t: 1 })
        .to(this.shared.uVeil, { value: 0, duration: 0.4 });
    } else {
      gsap.to(this.flight, { t: 1, duration: 1.3, ease: 'power3.inOut', onComplete: done });
    }
    gsap.to(this.shared.uFocusDim, { value: 0, duration: 1.1, ease: 'power2.inOut' });
    this.onFocusChange(null);
  }

  /* ---------- palette */

  #updatePalette() {
    const st = this.stations;
    if (!st.length) return;
    const s = this.camS;
    let i = 0;
    while (i < st.length - 1 && st[i + 1].s <= s) i++;
    const a = st[i], b = st[Math.min(i + 1, st.length - 1)];
    let t = a === b ? 0 : clamp((s - a.s) / (b.s - a.s), 0, 1);
    t = easeInOutSine(clamp((t - 0.25) / 0.55, 0, 1));
    this.shared.uSkyTop.value.copy(a.palette.top).lerp(b.palette.top, t);
    this.shared.uSkyBot.value.copy(a.palette.bot).lerp(b.palette.bot, t);
    this.shared.uTint.value.copy(a.palette.tint).lerp(b.palette.tint, t);
  }

  /* ---------- frame */

  #fr = {};
  #fr2 = {};
  #fr3 = {};
  #scrollPos = new V3();
  #scrollQuat = new THREE.Quaternion();
  #tmpQ = new THREE.Quaternion();
  #tmpE = new THREE.Euler();
  #tmpV = new V3();

  update(dt, time) {
    const sh = this.shared;
    sh.uTime.value = time;

    // Damped follow of the scroll target.
    const target = this.targetS + this.introOffset;
    if (this.reduced) this.camS = target;
    else this.camS += (target - this.camS) * (1 - Math.exp(-dt * 5.5));

    // Steering (mouse / gyro)
    const k = 1 - Math.exp(-dt * 3);
    this.steer.lerp(this.reduced ? this.#tmpV.set(0, 0, 0) : this.steerTarget, k);

    // Scroll pose
    const fr = this.frameAt(this.camS, this.#fr);
    this.#scrollPos.copy(fr.p).addScaledVector(fr.r, this.steer.x * 0.45).addScaledVector(fr.u, this.steer.y * 0.28);
    // Banking: lean into the curve, scaled by speed.
    const a = this.frameAt(this.camS - 6, this.#fr2), b = this.frameAt(this.camS + 6, this.#fr3);
    const lat = this.#tmpV.subVectors(b.f, a.f).dot(fr.r);
    const speedK = Math.min(1, Math.abs(this.vel) * 2.2);
    const rollT = this.reduced ? 0 : clamp(-lat * 1.1, -0.22, 0.22) * speedK;
    this.roll += (rollT - this.roll) * (1 - Math.exp(-dt * 3));
    this.#tmpE.set(this.steer.y * 0.05, -this.steer.x * 0.07, this.roll, 'YXZ');
    this.#scrollQuat.copy(fr.q).multiply(this.#tmpQ.setFromEuler(this.#tmpE));

    const cam = this.camera;
    if (this.mode === 'scroll') {
      cam.position.copy(this.#scrollPos);
      cam.quaternion.copy(this.#scrollQuat);
    } else {
      const t = this.flight.t;
      const to = this.mode === 'toScroll' ? { pos: this.#scrollPos, quat: this.#scrollQuat } : this.toPose;
      if (this.mode === 'focus') {
        cam.position.copy(this.toPose.pos);
        cam.quaternion.copy(this.toPose.quat);
      } else {
        cam.position.lerpVectors(this.fromPose.pos, to.pos, t);
        cam.quaternion.slerpQuaternions(this.fromPose.quat, to.quat, t);
        // Swoop: pull back a little mid-flight for a more cinematic arc.
        const back = this.#tmpV.set(0, 0, 1).applyQuaternion(cam.quaternion);
        cam.position.addScaledVector(back, Math.sin(Math.PI * t) * this.flight.swoop);
      }
    }

    // Velocity from actual camera motion, signed by direction of travel.
    const moved = this.#tmpV.subVectors(cam.position, this.prevCamPos);
    const speed = dt > 0 ? moved.length() / dt : 0;
    const dirSign = Math.sign(moved.dot(fr.f)) || 1;
    this.prevCamPos.copy(cam.position);
    const vT = this.reduced ? 0 : dirSign * Math.min(1, speed / 55);
    this.vel += (vT - this.vel) * (1 - Math.exp(-dt * (Math.abs(vT) > Math.abs(this.vel) ? 6 : 3)));
    if (Math.abs(this.vel) < 1e-4) this.vel = 0;
    sh.uVel.value = this.vel;

    // FOV opens up slightly with speed.
    const fov = this.baseFov + Math.abs(this.vel) * 9;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }

    this.#updatePalette();
    this.dust.material.uniforms.uCam.value.copy(cam.position);

    // Items: visibility, lazy textures, drift, hover
    const camS = this.camS;
    for (const it of this.items) {
      const rel = it.s - camS;
      const focusedOrNear = it === this.focused;
      it.camDist = it.mesh.position.distanceTo(cam.position);
      const vis = focusedOrNear || (rel > -10 && rel < 75);
      it.mesh.visible = vis;
      if (rel > -15 && rel < 85) this.#want(it);
      else if ((rel < -35 || rel > 140) && it !== this.focused) this.#unwant(it);
      if (!vis) continue;

      let px = it.base.x, py = it.base.y, pz = it.base.z;
      if (it.role === 'ring') {
        const ang = (it.k / it.count) * Math.PI * 2 + (this.reduced ? 0 : time * 0.045);
        const f = it.ringFrame;
        const c = it.ringCenter;
        const cx = Math.cos(ang) * it.ringR[0], cy = Math.sin(ang) * it.ringR[1];
        const cz = Math.sin(ang * 2 + time * 0.3) * 1.2;
        px = c.x + f.r.x * cx + f.u.x * cy - f.f.x * cz;
        py = c.y + f.r.y * cx + f.u.y * cy - f.f.y * cz;
        pz = c.z + f.r.z * cx + f.u.z * cy - f.f.z * cz;
      }
      const dAmp = this.reduced || it === this.focused ? 0 : it.drift;
      if (dAmp) {
        px += Math.sin(time * 0.35 + it.seed) * dAmp;
        py += Math.cos(time * 0.29 + it.seed * 1.7) * dAmp * 0.7;
        pz += Math.sin(time * 0.23 + it.seed * 0.6) * dAmp * 0.5;
      }
      it.mesh.position.set(px, py, pz);
      if (it.hover > 0.001) {
        const toCam = this.#tmpV.subVectors(cam.position, it.mesh.position).normalize();
        it.mesh.position.addScaledVector(toCam, it.hover * 0.9);
      }
      it.uniforms.uHover.value = it.hover;
    }

    if (this.mode === 'scroll' && this.pointerActive && !this.mobile) this.#setHovered(this.pick());

    this.renderer.render(this.scene, cam);
    this.#adaptQuality(dt);
  }

  // Lower the pixel ratio when frames take too long.
  #adaptQuality(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    if (avg > 1 / 45 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.25);
    } else if (avg < 1 / 58 && this.dpr < this.maxDpr) {
      this.dpr = Math.min(this.maxDpr, this.dpr + 0.25);
    } else return;
    this.renderer.setPixelRatio(this.dpr);
    this.resize(this.width, this.height);
  }

  /* ---------- for the journey map */

  mapSamples(n = 160) {
    const out = [];
    const s0 = this.stations[0].s - 4, s1 = this.stations[this.stations.length - 1].s + 4;
    const tmp = new V3();
    for (let i = 0; i <= n; i++) {
      const s = lerp(s0, s1, i / n);
      this.pointAt(s, tmp);
      out.push({ s, x: tmp.x });
    }
    return { samples: out, s0, s1 };
  }
}

export { easeInOutSine, clamp, lerp };
