// The hero: a procedurally modelled 50mm prime lens in front of the (defocused) hero photo.
// Turning the focus ring racks the photo and bokeh in and out of focus; the aperture ring
// drives real iris blades inside the lens and the shape and size of the bokeh.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { createBokeh } from './bokeh.js';
import { clamp, damp, lerp, loadImage, loadTexture, reducedMotion } from './util.js';

export const MIN_DIST = 0.45;
export const ringToDist = (p) => (p < 1e-4 ? Infinity : MIN_DIST / Math.pow(p, 1 / 0.7));
export const distToRing = (d) => (!isFinite(d) ? 0 : Math.pow(MIN_DIST / d, 0.7));
export const SUBJECT_DIST = 1.2;
export const SUBJECT = distToRing(SUBJECT_DIST);
export const FSTOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16];
export const stopIndex = (N) => 2 * Math.log2(N / 1.4);

const TAU = Math.PI * 2;
const RING_THROW = 2.4; // radians of focus ring travel from ∞ to the closest distance
const APT_STEP = 0.17; // radians per stop on the aperture ring
const IDX = Math.PI * 0.86; // angle of the index mark: on top, turned a little towards the viewer
const BLADES = 9;
const IRIS_R = 0.458;
const IRIS_Y = 0.1;
const CAM_Z = 4.2;
const FOV = 30;
const BG_Z = -7;
const FRONT = 0.575; // front element apex, measured from the lens centre
/** Where the two girls on the hay bale are in home-background.avif (uv, origin bottom left). */
const SUBJECT_UV = { x: 0.47, y: 0.375, w: 0.1, h: 0.2 };

/* ------------------------------------------------------------------ textures */

function canvasTexture(w, h, draw, { rotate = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rotate) {
    // Rotated 180° so the engravings read upright from the front, like a product shot.
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI;
  }
  return t;
}

/** Canvas x for a feature at mesh angle theta on a rotated band texture. */
const xAt = (theta, w) => (1 - ((((theta / TAU) % 1) + 1) % 1)) * w;

function brushed(ctx, w, h, base) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < h * 2; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.022})`;
    ctx.fillRect(0, Math.random() * h, w, 1);
  }
}

const ENGRAVE = '#ebe6dc';
const AMBER = '#f2a65a';
const FONT = 'Manrope, "Helvetica Neue", Arial, sans-serif';

function bandHeight(w, radius, height) {
  return Math.max(48, Math.round((w * height) / (TAU * radius)));
}

function distanceTexture(radius, height) {
  const W = 4096;
  const H = bandHeight(W, radius, height);
  return canvasTexture(W, H, (ctx) => {
    brushed(ctx, W, H, '#111113');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const meters = [[Infinity, '∞'], [10, '10'], [5, '5'], [3, '3'], [2, '2'], [1.5, '1.5'], [1.2, '1.2'], [1, '1'], [0.8, '.8'], [0.7, '.7'], [0.6, '.6'], [0.5, '.5'], [0.45, '.45']];
    const feet = [[30, '30'], [15, '15'], [10, '10'], [7, '7'], [5, '5'], [4, '4'], [3, '3'], [2.5, '2.5'], [2, '2'], [1.5, '1.5']];
    const rowM = H * 0.38;
    const rowF = H * 0.76;
    for (const [d, label] of meters) {
      const x = xAt(IDX - distToRing(d) * RING_THROW, W);
      ctx.fillStyle = ENGRAVE;
      ctx.fillRect(x - 1.5, 0, 3, H * 0.13);
      ctx.font = `600 ${label === '∞' ? H * 0.36 : H * 0.27}px ${FONT}`;
      ctx.fillText(label, x, rowM);
    }
    ctx.fillStyle = AMBER;
    ctx.font = `600 ${H * 0.2}px ${FONT}`;
    for (const [ft, label] of feet) {
      const x = xAt(IDX - distToRing(ft * 0.3048) * RING_THROW, W);
      ctx.fillText(label, x, rowF);
    }
    // minor ticks
    ctx.fillStyle = 'rgba(235,230,220,.6)';
    for (let p = 0.02; p < 1; p += 0.04) {
      ctx.fillRect(xAt(IDX - p * RING_THROW, W) - 1, 0, 2, H * 0.07);
    }
    ctx.fillStyle = ENGRAVE;
    ctx.font = `600 ${H * 0.2}px ${FONT}`;
    ctx.fillText('m', xAt(IDX - 1.09 * RING_THROW, W), rowM);
    ctx.fillStyle = AMBER;
    ctx.fillText('ft', xAt(IDX - 1.09 * RING_THROW, W), rowF);
  });
}

function apertureTexture(radius, height) {
  const W = 4096;
  const H = bandHeight(W, radius, height);
  return canvasTexture(W, H, (ctx) => {
    brushed(ctx, W, H, '#111113');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    FSTOPS.forEach((N, i) => {
      const x = xAt(IDX - i * APT_STEP, W);
      ctx.fillStyle = i === 0 ? AMBER : ENGRAVE;
      ctx.font = `600 ${H * 0.4}px ${FONT}`;
      ctx.fillText(String(N), x, H * 0.45);
      ctx.fillRect(x - 1.5, H * 0.84, 3, H * 0.16);
      if (i < FSTOPS.length - 1) {
        ctx.beginPath();
        ctx.arc(xAt(IDX - (i + 0.5) * APT_STEP, W), H * 0.9, H * 0.04, 0, TAU);
        ctx.fillStyle = 'rgba(235,230,220,.55)';
        ctx.fill();
      }
    });
  });
}

function fixedBandTexture(radius, height) {
  const W = 4096;
  const H = bandHeight(W, radius, height);
  return canvasTexture(W, H, (ctx) => {
    brushed(ctx, W, H, '#0f0f11');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const xi = xAt(IDX, W);
    // focus index (front edge = canvas bottom)
    ctx.fillStyle = AMBER;
    ctx.fillRect(xi - 3, H * 0.72, 6, H * 0.28);
    ctx.beginPath();
    ctx.moveTo(xi, H * 0.6);
    ctx.lineTo(xi + 9, H * 0.69);
    ctx.lineTo(xi, H * 0.78);
    ctx.lineTo(xi - 9, H * 0.69);
    ctx.fill();
    // depth of field scale
    ctx.font = `600 ${H * 0.13}px ${FONT}`;
    for (const f of [16, 11, 8, 4]) {
      const d = (f / 16) * 0.42;
      for (const s of [-1, 1]) {
        const x = xAt(IDX + s * d, W);
        ctx.fillStyle = f === 16 ? AMBER : ENGRAVE;
        ctx.fillRect(x - 1.2, H * 0.84, 2.4, H * 0.16);
        ctx.fillText(String(f), x, H * 0.72);
      }
    }
    // aperture index (back edge = canvas top)
    ctx.fillStyle = ENGRAVE;
    ctx.beginPath();
    ctx.arc(xi, H * 0.12, H * 0.045, 0, TAU);
    ctx.fill();
    // branding along the barrel
    const label = (text, theta, size, color, spacing) => {
      ctx.save();
      ctx.font = `600 ${size}px ${FONT}`;
      ctx.fillStyle = color;
      ctx.letterSpacing = `${spacing}px`;
      ctx.fillText(text, xAt(theta, W), H * 0.42);
      ctx.restore();
    };
    label('FOTOLOTS', IDX - 1.05, H * 0.3, ENGRAVE, H * 0.12);
    label('50 mm  1:1.4', IDX - 1.7, H * 0.22, AMBER, H * 0.04);
    label('BRUGGE', IDX + 1.0, H * 0.2, ENGRAVE, H * 0.14);
  });
}

function frontRingTexture(inner, outer) {
  const S = 2048;
  return canvasTexture(S, S, (ctx) => {
    const c = S / 2;
    ctx.fillStyle = '#0e0e10';
    ctx.fillRect(0, 0, S, S);
    // concentric machining marks
    for (let r = (inner / outer) * c - 4; r < c; r += 1.5) {
      ctx.strokeStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, TAU);
      ctx.stroke();
    }
    const segments = [
      ['FOTOLOTS', ENGRAVE], [' ✦ ', AMBER], ['LENS  50mm ', ENGRAVE], ['1:1.4', AMBER],
      ['  ⌀58', ENGRAVE], [' ✦ ', AMBER], ['CHARLOTTE MANGELSCHOTS', ENGRAVE], [' ✦ ', AMBER], ['BRUGGE', ENGRAVE], [' ✦ ', AMBER],
    ];
    const radius = (((inner + outer) / 2) / outer) * c;
    const size = ((outer - inner) / outer) * c * 0.26;
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const track = size * 0.18;
    let total = 0;
    for (const [t] of segments) for (const ch of t) total += ctx.measureText(ch).width + track;
    // Fit the text around the full circle.
    const k = Math.min(1.25, (TAU * radius * 0.97) / total);
    let angle = -Math.PI * 0.62;
    for (const [t, color] of segments) {
      ctx.fillStyle = color;
      for (const ch of t) {
        const w = (ctx.measureText(ch).width + track) * k;
        angle += w / 2 / radius;
        ctx.save();
        ctx.translate(c, c);
        ctx.rotate(angle);
        ctx.translate(0, -radius);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        angle += w / 2 / radius;
      }
    }
  }, { rotate: false });
}

function threadTexture() {
  const t = canvasTexture(16, 64, (ctx, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = 10 + 22 * (0.5 + 0.5 * Math.sin((y / h) * TAU * 4));
      ctx.fillStyle = `rgb(${v},${v},${v + 1})`;
      ctx.fillRect(0, y, w, 1);
    }
  }, { rotate: false });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

/* ------------------------------------------------------------------ geometry */

function ribbed(r, h, ribs, depth, segPerRib = 6) {
  const g = new THREE.CylinderGeometry(r, r, h, ribs * segPerRib, 1, true);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const th = Math.atan2(v.x, v.z);
    const k = THREE.MathUtils.smoothstep(Math.cos(th * ribs), -0.35, 0.35);
    const len = Math.hypot(v.x, v.z);
    const rr = r + depth * k;
    pos.setXYZ(i, (v.x * rr) / len, v.y, (v.z * rr) / len);
  }
  g.computeVertexNormals();
  return g;
}

function dome(rim, sag, y, steps = 32) {
  // Ordered rim -> apex so LatheGeometry's normals face forward.
  const Rs = (rim * rim + sag * sag) / (2 * sag);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const r = rim * (1 - i / steps);
    pts.push(new THREE.Vector2(r, y + Math.sqrt(Rs * Rs - r * r) - (Rs - sag)));
  }
  return new THREE.LatheGeometry(pts, 128);
}

function buildEnvironment(renderer, logoImg, size) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x060504);
  const disposables = [];
  const add = (geo, mat, pos, scaleX = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.lookAt(0, pos[1] * 0.2, 0);
    m.scale.x = scaleX;
    env.add(m);
    disposables.push(geo, mat);
    return m;
  };
  const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
  add(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: 0x1c1915, side: THREE.BackSide }), [0, 0, 0]);
  add(new THREE.PlaneGeometry(12, 3.2), glow(0xffffff, 3.4), [0, 9, 2]); // overhead softbox
  add(new THREE.PlaneGeometry(1.3, 10), glow(0xffbf80, 3.0), [-5, 4, -7]); // warm strip
  add(new THREE.PlaneGeometry(1.1, 9), glow(0xb9ceff, 1.7), [8.5, 0.5, -1]); // cool rim strip
  add(new THREE.PlaneGeometry(8, 1.4), glow(0xffe0bf, 0.9), [0, -7, 5]); // floor bounce
  add(new THREE.PlaneGeometry(5, 5), glow(0xffd2a8, 0.6), [3, 2, 9]); // fill behind the viewer
  add(new THREE.PlaneGeometry(0.5, 0.5), glow(0xffffff, 18), [3.5, 4.5, 8]); // small hard spark
  add(new THREE.PlaneGeometry(0.4, 0.4), glow(0xffe6c8, 14), [-6, -1, 6]); // second spark

  // The logo hangs behind the viewer and reflects (readably) in the front element.
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.drawImage(logoImg, 0, 0, 1024, 512);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1024, 512);
  const logoTex = new THREE.CanvasTexture(c);
  logoTex.colorSpace = THREE.SRGBColorSpace;
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, color: new THREE.Color(6, 5.6, 5.2), transparent: true, side: THREE.DoubleSide });
  // placed where the front element mirrors it in the resting pose; turning the lens slides it around
  const logo = add(new THREE.PlaneGeometry(7, 3.5), logoMat, [-8, -3.4, -1.4], -1);
  logo.lookAt(0, 0, 0);
  logo.scale.x = -1;

  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0, 0.1, 100, { size });
  pm.dispose();
  disposables.forEach((d) => d.dispose());
  logoTex.dispose();
  return rt.texture;
}

/* ------------------------------------------------------------------ the lens */

function buildLens(maxAniso) {
  const lens = new THREE.Group();
  const DS = THREE.DoubleSide;
  const anod = new THREE.MeshPhysicalMaterial({ color: 0x121214, metalness: 0.6, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.28, side: DS });
  const rubber = new THREE.MeshPhysicalMaterial({ color: 0x0d0d0e, metalness: 0, roughness: 0.6, sheen: 0.5, sheenRoughness: 0.45, sheenColor: new THREE.Color(0x6a6a6a), side: DS });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 1, roughness: 0.16, side: DS });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe3a660, metalness: 1, roughness: 0.26, emissive: 0x3a1f05, emissiveIntensity: 0.5, side: DS });
  const matte = new THREE.MeshStandardMaterial({ color: 0x050505, metalness: 0.15, roughness: 0.8, side: DS });
  const band = (map) => {
    map.anisotropy = maxAniso;
    return new THREE.MeshPhysicalMaterial({ map, metalness: 0.35, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.07 });
  };
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.35, ior: 1.62,
    iridescence: 1, iridescenceIOR: 1.32, iridescenceThicknessMinimum: 160, iridescenceThicknessMaximum: 480,
    clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, envMapIntensity: 3.2,
    attenuationColor: new THREE.Color(0xd3deff), attenuationDistance: 2.2, dispersion: 0.2,
  });
  glass.depthWrite = false; // let the inner coatings show through
  const darkGlass = new THREE.MeshPhysicalMaterial({
    color: 0x05060a, metalness: 0.3, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03,
    iridescence: 1, iridescenceIOR: 1.45, iridescenceThicknessMinimum: 300, iridescenceThicknessMaximum: 720, envMapIntensity: 2.4,
  });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.35, roughness: 0.45, side: DS });

  const add = (geo, mat, parent = lens, y = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    parent.add(m);
    return m;
  };
  const lathe = (pts, mat, parent = lens) => add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 160), mat, parent);
  const cyl = (r0, r1, y0, y1, mat, parent = lens, seg = 160) =>
    add(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, true), mat, parent, (y0 + y1) / 2);
  const ring = (rIn, rOut, y, mat, parent = lens, facing = 1) => {
    const m = add(new THREE.RingGeometry(rIn, rOut, 160), mat, parent, y);
    m.rotation.x = -facing * Math.PI / 2;
    return m;
  };

  // mount + rear barrel
  lathe([[0.4, -0.78], [0.47, -0.78], [0.475, -0.775], [0.475, -0.73], [0.522, -0.73], [0.527, -0.72]], chrome);
  lathe([[0.527, -0.72], [0.536, -0.71], [0.536, -0.575], [0.546, -0.565]], anod);

  // aperture ring (rotates)
  const apertureRing = new THREE.Group();
  lens.add(apertureRing);
  add(ribbed(0.546, 0.075, 110, 0.006, 4), anod, apertureRing, -0.525);
  cyl(0.545, 0.545, -0.5625, -0.4875, anod, apertureRing, 64);
  ring(0.546, 0.553, -0.5625, anod, apertureRing, -1);
  ring(0.546, 0.553, -0.4875, anod, apertureRing, 1);
  cyl(0.552, 0.552, -0.4875, -0.4275, band(apertureTexture(0.552, 0.06)), apertureRing, 256);

  // fixed band with index + depth-of-field scale
  lathe([[0.552, -0.4275], [0.557, -0.424], [0.558, -0.415]], anod);
  cyl(0.558, 0.566, -0.415, -0.275, band(fixedBandTexture(0.562, 0.14)), lens, 256);
  lathe([[0.566, -0.275], [0.576, -0.27], [0.585, -0.265]], anod);

  // focus ring: distance scale + rubber grip (rotates)
  const focusRing = new THREE.Group();
  lens.add(focusRing);
  cyl(0.585, 0.585, -0.265, -0.185, band(distanceTexture(0.585, 0.08)), focusRing, 256);
  lathe([[0.585, -0.185], [0.598, -0.176]], anod, focusRing);
  add(ribbed(0.598, 0.33, 64, 0.014, 6), rubber, focusRing, -0.011);
  cyl(0.597, 0.597, -0.176, 0.154, rubber, focusRing, 64);
  ring(0.598, 0.613, -0.176, rubber, focusRing, -1);
  ring(0.598, 0.613, 0.154, rubber, focusRing, 1);
  lathe([[0.598, 0.154], [0.59, 0.166]], anod, focusRing);

  // front barrel with a warm accent ring
  lathe([[0.59, 0.166], [0.6, 0.171], [0.6, 0.252], [0.607, 0.262], [0.616, 0.36], [0.619, 0.371], [0.613, 0.38]], anod);
  cyl(0.6035, 0.6035, 0.246, 0.254, gold, lens, 160);
  ring(0.518, 0.613, 0.38, new THREE.MeshPhysicalMaterial({ map: frontRingTexture(0.518, 0.613), metalness: 0.4, roughness: 0.38, clearcoat: 0.5, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 }));
  const thread = threadTexture();
  cyl(0.518, 0.518, 0.3, 0.38, new THREE.MeshStandardMaterial({ map: thread, metalness: 0.5, roughness: 0.5, side: DS }));
  ring(0.47, 0.518, 0.3, matte);

  // optics: front element, baffles, iris, rear element
  add(dome(0.47, 0.085, 0.3), glass);
  cyl(0.455, 0.47, 0.08, 0.3, new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.55, metalness: 0.3, side: THREE.BackSide }));
  ring(0.448, 0.47, 0.215, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.35, metalness: 0.6, side: DS }));
  ring(0.44, 0.47, 0.15, new THREE.MeshStandardMaterial({ color: 0x090909, roughness: 0.35, metalness: 0.6, side: DS }));
  add(dome(0.456, 0.06, 0.05), darkGlass);
  // Coated inner surfaces: additive reflections only, like the stacked ghost reflections in a real lens.
  const coat = (tint, k) => new THREE.MeshPhysicalMaterial({
    color: 0x000000, metalness: 0, roughness: 0.05, envMapIntensity: k, specularIntensity: 1,
    specularColor: new THREE.Color(tint), iridescence: 1, iridescenceIOR: 1.3,
    iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 640,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: DS,
  });
  add(dome(0.45, 0.07, 0.24), coat(0xa8ffd0, 3.4));
  const concave = add(dome(0.44, 0.05, 0), coat(0xffb0e8, 2.6), lens, 0.215);
  concave.scale.y = -1;
  add(dome(0.43, 0.04, 0.125), coat(0xffd9a0, 2.5));

  const blades = [];
  for (let i = 0; i < BLADES; i++) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), bladeMat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = IRIS_Y + i * 0.0016;
    lens.add(m);
    blades.push(m);
  }

  return { lens, focusRing, apertureRing, blades };
}

function setIris(blades, r, phi) {
  const beta = Math.acos(clamp(r / IRIS_R, -1, 1));
  blades.forEach((m, i) => {
    const a = (i * TAU) / BLADES + phi;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, IRIS_R, a - beta, a + beta, false);
    shape.closePath();
    m.geometry.dispose();
    m.geometry = new THREE.ShapeGeometry(shape, 20);
  });
}

export const irisRadius = (N) => IRIS_R * 0.97 * Math.pow(1.4 / N, 0.9);

/* ------------------------------------------------------------------ scene */

const bgVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const bgFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uCover;
  uniform vec2 uShift;
  uniform float uBlur;
  uniform float uPlaneAspect;
  uniform float uTexH;
  uniform float uDim;
  varying vec2 vUv;
  void main() {
    vec2 uv = (vUv - 0.5) * uCover + 0.5 + uShift;
    vec3 col = vec3(0.0);
    float tw = 0.0;
    float radPx = uBlur * uTexH;
    float lod = log2(max(1.0, radPx / 4.0));
    for (int i = 0; i < 24; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / 24.0);
      float a = fi * 2.39996323;
      vec2 o = vec2(cos(a) / uPlaneAspect, sin(a)) * r * uBlur * uCover.y;
      vec3 s = textureLod(uMap, uv + o, lod).rgb;
      // Weight highlights up, so they bloom into discs like real bokeh.
      float w = 1.0 + smoothstep(0.55, 1.0, dot(s, vec3(0.3, 0.6, 0.1))) * 4.0 * min(1.0, radPx / 6.0);
      col += s * w;
      tw += w;
    }
    col /= tw;
    vec2 q = vUv - 0.5;
    col *= uDim * (1.0 - dot(q, q) * 0.9);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export async function createLensScene(renderer, { heroUrl, logoUrl, onLock, onUnlock }) {
  const small = innerWidth < 760;
  const maxTex = Math.min(renderer.capabilities.maxTextureSize, small ? 1600 : 2560);
  const [heroTex, logoImg] = await Promise.all([loadTexture(heroUrl, maxTex), loadImage(logoUrl)]);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0a09);
  scene.environment = buildEnvironment(renderer, logoImg, small ? 256 : 512);
  const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.05, 60);
  camera.position.set(0, 0, CAM_Z);

  // background photo
  const bgUniforms = {
    uMap: { value: heroTex },
    uCover: { value: new THREE.Vector2(1, 1) },
    uShift: { value: new THREE.Vector2(0, 0) },
    uBlur: { value: 0.03 },
    uPlaneAspect: { value: 1 },
    uTexH: { value: heroTex.image.height },
    uDim: { value: 0.78 },
  };
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ vertexShader: bgVertex, fragmentShader: bgFragment, uniforms: bgUniforms, depthWrite: false }),
  );
  bg.position.z = BG_Z;
  bg.renderOrder = -1;
  scene.add(bg);

  const bokeh = createBokeh({ count: small ? 34 : 64, spread: [12, 7.5], depth: [-5.5, -1.2], opacity: 0.22 });
  scene.add(bokeh.mesh);

  // lens
  const rig = new THREE.Group();
  rig.rotation.order = 'YXZ';
  scene.add(rig);
  const { lens, focusRing, apertureRing, blades } = buildLens(renderer.capabilities.getMaxAnisotropy());
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.19;
  rig.add(lens);

  // light
  const key = new THREE.DirectionalLight(0xffe2c0, 2.2);
  key.position.set(-3, 4, 4);
  const rim = new THREE.DirectionalLight(0xa9c1ff, 2.2);
  rim.position.set(4, 2.5, -3);
  const spot = new THREE.PointLight(0xffc68c, 7, 9, 2);
  spot.position.set(0, 0, 2.4);
  scene.add(key, rim, spot);

  if (small) renderer.transmissionResolutionScale = 0.6;

  // state
  const state = { focus: 0, focusTarget: 0, aperture: 1.4 };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const intro = { yaw: 0, z: 0, spin: 0 };
  const dolly = { k: 0 };
  const layout = { x: 0.8, y: -0.05, s: 1, yaw: -0.62, pitch: 0.36 };
  let dragging = false;
  let locked = false;
  let lastIris = -1;
  let dollying = false;
  let time = 0;

  function resize(w, h) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const visW = visH * camera.aspect;
    if (camera.aspect < 0.85) {
      Object.assign(layout, { x: 0, y: visH * 0.25, s: Math.min(0.56, (visW * 0.6) / 1.24), yaw: -0.45, pitch: 0.5 });
    } else {
      Object.assign(layout, { x: visW * 0.235, y: 0.1, s: Math.min(0.86, (visW * 0.3) / 1.24, (visH * 0.5) / 1.24), yaw: -0.95, pitch: 0.3 });
    }
    // background plane covers the frustum at its depth, with room for parallax
    const d = CAM_Z - BG_Z;
    const ph = 2 * d * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 1.1;
    const pw = ph * camera.aspect;
    bg.scale.set(pw, ph, 1);
    const ia = heroTex.userData.aspect;
    const pa = pw / ph;
    bgUniforms.uPlaneAspect.value = pa;
    const portrait = camera.aspect < 0.85;
    // on portrait screens zoom in a little and lift the girls into the gap between lens and text
    const zoom = portrait ? 0.66 : 1;
    bgUniforms.uCover.value.set((pa > ia ? 1 : pa / ia) * zoom, (pa > ia ? ia / pa : 1) * zoom);
    bgUniforms.uShift.value.set(0, portrait ? -0.17 : 0);
  }

  function update(dt) {
    time += dt;
    const motion = reducedMotion() ? 0 : 1;
    // focus ring: smooth follow with a gentle magnetic pull at the subject
    if (!dragging && Math.abs(state.focusTarget - SUBJECT) < 0.035 && !gsap.isTweening(state)) {
      state.focusTarget = damp(state.focusTarget, SUBJECT, 6, dt);
    }
    state.focus = damp(state.focus, state.focusTarget, 9, dt);
    focusRing.rotation.y = state.focus * RING_THROW;
    apertureRing.rotation.y = stopIndex(Math.min(state.aperture, 22)) * APT_STEP;

    const N = state.aperture;
    const aptK = Math.pow(1.4 / Math.min(N, 22), 0.75);
    const defocus = Math.abs(state.focus - SUBJECT);
    const blur = clamp(defocus * 3.4, 0, 1);
    bgUniforms.uBlur.value = 0.0012 + blur * 0.034 * (0.22 + 0.78 * aptK);

    const r = irisRadius(N);
    const phi = 0.9 * (1 - r / (IRIS_R * 0.97));
    if (Math.abs(r - lastIris) > 1e-4) {
      setIris(blades, r, phi);
      lastIris = r;
    }

    const bu = bokeh.uniforms;
    bu.uTime.value = time * motion;
    bu.uBlur.value = clamp(defocus * 3, 0, 1);
    bu.uAperture.value = 0.3 + 0.7 * aptK;
    bu.uRound.value = clamp(1 - (stopIndex(Math.min(N, 22)) - 0.4) / 2.2, 0, 1);
    bu.uRot.value = phi;

    // pointer, parallax, rig
    pointer.sx = damp(pointer.sx, pointer.x * motion, 3.5, dt);
    pointer.sy = damp(pointer.sy, pointer.y * motion, 3.5, dt);
    bu.uParallax.value.set(-pointer.sx * 0.25, -pointer.sy * 0.15);
    bg.position.x = -pointer.sx * 0.25;
    bg.position.y = -pointer.sy * 0.15;
    spot.position.set(pointer.sx * 2.2, pointer.sy * 1.6, 2.4);

    const k = dolly.k;
    const pk = 1 - k;
    rig.position.set(
      lerp(layout.x, 0, k),
      lerp(layout.y + Math.sin(time * 0.7) * 0.018 * motion, 0, k),
      intro.z,
    );
    rig.scale.setScalar(layout.s);
    rig.rotation.y = lerp(layout.yaw + intro.yaw + pointer.sx * 0.3 * pk, 0, k);
    rig.rotation.x = lerp(layout.pitch - pointer.sy * 0.18 * pk, 0, k);
    lens.rotation.y = intro.spin;

    // focus confirmation
    const isLocked = defocus < 0.012 && Math.abs(state.focusTarget - state.focus) < 0.005 && !dollying;
    if (isLocked !== locked) {
      locked = isLocked;
      (locked ? onLock : onUnlock)?.();
    }
  }

  function render() {
    renderer.render(scene, camera);
  }

  function playIntro() {
    gsap.killTweensOf(intro);
    gsap.killTweensOf(state);
    state.focus = state.focusTarget = 0.02;
    if (reducedMotion()) {
      Object.assign(intro, { yaw: 0, z: 0, spin: 0 });
      state.focusTarget = SUBJECT;
      return;
    }
    Object.assign(intro, { yaw: -1.5, z: -2.6, spin: -0.9 });
    gsap.to(intro, { yaw: 0, z: 0, spin: 0, duration: 2.4, ease: 'expo.out' });
    autofocus(0.9);
  }

  /** Focus hunting like a real AF motor, then lock. */
  function autofocus(delay = 0) {
    gsap.killTweensOf(state, 'focusTarget');
    const t = SUBJECT;
    const from = state.focusTarget;
    const over = from < t ? 1 : -1;
    return gsap.timeline({ delay })
      .to(state, { focusTarget: clamp(t + over * 0.2, 0, 1), duration: 0.42, ease: 'power2.inOut' })
      .to(state, { focusTarget: t - over * 0.08, duration: 0.3, ease: 'power2.inOut' })
      .to(state, { focusTarget: t + over * 0.025, duration: 0.2, ease: 'power2.inOut' })
      .to(state, { focusTarget: t, duration: 0.2, ease: 'power2.out' });
  }

  function setAperture(N) {
    gsap.to(state, { aperture: N, duration: reducedMotion() ? 0 : 0.7, ease: 'power3.out', overwrite: 'auto' });
  }

  function nudgeFocus(delta) {
    gsap.killTweensOf(state, 'focusTarget');
    state.focusTarget = clamp(state.focusTarget + delta, 0, 1);
  }

  function setFocusTarget(v) {
    gsap.killTweensOf(state, 'focusTarget');
    state.focusTarget = clamp(v, 0, 1);
  }

  /** Fly into the lens: face the camera, approach, close the iris. */
  function flyIn() {
    dollying = true;
    const front = FRONT * layout.s;
    const keepAperture = state.aperture;
    return new Promise((resolve) => {
      gsap.timeline({
        onComplete: () => resolve(() => {
          // reset once the page has changed behind the shutter
          dolly.k = 0;
          camera.position.z = CAM_Z;
          state.aperture = keepAperture;
          dollying = false;
        }),
      })
        .to(dolly, { k: 1, duration: 0.9, ease: 'power3.inOut' }, 0)
        .to(camera.position, { z: front + 1.2, duration: 0.9, ease: 'power3.inOut' }, 0)
        .to(state, { aperture: 90, duration: 0.5, ease: 'power2.in' }, 0.55)
        .to(camera.position, { z: front + 0.62, duration: 0.5, ease: 'power2.in' }, 0.9);
    });
  }

  const v = new THREE.Vector3();
  function subjectRect(w, h) {
    const cover = bgUniforms.uCover.value;
    const shift = bgUniforms.uShift.value;
    const corner = (u, vv) => {
      const pu = (u - 0.5 - shift.x) / cover.x;
      const pv = (vv - 0.5 - shift.y) / cover.y;
      v.set(pu, pv, 0);
      bg.localToWorld(v);
      v.project(camera);
      return [(v.x * 0.5 + 0.5) * w, (1 - (v.y * 0.5 + 0.5)) * h];
    };
    const [x0, y0] = corner(SUBJECT_UV.x - SUBJECT_UV.w / 2, SUBJECT_UV.y + SUBJECT_UV.h / 2);
    const [x1, y1] = corner(SUBJECT_UV.x + SUBJECT_UV.w / 2, SUBJECT_UV.y - SUBJECT_UV.h / 2);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  resize(innerWidth, innerHeight);
  setIris(blades, irisRadius(1.4), 0);
  // compile everything up front so the first frame after the loader doesn't stutter
  renderer.compile(scene, camera);

  return {
    scene,
    camera,
    state,
    resize,
    update,
    render,
    playIntro,
    autofocus,
    setAperture,
    nudgeFocus,
    setFocusTarget,
    flyIn,
    subjectRect,
    setPointer(x, y) { pointer.x = x; pointer.y = y; },
    setDragging(d) { dragging = d; },
    get locked() { return locked; },
    get blur() { return clamp(Math.abs(state.focus - SUBJECT) * 3.4, 0, 1); },
  };
}
