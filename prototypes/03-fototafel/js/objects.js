// Builders for everything that lies on the table.
import * as THREE from 'three';
import {
  drawPrintFront, drawPrintBack, drawEnvelopeBody, drawEnvelopeFlap, drawLetter, drawCard,
  drawVoucher, drawStampInk, drawStampTop, toTexture, rng,
} from './textures.js';

const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.92 });

function curl(geo, amount, w, h) {
  // lift corners a little: prints are never perfectly flat
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2), z = pos.getZ(i) / (h / 2);
    pos.setY(i, pos.getY(i) + amount * (0.65 * x * x + 0.35 * z * z));
  }
  geo.computeVertexNormals();
  return geo;
}

export function printSize(photo, style, s = 1) {
  if (style === 'polaroid') return { w: 1.12 * s, h: 1.36 * s };
  const a = photo ? photo.width / photo.height : 1.5;
  if (a > 1.15) return { w: 1.5 * s, h: 1.0 * s };
  if (a < 0.87) return { w: 1.0 * s, h: 1.5 * s };
  return { w: 1.25 * s, h: 1.25 * s };
}

export function createPrint(world, { img, photo, style, scale = 1, title, type, index, total, seed, ppu = 300, note }) {
  const { w, h } = printSize(photo, style, scale);
  const t = 0.018;
  const front = toTexture(drawPrintFront(img, { style, w, h, ppu, caption: style === 'polaroid' ? title : null, seed }));
  const back = toTexture(drawPrintBack({ w, h, ppu: Math.min(ppu, 220), title, type, index, total, seed, note }));
  const frontMat = new THREE.MeshStandardMaterial({ map: front, roughness: style === 'polaroid' ? 0.58 : 0.34, metalness: 0 });
  const backMat = new THREE.MeshStandardMaterial({ map: back, roughness: 0.88 });
  const geo = curl(new THREE.BoxGeometry(w, t, h, 8, 1, 8), 0.012 + (seed % 7) * 0.003, w, h);
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, frontMat, backMat, edgeMat, edgeMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    kind: 'print', mesh: group, w, h, t, style, frontMat, backMat, front, photo, img,
    half: { x: w / 2, y: t / 2, z: h / 2 }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.cuboid(w / 2, t / 2 + 0.002, h / 2)],
  };
}

// Higher resolution front for a print in hand (lazy, disposed again on put-back).
export function hiResFront(item, img) {
  const ppu = 900;
  const c = drawPrintFront(img, { style: item.style, w: item.w, h: item.h, ppu, caption: item.style === 'polaroid' ? item.title : null, seed: item.seed });
  return toTexture(c);
}

export function createEnvelope(world, { service, index, img, photos, scale = 1 }) {
  const w = 2.3 * scale, h = 1.6 * scale, t = 0.04 * scale;
  const ppu = 260;
  const flapDepth = 0.56;
  const kraftSide = new THREE.MeshStandardMaterial({ color: 0xa98058, roughness: 0.9 });
  const label = service.name;
  const sub = service.price ? service.price.toUpperCase() : 'FOTOLOTS';
  const top = toTexture(drawEnvelopeBody({ w, h, ppu, label, sub, seed: index + 1, flapDepth }));
  const topMat = new THREE.MeshStandardMaterial({ map: top, roughness: 0.86 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: 0xb48a5e, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, t, h), [kraftSide, kraftSide, topMat, bottomMat, kraftSide, kraftSide]);
  body.castShadow = body.receiveShadow = true;

  // flap
  const d = h * flapDepth;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w * 0.07, -d * 0.96);
  shape.quadraticCurveTo(0, -d * 1.03, -w * 0.07, -d * 0.96);
  shape.closePath();
  const fgeo = new THREE.ShapeGeometry(shape, 6);
  const uv = fgeo.attributes.uv, pos = fgeo.attributes.position;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, 1 + pos.getY(i) / d);
  fgeo.rotateX(-Math.PI / 2);
  const flapTex = toTexture(drawEnvelopeFlap({ w, d, ppu, seed: index + 1 }));
  const flapMat = new THREE.MeshStandardMaterial({ map: flapTex, roughness: 0.86 });
  const flap = new THREE.Mesh(fgeo, flapMat);
  flap.castShadow = true;
  flap.receiveShadow = true;
  const flapInner = new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({ color: 0x9c7550, roughness: 0.9, side: THREE.BackSide }));
  const pivot = new THREE.Group();
  pivot.position.set(0, t / 2 + 0.003, -h / 2);
  pivot.add(flap, flapInner);

  // prints tucked inside (revealed when opened)
  const inner = [];
  const innerGroup = new THREE.Group();
  photos.forEach((p, i) => {
    const iw = 1.5 * scale, ih = 1.0 * scale;
    const tex = toTexture(drawPrintFront(p.img, { style: 'border', w: iw, h: ih, ppu: 300, seed: index * 10 + i }));
    const m = new THREE.Mesh(new THREE.BoxGeometry(iw, 0.008, ih), [edgeMat, edgeMat, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }), edgeMat, edgeMat, edgeMat]);
    m.position.set(0, -t / 2 + 0.012 + i * 0.01, 0.05);
    m.castShadow = true;
    m.visible = false;
    innerGroup.add(m);
    inner.push(m);
  });

  const group = new THREE.Group();
  group.add(body, pivot, innerGroup);
  return {
    kind: 'envelope', mesh: group, w, h, t, service, index, flap: pivot, inner,
    half: { x: w / 2, y: t / 2, z: h / 2 }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.cuboid(w / 2, t / 2, h / 2)],
  };
}

export function createVoucher(world, { service, index, logo, scale = 1 }) {
  const w = 2.5 * scale, h = 1.5 * scale, t = 0.035 * scale;
  const tex = toTexture(drawVoucher({ w, h, ppu: 300, logo }));
  const side = new THREE.MeshStandardMaterial({ color: 0xece0cb, roughness: 0.85 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(w, t, h), [side, side, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), side, side, side]);
  card.castShadow = card.receiveShadow = true;

  const ribbonMat = new THREE.MeshPhysicalMaterial({ color: 0x9c3b25, roughness: 0.42, sheen: 1, sheenColor: new THREE.Color(0xff9c80), sheenRoughness: 0.35, transparent: true });
  const rw = 0.17 * scale, rt = 0.012;
  const ribbon = new THREE.Group();
  const bx = w * 0.27, bz = h * 0.18;
  const stripA = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, t + rt * 2, rw), ribbonMat);
  stripA.position.set(0, 0, bz);
  const stripB = new THREE.Mesh(new THREE.BoxGeometry(rw, t + rt * 2 + 0.004, h + 0.02), ribbonMat);
  stripB.position.set(bx, 0, 0);
  stripA.castShadow = stripB.castShadow = true;
  ribbon.add(stripA, stripB);

  const bow = new THREE.Group();
  bow.position.set(bx, t / 2 + rt + 0.02, bz);
  const loopGeo = new THREE.TorusGeometry(0.2 * scale, 0.045 * scale, 10, 28);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, ribbonMat);
    loop.scale.set(1.15, 0.6, 1);
    loop.rotation.set(-Math.PI / 2 + 0.25, 0, s * 0.35);
    loop.position.set(s * 0.2 * scale, 0.04, 0);
    loop.castShadow = true;
    bow.add(loop);
  }
  for (const s of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.012, 0.5 * scale), ribbonMat);
    tail.position.set(s * 0.11 * scale, 0.0, 0.25 * scale);
    tail.rotation.y = s * 0.45;
    tail.castShadow = true;
    bow.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075 * scale, 16, 12), ribbonMat);
  knot.scale.set(1, 0.65, 1);
  knot.position.y = 0.04;
  bow.add(knot);
  // a larger invisible grab target for pulling the ribbon
  const grab = new THREE.Mesh(new THREE.SphereGeometry(0.42 * scale, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  grab.position.y = 0.05;
  bow.add(grab);
  bow.traverse((o) => { o.userData.bow = true; });

  const group = new THREE.Group();
  group.add(card, ribbon, bow);
  return {
    kind: 'voucher', mesh: group, w, h, t, service, index, ribbon, stripA, stripB, bow, ribbonMat,
    bowHome: bow.position.clone(), tied: true,
    half: { x: w / 2, y: t / 2, z: h / 2 }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.cuboid(w / 2, t / 2 + 0.01, h / 2)],
  };
}

export function createLetter(world, { photo, about, scale = 1 }) {
  const w = 2.15 * scale, h = 2.95 * scale, t = 0.012;
  const tex = toTexture(drawLetter({ w, h, ppu: 330, photo, about }));
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });
  const back = new THREE.MeshStandardMaterial({ color: 0xf2ecdf, roughness: 0.9 });
  const geo = curl(new THREE.BoxGeometry(w, t, h, 8, 1, 8), 0.02, w, h);
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, mat, back, edgeMat, edgeMat]);
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    kind: 'letter', mesh: group, w, h, t,
    half: { x: w / 2, y: t / 2, z: h / 2 }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.cuboid(w / 2, 0.012, h / 2)],
  };
}

export function createCard(world, { logo, contact, scale = 1 }) {
  const w = 1.9 * scale, h = 1.05 * scale, t = 0.022;
  const tex = toTexture(drawCard({ w, h, ppu: 420, logo, contact }));
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const side = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.8 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xb0502e, roughness: 0.7 });
  const group = new THREE.Group();
  const r = rng(5);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const isTop = i === n - 1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, t, h), isTop ? [side, side, top, backMat, side, side] : [side, side, side, backMat, side, side]);
    m.position.set((r() - 0.5) * 0.08, -((n - 1) * t) / 2 + i * t, (r() - 0.5) * 0.06);
    m.rotation.y = (r() - 0.5) * 0.12 * (isTop ? 0 : 1);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  const th = (n * t) / 2;
  return {
    kind: 'card', mesh: group, w, h, t: n * t,
    half: { x: w / 2, y: th, z: h / 2 }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.cuboid(w / 2 + 0.03, th, h / 2 + 0.03)],
  };
}

export function createStamp(world, { logo, scale = 1 }) {
  const s = scale;
  const bw = 3.75 * s, bh = 0.46 * s, bd = 1.9 * s;
  const walnut = new THREE.MeshStandardMaterial({ color: 0x6e4a31, roughness: 0.55 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x2d2220, roughness: 0.9 });
  const topTex = toTexture(drawStampTop(logo));
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.7 });
  const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), [walnut, walnut, topMat, walnut, walnut, walnut]);
  block.castShadow = block.receiveShadow = true;
  const rub = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.97, 0.06 * s, bd * 0.95), rubber);
  rub.position.y = -bh / 2 - 0.03 * s;
  rub.castShadow = true;
  const prof = [[0, 0], [0.5, 0], [0.48, 0.1], [0.3, 0.24], [0.25, 0.6], [0.4, 0.9], [0.44, 1.08], [0.32, 1.25], [0, 1.3]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const knob = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), walnut);
  knob.position.y = bh / 2;
  knob.castShadow = true;
  const group = new THREE.Group();
  group.add(block, rub, knob);
  const halfY = bh / 2 + 0.06 * s;
  return {
    kind: 'stamp', mesh: group, w: bw, h: bd, t: bh,
    half: { x: bw / 2, y: halfY, z: bd / 2 }, restY: halfY, hover: 0, hoverTarget: 0,
    colliders: () => [
      world.RAPIER.ColliderDesc.cuboid(bw / 2, bh / 2 + 0.03 * s, bd / 2).setTranslation(0, -0.03 * s, 0),
      world.RAPIER.ColliderDesc.cylinder(0.65 * s, 0.4 * s).setTranslation(0, bh / 2 + 0.65 * s, 0),
    ],
    inkCanvas: drawStampInk(logo),
  };
}

export function createDecal(world, inkCanvas, { w, h, x, z, yaw = 0 }) {
  const tex = toTexture(inkCanvas);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, opacity: 0, roughness: 0.8, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.set(-Math.PI / 2, 0, yaw);
  m.position.set(x, 0.002, z);
  m.receiveShadow = true;
  m.renderOrder = 1;
  world.scene.add(m);
  return m;
}

export function createPencil(world, { scale = 1 }) {
  const len = 1.8 * scale, r = 0.055 * scale;
  const paint = new THREE.MeshStandardMaterial({ color: 0x6f7d5e, roughness: 0.5 });
  const woodM = new THREE.MeshStandardMaterial({ color: 0xd9b48a, roughness: 0.8 });
  const lead = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), paint);
  const tipLen = 0.22 * scale;
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r, tipLen, 6), woodM);
  tip.position.y = len / 2 + tipLen / 2;
  const point = new THREE.Mesh(new THREE.ConeGeometry(r * 0.25, 0.06 * scale, 6), lead);
  point.position.y = len / 2 + tipLen + 0.03 * scale;
  const end = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.1 * scale, 6), new THREE.MeshStandardMaterial({ color: 0xc8b07a, roughness: 0.35, metalness: 0.6 }));
  end.position.y = -len / 2 - 0.05 * scale;
  const inner = new THREE.Group();
  inner.add(body, tip, point, end);
  inner.rotation.z = Math.PI / 2; // lie along x
  inner.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const group = new THREE.Group();
  group.add(inner);
  // convex hull of a hexagonal prism (it rolls, then settles on a face)
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cy = Math.cos(a) * r, cz = Math.sin(a) * r;
    pts.push(-len / 2 - 0.1 * scale, cy, cz, len / 2, cy, cz);
  }
  pts.push(len / 2 + tipLen + 0.06 * scale, 0, 0);
  return {
    kind: 'pencil', mesh: group, w: len, h: r * 2, t: r * 2,
    half: { x: len / 2, y: r, z: r }, hover: 0, hoverTarget: 0,
    colliders: () => [world.RAPIER.ColliderDesc.convexHull(new Float32Array(pts))],
  };
}

export function createMug(world, { scale = 1 }) {
  const s = scale;
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xeee6da, roughness: 0.38 });
  const prof = [[0.0, 0], [0.36, 0], [0.4, 0.03], [0.43, 0.2], [0.45, 0.85], [0.46, 0.9], [0.42, 0.9], [0.405, 0.85], [0.39, 0.2], [0.0, 0.18]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), ceramic);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.4 * s, 40), new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.15 }));
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.74 * s;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2 * s, 0.05 * s, 12, 28, Math.PI * 1.2), ceramic);
  handle.position.set(0.44 * s, 0.48 * s, 0);
  handle.rotation.z = -Math.PI * 0.6;
  const group = new THREE.Group();
  group.add(cup, coffee, handle);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    kind: 'mug', mesh: group, w: 0.9 * s, h: 0.9 * s, t: 0.9 * s,
    half: { x: 0.46 * s, y: 0.45 * s, z: 0.46 * s }, hover: 0, hoverTarget: 0, static: true,
    colliders: () => [world.RAPIER.ColliderDesc.cylinder(0.45 * s, 0.46 * s).setTranslation(0, 0.45 * s, 0)],
  };
}
