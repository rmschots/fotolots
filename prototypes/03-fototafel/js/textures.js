// Canvas-drawn textures: oak table, photo prints (front + handwritten back), kraft envelopes,
// the letter, business card, gift voucher, the ink stamp and the window light "cookie".
import * as THREE from 'three';

export const HAND = '"Caveat", "Segoe Print", cursive';
export const SERIF = '"Fraunces", Georgia, serif';
export const SANS = '"DM Sans", system-ui, sans-serif';
export const INK_BLUE = '#2c3561';
export const INK = '#2a2420';
export const TERRA = '#b0502e';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  return [c, c.getContext('2d')];
}

let maxAniso = 4;
export function setMaxAnisotropy(v) { maxAniso = Math.min(8, v); }

export function toTexture(canvas, { srgb = true, repeat = null, mipmaps = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = mipmaps;
  if (!mipmaps) t.minFilter = THREE.LinearFilter;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.needsUpdate = true;
  return t;
}

// ---------- small helpers ----------

let noiseCanvas = null;
function noisePattern(ctx) {
  if (!noiseCanvas) {
    const [c, g] = makeCanvas(160, 160);
    const img = g.createImageData(160, 160);
    const r = rng(7);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (r() - 0.5) * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    noiseCanvas = c;
  }
  return ctx.createPattern(noiseCanvas, 'repeat');
}

function paperGrain(ctx, w, h, alpha = 0.05, mode = 'overlay') {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = noisePattern(ctx);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawCover(ctx, img, x, y, w, h, focusY = 0.45) {
  const iw = img.width, ih = img.height;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s, sh = h / s;
  const sx = (iw - sw) / 2;
  const sy = Math.min(ih - sh, Math.max(0, (ih - sh) * focusY));
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapLines(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Slightly irregular handwriting: per-line jitter of angle and baseline.
function handText(ctx, text, x, y, r, { size, color = INK_BLUE, align = 'left', weight = 500, rot = 0 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${HAND}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.translate(x, y);
  ctx.rotate(rot + (r() - 0.5) * 0.03);
  ctx.globalAlpha = 0.92;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------- oak table ----------

export function drawWood(size = 2048, seed = 3) {
  const r = rng(seed);
  const [c, ctx] = makeCanvas(size, size);
  const planks = 6;
  const ph = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const hue = 32 + r() * 5;
    const sat = 24 + r() * 9;
    const lit = 70 + r() * 6;
    const grad = ctx.createLinearGradient(0, y0, size, y0 + ph);
    grad.addColorStop(0, `hsl(${hue} ${sat}% ${lit}%)`);
    grad.addColorStop(0.5, `hsl(${hue + 1.5} ${sat + 3}% ${lit - 3}%)`);
    grad.addColorStop(1, `hsl(${hue - 1} ${sat}% ${lit + 1}%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, ph);

    // cathedral grain: wavy lines with a shared gaussian "flame"
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, size, ph);
    ctx.clip();
    const flames = 2 + Math.floor(r() * 2);
    const flameX = [], flameW = [], flameA = [];
    for (let f = 0; f < flames; f++) { flameX.push(r() * size); flameW.push(size * (0.12 + r() * 0.18)); flameA.push(ph * (0.25 + r() * 0.4)); }
    const lines = 70;
    for (let i = 0; i < lines; i++) {
      const base = y0 + (i / lines) * ph * 1.3 - ph * 0.15;
      const f1 = 0.002 + r() * 0.003, p1 = r() * 6.28, a1 = 2 + r() * 5;
      const darkness = r();
      ctx.strokeStyle = `rgba(${105 + darkness * 20}, ${70 + darkness * 10}, ${40}, ${0.05 + darkness * 0.1})`;
      ctx.lineWidth = 0.7 + r() * 2.2;
      ctx.beginPath();
      for (let x = -10; x <= size + 10; x += 12) {
        let y = base + Math.sin(x * f1 + p1) * a1;
        for (let f = 0; f < flames; f++) {
          const d = (x - flameX[f]) / flameW[f];
          y -= flameA[f] * Math.exp(-d * d) * (1 - i / lines * 0.6);
        }
        if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // pores
    ctx.fillStyle = 'rgba(90, 58, 32, 0.12)';
    for (let i = 0; i < 1400; i++) {
      const x = r() * size, y = y0 + r() * ph;
      ctx.fillRect(x, y, 2 + r() * 7, 0.8 + r() * 0.8);
    }
    // occasional knot
    if (r() < 0.45) {
      const kx = r() * size, ky = y0 + ph * (0.3 + r() * 0.4);
      for (let k = 10; k > 0; k--) {
        ctx.strokeStyle = `rgba(95, 60, 30, ${0.05 + (10 - k) * 0.012})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(kx, ky, k * 5.5, k * 2.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(80, 48, 24, .35)';
      ctx.beginPath(); ctx.ellipse(kx, ky, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // seam
    ctx.fillStyle = 'rgba(70, 44, 22, .55)';
    ctx.fillRect(0, y0, size, 2.5);
    ctx.fillStyle = 'rgba(255, 238, 214, .25)';
    ctx.fillRect(0, y0 + 2.5, size, 1.5);
  }
  // large soft colour variation
  for (let i = 0; i < 10; i++) {
    const x = r() * size, y = r() * size, rad = size * (0.15 + r() * 0.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() > 0.5;
    g.addColorStop(0, light ? 'rgba(255, 240, 215, .10)' : 'rgba(120, 80, 40, .07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  paperGrain(ctx, size, size, 0.05);

  // bump: grayscale, contrasty
  const [b, bctx] = makeCanvas(size / 2, size / 2);
  bctx.filter = 'grayscale(1) contrast(1.8) brightness(1.1)';
  bctx.drawImage(c, 0, 0, size / 2, size / 2);
  return { map: c, bump: b };
}

// ---------- photo prints ----------

export function printLayout(style, w, h) {
  // returns photo rect in units (x, y from top-left)
  if (style === 'polaroid') {
    const m = w * 0.065;
    return { x: m, y: m, w: w - 2 * m, h: h - m - h * 0.2, bottom: h * 0.2 };
  }
  if (style === 'border') {
    const m = Math.min(w, h) * 0.055;
    return { x: m, y: m, w: w - 2 * m, h: h - 2 * m };
  }
  return { x: 0, y: 0, w, h };
}

export function drawPrintFront(img, { style, w, h, ppu, caption, seed = 1 }) {
  const r = rng(seed);
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  ctx.fillStyle = style === 'polaroid' ? '#f7f4ec' : '#faf8f3';
  ctx.fillRect(0, 0, W, H);
  const L = printLayout(style, w, h);
  const px = L.x * ppu, py = L.y * ppu, pw = L.w * ppu, ph = L.h * ppu;
  if (img) drawCover(ctx, img, px, py, pw, ph);
  else { ctx.fillStyle = '#d8cbb8'; ctx.fillRect(px, py, pw, ph); }
  // soft inner edge, like emulsion on paper
  const g = ctx.createLinearGradient(px, py, px, py + ph);
  g.addColorStop(0, 'rgba(0,0,0,0.05)'); g.addColorStop(0.08, 'rgba(0,0,0,0)');
  g.addColorStop(0.92, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.06)');
  ctx.fillStyle = g;
  ctx.fillRect(px, py, pw, ph);
  if (style === 'polaroid') {
    ctx.strokeStyle = 'rgba(0,0,0,.08)';
    ctx.lineWidth = Math.max(1, ppu * 0.004);
    ctx.strokeRect(px, py, pw, ph);
    if (caption) {
      handText(ctx, caption, W / 2, py + ph + L.bottom * ppu * 0.62, r, { size: Math.round(L.bottom * ppu * 0.52), align: 'center', rot: (r() - 0.5) * 0.06 });
    }
  }
  paperGrain(ctx, W, H, 0.035);
  return c;
}

const DOODLES = {
  Huwelijk(ctx, s) { // heart
    ctx.beginPath();
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s * 0.9, -s * 0.2, -s * 0.35, -s * 0.85, 0, -s * 0.3);
    ctx.bezierCurveTo(s * 0.35, -s * 0.85, s * 0.9, -s * 0.2, 0, s * 0.35);
    ctx.stroke();
  },
  Familie(ctx, s) { // little sun
    ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45); ctx.lineTo(Math.cos(a) * s * 0.7, Math.sin(a) * s * 0.7); ctx.stroke();
    }
  },
  Feest(ctx, s) { // star
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? s * 0.28 : s * 0.65;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.stroke();
  },
  Passie(ctx, s) { // spiral flourish
    ctx.beginPath();
    for (let t = 0; t < 14; t += 0.2) {
      const rr = s * 0.05 * t;
      ctx[t ? 'lineTo' : 'moveTo'](Math.cos(t) * rr, Math.sin(t) * rr);
    }
    ctx.stroke();
  },
};

function circleStamp(ctx, x, y, rad, rot, color = TERRA, top = 'FOTOLOTS', bottom = 'BRUGGE') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = rad * 0.06;
  ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = rad * 0.025;
  ctx.beginPath(); ctx.arc(0, 0, rad * 0.78, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `700 ${rad * 0.22}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const draw = (txt, start, dir) => {
    const chars = [...txt];
    const step = 0.26;
    chars.forEach((ch, i) => {
      const a = start + dir * (i - (chars.length - 1) / 2) * step;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -rad * 0.89 * dir);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  };
  draw(top, 0, 1);
  ctx.save(); ctx.rotate(Math.PI); draw(bottom, 0, 1); ctx.restore();
  ctx.font = `italic 500 ${rad * 0.42}px ${SERIF}`;
  ctx.fillText('★', 0, rad * 0.02);
  ctx.restore();
}

export function drawPrintBack({ w, h, ppu, title, type, index, total, seed = 1, note }) {
  const r = rng(seed * 13 + 5);
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  ctx.save();
  // rotated 180 so it reads correctly after flipping the print around its vertical axis
  ctx.translate(W, H);
  ctx.rotate(Math.PI);
  ctx.fillStyle = '#f2ece1';
  ctx.fillRect(0, 0, W, H);
  // faint photo-paper backprint
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = INK;
  ctx.font = `600 ${Math.round(H * 0.035)}px ${SANS}`;
  ctx.rotate(-0.35);
  for (let y = -H; y < H * 2; y += H * 0.09) {
    ctx.fillText('FOTOLOTS · FOTOGRAFIE · BRUGGE · FOTOLOTS · FOTOGRAFIE · BRUGGE ·', -W, y);
  }
  ctx.restore();

  const s = Math.min(W, H);
  const pad = s * 0.1;
  const big = Math.round(s * 0.17);
  // title, wrapped
  ctx.font = `600 ${big}px ${HAND}`;
  const lines = wrapLines(ctx, title, W - pad * 2.4);
  let y = pad + big;
  lines.forEach((ln) => {
    handText(ctx, ln, pad, y, r, { size: big, weight: 600, rot: -0.03 });
    y += big * 0.95;
  });
  handText(ctx, `~ ${type} ~`, pad, y + big * 0.15, r, { size: Math.round(big * 0.62), color: '#4b4a68', rot: -0.02 });
  const NOTES = {
    Huwelijk: 'van de eerste koffie tot de laatste dans',
    Familie: 'niet saai, gewoon zoals je bent',
    Feest: 'ongedwongen, zonder poseren',
    Passie: 'je passie, met karakter in beeld',
    Fotolots: 'pak gerust een foto vast, draai hem om, gooi hem weg',
  };
  const msg = NOTES[type];
  if (msg) {
    const ms = Math.round(big * 0.5);
    ctx.font = `500 ${ms}px ${HAND}`;
    let ny = y + big * 1.05;
    for (const ln of wrapLines(ctx, msg, W - pad * 2.2)) {
      if (ny > H - pad * 2.2) break;
      handText(ctx, ln, pad, ny, r, { size: ms, color: INK_BLUE, rot: -0.015 });
      ny += ms * 1.1;
    }
  }
  handText(ctx, note || `foto ${index} van ${total}`, pad, H - pad * 0.9, r, { size: Math.round(big * 0.5), color: '#5a5650', rot: 0.01 });
  // doodle
  ctx.save();
  ctx.translate(W - pad * 1.8, y + big * 0.05);
  ctx.rotate((r() - 0.5) * 0.5);
  ctx.strokeStyle = TERRA;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = Math.max(1.5, s * 0.012);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  (DOODLES[type] || DOODLES.Passie)(ctx, s * 0.14);
  ctx.restore();
  circleStamp(ctx, W - pad * 1.9, H - pad * 1.9, s * 0.13, -0.3 + r() * 0.3);
  ctx.restore();
  paperGrain(ctx, W, H, 0.05);
  return c;
}

export function drawPaperEdge(color = '#f3efe6') {
  const [c, ctx] = makeCanvas(8, 8);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 8, 8);
  return c;
}

// ---------- kraft envelope ----------

function kraftBase(ctx, W, H, r, base = [184, 140, 94]) {
  ctx.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  ctx.fillRect(0, 0, W, H);
  // fibres
  for (let i = 0; i < W * H / 260; i++) {
    const light = r() > 0.5;
    ctx.strokeStyle = light ? `rgba(230, 196, 150, ${0.08 + r() * 0.12})` : `rgba(110, 76, 44, ${0.06 + r() * 0.12})`;
    ctx.lineWidth = 0.6 + r() * 0.9;
    const x = r() * W, y = r() * H, a = r() * Math.PI, l = 3 + r() * 10;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  const g = ctx.createRadialGradient(W * 0.4, H * 0.4, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(255, 230, 190, .1)');
  g.addColorStop(1, 'rgba(80, 50, 20, .18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  paperGrain(ctx, W, H, 0.06);
}

export function drawEnvelopeBody({ w, h, ppu, label, sub, seed = 1, flapDepth }) {
  const r = rng(seed * 31 + 7);
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  kraftBase(ctx, W, H, r);
  // side and bottom flaps (fold lines)
  const meetY = H * 0.52;
  ctx.lineWidth = Math.max(1.2, ppu * 0.006);
  const fold = (pts, dark) => {
    ctx.strokeStyle = dark ? 'rgba(90, 58, 30, .45)' : 'rgba(255, 228, 188, .35)';
    ctx.beginPath();
    pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.stroke();
  };
  fold([[0, H], [W * 0.5, meetY], [W, H]], true);
  fold([[0, H + 2], [W * 0.5, meetY + 2], [W, H + 2]], false);
  // shade bottom flap slightly
  ctx.fillStyle = 'rgba(255, 232, 196, .07)';
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W * 0.5, meetY); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  // opening shadow under the flap hinge
  const sh = ctx.createLinearGradient(0, 0, 0, H * 0.06);
  sh.addColorStop(0, 'rgba(60, 36, 16, .35)');
  sh.addColorStop(1, 'rgba(60, 36, 16, 0)');
  ctx.fillStyle = sh;
  ctx.fillRect(0, 0, W, H * 0.06);

  // label sticker below the flap tip
  const lw = W * 0.56, lh = H * 0.27;
  const lx = W * 0.5, ly = H * (flapDepth + 0.08) + lh / 2;
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate(-0.035 + (r() - 0.5) * 0.04);
  ctx.shadowColor = 'rgba(60, 36, 16, .3)';
  ctx.shadowBlur = ppu * 0.02;
  ctx.shadowOffsetY = ppu * 0.006;
  ctx.fillStyle = '#f6f0e3';
  ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(176, 80, 46, .55)';
  ctx.lineWidth = Math.max(1, ppu * 0.004);
  ctx.strokeRect(-lw / 2 + lh * 0.08, -lh / 2 + lh * 0.08, lw - lh * 0.16, lh - lh * 0.16);
  ctx.font = `700 ${Math.round(lh * 0.5)}px ${HAND}`;
  ctx.fillStyle = INK_BLUE;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -lh * 0.06);
  ctx.font = `600 ${Math.round(lh * 0.17)}px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 36, 32, .72)';
  ctx.letterSpacing = `${Math.round(lh * 0.03)}px`;
  ctx.fillText(sub, 0, lh * 0.3);
  ctx.restore();
  return c;
}

export function drawEnvelopeFlap({ w, d, ppu, seed = 1 }) {
  const r = rng(seed * 17 + 3);
  const [c, ctx] = makeCanvas(w * ppu, d * ppu);
  const W = c.width, H = c.height;
  kraftBase(ctx, W, H, r, [178, 134, 88]);
  // edge shading towards the tip
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255, 230, 190, .1)');
  g.addColorStop(1, 'rgba(70, 44, 20, .12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // small wax-coloured seal near the tip
  ctx.save();
  ctx.translate(W / 2, H * 0.8);
  const sr = H * 0.11;
  const sg = ctx.createRadialGradient(-sr * 0.3, -sr * 0.3, sr * 0.1, 0, 0, sr);
  sg.addColorStop(0, '#c9643f');
  sg.addColorStop(1, '#8e3d21');
  ctx.fillStyle = sg;
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, rr = sr * (0.92 + r() * 0.12);
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 180, .35)';
  ctx.lineWidth = sr * 0.08;
  ctx.beginPath(); ctx.arc(0, 0, sr * 0.62, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 220, 196, .75)';
  ctx.font = `italic 600 ${sr * 0.9}px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('f', 0, sr * 0.05);
  ctx.restore();
  return c;
}

// ---------- letter (Over mij) ----------

export function drawLetter({ w, h, ppu, photo, about }) {
  const r = rng(99);
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  ctx.fillStyle = '#f8f3e8';
  ctx.fillRect(0, 0, W, H);
  // ruled lines
  const lineGap = H * 0.052;
  const top = H * 0.2;
  ctx.strokeStyle = 'rgba(90, 120, 150, .16)';
  ctx.lineWidth = Math.max(1, ppu * 0.003);
  for (let y = top; y < H - H * 0.05; y += lineGap) {
    ctx.beginPath(); ctx.moveTo(W * 0.06, y); ctx.lineTo(W * 0.94, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(176, 80, 46, .25)';
  ctx.beginPath(); ctx.moveTo(W * 0.12, 0); ctx.lineTo(W * 0.12, H); ctx.stroke();
  // fold crease
  const fg = ctx.createLinearGradient(0, H * 0.48, 0, H * 0.52);
  fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, 'rgba(90, 70, 50, .08)'); fg.addColorStop(0.52, 'rgba(255,255,255,.4)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fg;
  ctx.fillRect(0, H * 0.48, W, H * 0.04);

  // photo with washi tape
  const pw = W * 0.42, ph = pw * 1.28;
  ctx.save();
  ctx.translate(W * 0.73, H * 0.205);
  ctx.rotate(0.06);
  ctx.shadowColor = 'rgba(60, 40, 20, .35)';
  ctx.shadowBlur = ppu * 0.04;
  ctx.shadowOffsetY = ppu * 0.012;
  ctx.fillStyle = '#fff';
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.shadowColor = 'transparent';
  const m = pw * 0.06;
  if (photo) drawCover(ctx, photo, -pw / 2 + m, -ph / 2 + m, pw - 2 * m, ph - m * 2 - ph * 0.1, 0.25);
  ctx.font = `600 ${Math.round(ph * 0.07)}px ${HAND}`;
  ctx.fillStyle = INK_BLUE;
  ctx.textAlign = 'center';
  ctx.fillText('ik, met camera', 0, ph / 2 - m * 0.9);
  // tape
  ctx.rotate(-0.12);
  ctx.fillStyle = 'rgba(160, 176, 140, .72)';
  ctx.fillRect(-pw * 0.28, -ph / 2 - ph * 0.06, pw * 0.56, ph * 0.12);
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  for (let i = 0; i < 6; i++) ctx.fillRect(-pw * 0.28 + i * pw * 0.1, -ph / 2 - ph * 0.06, pw * 0.04, ph * 0.12);
  ctx.restore();

  // handwriting
  const tsize = Math.round(H * 0.075);
  handText(ctx, 'Over mij', W * 0.08, H * 0.12, r, { size: tsize, color: TERRA, weight: 700, rot: -0.04 });
  const bsize = Math.round(lineGap * 0.78);
  ctx.font = `500 ${bsize}px ${HAND}`;
  const paras = about.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  let y = top + lineGap * 1 - lineGap * 0.18;
  let li = 0;
  const maxLines = Math.floor((H * 0.88 - top) / lineGap);
  outer: for (const p of paras.slice(0, 4)) {
    const narrow = y < H * 0.43;
    const lines = wrapLines(ctx, p.replace(/\n/g, ' '), (narrow ? W * 0.4 : W * 0.78));
    for (const ln of lines) {
      const avail = y < H * 0.43 ? W * 0.4 : W * 0.78;
      handText(ctx, ln, W * 0.15, y, r, { size: bsize, rot: -0.008 });
      y += lineGap; li++;
      if (li >= maxLines - 2) break outer;
      void avail;
    }
  }
  handText(ctx, '… lees verder', W * 0.15, y, r, { size: bsize, color: TERRA, weight: 600 });
  handText(ctx, 'Tot snel? Charlotte', W * 0.9, H * 0.955, r, { size: Math.round(bsize * 1.1), align: 'right', weight: 600, rot: -0.05 });
  paperGrain(ctx, W, H, 0.05);
  return c;
}

// ---------- business card ----------

export function drawCard({ w, h, ppu, logo, contact }) {
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  ctx.fillStyle = '#fbf9f4';
  ctx.fillRect(0, 0, W, H);
  paperGrain(ctx, W, H, 0.05);
  if (logo) {
    const lw = W * 0.5, lh = lw * (logo.height / logo.width);
    ctx.drawImage(logo, W * 0.02, H * 0.05, lw, lh);
  }
  ctx.fillStyle = TERRA;
  ctx.fillRect(W * 0.07, H * 0.6, W * 0.06, Math.max(2, H * 0.008));
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  const s = H * 0.072;
  ctx.font = `500 ${s * 1.05}px ${SANS}`;
  ctx.fillText(contact.phone, W * 0.07, H * 0.74);
  ctx.font = `400 ${s}px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 36, 32, .75)';
  ctx.fillText(contact.email, W * 0.07, H * 0.84);
  ctx.fillText('@' + contact.instagram + '  ·  Brugge', W * 0.07, H * 0.93);
  ctx.textAlign = 'right';
  ctx.font = `italic 400 ${s * 1.6}px ${SERIF}`;
  ctx.fillStyle = TERRA;
  ctx.fillText('hallo!', W * 0.93, H * 0.32);
  return c;
}

// ---------- gift voucher ----------

export function drawVoucher({ w, h, ppu, logo }) {
  const r = rng(42);
  const [c, ctx] = makeCanvas(w * ppu, h * ppu);
  const W = c.width, H = c.height;
  ctx.fillStyle = '#f5ecdc';
  ctx.fillRect(0, 0, W, H);
  // subtle pattern of dots
  ctx.fillStyle = 'rgba(176, 80, 46, .07)';
  for (let y = H * 0.05; y < H; y += H * 0.06) for (let x = W * 0.03 + ((y / (H * 0.06)) % 2) * W * 0.02; x < W; x += W * 0.04) {
    ctx.beginPath(); ctx.arc(x, y, H * 0.005, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(142, 61, 33, .7)';
  ctx.lineWidth = Math.max(1.5, H * 0.006);
  ctx.strokeRect(W * 0.04, H * 0.07, W * 0.92, H * 0.86);
  ctx.lineWidth = Math.max(1, H * 0.0025);
  ctx.strokeRect(W * 0.055, H * 0.095, W * 0.89, H * 0.81);
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.font = `italic 330 ${H * 0.22}px ${SERIF}`;
  ctx.fillText('Cadeaubon', W * 0.1, H * 0.42);
  ctx.font = `600 ${H * 0.05}px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 36, 32, .65)';
  ctx.letterSpacing = `${H * 0.012}px`;
  ctx.fillText('EEN WARME ERVARING CADEAU', W * 0.1, H * 0.53);
  ctx.letterSpacing = '0px';
  ctx.font = `500 ${H * 0.08}px ${HAND}`;
  ctx.fillStyle = INK_BLUE;
  ctx.fillText('voor: ..........................', W * 0.1, H * 0.7);
  ctx.fillText('van: ...........................', W * 0.1, H * 0.83);
  if (logo) {
    const lw = W * 0.3, lh = lw * (logo.height / logo.width);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(logo, W * 0.64, H * 0.6, lw, lh);
    ctx.globalAlpha = 1;
  }
  void r;
  paperGrain(ctx, W, H, 0.05);
  return c;
}

// ---------- ink stamp ----------

export function drawStampInk(logo, { w = 1024, color = '#2b211c', seed = 5 } = {}) {
  const r = rng(seed);
  const h = Math.round(w * (logo.height / logo.width));
  const [c, ctx] = makeCanvas(w, h);
  ctx.drawImage(logo, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  // uneven ink: knock out speckles and a few dry streaks
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = 0.25 + r() * 0.75;
    const x = r() * w, y = r() * h, s = r() * 2.2 + 0.4;
    ctx.fillRect(x, y, s, s);
  }
  for (let i = 0; i < 14; i++) {
    ctx.globalAlpha = 0.08 + r() * 0.14;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(r() * w, r() * h);
    ctx.scale(40 + r() * 140, 10 + r() * 40);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

export function drawStampTop(logo) {
  // walnut top with a small paper index label, like a real rubber stamp
  const [c, ctx] = makeCanvas(512, 260);
  const g = ctx.createLinearGradient(0, 0, 512, 260);
  g.addColorStop(0, '#7a5338'); g.addColorStop(1, '#5e3f2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 260);
  ctx.strokeStyle = 'rgba(40, 24, 12, .25)';
  for (let y = 4; y < 260; y += 7) { ctx.lineWidth = 1 + (y % 3); ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(170, y + 6, 340, y - 6, 512, y + 2); ctx.stroke(); }
  ctx.save();
  ctx.translate(120, 196);
  ctx.rotate(-0.03);
  ctx.fillStyle = '#efe6d3';
  ctx.fillRect(-82, -26, 164, 52);
  ctx.beginPath(); ctx.rect(-82, -26, 164, 52); ctx.clip();
  if (logo) ctx.drawImage(logo, -84, -40, 168, 84);
  ctx.restore();
  paperGrain(ctx, 512, 260, 0.08);
  return c;
}

// ---------- window light cookie for the sun spot light ----------

export function drawWindowCookie(size = 1024) {
  const r = rng(11);
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const [win, w] = makeCanvas(size, size);
  w.fillStyle = '#000';
  w.fillRect(0, 0, size, size);
  // window: 3 x 2 panes
  const x0 = size * 0.14, y0 = size * 0.12, x1 = size * 0.9, y1 = size * 0.92;
  const bar = size * 0.022;
  const cols = 3, rows = 2;
  const pw = (x1 - x0 - bar * (cols - 1)) / cols;
  const ph = (y1 - y0 - bar * (rows - 1)) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const px = x0 + i * (pw + bar), py = y0 + j * (ph + bar);
    const g = w.createLinearGradient(px, py, px + pw, py + ph);
    g.addColorStop(0, '#fff6e8');
    g.addColorStop(1, '#ffe9cc');
    w.fillStyle = g;
    w.fillRect(px, py, pw, ph);
  }
  // sheer curtain on one side
  const cg = w.createLinearGradient(x0, 0, x0 + size * 0.3, 0);
  cg.addColorStop(0, 'rgba(0,0,0,.55)');
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  w.fillStyle = cg;
  w.fillRect(x0, y0, size * 0.3, y1 - y0);
  // plant on the sill: stems and leaves (silhouette)
  w.fillStyle = 'rgba(0,0,0,.92)';
  w.strokeStyle = 'rgba(0,0,0,.92)';
  w.lineCap = 'round';
  const leafAt = (x, y, len, ang) => {
    w.save();
    w.translate(x, y);
    w.rotate(ang);
    w.beginPath();
    w.moveTo(0, 0);
    w.quadraticCurveTo(len * 0.5, -len * 0.28, len, 0);
    w.quadraticCurveTo(len * 0.5, len * 0.28, 0, 0);
    w.fill();
    w.restore();
  };
  const stems = 7;
  for (let s = 0; s < stems; s++) {
    let x = size * (0.7 + r() * 0.12), y = y1 + size * 0.02;
    let ang = -Math.PI / 2 + (r() - 0.5) * 1.2;
    const len = size * (0.18 + r() * 0.2);
    w.lineWidth = size * 0.004;
    for (let k = 0; k < 6; k++) {
      const nx = x + Math.cos(ang) * len / 6, ny = y + Math.sin(ang) * len / 6;
      w.beginPath(); w.moveTo(x, y); w.lineTo(nx, ny); w.stroke();
      x = nx; y = ny;
      ang += (r() - 0.5) * 0.35;
      if (k > 1) leafAt(x, y, size * (0.035 + r() * 0.03), ang + (k % 2 ? 0.9 : -0.9) + (r() - 0.5) * 0.4);
    }
    leafAt(x, y, size * 0.05, ang);
  }
  ctx.filter = `blur(${Math.round(size * 0.011)}px)`;
  ctx.drawImage(win, 0, 0);
  ctx.filter = 'none';
  return c;
}
