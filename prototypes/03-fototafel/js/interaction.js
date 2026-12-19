// Pointer input on the table: hover lift, grab/drag/toss with corner-drag rotation, taps, pulling the ribbon.
import * as THREE from 'three';
import { gsap } from 'gsap';

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qf = new THREE.Quaternion().setFromAxisAngle(Z, Math.PI);
const _e = new THREE.Euler();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Interaction {
  constructor(app) {
    this.app = app;
    this.world = app.world;
    this.canvas = app.world.canvas;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane(Y.clone(), 0);
    this.pointerId = null;
    this.down = null;
    this.drag = null;
    this.hovered = null;
    this.hoverDirty = false;
    this.lastMouse = null;

    this.canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e), { passive: true });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e, true));
    this.canvas.addEventListener('pointerleave', () => { this.world.parallaxTarget.set(0, 0); this.setHover(null); });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setNdc(x, y) {
    this.ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  }

  pick(x, y) {
    this.setNdc(x, y);
    this.ray.setFromCamera(this.ndc, this.world.camera);
    const objs = [];
    for (const it of this.world.items) if (!it.detached && it.pickable !== false && it.mesh.visible) objs.push(it.mesh);
    const hits = this.ray.intersectObjects(objs, true);
    for (const h of hits) {
      const item = h.object.userData.item;
      if (item) return { item, object: h.object, point: h.point.clone() };
    }
    return null;
  }

  planePoint(x, y, height, out) {
    this.setNdc(x, y);
    this.ray.setFromCamera(this.ndc, this.world.camera);
    this.plane.constant = -height;
    return this.ray.ray.intersectPlane(this.plane, out);
  }

  onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    const base = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!this.app.canInteract()) {
      this.down = { ...base, blank: true };
      // tapping the thing you are holding (e.g. to flip a print) is not a "put it back"
      const held = [...this.app.presented].map((it) => it.mesh);
      if (held.length) {
        this.setNdc(e.clientX, e.clientY);
        this.ray.setFromCamera(this.ndc, this.world.camera);
        const h = this.ray.intersectObjects(held, true)[0];
        if (h) this.down.held = h.object.userData.item;
      }
      return;
    }
    const hit = this.pick(e.clientX, e.clientY);
    this.down = { ...base, hit };
    if (hit && hit.object.userData.bow && hit.item.tied) {
      this.down.bow = true;
      this.down.bowStart = hit.point.clone();
      this.down.pull = 0;
    }
    this.app.firstInteraction();
  }

  onMove(e) {
    if (e.pointerType === 'mouse') {
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.setNdc(e.clientX, e.clientY);
      this.world.parallaxTarget.set(this.ndc.x, this.ndc.y);
      this.app.pointerNdc.copy(this.ndc);
    }
    const d = this.down;
    if (d && e.pointerId === this.pointerId) {
      const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (d.bow) { this.pullBow(e); return; }
      if (!this.drag && d.hit && d.hit.item.draggable !== false && dist > (d.type === 'mouse' ? 4 : 9) && this.app.canInteract()) this.startDrag(e);
      if (this.drag) this.planePoint(e.clientX, e.clientY, this.drag.height, this.drag.pointerTarget) && this.world.clampToView(this.drag.pointerTarget);
    } else if (e.pointerType === 'mouse') {
      this.hoverDirty = true;
    }
  }

  onUp(e, cancelled = false) {
    if (e.pointerId !== this.pointerId) return;
    const d = this.down;
    this.pointerId = null;
    this.down = null;
    try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!d) return;
    if (d.bow) { this.releaseBow(d); return; }
    if (this.drag) { this.endDrag(); return; }
    if (cancelled) return;
    const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    const dt = performance.now() - d.t;
    if (dist < 12 && dt < 650) {
      if (d.held) this.app.onPresentedTap(d.held);
      else if (d.blank || !d.hit) this.app.onBlankTap();
      else this.app.onTap(d.hit.item, d.hit.object);
    }
  }

  // ---------- drag ----------

  startDrag() {
    const { item, point } = this.down.hit;
    if (!item.body) return;
    this.world.setKinematic(item);
    const t = item.body.translation();
    const r = item.body.rotation();
    const quat = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const up = _v.copy(Y).applyQuaternion(quat);
    const flipped = up.y < 0 && item.kind !== 'pencil';
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const yaw = flipped ? Math.atan2(ax.z, -ax.x) : Math.atan2(-ax.z, ax.x);
    const lift = item.kind === 'stamp' ? 0.8 : item.kind === 'envelope' || item.kind === 'voucher' ? 0.6 : 0.5;
    const off = new THREE.Vector3(point.x - t.x, 0, point.z - t.z).applyAxisAngle(Y, -yaw);
    if (item.kind === 'pencil') off.set(0, 0, 0);
    const grab = new THREE.Vector3(point.x, 0, point.z);
    this.drag = {
      item, yaw, flipped, off, lift,
      height: Math.max(t.y, item.half.y) + lift,
      curY: t.y,
      target: grab.clone(),
      pointerTarget: grab.clone(),
      tiltX: 0, tiltZ: 0, omega: 0,
      vel: new THREE.Vector3(),
      hist: [],
      startQuat: quat,
      blend: 0,
    };
    this.drag.pointerTarget.y = this.drag.height;
    this.setHover(null);
    item.hoverTarget = 0;
    document.body.classList.add('cursor-grabbing');
    this.app.onDragStart(item);
  }

  update(dt) {
    const d = this.drag;
    if (d) {
      const now = performance.now();
      const k = 1 - Math.exp(-dt * 32);
      d.target.x += (d.pointerTarget.x - d.target.x) * k;
      d.target.z += (d.pointerTarget.z - d.target.z) * k;
      d.hist.push({ t: now, x: d.target.x, z: d.target.z });
      while (d.hist.length > 2 && now - d.hist[0].t > 110) d.hist.shift();
      const a = d.hist[0], b = d.hist[d.hist.length - 1];
      const span = Math.max(16, b.t - a.t) / 1000;
      d.vel.set((b.x - a.x) / span, 0, (b.z - a.z) / span);

      // grabbed off-centre: the paper swings so the grab point leads
      const r = _v.copy(d.off).applyAxisAngle(Y, d.yaw);
      const torque = (r.z * d.vel.x - r.x * d.vel.z) * 0.9 / (0.35 + r.lengthSq());
      const kk = 1 - Math.exp(-dt * 9);
      d.omega += (clamp(torque, -7, 7) - d.omega) * kk;
      if (d.item.kind !== 'stamp') d.yaw += d.omega * dt;

      d.curY += (d.height - d.curY) * (1 - Math.exp(-dt * 14));
      d.tiltX += (clamp(d.vel.z * 0.028, -0.32, 0.32) - d.tiltX) * kk;
      d.tiltZ += (clamp(-d.vel.x * 0.028, -0.32, 0.32) - d.tiltZ) * kk;

      const c = _v.copy(d.off).applyAxisAngle(Y, d.yaw);
      const cx = d.target.x - c.x, cz = d.target.z - c.z;
      const q = new THREE.Quaternion().setFromEuler(_e.set(d.tiltX, 0, d.tiltZ, 'XYZ'));
      q.multiply(_q.setFromAxisAngle(Y, d.yaw));
      if (d.flipped) q.multiply(_qf);
      if (d.blend < 1) {
        d.blend = Math.min(1, d.blend + dt / 0.16);
        q.copy(d.startQuat.clone().slerp(q, d.blend * d.blend * (3 - 2 * d.blend)));
      }
      d.item.body.setNextKinematicTranslation({ x: cx, y: d.curY, z: cz });
      d.item.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }

    if (this.hoverDirty && !this.drag && !this.down && this.lastMouse) {
      this.hoverDirty = false;
      const hit = this.app.canInteract() ? this.pick(this.lastMouse.x, this.lastMouse.y) : null;
      this.setHover(hit);
    }
  }

  setHover(hit) {
    const item = hit?.item || null;
    if (this.hovered && this.hovered !== item) this.hovered.hoverTarget = 0;
    this.hovered = item;
    document.body.classList.remove('cursor-grab', 'cursor-pointer');
    if (item) {
      const v = item.body ? item.body.linvel() : { x: 0, y: 0, z: 0 };
      if (item.draggable !== false && Math.hypot(v.x, v.y, v.z) < 0.5) item.hoverTarget = item.kind === 'stamp' ? 0.04 : 0.075;
      document.body.classList.add(hit.object.userData.bow ? 'cursor-pointer' : item.draggable === false ? 'cursor-pointer' : 'cursor-grab');
    }
  }

  endDrag() {
    const d = this.drag;
    this.drag = null;
    document.body.classList.remove('cursor-grabbing');
    const item = d.item;
    this.world.setDynamic(item);
    const speed = Math.min(26, d.vel.length());
    const v = d.vel.clone().setLength(speed);
    const heavy = item.kind === 'stamp' ? 0.5 : 1;
    item.body.setLinvel({ x: v.x * 0.92 * heavy, y: 0.3 + speed * 0.04, z: v.z * 0.92 * heavy }, true);
    let ax = 0, az = 0;
    if (speed > 9 && (item.kind === 'print' || item.kind === 'card')) {
      // a hard flick can make it tumble (and land face down)
      const s = (speed - 9) * (0.35 + Math.random() * 0.45);
      ax = (v.z / speed) * s;
      az = (-v.x / speed) * s;
    }
    item.body.setAngvel({ x: ax, y: d.omega * 0.9, z: az }, true);
    item.body.wakeUp();
    this.app.onDragEnd(item, speed);
    this.hoverDirty = true;
  }

  // ---------- ribbon ----------

  pullBow(e) {
    const d = this.down;
    const v = d.hit.item;
    const p = new THREE.Vector3();
    if (!this.planePoint(e.clientX, e.clientY, d.bowStart.y, p)) return;
    const delta = p.sub(d.bowStart);
    d.pull = delta.length();
    const r = v.body.rotation();
    const inv = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert();
    delta.applyQuaternion(inv);
    const len = delta.length();
    const lim = 0.9 * (1 - Math.exp(-len * 1.4));
    if (len > 0) delta.setLength(lim);
    v.bow.position.copy(v.bowHome).add(delta);
    v.bow.position.y = v.bowHome.y + lim * 0.25;
    v.bow.rotation.y = delta.x * 0.4;
    v.stripA.scale.y = v.stripB.scale.y = 1 + lim * 0.6;
    document.body.classList.add('cursor-grabbing');
  }

  releaseBow(d) {
    document.body.classList.remove('cursor-grabbing');
    const v = d.hit.item;
    if (d.pull > 0.5) { this.app.untie(v, true); return; }
    if (d.pull < 0.12) {
      this.resetBow(v);
      this.app.onTap(v, d.hit.object);
      return;
    }
    this.resetBow(v);
  }

  resetBow(v) {
    gsap.to(v.bow.position, { x: v.bowHome.x, y: v.bowHome.y, z: v.bowHome.z, duration: 0.9, ease: 'elastic.out(1, 0.35)' });
    gsap.to(v.bow.rotation, { y: 0, duration: 0.6, ease: 'power3.out' });
    gsap.to([v.stripA.scale, v.stripB.scale], { y: 1, duration: 0.5, ease: 'power3.out' });
  }
}
