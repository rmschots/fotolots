// Small shared helpers.
import * as THREE from 'three';

export const SHARED = '../shared/';
export const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reducedMotionQuery.matches;
export const coarsePointer = matchMedia('(pointer: coarse)').matches;
export const isSmallScreen = () => innerWidth < 760;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent exponential smoothing. */
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Kon ${url} niet laden`));
    img.src = url;
  });
}

/**
 * Loads an image as a texture, downscaling it on a canvas when it is larger than maxSize,
 * so huge photos never exceed mobile GPU limits.
 */
export async function loadTexture(url, maxSize = 2048) {
  const img = await loadImage(url);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const s = Math.min(1, maxSize / Math.max(w, h));
  let source = img;
  if (s < 1) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * s);
    c.height = Math.round(h * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    source = c;
  }
  const tex = new THREE.Texture(source);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.aspect = w / h;
  return tex;
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
