// Full-screen aperture overlay used as the page transition: the blades close like a shutter,
// the view changes while it is dark, and the iris opens again.
import { gsap } from 'gsap';
import { reducedMotion } from './util.js';

const TAU = Math.PI * 2;

export class Iris {
  constructor(canvas, { blades = 9 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.N = blades;
    this.c = 1; // 0 = open, 1 = closed
    this.base = -0.35;
    this.resize = this.resize.bind(this);
    addEventListener('resize', this.resize);
    this.resize();
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(innerWidth * dpr);
    this.canvas.height = Math.round(innerHeight * dpr);
    this.draw(this.c);
  }

  /** Path of one blade: the part of a large disc beyond a chord at distance r. */
  bladePath(i, r, Rb, beta, phi) {
    const { ctx } = this;
    const a = (i * TAU) / this.N + phi;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, Rb, a - beta, a + beta);
    ctx.closePath();
    return a;
  }

  paintBlade(i, r, Rb, beta, phi) {
    const { ctx, dpr, cx, cy } = this;
    const a = this.bladePath(i, r, Rb, beta, phi);
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    // Light comes from the upper left: blades facing it are a touch brighter.
    const shade = 0.78 + 0.32 * (0.5 + 0.5 * Math.cos(a + 2.3));
    const g = ctx.createLinearGradient(cx + nx * r, cy + ny * r, cx + nx * (r + 260 * dpr), cy + ny * (r + 260 * dpr));
    const c0 = Math.round(38 * shade);
    const c1 = Math.round(22 * shade);
    g.addColorStop(0, `rgb(${c0 + 4},${c0},${c0 - 3})`);
    g.addColorStop(0.12, `rgb(${c1 + 3},${c1},${c1 - 2})`);
    g.addColorStop(1, 'rgb(9,8,7)');
    ctx.fillStyle = g;
    ctx.fill();
    // Machined edge catching warm light.
    const p1x = cx + Math.cos(a - beta) * Rb;
    const p1y = cy + Math.sin(a - beta) * Rb;
    const p2x = cx + Math.cos(a + beta) * Rb;
    const p2y = cy + Math.sin(a + beta) * Rb;
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.strokeStyle = `rgba(255,196,140,${0.1 + 0.18 * shade})`;
    ctx.lineWidth = 1.2 * dpr;
    ctx.stroke();
  }

  draw(c) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (c <= 0.001) {
      canvas.style.visibility = 'hidden';
      return;
    }
    canvas.style.visibility = 'visible';
    if (this.fadeMode) {
      ctx.fillStyle = `rgba(11,10,9,${c})`;
      ctx.fillRect(0, 0, W, H);
      return;
    }
    this.cx = W / 2;
    this.cy = H / 2;
    const Rmax = Math.hypot(W, H) / 2 * 1.02;
    const Rb = Rmax * 1.7;
    const r = Rmax * (1 - c);
    const beta = Math.acos(Math.min(1, r / Rb));
    const phi = this.base + c * 1.25;
    // Soft shadow the blades cast into the opening.
    if (c < 0.995) {
      const sh = ctx.createRadialGradient(this.cx, this.cy, r * 0.75, this.cx, this.cy, r * 1.08);
      sh.addColorStop(0, 'rgba(0,0,0,0)');
      sh.addColorStop(1, `rgba(0,0,0,${0.55 * Math.min(1, c * 4)})`);
      ctx.fillStyle = sh;
      ctx.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < this.N; i++) this.paintBlade(i, r, Rb, beta, phi);
    // The first blade tucks over the last one, like a real interleaved iris.
    ctx.save();
    this.bladePath(this.N - 1, r, Rb, beta, phi);
    ctx.clip();
    this.paintBlade(0, r, Rb, beta, phi);
    ctx.restore();
  }

  to(target, duration, ease) {
    gsap.killTweensOf(this);
    return new Promise((resolve) => {
      gsap.to(this, {
        c: target,
        duration,
        ease,
        onUpdate: () => this.draw(this.c),
        onComplete: resolve,
      });
    });
  }

  close(duration = 0.42) {
    this.fadeMode = reducedMotion();
    return this.to(1, this.fadeMode ? 0.2 : duration, this.fadeMode ? 'none' : 'power3.in');
  }

  open(duration = 0.75) {
    this.fadeMode = reducedMotion();
    return this.to(0, this.fadeMode ? 0.3 : duration, this.fadeMode ? 'none' : 'power3.out');
  }

  /** Close, run `whileClosed` in the dark, open again. */
  async transition(whileClosed, { close = 0.42, open = 0.75, hold = 70, onClosed } = {}) {
    await this.close(close);
    onClosed?.();
    await whileClosed?.();
    await new Promise((r) => setTimeout(r, hold));
    await this.open(open);
  }
}
