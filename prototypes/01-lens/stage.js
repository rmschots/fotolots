// One WebGL renderer behind the page; each view plugs in its own scene ("mode").
import * as THREE from 'three';
import { createBokeh } from './bokeh.js';
import { damp, reducedMotion } from './util.js';

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0b0a09, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.modes = {};
    this.mode = null;
    this.onFrame = null;
    this.maxDpr = innerWidth < 760 ? 1.5 : 2;
    this.dpr = Math.min(devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.last = performance.now();
    this.frameTimes = [];
    this.running = false;
    this.loop = this.loop.bind(this);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.last = performance.now();
    });
  }

  add(name, mode) {
    this.modes[name] = mode;
    mode.resize?.(innerWidth, innerHeight);
  }

  setMode(name) {
    const next = this.modes[name] || null;
    if (next === this.mode) return;
    this.mode?.exit?.();
    this.mode = next;
    this.mode?.enter?.();
    this.canvas.dataset.mode = name;
  }

  resize() {
    this.maxDpr = innerWidth < 760 ? 1.5 : this.maxDpr;
    this.renderer.setPixelRatio(Math.min(this.dpr, this.maxDpr));
    this.renderer.setSize(innerWidth, innerHeight, false);
    for (const m of Object.values(this.modes)) m.resize?.(innerWidth, innerHeight);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.loop);
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    if (document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.mode) return;
    this.mode.update?.(dt);
    this.mode.render(this.renderer);
    this.onFrame?.(dt);
    this.adapt(dt);
  }

  /** Lower the resolution once if the device can't keep up. */
  adapt(dt) {
    if (this.adapted) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    this.frameTimes.sort((a, b) => a - b);
    const median = this.frameTimes[45];
    this.frameTimes.length = 0;
    if (median > 1 / 45 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr * 0.7);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(innerWidth, innerHeight, false);
      for (const m of Object.values(this.modes)) m.resize?.(innerWidth, innerHeight);
    } else {
      this.adapted = true;
    }
  }
}

/** Calm drifting bokeh behind the text pages. */
export function createAmbient() {
  const small = innerWidth < 760;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0a09);
  const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 50);
  camera.position.z = 4.2;
  const bokeh = createBokeh({ count: small ? 22 : 42, spread: [11, 12], depth: [-6, -1], opacity: 0.13, size: [0.3, 1.1], seed: 21 });
  scene.add(bokeh.mesh);
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let scroll = 0;
  let time = 0;
  return {
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    update(dt) {
      const motion = reducedMotion() ? 0 : 1;
      time += dt * motion;
      scroll = damp(scroll, scrollY / innerHeight, 6, dt);
      pointer.sx = damp(pointer.sx, pointer.x * motion, 3, dt);
      pointer.sy = damp(pointer.sy, pointer.y * motion, 3, dt);
      const u = bokeh.uniforms;
      u.uTime.value = time;
      u.uScroll.value = scroll * 1.1;
      u.uParallax.value.set(-pointer.sx * 0.3, -pointer.sy * 0.2);
    },
    render(renderer) {
      renderer.render(scene, camera);
    },
    setPointer(x, y) { pointer.x = x; pointer.y = y; },
  };
}
