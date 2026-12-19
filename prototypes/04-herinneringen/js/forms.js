// Builds particle "forms": for every particle a target position + size and a
// colour, sampled from the pixels of a photo, the logo, or generated (dust,
// constellation). Everything is written into Float32Arrays of N * 4 that the
// engine uploads as data textures.

const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const imageCache = new Map();

/** Loads an image and returns its downscaled pixels ({ data, w, h }). */
export function loadPixels(url, maxDim = 420) {
  if (imageCache.has(url)) return imageCache.get(url);
  const promise = (async () => {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return { data, w, h, aspect: img.naturalWidth / img.naturalHeight };
  })();
  imageCache.set(url, promise);
  promise.catch(() => imageCache.delete(url));
  return promise;
}

function shuffled(n) {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

const gauss = () => {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

function samplePixel(img, u, v, out, brightness = 1) {
  const x = Math.min(img.w - 1, Math.max(0, (u * img.w) | 0));
  const y = Math.min(img.h - 1, Math.max(0, (v * img.h) | 0));
  const i = (y * img.w + x) * 4;
  out[0] = SRGB_TO_LINEAR[img.data[i]] * brightness;
  out[1] = SRGB_TO_LINEAR[img.data[i + 1]] * brightness;
  out[2] = SRGB_TO_LINEAR[img.data[i + 2]] * brightness;
  return 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
}

/** Fits an image of the given aspect into a box (contain), returns { w, h }. */
export function fitContain(aspect, maxW, maxH) {
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  return { w, h };
}

/**
 * A photo made of particles.
 * rect: { cx, cy, w, h } in world units. With cover the photo is cropped to
 * the rect (around focus), otherwise it is fitted inside it.
 */
export function photoForm(N, img, rect, opts = {}) {
  const { cover = false, focus = [0.5, 0.5], brightness = 1, depth = 0.22, feather = 0.07, dust = 0.05 } = opts;
  const pos = new Float32Array(N * 4);
  const col = new Float32Array(N * 4);
  let { cx, cy, w, h } = rect;
  let su0 = 0;
  let sv0 = 0;
  let suw = 1;
  let svh = 1;
  const ra = w / h;
  if (cover) {
    if (img.aspect > ra) {
      suw = ra / img.aspect;
      su0 = Math.min(1 - suw, Math.max(0, focus[0] - suw / 2));
    } else {
      svh = img.aspect / ra;
      sv0 = Math.min(1 - svh, Math.max(0, focus[1] - svh / 2));
    }
  } else {
    ({ w, h } = fitContain(img.aspect, w, h));
  }
  const aspect = w / h;
  const gridN = Math.floor(N * (1 - dust));
  const cols = Math.max(1, Math.round(Math.sqrt(gridN * aspect)));
  const rows = Math.max(1, Math.floor(gridN / cols));
  const cells = cols * rows;
  const spacing = w / cols;
  const perm = shuffled(N);
  const c = [0, 0, 0];
  const reach = Math.max(w, h);

  for (let k = 0; k < N; k++) {
    const idx = perm[k];
    const o = k * 4;
    if (idx < cells) {
      const i = idx % cols;
      const j = (idx / cols) | 0;
      const u = (i + 0.5 + (Math.random() - 0.5) * 0.6) / cols;
      const v = (j + 0.5 + (Math.random() - 0.5) * 0.6) / rows;
      const lum = samplePixel(img, su0 + u * suw, sv0 + v * svh, c, brightness);
      let x = cx + (u - 0.5) * w;
      let y = cy + (0.5 - v) * h;
      let z = (Math.sqrt(lum) - 0.5) * depth + (Math.random() - 0.5) * 0.015;
      let size = spacing * 1.7;
      let alpha = 1;
      // Feathered edges: near the border some points drift loose, so the
      // photo fades out like a memory instead of ending in a hard frame.
      const e = Math.min(u, 1 - u, v, 1 - v) / feather;
      if (e < 1 && Math.random() > e * e) {
        const f = 1 - e;
        const push = Math.pow(Math.random(), 1.5) * f * reach * 0.07;
        if (Math.min(u, 1 - u) < Math.min(v, 1 - v)) x += Math.sign(u - 0.5) * push;
        else y += Math.sign(0.5 - v) * push;
        z += (Math.random() - 0.5) * 0.5 * f;
        size *= 0.75;
        alpha = 0.55 + 0.45 * e;
      }
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      pos[o + 3] = size;
      col[o] = c[0];
      col[o + 1] = c[1];
      col[o + 2] = c[2];
      col[o + 3] = alpha;
    } else {
      // Loose dust floating around the memory.
      const a = Math.random() * Math.PI * 2;
      const r = 0.86 + Math.pow(Math.random(), 0.7) * 0.75;
      pos[o] = cx + Math.cos(a) * r * w * 0.62;
      pos[o + 1] = cy + Math.sin(a) * r * h * 0.62;
      pos[o + 2] = (Math.random() - 0.7) * 1.8;
      pos[o + 3] = spacing * (0.6 + Math.random() * 0.9);
      samplePixel(img, Math.random(), Math.random(), c, brightness * 1.4);
      col[o] = c[0] + 0.03;
      col[o + 1] = c[1] + 0.03;
      col[o + 2] = c[2] + 0.05;
      col[o + 3] = 0.35 + Math.random() * 0.5;
    }
  }
  return { pos, col, rect: { cx, cy, w, h } };
}

/** Pixels of the logo (SVG drawn white on a canvas), cropped to the ink. */
export async function loadLogoPixels(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const W = 1500;
  const H = 750;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const pts = [];
  let minX = W;
  let minY = H;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 110) {
        pts.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { pts: new Uint16Array(pts), minX, minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

const WARM = [1.0, 0.62, 0.3];
const IVORY = [0.92, 0.84, 0.72];

/** The Fotolots logo as glowing particles. */
export function logoForm(N, logo, rect) {
  const pos = new Float32Array(N * 4);
  const col = new Float32Array(N * 4);
  const aspect = logo.w / logo.h;
  const { w, h } = fitContain(aspect, rect.w, rect.h);
  const count = logo.pts.length / 2;
  const inkN = Math.floor(N * 0.9);
  const px = w / logo.w;
  for (let k = 0; k < N; k++) {
    const o = k * 4;
    if (k < inkN) {
      const p = ((Math.random() * count) | 0) * 2;
      const lx = (logo.pts[p] - logo.minX + Math.random()) / logo.w;
      const ly = (logo.pts[p + 1] - logo.minY + Math.random()) / logo.h;
      pos[o] = rect.cx + (lx - 0.5) * w;
      pos[o + 1] = rect.cy + (0.5 - ly) * h;
      pos[o + 2] = (Math.random() - 0.5) * 0.04;
      pos[o + 3] = Math.max(px * 1.5, 0.005) * (0.75 + Math.random() * 0.5);
      // warm amber on the camera mark, soft ivory on the letters
      const t = Math.min(1, Math.max(0, (lx - 0.12) / 0.2));
      const glow = 0.85 + Math.random() * 0.35;
      col[o] = (WARM[0] + (IVORY[0] - WARM[0]) * t) * glow;
      col[o + 1] = (WARM[1] + (IVORY[1] - WARM[1]) * t) * glow;
      col[o + 2] = (WARM[2] + (IVORY[2] - WARM[2]) * t) * glow;
      col[o + 3] = 0.85;
    } else {
      // halo of drifting dust
      const a = Math.random() * Math.PI * 2;
      const r = 0.3 + Math.pow(Math.random(), 0.7) * 0.9;
      pos[o] = rect.cx + Math.cos(a) * r * w * 0.7;
      pos[o + 1] = rect.cy + Math.sin(a) * r * w * 0.35;
      pos[o + 2] = (Math.random() - 0.5) * 2.5;
      pos[o + 3] = 0.005 + Math.random() * 0.012;
      const warm = Math.random() < 0.3;
      col[o] = warm ? 0.9 : 0.35;
      col[o + 1] = warm ? 0.55 : 0.45;
      col[o + 2] = warm ? 0.3 : 0.95;
      col[o + 3] = 0.15 + Math.random() * 0.35;
    }
  }
  return { pos, col, rect: { cx: rect.cx, cy: rect.cy, w, h } };
}

/** Free floating dust: forgotten memories. */
export function dustForm(N, view) {
  const pos = new Float32Array(N * 4);
  const col = new Float32Array(N * 4);
  for (let k = 0; k < N; k++) {
    const o = k * 4;
    const band = Math.random() < 0.35;
    let x;
    let y;
    if (band) {
      // a slow diagonal river of light
      const t = Math.random() * 2 - 1;
      x = t * view.w * 0.65;
      y = t * view.h * -0.22 + gauss() * view.h * 0.12;
    } else {
      x = gauss() * view.w * 0.38;
      y = gauss() * view.h * 0.34;
    }
    pos[o] = x;
    pos[o + 1] = y;
    pos[o + 2] = gauss() * 1.3 - 0.6;
    pos[o + 3] = 0.006 + Math.pow(Math.random(), 4) * 0.035;
    const r = Math.random();
    let c;
    if (r < 0.1) c = [1.0, 0.6, 0.32];
    else if (r < 0.18) c = [0.95, 0.45, 0.5];
    else c = [0.28 + Math.random() * 0.2, 0.36 + Math.random() * 0.2, 0.85 + Math.random() * 0.2];
    const glow = band ? 0.7 : 0.45;
    col[o] = c[0] * glow;
    col[o + 1] = c[1] * glow;
    col[o + 2] = c[2] * glow;
    col[o + 3] = Math.random() < 0.55 ? 0 : 0.15 + Math.random() * 0.5;
  }
  return { pos, col };
}

export function fibonacciSphere(n, radius) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i + 0.6;
    const jitter = 0.92 + Math.random() * 0.12;
    pts.push([Math.cos(th) * r * radius * jitter, y * radius * 0.82 * jitter, Math.sin(th) * r * radius * jitter]);
  }
  return pts;
}

/**
 * The portfolio as a sphere of star clusters, one per shoot. Each cluster is
 * coloured with the pixels of the shoot's cover photo; the alt texture holds
 * where every particle goes when its cluster condenses into a thumbnail.
 */
export function constellationForm(N, covers, opts) {
  const { radius, thumb, centers: givenCenters } = opts;
  const n = covers.length;
  const pos = new Float32Array(N * 4);
  const col = new Float32Array(N * 4);
  const alt = new Float32Array(N * 4);
  const centers = givenCenters || fibonacciSphere(n, radius);
  const share = Math.floor((N * 0.8) / n);
  const c = [0, 0, 0];
  let k = 0;
  const perm = shuffled(N);
  const clusterR = radius * 0.26;

  for (let ci = 0; ci < n; ci++) {
    const img = covers[ci];
    const { w: tw, h: th } = fitContain(img.aspect, thumb, thumb);
    const cols = Math.max(1, Math.round(Math.sqrt(share * (tw / th))));
    const rows = Math.max(1, Math.floor(share / cols));
    const spacing = tw / cols;
    const ctr = centers[ci];
    for (let j = 0; j < share; j++, k++) {
      const o = perm[k] * 4;
      let u;
      let v;
      if (j < cols * rows) {
        u = ((j % cols) + 0.5) / cols;
        v = (((j / cols) | 0) + 0.5) / rows;
        alt[o] = (u - 0.5) * tw;
        alt[o + 1] = (0.5 - v) * th;
        alt[o + 3] = spacing * 1.4;
      } else {
        u = Math.random();
        v = Math.random();
        alt[o + 3] = 0;
      }
      alt[o + 2] = ci;
      samplePixel(img, u, v, c, 1);
      // a soft galaxy: dense bright core, loose halo, slightly flattened
      const rr = clusterR * Math.pow(Math.random(), 1.7) * (Math.random() < 0.12 ? 2.2 : 1);
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      pos[o] = ctr[0] + rr * Math.sin(b) * Math.cos(a);
      pos[o + 1] = ctr[1] + rr * Math.cos(b) * 0.55;
      pos[o + 2] = ctr[2] + rr * Math.sin(b) * Math.sin(a);
      const core = Math.random() < 0.015;
      pos[o + 3] = -(core ? 0.03 + Math.random() * 0.03 : 0.006 + Math.random() * 0.008);
      const boost = core ? 1.6 : 0.8;
      col[o] = c[0] * boost + 0.03;
      col[o + 1] = c[1] * boost + 0.03;
      col[o + 2] = c[2] * boost + 0.05;
      col[o + 3] = core ? 1 : 0.5 + Math.random() * 0.4;
    }
  }
  // The rest: a milky band and a faint shell of stars around the sphere.
  for (; k < N; k++) {
    const o = perm[k] * 4;
    const a = Math.random() * Math.PI * 2;
    let x;
    let y;
    let z;
    if (Math.random() < 0.6) {
      const r = radius * (1.05 + gauss() * 0.18);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = gauss() * radius * 0.08 + Math.cos(a * 2) * radius * 0.06;
      // tilt the band
      const t = 0.42;
      const y2 = y * Math.cos(t) - x * Math.sin(t);
      x = x * Math.cos(t) + y * Math.sin(t);
      y = y2;
    } else {
      const b = Math.acos(2 * Math.random() - 1);
      const r = radius * (0.7 + Math.random() * 0.9);
      x = r * Math.sin(b) * Math.cos(a);
      y = r * Math.cos(b);
      z = r * Math.sin(b) * Math.sin(a);
    }
    pos[o] = x;
    pos[o + 1] = y;
    pos[o + 2] = z;
    pos[o + 3] = -(0.006 + Math.random() * 0.012);
    const warm = Math.random() < 0.12;
    col[o] = warm ? 0.8 : 0.3 + Math.random() * 0.15;
    col[o + 1] = warm ? 0.5 : 0.38 + Math.random() * 0.15;
    col[o + 2] = warm ? 0.3 : 0.9;
    col[o + 3] = 0.3 + Math.random() * 0.45;
    alt[o + 2] = -1;
    alt[o + 3] = 0;
  }
  return { pos, col, alt, centers };
}
