// Texture cache with reference counting. Photos are decoded off the main thread
// with createImageBitmap, uploaded once, and disposed when no plane needs them.
import * as THREE from 'three';

export class TextureStore {
  constructor(renderer, { maxSize = 2048 } = {}) {
    this.renderer = renderer;
    this.maxSize = Math.min(maxSize, renderer.capabilities.maxTextureSize);
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.entries = new Map(); // url -> { refs, promise, texture, source, timer }
    this.uploadQueue = [];
  }

  acquire(url) {
    let e = this.entries.get(url);
    if (!e) {
      e = { refs: 0, texture: null, source: null, timer: 0, promise: null };
      e.promise = this.#load(url, e);
      this.entries.set(url, e);
    }
    clearTimeout(e.timer);
    e.refs++;
    return e.promise;
  }

  release(url) {
    const e = this.entries.get(url);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    if (e.refs === 0) {
      clearTimeout(e.timer);
      e.timer = setTimeout(() => this.#dispose(url), 3000);
    }
  }

  async #load(url, e) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Kan ${url} niet laden`);
    const blob = await res.blob();
    let texture;
    try {
      // Decode flipped: WebGL can't flip ImageBitmaps itself.
      let bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
      const big = Math.max(bitmap.width, bitmap.height);
      if (big > this.maxSize) {
        const scale = this.maxSize / big;
        const resized = await createImageBitmap(bitmap, {
          resizeWidth: Math.round(bitmap.width * scale),
          resizeHeight: Math.round(bitmap.height * scale),
          resizeQuality: 'high',
        });
        bitmap.close();
        bitmap = resized;
      }
      texture = new THREE.Texture(bitmap);
      texture.flipY = false;
      e.source = bitmap;
    } catch (err) {
      // Fallback: plain <img>
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      texture = new THREE.Texture(img);
      texture.flipY = true;
      e.source = img;
    }
    texture.colorSpace = THREE.NoColorSpace; // shaders work directly in display space
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = this.anisotropy;
    texture.needsUpdate = true;
    texture.userData.width = e.source.width;
    texture.userData.height = e.source.height;
    e.texture = texture;
    // Upload right away so the first frame that uses it doesn't stall.
    try { this.renderer.initTexture(texture); } catch { /* uploaded on first use */ }
    return texture;
  }

  #dispose(url) {
    const e = this.entries.get(url);
    if (!e || e.refs > 0) return;
    this.entries.delete(url);
    if (e.texture) e.texture.dispose();
    if (e.source && typeof e.source.close === 'function') e.source.close();
    else if (e.source && e.source.src) URL.revokeObjectURL(e.source.src);
  }
}
