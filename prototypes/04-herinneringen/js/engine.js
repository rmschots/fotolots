// The memory field: one persistent GPGPU particle system that morphs between
// forms (photos, logo, dust, constellation), plus a star backdrop and bloom.
import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  simPositionShader, simVelocityShader, pointsVertex, pointsFragment,
  starsVertex, starsFragment, backdropVertex, backdropFragment,
} from './shaders.js';

const CAM_Z = 6.5;
const FOV = 40;

export class MemoryField {
  constructor(canvas, { size, reducedMotion, coarse }) {
    this.canvas = canvas;
    this.S = size;
    this.N = size * size;
    this.reducedMotion = reducedMotion;
    this.coarse = coarse;
    this.time = 0;
    this.paused = false;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = this.maxPixelRatio;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(this.pixelRatio);
    renderer.setClearColor(0x02030a, 1);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    this.camera.position.set(0, 0, CAM_Z);
    this.cam = { x: 0, y: 0, z: CAM_Z, lookX: 0, lookY: 0 };
    this.parallax = new THREE.Vector2();
    this.parallaxTarget = new THREE.Vector2();

    this.rot = { yaw: 0.4, pitch: 0.12 };
    this.rotMatrix = new THREE.Matrix3();
    this._m4 = new THREE.Matrix4();
    this._euler = new THREE.Euler(0, 0, 0, 'XYZ');

    this.mouse = { world: new THREE.Vector3(99, 99, 0), prev: null, vel: new THREE.Vector3(), strength: 0, active: false };
    this._ray = new THREE.Raycaster();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._ndc = new THREE.Vector2();

    this.formOld = null;
    this.formNew = null;
    this.morphEnd = -1;

    this.initUniforms();
    this.initSimulation();
    this.initPoints();
    this.initBackdrop();
    this.initStars();
    this.initComposer();
    this.resize();

    this.frameTimes = [];
    this.lastQualityCheck = 0;
  }

  initUniforms() {
    const blank = new THREE.DataTexture(new Float32Array(4 * this.N), this.S, this.S, THREE.RGBAFormat, THREE.FloatType);
    blank.needsUpdate = true;
    this.blank = blank;
    // One set of uniform objects shared by the simulation and the renderer.
    this.shared = {
      uTargetOld: { value: blank },
      uTargetNew: { value: blank },
      uAltNew: { value: blank },
      uHasAlt: { value: 0 },
      uTime: { value: 0 },
      uMorphStart: { value: -100 },
      uMorphDur: { value: 1 },
      uMaxDelay: { value: 0 },
      uFocusMix: { value: 0 },
      uFocusRadius: { value: 4 },
      uFocus: { value: new THREE.Vector3() },
      uRot: { value: this.rotMatrix },
      uOffset: { value: new THREE.Vector3() },
      uHover: { value: -1 },
      uHoverMix: { value: 0 },
      uCenters: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) },
    };
  }

  initSimulation() {
    const { S, N } = this;
    const gpu = new GPUComputationRenderer(S, S, this.renderer);
    if (!this.renderer.extensions.has('EXT_color_buffer_float')) gpu.setDataType(THREE.HalfFloatType);
    const pos0 = gpu.createTexture();
    const vel0 = gpu.createTexture();
    const p = pos0.image.data;
    for (let i = 0; i < N; i++) {
      // start as a wide, deep cloud of dust
      const r = 3 + Math.random() * 6;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      p[i * 4] = r * Math.sin(b) * Math.cos(a) * 1.6;
      p[i * 4 + 1] = r * Math.cos(b);
      p[i * 4 + 2] = r * Math.sin(b) * Math.sin(a) - 4;
      p[i * 4 + 3] = 1;
    }
    this.posVar = gpu.addVariable('tPos', simPositionShader, pos0);
    this.velVar = gpu.addVariable('tVel', simVelocityShader, vel0);
    gpu.setVariableDependencies(this.posVar, [this.posVar, this.velVar]);
    gpu.setVariableDependencies(this.velVar, [this.posVar, this.velVar]);

    this.simUniforms = {
      uDelta: { value: 1 / 60 },
      uSpring: { value: 14 },
      uDamping: { value: 0.9 },
      uMotion: { value: this.reducedMotion ? 0.12 : 1 },
      uAmbient: { value: 0.6 },
      uScatter: { value: 0 },
      uMouse: { value: this.mouse.world },
      uMouseVel: { value: this.mouse.vel },
      uMouseStrength: { value: 0 },
      uMouseRadius: { value: 0.45 },
    };
    Object.assign(this.velVar.material.uniforms, this.shared, this.simUniforms);
    this.posVar.material.uniforms.uDelta = this.simUniforms.uDelta;
    const err = gpu.init();
    if (err) throw new Error(err);
    this.gpu = gpu;
  }

  initPoints() {
    const { S, N } = this;
    const geo = new THREE.BufferGeometry();
    const refs = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      refs[i * 2] = ((i % S) + 0.5) / S;
      refs[i * 2 + 1] = (Math.floor(i / S) + 0.5) / S;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aRef', new THREE.BufferAttribute(refs, 2));
    this.pointUniforms = {
      ...this.shared,
      tPos: { value: null },
      uColOld: { value: this.blank },
      uColNew: { value: this.blank },
      uFocal: { value: 500 },
      uSizeMul: { value: 1 },
      uMaxSize: { value: 64 },
      uAlpha: { value: 1 },
      uClusterDim: { value: new Float32Array(10) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.pointUniforms,
      vertexShader: pointsVertex,
      fragmentShader: pointsFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.scene.add(this.points);
  }

  initBackdrop() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.backdropUniforms = { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uWarm: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.backdropUniforms,
      vertexShader: backdropVertex,
      fragmentShader: backdropFragment,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    this.scene.add(mesh);
  }

  initStars() {
    const n = this.coarse ? 1200 : 2600;
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const seed = new Float32Array(n);
    const color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 25 + Math.random() * 45;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(b) * Math.cos(a);
      pos[i * 3 + 1] = r * Math.cos(b);
      pos[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
      size[i] = 1 + Math.pow(Math.random(), 4) * 4;
      seed[i] = Math.random();
      const warm = Math.random() < 0.15;
      color.set(warm ? [1, 0.75, 0.5] : [0.6, 0.7, 1], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    this.starUniforms = { uTime: { value: 0 }, uPixelRatio: { value: this.pixelRatio } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: starsVertex,
      fragmentShader: starsFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.renderOrder = 1;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  initComposer() {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.84);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  /** Visible size of the z = 0 plane in world units. */
  viewSize() {
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
    return { w: h * this.camera.aspect, h };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const focal = (h * this.pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    this.pointUniforms.uFocal.value = focal;
    this.pointUniforms.uMaxSize.value = 72 * this.pixelRatio;
    this.backdropUniforms.uRes.value.set(w, h);
    this.starUniforms.uPixelRatio.value = this.pixelRatio;
    // mouse radius relative to the visible area
    this.simUniforms.uMouseRadius.value = Math.max(0.32, this.viewSize().h * 0.085);
  }

  makeTexture(data) {
    const t = new THREE.DataTexture(data, this.S, this.S, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  /**
   * Morph to a new form ({ pos, col, alt?, centers? } arrays).
   * opts: dur, maxDelay, focus (Vector3-like), focusMix, ambient, spring.
   */
  morph(data, opts = {}) {
    const rm = this.reducedMotion;
    const form = {
      pos: this.makeTexture(data.pos),
      col: this.makeTexture(data.col),
      alt: data.alt ? this.makeTexture(data.alt) : null,
      centers: data.centers || null,
    };
    if (this.formOld && this.formOld !== this.formNew) this.disposeForm(this.formOld);
    this.formOld = this.formNew;
    this.formNew = form;

    const u = this.shared;
    const p = this.pointUniforms;
    if (this.formOld) {
      u.uTargetOld.value = this.formOld.pos;
      p.uColOld.value = this.formOld.col;
    } else {
      u.uTargetOld.value = form.pos;
      p.uColOld.value = form.col;
    }
    u.uTargetNew.value = form.pos;
    p.uColNew.value = form.col;
    u.uHasAlt.value = form.alt ? 1 : 0;
    u.uAltNew.value = form.alt || this.blank;
    if (form.centers) form.centers.forEach((c, i) => u.uCenters.value[i].set(c[0], c[1], c[2]));

    const dur = rm ? Math.min(opts.dur ?? 1.6, 0.9) : opts.dur ?? 1.6;
    const maxDelay = rm ? 0.25 : opts.maxDelay ?? 0.9;
    u.uMorphDur.value = dur;
    u.uMaxDelay.value = maxDelay;
    u.uMorphStart.value = this.time;
    u.uFocusMix.value = opts.focusMix ?? 0;
    if (opts.focus) u.uFocus.value.set(opts.focus.x ?? opts.focus[0], opts.focus.y ?? opts.focus[1], opts.focus.z ?? opts.focus[2] ?? 0);
    u.uFocusRadius.value = opts.focusRadius ?? 4;
    this.ambientTarget = opts.ambient ?? 0.06;
    this.springTarget = opts.spring ?? 15;
    this.morphEnd = this.time + dur + maxDelay + 0.05;
  }

  disposeForm(f) {
    f.pos.dispose();
    f.col.dispose();
    if (f.alt) f.alt.dispose();
  }

  setRotation(yaw, pitch) {
    this.rot.yaw = yaw;
    this.rot.pitch = pitch;
  }

  /** World position of a rotating (constellation) point, offset included. */
  rotated(p, out = new THREE.Vector3()) {
    return out.set(p[0], p[1], p[2]).applyMatrix3(this.rotMatrix).add(this.shared.uOffset.value);
  }

  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height, z: p.z };
  }

  /** Screen rect of a world-space rect on the z = 0 plane (for hit areas). */
  screenRect(r) {
    const off = this.shared.uOffset.value;
    const cam = this.camera;
    const saved = cam.position.clone();
    cam.position.set(0, 0, CAM_Z);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const a = this.project(new THREE.Vector3(r.cx - r.w / 2 + off.x, r.cy + r.h / 2 + off.y, 0));
    const b = this.project(new THREE.Vector3(r.cx + r.w / 2 + off.x, r.cy - r.h / 2 + off.y, 0));
    cam.position.copy(saved);
    return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y };
  }

  pointer(x, y) {
    this._ndc.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.parallaxTarget.set(this._ndc.x, this._ndc.y);
    this._ray.setFromCamera(this._ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this._ray.ray.intersectPlane(this._plane, hit)) {
      const m = this.mouse;
      if (m.prev && this._lastPointerTime) {
        const dt = Math.max(0.008, (performance.now() - this._lastPointerTime) / 1000);
        const vx = (hit.x - m.prev.x) / dt;
        const vy = (hit.y - m.prev.y) / dt;
        m.vel.x += (Math.max(-12, Math.min(12, vx)) - m.vel.x) * 0.5;
        m.vel.y += (Math.max(-12, Math.min(12, vy)) - m.vel.y) * 0.5;
        const speed = Math.hypot(vx, vy);
        m.strength = Math.min(1, Math.max(m.strength, 0.25 + speed * 0.3));
      }
      m.prev = hit.clone();
      m.world.copy(hit);
      m.active = true;
      this._lastPointerTime = performance.now();
    }
  }

  pointerLeave() {
    this.mouse.active = false;
    this.mouse.prev = null;
  }

  update(dtRaw) {
    const dt = Math.min(dtRaw, 1 / 30);
    this.time += dt;
    const u = this.shared;
    u.uTime.value = this.time;
    this.simUniforms.uDelta.value = dt;

    // ease simulation parameters
    const sim = this.simUniforms;
    const amb = this.ambientTarget ?? 0.6;
    sim.uAmbient.value += (amb - sim.uAmbient.value) * Math.min(1, dt * 2);
    sim.uSpring.value += ((this.springTarget ?? 14) - sim.uSpring.value) * Math.min(1, dt * 3);

    // finish a morph: the new form becomes the old one
    if (this.morphEnd > 0 && this.time > this.morphEnd) {
      this.morphEnd = -1;
      if (this.formOld && this.formOld !== this.formNew) this.disposeForm(this.formOld);
      this.formOld = this.formNew;
      u.uTargetOld.value = this.formNew.pos;
      this.pointUniforms.uColOld.value = this.formNew.col;
    }

    // pointer wind decays when the pointer rests
    const m = this.mouse;
    m.strength *= Math.pow(0.12, dt);
    m.vel.multiplyScalar(Math.pow(0.1, dt));
    sim.uMouseStrength.value = m.active ? m.strength : m.strength * 0.5;

    // constellation rotation
    this._euler.set(this.rot.pitch, this.rot.yaw, 0, 'XYZ');
    this._m4.makeRotationFromEuler(this._euler);
    this.rotMatrix.setFromMatrix4(this._m4);
    this.stars.rotation.set(this.rot.pitch * 0.25, this.rot.yaw * 0.25 + this.time * 0.004, 0);

    // camera: gentle parallax towards the pointer
    if (!this.reducedMotion && !this.coarse) {
      this.parallax.lerp(this.parallaxTarget, Math.min(1, dt * 2.5));
    }
    const c = this.cam;
    this.camera.position.set(c.x + this.parallax.x * 0.32, c.y + this.parallax.y * 0.2, c.z);
    this.camera.lookAt(c.lookX, c.lookY, 0);

    this.backdropUniforms.uTime.value = this.time;
    this.starUniforms.uTime.value = this.time;
  }

  render(dtRaw) {
    if (this.paused) return;
    this.update(dtRaw);
    this.gpu.compute();
    this.pointUniforms.tPos.value = this.gpu.getCurrentRenderTarget(this.posVar).texture;
    this.composer.render();
    this.adaptQuality(dtRaw);
  }

  // Lower the pixel ratio (then bloom) when frames get slow.
  adaptQuality(dt) {
    if (this.time < 3 || dt > 0.2) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    this.frameTimes.length = 0;
    if (median > 1 / 42) {
      if (this.pixelRatio > 1.01) {
        this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
        this.resize();
      } else if (this.bloom.enabled) {
        this.bloom.enabled = false;
      }
    }
  }
}
