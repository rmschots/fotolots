// Asset loading: content, fonts, images (decoded off the main thread where possible).

export const SHARED = '../shared/';

export async function loadContent() {
  const res = await fetch(SHARED + 'content.json');
  if (!res.ok) throw new Error('content.json kon niet geladen worden');
  return res.json();
}

export async function loadFonts() {
  if (!document.fonts) return;
  const faces = [
    '400 40px "Cormorant Garamond"', '500 40px "Cormorant Garamond"', '600 40px "Cormorant Garamond"',
    'italic 400 40px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"',
    '300 20px "Jost"', '400 20px "Jost"', '500 20px "Jost"',
    '400 30px "Caveat"', '600 30px "Caveat"',
  ];
  await Promise.race([
    Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null))),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}

const cache = new Map();

/**
 * Load an image as something drawable on a 2D canvas (ImageBitmap or HTMLImageElement).
 * maxSide downsizes big photos while decoding, which keeps memory and upload costs low.
 */
export function loadImage(path, maxSide = 0) {
  const key = path + '|' + maxSide;
  if (cache.has(key)) return cache.get(key);
  const url = path.startsWith('http') || path.startsWith('../') ? path : SHARED + path;
  const p = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status);
      const blob = await res.blob();
      if ('createImageBitmap' in window && !blob.type.includes('svg')) {
        let bmp = await createImageBitmap(blob);
        if (maxSide && Math.max(bmp.width, bmp.height) > maxSide) {
          const s = maxSide / Math.max(bmp.width, bmp.height);
          const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
          try {
            const small = await createImageBitmap(bmp, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
            bmp.close();
            bmp = small;
          } catch { /* keep full size */ }
        }
        return bmp;
      }
      return await elementFromBlob(blob);
    } catch (e) {
      // Fallback via <img> (e.g. older Safari without createImageBitmap(Blob) for AVIF)
      try {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        await img.decode();
        return img;
      } catch {
        console.warn('Afbeelding niet geladen:', url, e);
        return null;
      }
    }
  })();
  cache.set(key, p);
  return p;
}

function elementFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(blob);
  });
}

/** Synchronous peek: returns the decoded image if it's already loaded. */
const ready = new Map();
export function peekImage(path, maxSide = 0) {
  return ready.get(path + '|' + maxSide) || null;
}
export async function getImage(path, maxSide = 0) {
  const img = await loadImage(path, maxSide);
  if (img) ready.set(path + '|' + maxSide, img);
  return img;
}

/** The logo as an <img>, so it can be drawn and tinted on canvases. */
let logoPromise = null;
export function loadLogo() {
  if (!logoPromise) {
    logoPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = SHARED + 'logo.svg';
    });
  }
  return logoPromise;
}
