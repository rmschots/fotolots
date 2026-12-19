// Renderer, camera framing, window light, the oak table and the Rapier world.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { drawWood, drawWindowCookie, toTexture, setMaxAnisotropy } from './textures.js';

const DEG = Math.PI / 180;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
const _e = new THREE.Euler();

export class World {
  constructor(canvas, { mobile, reduced, lowPower }) {
    this.canvas = canvas;
    this.mobile = mobile;
    this.reduced = reduced;
    this.lowPower = lowPower;
    this.items = [];
    this.rect = { w: 17, h: 10.5, cz: 0 };
    this.baseCam = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    this.shake = 0;
    this.parallax = new THREE.Vector2();
    this.parallaxTarget = new THREE.Vector2();
  }

  async init(onProgress) {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer = renderer;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.75 : 2);
    renderer.setPixelRatio(this.dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8a6c50);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.5, 120);

    // ---- light: soft sky fill + warm sun through a window (spot light with a window cookie)
    this.hemi = new THREE.HemisphereLight(0xf7f2ec, 0x8a7360, 1.05);
    scene.add(this.hemi);

    const sun = new THREE.SpotLight(0xffe4c4, 3.9, 0, 20 * DEG, 0.12, 0);
    sun.position.set(-21, 31, -15);
    sun.target.position.set(1.2, 0, 1.0);
    sun.castShadow = true;
    const sm = this.mobile || this.lowPower ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = this.mobile ? 2.5 : 4;
    sun.shadow.camera.near = 18;
    sun.shadow.camera.far = 80;
    sun.map = toTexture(drawWindowCookie(this.mobile ? 512 : 1024), { mipmaps: false });
    scene.add(sun, sun.target);
    this.sun = sun;
    this.sunBase = 3.9;

    // cool bounce from the room
    const fill = new THREE.DirectionalLight(0xe4ecff, 0.35);
    fill.position.set(10, 12, 14);
    scene.add(fill);

    // light for things held up to the camera (only on while presenting)
    this.presentLight = new THREE.DirectionalLight(0xfff4e6, 0);
    scene.add(this.presentLight, this.presentLight.target);

    onProgress?.(0.05);

    // ---- table
    const wood = drawWood(this.mobile ? 1024 : 2048);
    const woodMap = toTexture(wood.map, { repeat: [8, 8] });
    const woodBump = toTexture(wood.bump, { srgb: false, repeat: [8, 8] });
    const tableMat = new THREE.MeshStandardMaterial({ map: woodMap, bumpMap: woodBump, bumpScale: 1.2, roughness: 0.62, metalness: 0 });
    const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), tableMat);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    scene.add(table);
    this.table = table;

    // veil: dims the table while something is held up
    this.veil = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshBasicMaterial({ color: 0x1b130d, transparent: true, opacity: 0, depthWrite: false })
    );
    this.veil.visible = false;
    scene.add(this.veil);

    onProgress?.(0.12);

    // ---- physics
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.physics = new RAPIER.World({ x: 0, y: -26, z: 0 });
    this.physics.integrationParameters.numSolverIterations = 6;
    this.tableBody = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.tableCollider = null;

    this.resize();
    onProgress?.(0.2);
  }

  // Area (in table units) the layout lives in, depending on screen shape.
  computeRect(aspect) {
    if (aspect >= 1.15) {
      const h = 10.6;
      return { w: Math.min(19.5, Math.max(14.5, h * aspect * 0.97)), h, cz: 0 };
    }
    if (aspect >= 0.8) return { w: 13, h: 12, cz: 0 };
    const w = 7.9;
    return { w, h: Math.min(15.5, Math.max(11.5, (w / aspect) * 0.86)), cz: 0 };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const aspect = w / h;
    this.renderer.setSize(w, h, false);
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = aspect < 0.8 ? 34 : 30;
    this.rect = this.computeRect(aspect);
    const elev = (aspect < 0.8 ? 68 : 61) * DEG;
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const target = new THREE.Vector3(0, 0, this.rect.cz + (aspect < 0.8 ? 0.2 : 0.35));
    const { w: RW, h: RH, cz } = this.rect;
    const corners = [[-RW / 2, -RH / 2], [RW / 2, -RH / 2], [-RW / 2, RH / 2], [RW / 2, RH / 2]];
    const mx = 0.97, myTop = aspect < 0.8 ? 0.8 : 0.84, myBot = aspect < 0.8 ? -0.84 : -0.86;
    let lo = 4, hi = 120;
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      cam.position.copy(target).addScaledVector(dir, mid);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      let ok = true;
      for (const [x, z] of corners) {
        _v.set(x, 0, z + cz).project(cam);
        if (Math.abs(_v.x) > mx || _v.y > myTop || _v.y < myBot) { ok = false; break; }
      }
      if (ok) hi = mid; else lo = mid;
    }
    cam.position.copy(target).addScaledVector(dir, hi);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.baseCam.pos.copy(cam.position);
    this.baseCam.quat.copy(cam.quaternion);
    this.camTarget = target;
    this.camDist = hi;

    // footprint of the view on the table -> table collider (objects fall off past the screen edge)
    const pts = [];
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    this.footprint = [];
    for (const [nx, ny] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ray.setFromCamera({ x: nx, y: ny }, cam);
      if (ray.ray.intersectPlane(plane, hit)) this.footprint.push(hit.clone());
    }
    const cx = this.footprint.reduce((s, p) => s + p.x, 0) / 4;
    const czz = this.footprint.reduce((s, p) => s + p.z, 0) / 4;
    for (const p of this.footprint) {
      const x = cx + (p.x - cx) * 1.02, z = czz + (p.z - czz) * 1.02;
      pts.push(x, 0, z, x, -1, z);
    }
    if (this.tableCollider) this.physics.removeCollider(this.tableCollider, false);
    const desc = this.RAPIER.ColliderDesc.convexHull(new Float32Array(pts)) || this.RAPIER.ColliderDesc.cuboid(RW, 0.5, RH).setTranslation(0, -0.5, 0);
    desc.setFriction(0.5).setRestitution(0.1);
    this.tableCollider = this.physics.createCollider(desc, this.tableBody);

    // sun cone covers the footprint
    const far = this.footprint.reduce((m, p) => Math.max(m, p.distanceTo(this.sun.target.position)), 0);
    const dist = this.sun.position.distanceTo(this.sun.target.position);
    this.sun.angle = Math.min(60 * DEG, Math.atan(far / dist) / 0.74);
    this.sun.shadow.camera.updateProjectionMatrix();

    // place the veil
    this.veil.position.copy(cam.position).addScaledVector(_v.set(0, 0, -1).applyQuaternion(cam.quaternion), 13);
    this.veil.quaternion.copy(cam.quaternion);
  }

  // Bounds that drags are clamped to (slightly inside the visible footprint).
  clampToView(p, margin = 0.4) {
    const { w, h, cz } = this.rect;
    p.x = Math.max(-w / 2 - 1.2 + margin, Math.min(w / 2 + 1.2 - margin, p.x));
    p.z = Math.max(cz - h / 2 - 0.9 + margin, Math.min(cz + h / 2 + 1.1 - margin, p.z));
    return p;
  }

  // Map normalised layout coordinates (-1..1) to table coordinates.
  at(u, v) {
    return { x: (u * this.rect.w) / 2, z: this.rect.cz + (v * this.rect.h) / 2 };
  }

  addItem(item) {
    this.items.push(item);
    item.mesh.traverse((o) => { o.userData.item = item; });
    this.scene.add(item.mesh);
    return item;
  }

  createBody(item, { x, y, z, yaw = 0, quat = null, kind = 'dynamic', colliders, density = 1, friction = 0.45, restitution = 0.06, linDamp = 0.45, angDamp = 0.9, ccd = false }) {
    const R = this.RAPIER;
    const desc = kind === 'fixed' ? R.RigidBodyDesc.fixed() : kind === 'kinematic' ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic();
    const q = quat || _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    desc.setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(linDamp).setAngularDamping(angDamp).setCcdEnabled(ccd);
    const body = this.physics.createRigidBody(desc);
    for (const c of colliders) {
      c.setDensity(density).setFriction(friction).setRestitution(restitution);
      this.physics.createCollider(c, body);
    }
    item.body = body;
    return body;
  }

  setKinematic(item) {
    item.body.setBodyType(this.RAPIER.RigidBodyType.KinematicPositionBased, true);
  }

  setDynamic(item) {
    item.body.setBodyType(this.RAPIER.RigidBodyType.Dynamic, true);
  }

  // Pose in front of the (resting) camera, with local +y facing the viewer and local -z pointing up on screen.
  presentPose(p, outPos, outQuat) {
    const cam = this.camera;
    const tan = Math.tan((cam.fov * DEG) / 2);
    const d = Math.max(p.height / (2 * tan * p.frac), p.width / (2 * tan * cam.aspect * (p.fracW || 0.85)));
    const halfH = d * tan, halfW = halfH * cam.aspect;
    const bq = this.baseCam.quat;
    outPos.copy(this.baseCam.pos)
      .addScaledVector(_v.set(0, 0, -1).applyQuaternion(bq), d - (p.lift || 0))
      .addScaledVector(_v.set(1, 0, 0).applyQuaternion(bq), (p.ndcX || 0) * halfW)
      .addScaledVector(_v.set(0, 1, 0).applyQuaternion(bq), (p.ndcY || 0) * halfH);
    _e.set(p.tiltX || 0, p.tiltY || 0, p.roll || 0, 'XYZ');
    outQuat.copy(bq).multiply(_q.setFromEuler(_e)).multiply(_qx);
    if (p.flip) outQuat.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), p.flip));
    return d;
  }

  step(dt) {
    this.physics.timestep = Math.min(Math.max(dt, 1 / 240), 1 / 30);
    this.physics.step();
  }

  sync(dt) {
    const k = 1 - Math.exp(-dt * 12);
    for (const it of this.items) {
      if (it.detached || !it.body) continue;
      const t = it.body.translation();
      const r = it.body.rotation();
      it.hover += ((it.hoverTarget || 0) - it.hover) * k;
      it.mesh.position.set(t.x, t.y + it.hover, t.z);
      it.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  updateCamera(dt, time) {
    const cam = this.camera;
    const k = 1 - Math.exp(-dt * 3);
    this.parallax.lerp(this.parallaxTarget, k);
    cam.position.copy(this.baseCam.pos);
    cam.quaternion.copy(this.baseCam.quat);
    if (!this.reduced) {
      const right = _v.set(1, 0, 0).applyQuaternion(this.baseCam.quat);
      cam.position.addScaledVector(right, this.parallax.x * 0.35);
      cam.position.z += this.parallax.y * 0.25;
      cam.lookAt(this.camTarget.x + this.parallax.x * 0.1, 0, this.camTarget.z);
    }
    if (this.shake > 0.001) {
      const s = this.shake;
      cam.position.x += (Math.sin(time * 61) + Math.sin(time * 37)) * 0.05 * s;
      cam.position.z += (Math.cos(time * 53) + Math.sin(time * 29)) * 0.05 * s;
      cam.rotateZ(Math.sin(time * 47) * 0.004 * s);
      this.shake *= Math.exp(-dt * 7);
    }
    // gentle "clouds passing" on the sun
    if (!this.reduced) {
      this.sun.intensity = this.sunBase * (0.93 + 0.07 * Math.sin(time * 0.21) * Math.sin(time * 0.083 + 1.3));
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
