// Every page of the album, drawn on a 2D canvas in logical units (1000 x 1300).
// Each draw() returns hotspots so clicks on the 3D page can be mapped back to actions.

export const PW = 1000;
export const PH = 1300;

const C = {
  paper: '#f8f4ec',
  ink: '#2b2420',
  soft: '#7a6a5e',
  faint: '#b4a798',
  accent: '#9a5a3c',
  endpaper: '#c6c8b2',
  endInk: '#e2e2cf',
  kraft: '#d8cab4',
};
const SERIF = '"Cormorant Garamond", "Times New Roman", serif';
const SANS = '"Jost", "Helvetica Neue", Arial, sans-serif';
const HAND = '"Caveat", "Segoe Script", cursive';

/* ------------------------------------------------------------------ */
/* shared resources                                                    */
/* ------------------------------------------------------------------ */

let grain = null;
function grainCanvas() {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 70;
    d.data[i] = v; d.data[i + 1] = v * 0.97; d.data[i + 2] = v * 0.92; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  // a few soft paper fibres
  g.globalAlpha = 0.07;
  g.strokeStyle = '#5a4a3a';
  for (let i = 0; i < 60; i++) {
    g.beginPath();
    const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * Math.PI;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8 + 3, x + Math.cos(a) * 16, y + Math.sin(a) * 16);
    g.stroke();
  }
  grain = c;
  return c;
}

let logoRaster = null; // logo.svg rasterised at 4x its viewBox (1500 x 750)
export function setLogo(img) {
  if (!img) return;
  const c = document.createElement('canvas');
  c.width = 1500; c.height = 750;
  c.getContext('2d').drawImage(img, 0, 0, 1500, 750);
  logoRaster = c;
}
// crop boxes in raster coordinates (viewBox * 4)
const LOGO_FULL = { x: 30, y: 186, w: 1446, h: 452 };
const LOGO_MARK = { x: 32, y: 228, w: 234, h: 316 };

const tintCache = new Map();
function tinted(box, color) {
  const key = box.x + ',' + box.y + color;
  if (tintCache.has(key)) return tintCache.get(key);
  const c = document.createElement('canvas');
  c.width = box.w; c.height = box.h;
  const g = c.getContext('2d');
  if (logoRaster) g.drawImage(logoRaster, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, box.w, box.h);
  tintCache.set(key, c);
  return c;
}
export function drawLogo(ctx, x, y, w, color = C.ink, mark = false) {
  const box = mark ? LOGO_MARK : LOGO_FULL;
  const h = w * box.h / box.w;
  ctx.drawImage(tinted(box, color), x, y, w, h);
  return h;
}
export const logoAspect = LOGO_FULL.h / LOGO_FULL.w;

/* ------------------------------------------------------------------ */
/* text helpers                                                        */
/* ------------------------------------------------------------------ */

function setFont(ctx, f) { ctx.font = f; }

function spaced(ctx, text, x, y, spacing = 0, align = 'left') {
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = spacing + 'px';
    ctx.textAlign = align;
    // letterSpacing adds trailing space; compensate when centring / right aligning
    const dx = align === 'center' ? spacing / 2 : align === 'right' ? spacing : 0;
    ctx.fillText(text, x + dx, y);
    ctx.letterSpacing = '0px';
    ctx.textAlign = 'left';
    return;
  }
  const chars = [...text];
  const w = chars.reduce((s, ch) => s + ctx.measureText(ch).width + spacing, -spacing);
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  ctx.textAlign = 'left';
  for (const ch of chars) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
}
function spacedWidth(ctx, text, spacing) {
  return ctx.measureText(text).width + spacing * (text.length - 1);
}

function wrap(ctx, text, maxW) {
  const out = [];
  for (const raw of String(text).split('\n')) {
    const words = raw.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function para(ctx, text, x, y, maxW, lh, align = 'left') {
  const lines = wrap(ctx, text, maxW);
  ctx.textAlign = align;
  for (const l of lines) { ctx.fillText(l, x, y); y += lh; }
  ctx.textAlign = 'left';
  return { y, lines: lines.length };
}

/* ------------------------------------------------------------------ */
/* drawing helpers                                                     */
/* ------------------------------------------------------------------ */

function paperBase(ctx, side, tint = C.paper) {
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, PW, PH);
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = ctx.createPattern(grainCanvas(), 'repeat');
  ctx.fillRect(0, 0, PW, PH);
  ctx.restore();
  gutter(ctx, side);
}

function gutter(ctx, side, strength = 1) {
  // soft shadow where the page curves into the binding
  const gx = side === 'R' ? 0 : PW;
  const dir = side === 'R' ? 1 : -1;
  let g = ctx.createLinearGradient(gx, 0, gx + dir * 120, 0);
  g.addColorStop(0, `rgba(60,42,28,${0.2 * strength})`);
  g.addColorStop(0.18, `rgba(60,42,28,${0.08 * strength})`);
  g.addColorStop(1, 'rgba(60,42,28,0)');
  ctx.fillStyle = g;
  ctx.fillRect(side === 'R' ? 0 : PW - 120, 0, 120, PH);
  // faint highlight on the outer edge
  const ox = side === 'R' ? PW : 0;
  g = ctx.createLinearGradient(ox, 0, ox - dir * 40, 0);
  g.addColorStop(0, `rgba(60,42,28,${0.06 * strength})`);
  g.addColorStop(1, 'rgba(60,42,28,0)');
  ctx.fillStyle = g;
  ctx.fillRect(side === 'R' ? PW - 40 : 0, 0, 40, PH);
}

function runningHead(ctx, side, text, folio) {
  ctx.fillStyle = C.faint;
  setFont(ctx, `400 17px ${SANS}`);
  const y = 82;
  if (side === 'L') spaced(ctx, 'FOTOLOTS', 90, y, 5);
  else spaced(ctx, text.toUpperCase(), PW - 90, y, 5, 'right');
  if (folio) {
    setFont(ctx, `400 19px ${SANS}`);
    ctx.fillStyle = C.soft;
    spaced(ctx, String(folio), side === 'L' ? 90 : PW - 90, PH - 62, 2, side === 'L' ? 'left' : 'right');
  }
}

function kicker(ctx, text, x, y, color = C.accent, align = 'left') {
  setFont(ctx, `500 18px ${SANS}`);
  ctx.fillStyle = color;
  spaced(ctx, text.toUpperCase(), x, y, 6, align);
}

function rule(ctx, x, y, w, color = 'rgba(43,36,32,.22)') {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, 1.5);
}

/** Draw an image cover-cropped into a box, mounted with a soft print shadow. */
function photo(ctx, img, x, y, w, h, opt = {}) {
  const { shadow = true, focus = [0.5, 0.5], radius = 0 } = opt;
  ctx.save();
  if (shadow) {
    ctx.shadowColor = 'rgba(50,35,20,.28)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#e8dfd2';
    ctx.fillRect(x, y, w, h);
    ctx.shadowColor = 'transparent';
  }
  if (img) {
    const iw = img.width, ih = img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    const sx = (iw - sw) * focus[0], sy = (ih - sh) * focus[1];
    if (radius) { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  } else {
    ctx.fillStyle = '#e6ddd0';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(122,106,94,.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }
  ctx.restore();
}

function arrow(ctx, x, y, s = 1, color = C.paper) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 2.4 * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + 26 * s, y);
  ctx.moveTo(x + 16 * s, y - 10 * s); ctx.lineTo(x + 26 * s, y); ctx.lineTo(x + 16 * s, y + 10 * s);
  ctx.stroke();
  ctx.restore();
}

function pillButton(ctx, x, y, label, filled = true) {
  setFont(ctx, `500 21px ${SANS}`);
  const tw = spacedWidth(ctx, label.toUpperCase(), 4.5);
  const w = tw + 46 + 70, h = 80;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  if (filled) {
    ctx.shadowColor = 'rgba(43,36,32,.3)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    ctx.fillStyle = C.ink; ctx.fill();
  } else {
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = filled ? C.paper : C.ink;
  setFont(ctx, `500 21px ${SANS}`);
  spaced(ctx, label.toUpperCase(), x + 46, y + h / 2 + 7.5, 4.5);
  arrow(ctx, x + 46 + tw + 22, y + h / 2, 1, filled ? C.paper : C.ink);
  return { x, y, w, h };
}

function photoCorners(ctx, x, y, w, h, size = 54) {
  ctx.save();
  ctx.fillStyle = '#2f2824';
  ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  const corner = (cx, cy, sx, sy) => {
    ctx.beginPath();
    ctx.moveTo(cx - sx * 8, cy - sy * 8);
    ctx.lineTo(cx + sx * size, cy - sy * 8);
    ctx.lineTo(cx - sx * 8, cy + sy * size);
    ctx.closePath();
    ctx.fill();
  };
  corner(x, y, 1, 1); corner(x + w, y, -1, 1); corner(x, y + h, 1, -1); corner(x + w, y + h, -1, -1);
  ctx.restore();
}

function endpaper(ctx, color = C.endpaper) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, PW, PH);
  ctx.save();
  ctx.globalAlpha = 0.5;
  const mark = tinted(LOGO_MARK, C.endInk);
  const mw = 46, mh = mw * LOGO_MARK.h / LOGO_MARK.w;
  for (let row = 0, y = 30; y < PH + 60; row++, y += 112) {
    for (let x = (row % 2) * 70 - 20; x < PW + 60; x += 140) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((row % 2 ? -1 : 1) * 0.12);
      ctx.drawImage(mark, -mw / 2, -mh / 2, mw, mh);
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = ctx.createPattern(grainCanvas(), 'repeat');
  ctx.fillRect(0, 0, PW, PH);
  ctx.restore();
}

function label(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(40,30,20,.25)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#f7f1e6';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(154,90,60,.45)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x + 14, y + 14, w - 28, h - 28, 3); ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* justified photo layout                                              */
/* ------------------------------------------------------------------ */

function compositions(n, maxPer = 3) {
  const out = [];
  const rec = (left, acc) => {
    if (left === 0) { out.push(acc); return; }
    for (let k = 1; k <= Math.min(maxPer, left); k++) rec(left - k, [...acc, k]);
  };
  rec(n, []);
  return out;
}

function justify(items, box, gap) {
  let best = null;
  for (const rows of compositions(items.length)) {
    let idx = 0, total = 0, penalty = 0;
    const rowData = [];
    for (const k of rows) {
      const its = items.slice(idx, idx + k); idx += k;
      const ar = its.reduce((s, p) => s + p.w / p.h, 0);
      const rh = (box.w - gap * (k - 1)) / ar;
      // avoid giant single portrait rows and tiny strips
      if (k === 1 && its[0].h > its[0].w) penalty += 400;
      if (rh < 150) penalty += (150 - rh) * 4;
      rowData.push({ its, rh });
      total += rh;
    }
    total += gap * (rows.length - 1);
    // wasted page area (as a height): under-filled, or shrunk to fit (empty side margins)
    const fill = total <= box.h ? (box.h - total) : (total - box.h) * box.h / total;
    const score = fill + penalty;
    if (!best || score < best.score) best = { score, rowData, total };
  }
  // scale to fit and centre; spread rows a little when there's room left
  const s = Math.min(1, (box.h) / best.total);
  const out = [];
  const rowsN = best.rowData.length;
  const spare = Math.max(0, box.h - best.total * s);
  const extraGap = rowsN > 1 ? Math.min(spare / (rowsN - 1), 40) : 0;
  const totalH = best.total * s + extraGap * (rowsN - 1);
  let y = box.y + (box.h - totalH) / 2;
  for (const r of best.rowData) {
    const rh = r.rh * s;
    const rowW = r.its.reduce((sum, p) => sum + rh * p.w / p.h, 0) + gap * s * (r.its.length - 1);
    let x = box.x + (box.w - rowW) / 2;
    for (const p of r.its) {
      const w = rh * p.w / p.h;
      out.push({ p, x, y, w, h: rh });
      x += w + gap * s;
    }
    y += rh + gap * s + extraGap;
  }
  return { rects: out, score: best.score };
}

/* ------------------------------------------------------------------ */
/* the album                                                           */
/* ------------------------------------------------------------------ */

export const POCKET = { x: 110, y: 905, w: 780, h: 318 };
export const CARD = { x: 190, y: 760, w: 620, h: 380 }; // logical page coords when tucked

const ROMAN = ['I', 'II', 'III', 'IV'];

function slug(s) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function buildAlbum(content) {
  const { brand, services, about, portfolio, contact } = content;
  const sides = [];
  const groups = {};
  const year = new Date().getFullYear();

  const P = (def) => { def.index = sides.length; def.side = sides.length % 2 === 0 ? 'R' : 'L'; def.folio = sides.length + 1; sides.push(def); return def; };

  // Chapter / spread bookkeeping (spread k = left P[2k-1] + right P[2k])
  const spreadOf = (pageIndex) => Math.floor((pageIndex + 1) / 2);
  const IDX = {
    inhoud: 2, diensten: 3, portfolio: 13, overMij: 35, contact: 37,
    service: (i) => 3 + i * 2, shoot: (i) => 15 + i * 2,
  };

  // photo groups for the lightbox
  groups.home = { title: brand.name + ' · ' + brand.city, photos: [{ large: brand.heroPhoto, w: 5000, h: 3327, alt: 'Twee meisjes op een strobaal in een maïsveld' }] };
  services.forEach((s, i) => {
    groups['dienst-' + i] = { title: s.name, photos: [{ large: s.photo.large, w: i === 3 ? 1 : 3, h: i === 3 ? 1 : 2, alt: 'Fotoreportage ' + s.name.toLowerCase() }] };
  });
  portfolio.forEach((sh, i) => {
    groups['shoot-' + i] = { title: sh.name, photos: sh.photos.map((p, j) => ({ ...p, alt: `${sh.name}, foto ${j + 1}` })) };
  });
  groups.about = { title: 'Charlotte Mangelschots · Foto: ' + about.photoCredit, photos: [{ large: about.photo.large, w: 2, h: 3, alt: about.photoAlt }] };

  /* P0 · title page */
  P({
    key: 'title', chapter: 'Fotolots', title: brand.name,
    images: [],
    draw(ctx) {
      paperBase(ctx, 'R');
      const lw = 600;
      drawLogo(ctx, (PW - lw) / 2, 380, lw, C.ink);
      rule(ctx, PW / 2 - 40, 640, 80, 'rgba(154,90,60,.6)');
      setFont(ctx, `400 21px ${SANS}`); ctx.fillStyle = C.soft;
      spaced(ctx, 'FOTOGRAFIE · ' + brand.city.toUpperCase(), PW / 2, 706, 8, 'center');
      setFont(ctx, `italic 400 40px ${SERIF}`); ctx.fillStyle = C.ink;
      para(ctx, brand.tagline, PW / 2, 800, 620, 52, 'center');
      setFont(ctx, `400 18px ${SANS}`); ctx.fillStyle = C.faint;
      spaced(ctx, 'FOTOLOTS.BE', PW / 2, 1200, 7, 'center');
      return [];
    },
  });

  /* P1 · hero photo */
  P({
    key: 'hero', chapter: 'Fotolots', title: 'Openingsfoto',
    images: [{ path: brand.heroPhoto, max: 2200 }],
    draw(ctx, env) {
      const img = env.img(brand.heroPhoto, 2200);
      photo(ctx, img, 0, 0, PW, PH, { shadow: false, focus: [0.46, 0.5] });
      const g = ctx.createLinearGradient(0, PH * 0.62, 0, PH);
      g.addColorStop(0, 'rgba(20,16,12,0)'); g.addColorStop(1, 'rgba(20,16,12,.42)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
      gutter(ctx, 'L', 1.3);
      ctx.fillStyle = 'rgba(255,250,242,.95)';
      setFont(ctx, `italic 400 54px ${SERIF}`);
      ctx.fillText(brand.photographer, 90, PH - 120);
      setFont(ctx, `400 18px ${SANS}`);
      spaced(ctx, 'FOTOLOTS · ' + brand.city.toUpperCase(), 92, PH - 78, 7);
      return [{ x: 0, y: 0, w: PW, h: PH, action: { type: 'photo', group: 'home', index: 0, focus: [0.46, 0.5], rect: { x: 0, y: 0, w: PW, h: PH } } }];
    },
  });

  /* P2 · table of contents */
  P({
    key: 'inhoud', chapter: 'Inhoud', title: 'Inhoud',
    images: [],
    draw(ctx) {
      paperBase(ctx, 'R');
      runningHead(ctx, 'R', 'Inhoud', 3);
      const hs = [];
      setFont(ctx, `italic 400 120px ${SERIF}`); ctx.fillStyle = C.ink;
      ctx.fillText('Inhoud', 104, 250);
      const x0 = 110, x1 = PW - 110;
      let y = 370;
      const chapterRow = (num, name, pageIdx) => {
        setFont(ctx, `italic 500 30px ${SERIF}`); ctx.fillStyle = C.accent;
        ctx.fillText(num, x0, y);
        setFont(ctx, `500 46px ${SERIF}`); ctx.fillStyle = C.ink;
        ctx.fillText(name, x0 + 62, y);
        const nw = ctx.measureText(name).width;
        setFont(ctx, `400 22px ${SANS}`); ctx.fillStyle = C.soft;
        spaced(ctx, String(pageIdx + 1), x1, y, 2, 'right');
        dots(ctx, x0 + 62 + nw + 16, x1 - 46, y - 6);
        hs.push({ x: x0 - 10, y: y - 46, w: x1 - x0 + 20, h: 62, action: { type: 'goto', spread: spreadOf(pageIdx) } });
        y += 60;
      };
      const subRow = (name, pageIdx, x, xr, kickerText) => {
        setFont(ctx, `300 26px ${SANS}`); ctx.fillStyle = C.ink;
        ctx.fillText(name, x, y);
        const nw = ctx.measureText(name).width;
        if (kickerText) {
          setFont(ctx, `400 14px ${SANS}`); ctx.fillStyle = C.faint;
          spaced(ctx, kickerText.toUpperCase(), x + nw + 12, y - 2, 3);
        }
        setFont(ctx, `400 20px ${SANS}`); ctx.fillStyle = C.soft;
        spaced(ctx, String(pageIdx + 1), xr, y, 1, 'right');
        hs.push({ x: x - 8, y: y - 32, w: xr - x + 16, h: 44, action: { type: 'goto', spread: spreadOf(pageIdx) } });
      };
      chapterRow('I', 'Diensten', IDX.diensten);
      services.forEach((s, i) => { subRow(s.name, IDX.service(i), x0 + 62, x1); y += 42; });
      y += 34;
      chapterRow('II', 'Portfolio', IDX.portfolio);
      const half = Math.ceil(portfolio.length / 2);
      const colW = (x1 - x0 - 62 - 40) / 2;
      const yStart = y;
      portfolio.forEach((sh, i) => {
        const col = i < half ? 0 : 1;
        if (i === half) y = yStart;
        const x = x0 + 62 + col * (colW + 40);
        subRow(sh.name, IDX.shoot(i), x, x + colW);
        y += 42;
      });
      y = yStart + half * 42 + 34;
      chapterRow('III', 'Over mij', IDX.overMij);
      y += 14;
      chapterRow('IV', 'Contact', IDX.contact);
      return hs;
    },
  });

  /* Services: photo left, details right */
  services.forEach((s, i) => {
    const isCadeau = !s.price;
    const ar = i === 3 ? 1 : 1.2;
    P({
      key: 'dienst-foto-' + i, chapter: 'Diensten', title: s.name,
      images: [{ path: s.photo.large, max: 1500 }],
      draw(ctx, env) {
        paperBase(ctx, 'L');
        runningHead(ctx, 'L', 'Diensten', this.folio);
        kicker(ctx, `I · Diensten   ${String(i + 1).padStart(2, '0')} / ${String(services.length).padStart(2, '0')}`, 90, 170);
        const w = 820, h = Math.min(780, w / ar);
        const y = 215;
        photo(ctx, env.img(s.photo.large, 1500), 90, y, w, h, { focus: [0.5, 0.42] });
        setFont(ctx, `italic 400 170px ${SERIF}`); ctx.fillStyle = C.ink;
        const ny = y + h + 200;
        ctx.fillText(s.name, 80, ny);
        setFont(ctx, `400 160px ${SERIF}`); ctx.fillStyle = 'rgba(154,90,60,.14)';
        ctx.textAlign = 'right';
        ctx.fillText(String(i + 1).padStart(2, '0'), PW - 80, ny);
        ctx.textAlign = 'left';
        return [{ x: 90, y, w, h, action: { type: 'photo', group: 'dienst-' + i, index: 0, focus: [0.5, 0.42], rect: { x: 90, y, w, h } } }];
      },
    });
    P({
      key: 'dienst-info-' + i, chapter: 'Diensten', title: s.name, cadeau: isCadeau,
      images: [],
      draw(ctx, env) {
        paperBase(ctx, 'R');
        runningHead(ctx, 'R', 'Diensten · ' + s.name, this.folio);
        const hs = [];
        const x = 110, maxW = 780;
        kicker(ctx, s.name, x, 170);
        let y = isCadeau ? 245 : 265;
        const paras = s.description.split('\n').filter(Boolean);
        for (const p of paras) {
          const isMail = p.includes('@');
          setFont(ctx, `${isMail ? 'italic ' : ''}400 ${isCadeau ? 44 : 55}px ${SERIF}`);
          ctx.fillStyle = isMail ? C.accent : C.ink;
          const y0 = y;
          const r = para(ctx, p, x, y, maxW, isCadeau ? 54 : 66);
          if (isMail) {
            hs.push({ x: x - 10, y: y0 - 46, w: maxW, h: r.lines * 54 + 10, action: { type: 'link', href: 'mailto:' + contact.email + '?subject=Cadeaubon' } });
          }
          y = r.y + 14;
        }
        y += isCadeau ? 4 : 18;
        rule(ctx, x, y, 80, 'rgba(154,90,60,.55)');
        y += isCadeau ? 52 : 70;
        setFont(ctx, `500 17px ${SANS}`); ctx.fillStyle = C.soft;
        spaced(ctx, 'INBEGREPEN', x, y, 6);
        y += isCadeau ? 48 : 58;
        setFont(ctx, `300 ${isCadeau ? 28 : 31}px ${SANS}`); ctx.fillStyle = C.ink;
        for (const inc of s.inclusions) {
          ctx.fillStyle = C.accent;
          ctx.beginPath(); ctx.arc(x + 5, y - 9, 3.6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = C.ink;
          const r = para(ctx, inc, x + 30, y, maxW - 30, isCadeau ? 40 : 42);
          y = r.y + (isCadeau ? 2 : 9);
        }
        if (!isCadeau) {
          y = Math.max(y + 40, 880);
          setFont(ctx, `500 17px ${SANS}`); ctx.fillStyle = C.soft;
          spaced(ctx, 'PRIJS', x, y, 6);
          const priceY = y;
          let price = s.price, pre = '';
          const m = price.match(/^(vanaf)\s+(.*)$/i);
          if (m) { pre = m[1].toLowerCase(); price = m[2]; }
          setFont(ctx, `400 120px ${SERIF}`); ctx.fillStyle = C.ink;
          let px = x - 4;
          if (pre) {
            setFont(ctx, `italic 400 48px ${SERIF}`); ctx.fillStyle = C.soft;
            ctx.fillText(pre, x, y + 104);
            px = x + ctx.measureText(pre).width + 16;
            setFont(ctx, `400 120px ${SERIF}`); ctx.fillStyle = C.ink;
          }
          ctx.fillText(price, px, y + 104);
          const ctaY = Math.max(priceY + 165, 1110);
          let b;
          if (ctaY <= 1150) b = pillButton(ctx, x, ctaY, 'Contacteer mij');
          else {
            setFont(ctx, `500 21px ${SANS}`);
            const bw = spacedWidth(ctx, 'CONTACTEER MIJ', 4.5) + 116;
            b = pillButton(ctx, PW - 110 - bw, priceY + 36, 'Contacteer mij');
          }
          hs.push({ ...b, action: { type: 'goto', spread: spreadOf(IDX.contact) } });
        } else {
          // the pocket with the gift card
          drawPocketBack(ctx);
          if (!env.cardLive) {
            ctx.save();
            ctx.translate(CARD.x, CARD.y);
            ctx.shadowColor = 'rgba(40,30,20,.25)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
            ctx.drawImage(cardCanvas('front'), 0, 0, CARD.w, CARD.h);
            ctx.restore();
            ctx.drawImage(pocketCanvas(), POCKET.x - 20, POCKET.y - 20, POCKET.w + 40, POCKET.h + 40);
          }
          hs.push({ x: CARD.x, y: CARD.y, w: CARD.w, h: POCKET.y - CARD.y, action: { type: 'card' } });
          setFont(ctx, `400 32px ${HAND}`); ctx.fillStyle = C.accent;
          ctx.save(); ctx.translate(PW - 100, POCKET.y - 160); ctx.rotate(0.06);
          ctx.textAlign = 'right'; ctx.fillText('trek me eruit', 0, 0); ctx.restore();
          ctx.save();
          ctx.strokeStyle = C.accent; ctx.lineWidth = 2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(PW - 150, POCKET.y - 140); ctx.quadraticCurveTo(PW - 140, POCKET.y - 100, PW - 182, POCKET.y - 82); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(PW - 172, POCKET.y - 95); ctx.lineTo(PW - 184, POCKET.y - 81); ctx.lineTo(PW - 167, POCKET.y - 76); ctx.stroke();
          ctx.restore();
        }
        return hs;
      },
    });
  });

  /* Portfolio opener */
  const featured = portfolio[0].photos.find((p) => p.height > p.width) || portfolio[0].photos[0];
  const featuredIdx = portfolio[0].photos.indexOf(featured);
  P({
    key: 'portfolio', chapter: 'Portfolio', title: 'Portfolio',
    images: [],
    draw(ctx) {
      paperBase(ctx, 'L');
      runningHead(ctx, 'L', 'Portfolio', this.folio);
      kicker(ctx, 'II · Portfolio', 90, 170);
      setFont(ctx, `italic 400 160px ${SERIF}`); ctx.fillStyle = C.ink;
      ctx.fillText('Portfolio', 76, 330);
      setFont(ctx, `400 36px ${SERIF}`); ctx.fillStyle = C.soft;
      ctx.fillText(`${portfolio.length} reportages, telkens een greep uit de beelden.`, 92, 400);
      const hs = [];
      let y = 520;
      portfolio.forEach((sh, i) => {
        setFont(ctx, `400 15px ${SANS}`); ctx.fillStyle = C.accent;
        spaced(ctx, sh.type.toUpperCase(), 92, y - 4, 4);
        setFont(ctx, `500 40px ${SERIF}`); ctx.fillStyle = C.ink;
        ctx.fillText(sh.name, 260, y);
        const nw = ctx.measureText(sh.name).width;
        setFont(ctx, `400 20px ${SANS}`); ctx.fillStyle = C.soft;
        spaced(ctx, String(IDX.shoot(i) + 1), PW - 90, y, 1, 'right');
        dots(ctx, 260 + nw + 16, PW - 130, y - 6);
        hs.push({ x: 80, y: y - 44, w: PW - 160, h: 60, action: { type: 'goto', spread: spreadOf(IDX.shoot(i)) } });
        y += 66;
      });
      return hs;
    },
  });
  P({
    key: 'portfolio-feature', chapter: 'Portfolio', title: portfolio[0].name,
    images: [{ path: featured.large, max: 2000 }],
    draw(ctx, env) {
      photo(ctx, env.img(featured.large, 2000), 0, 0, PW, PH, { shadow: false, focus: [0.5, 0.4] });
      gutter(ctx, 'R', 1.3);
      return [{ x: 0, y: 0, w: PW, h: PH, action: { type: 'photo', group: 'shoot-0', index: featuredIdx, focus: [0.5, 0.4], rect: { x: 0, y: 0, w: PW, h: PH } } }];
    },
  });

  /* Shoots: one spread each, justified album layout */
  portfolio.forEach((sh, si) => {
    const items = sh.photos.map((p, j) => ({ w: p.width, h: p.height, j }));
    const gap = 22;
    const boxL = { x: 90, y: 355, w: 820, h: 830 };
    const boxR = { x: 90, y: 130, w: 820, h: 1060 };
    let best = null;
    for (let k = 2; k <= 5; k++) {
      const a = justify(items.slice(0, k), boxL, gap), b = justify(items.slice(k), boxR, gap);
      const sc = a.score + b.score + Math.abs(k - 3.5) * 30;
      if (!best || sc < best.sc) best = { sc, a, b };
    }
    const pageHs = (rects) => rects.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, action: { type: 'photo', group: 'shoot-' + si, index: r.p.j, rect: { x: r.x, y: r.y, w: r.w, h: r.h } } }));
    const drawRects = (ctx, env, rects) => {
      for (const r of rects) photo(ctx, env.img(sh.photos[r.p.j].large, 1100), r.x, r.y, r.w, r.h);
    };
    const imgs = sh.photos.map((p) => ({ path: p.large, max: 1100 }));
    P({
      key: 'shoot-' + si + '-a', chapter: 'Portfolio', title: sh.name, shoot: si,
      images: best.a.rects.map((r) => imgs[r.p.j]),
      draw(ctx, env) {
        paperBase(ctx, 'L');
        runningHead(ctx, 'L', 'Portfolio', this.folio);
        kicker(ctx, `${sh.type}   ·   ${String(si + 1).padStart(2, '0')} / ${String(portfolio.length).padStart(2, '0')}`, 90, 160);
        setFont(ctx, `italic 400 96px ${SERIF}`); ctx.fillStyle = C.ink;
        ctx.fillText(sh.name, 84, 262);
        setFont(ctx, `300 22px ${SANS}`); ctx.fillStyle = C.soft;
        ctx.fillText(`${sh.photos.length} van ${sh.totalPhotos} beelden`, 92, 308);
        drawRects(ctx, env, best.a.rects);
        return pageHs(best.a.rects);
      },
    });
    P({
      key: 'shoot-' + si + '-b', chapter: 'Portfolio', title: sh.name, shoot: si,
      images: best.b.rects.map((r) => imgs[r.p.j]),
      draw(ctx, env) {
        paperBase(ctx, 'R');
        runningHead(ctx, 'R', 'Portfolio · ' + sh.name, this.folio);
        drawRects(ctx, env, best.b.rects);
        return pageHs(best.b.rects);
      },
    });
  });

  /* Over mij */
  P({
    key: 'over-foto', chapter: 'Over mij', title: 'Over mij',
    images: [{ path: about.photo.large, max: 1300 }],
    draw(ctx, env) {
      paperBase(ctx, 'L');
      runningHead(ctx, 'L', 'Over mij', this.folio);
      kicker(ctx, 'III · Over mij', 90, 170);
      setFont(ctx, `italic 400 140px ${SERIF}`); ctx.fillStyle = C.ink;
      ctx.fillText('Over mij', 76, 300);
      const w = 500, h = 750, cx = 500, cy = 770;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(-0.035);
      ctx.shadowColor = 'rgba(40,30,20,.3)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
      ctx.fillStyle = '#fdfbf6';
      ctx.fillRect(-w / 2 - 22, -h / 2 - 22, w + 44, h + 44);
      ctx.shadowColor = 'transparent';
      photo(ctx, env.img(about.photo.large, 1300), -w / 2, -h / 2, w, h, { shadow: false, focus: [0.5, 0.3] });
      photoCorners(ctx, -w / 2 - 22, -h / 2 - 22, w + 44, h + 44, 60);
      ctx.restore();
      setFont(ctx, `400 30px ${HAND}`); ctx.fillStyle = C.soft;
      ctx.save(); ctx.translate(cx + 10, cy + h / 2 + 92); ctx.rotate(-0.03);
      ctx.textAlign = 'center'; ctx.fillText('Foto: ' + about.photoCredit, 0, 0); ctx.restore();
      const r = { x: cx - w / 2, y: cy - h / 2, w, h };
      return [{ ...r, action: { type: 'photo', group: 'about', index: 0, focus: [0.5, 0.3], rect: r } }];
    },
  });
  P({
    key: 'over-brief', chapter: 'Over mij', title: 'Brief van Charlotte',
    images: [],
    draw(ctx) {
      paperBase(ctx, 'R', '#faf6ee');
      // faint ruled letter paper
      ctx.fillStyle = 'rgba(122,106,94,.08)';
      const x = 88, maxW = PW - 170;
      const top = 112, bottom = 1215;
      const paras = about.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      const creditIdx = paras.findIndex((p) => /^foto:/i.test(p));
      const credit = creditIdx >= 0 ? paras.splice(creditIdx, 1)[0] : null;
      // autofit
      let size = 40, layout;
      for (; size > 22; size -= 1) {
        const lh = size * 1.08;
        setFont(ctx, `400 ${size}px ${HAND}`);
        let h = 0;
        layout = paras.map((p) => {
          const lines = wrap(ctx, p.replace(/[ \t]+\n/g, '\n'), maxW);
          return lines;
        });
        for (const lines of layout) h += lines.length * lh + lh * 0.45;
        h += size * 0.8; // signature bigger
        if (h <= bottom - top - 40) break;
      }
      const lh = size * 1.08;
      let y = top + size;
      ctx.fillStyle = '#3a2f2a';
      layout.forEach((lines) => {
        for (const l of lines) {
          if (l.trim() === 'Charlotte') {
            setFont(ctx, `600 ${size * 1.6}px ${HAND}`); ctx.fillStyle = C.accent;
            ctx.save(); ctx.translate(x + 10, y + size * 0.35); ctx.rotate(-0.05); ctx.fillText(l.trim(), 0, 0); ctx.restore();
            y += size * 0.6;
            setFont(ctx, `400 ${size}px ${HAND}`); ctx.fillStyle = '#3a2f2a';
          } else {
            setFont(ctx, `400 ${size}px ${HAND}`);
            ctx.fillText(l, x, y);
          }
          y += lh;
        }
        y += lh * 0.45;
      });
      if (credit) {
        setFont(ctx, `400 16px ${SANS}`); ctx.fillStyle = C.faint;
        spaced(ctx, credit.toUpperCase(), PW - 90, PH - 62, 3, 'right');
      }
      setFont(ctx, `500 16px ${SANS}`); ctx.fillStyle = C.accent;
      spaced(ctx, 'KLIK OM DE BRIEF GROOT TE LEZEN', 90, PH - 62, 4);
      return [{ x: 0, y: 0, w: PW, h: PH, action: { type: 'letter' } }];
    },
  });

  /* Contact */
  P({
    key: 'contact', chapter: 'Contact', title: 'Contact',
    images: [],
    draw(ctx) {
      paperBase(ctx, 'L');
      runningHead(ctx, 'L', 'Contact', this.folio);
      kicker(ctx, 'IV · Contact', 90, 170);
      setFont(ctx, `italic 400 160px ${SERIF}`); ctx.fillStyle = C.ink;
      ctx.fillText('Contact', 76, 320);
      setFont(ctx, `400 42px ${SERIF}`); ctx.fillStyle = C.ink;
      let y = para(ctx, contact.intro, 92, 410, 800, 54).y + 50;
      const rows = [
        { icon: 'phone', label: 'Telefoon', value: contact.phone, href: contact.phoneHref },
        { icon: 'whatsapp', label: 'WhatsApp', value: 'Stuur een bericht', href: contact.whatsappHref, ext: true },
        { icon: 'mail', label: 'E-mail', value: contact.email, href: 'mailto:' + contact.email },
        { icon: 'instagram', label: 'Instagram', value: '@' + contact.instagram, href: contact.instagramHref, ext: true },
      ];
      const hs = [];
      for (const r of rows) {
        rule(ctx, 90, y - 6, 820, 'rgba(43,36,32,.12)');
        const cy = y + 62;
        ctx.save();
        ctx.strokeStyle = C.accent; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(130, cy, 34, 0, Math.PI * 2); ctx.stroke();
        icon(ctx, r.icon, 130, cy, C.accent);
        ctx.restore();
        setFont(ctx, `500 16px ${SANS}`); ctx.fillStyle = C.soft;
        spaced(ctx, r.label.toUpperCase(), 196, cy - 14, 5);
        setFont(ctx, `500 44px ${SERIF}`); ctx.fillStyle = C.ink;
        ctx.fillText(r.value, 194, cy + 30);
        arrow(ctx, 860, cy + 4, 1, C.accent);
        hs.push({ x: 90, y, w: 820, h: 124, action: { type: 'link', href: r.href, external: !!r.ext } });
        y += 130;
      }
      rule(ctx, 90, y - 6, 820, 'rgba(43,36,32,.12)');
      setFont(ctx, `italic 400 34px ${SERIF}`); ctx.fillStyle = C.soft;
      ctx.fillText('Tot snel? — Charlotte', 92, y + 70);
      return hs;
    },
  });

  /* Inside covers */
  const insideFront = {
    key: 'inside-front', side: 'L', chapter: 'Kaft', title: 'Schutblad', images: [],
    draw(ctx) {
      endpaper(ctx);
      const w = 560, h = 300, x = (PW - w) / 2, y = 470;
      label(ctx, x, y, w, h);
      setFont(ctx, `400 72px ${HAND}`); ctx.fillStyle = C.accent;
      ctx.textAlign = 'center';
      ctx.fillText('Welkom in mijn album', PW / 2, y + 150);
      setFont(ctx, `400 17px ${SANS}`); ctx.fillStyle = C.soft;
      spaced(ctx, 'BLADER GERUST VERDER', PW / 2, y + 215, 6, 'center');
      return [];
    },
  };
  const insideBack = {
    key: 'inside-back', side: 'R', chapter: 'Colofon', title: 'Colofon', images: [],
    draw(ctx) {
      endpaper(ctx);
      const w = 640, h = 640, x = (PW - w) / 2, y = 330;
      label(ctx, x, y, w, h);
      const lw = 430;
      drawLogo(ctx, (PW - lw) / 2, y + 90, lw, C.ink);
      rule(ctx, PW / 2 - 30, y + 290, 60, 'rgba(154,90,60,.6)');
      ctx.fillStyle = C.ink;
      setFont(ctx, `italic 400 36px ${SERIF}`);
      ctx.textAlign = 'center';
      ctx.fillText(`${brand.photographer} · ${brand.city}`, PW / 2, y + 360);
      setFont(ctx, `400 17px ${SANS}`); ctx.fillStyle = C.soft;
      spaced(ctx, 'ONDERNEMINGSNUMMER', PW / 2, y + 430, 5, 'center');
      setFont(ctx, `400 24px ${SANS}`); ctx.fillStyle = C.ink;
      spaced(ctx, contact.vatNumber, PW / 2, y + 468, 2, 'center');
      setFont(ctx, `400 17px ${SANS}`); ctx.fillStyle = C.soft;
      spaced(ctx, `© ${year} FOTOLOTS · ALLE RECHTEN VOORBEHOUDEN`, PW / 2, y + 540, 3, 'center');
      return [];
    },
  };

  // spreads
  const N = sides.length / 2; // leaves
  const spreads = [];
  for (let k = 0; k <= N; k++) {
    const left = k === 0 ? insideFront : sides[2 * k - 1];
    const right = k === N ? insideBack : sides[2 * k];
    const chapter = k === 0 ? 'Fotolots' : k === N ? 'Contact' : right.chapter === 'Fotolots' ? left.chapter : (left.chapter === 'Fotolots' ? right.chapter : left.chapter);
    let labelText;
    if (k === 0) labelText = 'Welkom';
    else if (k === 1) labelText = 'Inhoud';
    else if (left.key.startsWith('dienst')) labelText = 'Diensten · ' + left.title;
    else if (left.key.startsWith('shoot')) labelText = 'Portfolio · ' + left.title;
    else labelText = left.chapter === right.chapter ? left.chapter : right.chapter;
    if (k === N) labelText = 'Contact';
    spreads.push({ k, left, right, chapter, label: labelText, slug: '' });
  }
  // slugs + chapter starts
  const chapters = [
    { id: 'cover', label: 'Kaft', spread: -1 },
    { id: 'inhoud', label: 'Inhoud', spread: 1 },
    { id: 'diensten', label: 'Diensten', spread: spreadOf(IDX.diensten) },
    { id: 'portfolio', label: 'Portfolio', spread: spreadOf(IDX.portfolio) },
    { id: 'over-mij', label: 'Over mij', spread: spreadOf(IDX.overMij) },
    { id: 'contact', label: 'Contact', spread: spreadOf(IDX.contact) },
  ];
  spreads[0].slug = 'welkom';
  spreads[1].slug = 'inhoud';
  services.forEach((s, i) => { spreads[spreadOf(IDX.service(i))].slug = slug(s.name); });
  spreads[spreadOf(IDX.portfolio)].slug = 'portfolio';
  portfolio.forEach((sh, i) => { spreads[spreadOf(IDX.shoot(i))].slug = slug(sh.name); });
  spreads[spreadOf(IDX.overMij)].slug = 'over-mij';
  spreads[spreadOf(IDX.contact)].slug = 'contact';
  spreads.forEach((s) => {
    s.chapterId = s.k <= 1 ? 'inhoud' : s.k < chapters[3].spread ? 'diensten' : s.k < chapters[4].spread ? 'portfolio' : s.k < chapters[5].spread ? 'over-mij' : 'contact';
  });

  return { sides, insideFront, insideBack, spreads, chapters, groups, leaves: N, cadeauSide: sides.findIndex((s) => s.cadeau) };
}

function dots(ctx, x0, x1, y) {
  if (x1 - x0 < 20) return;
  ctx.fillStyle = 'rgba(43,36,32,.28)';
  for (let x = x0; x < x1; x += 12) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
}

function icon(ctx, name, x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (name === 'phone') {
    ctx.roundRect(-9, -15, 18, 30, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, 10); ctx.lineTo(3, 10); ctx.stroke();
  } else if (name === 'whatsapp') {
    ctx.arc(0, -1, 13, 0.75 * Math.PI, 2.62 * Math.PI); ctx.lineTo(-11, 14); ctx.closePath(); ctx.stroke();
  } else if (name === 'mail') {
    ctx.rect(-15, -10, 30, 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-15, -10); ctx.lineTo(0, 3); ctx.lineTo(15, -10); ctx.stroke();
  } else if (name === 'instagram') {
    ctx.roundRect(-14, -14, 28, 28, 8); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(8, -8, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* gift card + pocket                                                  */
/* ------------------------------------------------------------------ */

function drawPocketBack(ctx) {
  // the shadow the pocket casts onto the page
  ctx.save();
  ctx.shadowColor = 'rgba(40,30,20,.28)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 6;
  ctx.fillStyle = 'rgba(0,0,0,0.001)';
  ctx.fillStyle = C.paper;
  pocketPath(ctx, POCKET.x, POCKET.y, POCKET.w, POCKET.h);
  ctx.fill();
  ctx.restore();
}

function pocketPath(ctx, x, y, w, h) {
  const notch = 90;
  ctx.beginPath();
  ctx.moveTo(x, y + 10);
  ctx.lineTo(x + w / 2 - notch - 30, y + 10);
  ctx.bezierCurveTo(x + w / 2 - notch, y + 10, x + w / 2 - notch * 0.7, y + 66, x + w / 2, y + 66);
  ctx.bezierCurveTo(x + w / 2 + notch * 0.7, y + 66, x + w / 2 + notch, y + 10, x + w / 2 + notch + 30, y + 10);
  ctx.lineTo(x + w, y + 10);
  ctx.lineTo(x + w, y + h - 8);
  ctx.quadraticCurveTo(x + w, y + h, x + w - 8, y + h);
  ctx.lineTo(x + 8, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - 8);
  ctx.closePath();
}

let pocketCv = null;
/** Pocket front, drawn with a 20 unit margin around POCKET (so the size is POCKET + 40). */
export function pocketCanvas() {
  if (pocketCv) return pocketCv;
  const s = 1.6;
  const c = document.createElement('canvas');
  c.width = Math.round((POCKET.w + 40) * s); c.height = Math.round((POCKET.h + 40) * s);
  const g = c.getContext('2d');
  g.scale(s, s);
  g.translate(20, 20);
  g.save();
  g.shadowColor = 'rgba(40,30,20,.35)'; g.shadowBlur = 14; g.shadowOffsetY = -2;
  pocketPath(g, 0, 0, POCKET.w, POCKET.h);
  const grad = g.createLinearGradient(0, 0, 0, POCKET.h);
  grad.addColorStop(0, '#ddd0bb'); grad.addColorStop(1, '#cdbea6');
  g.fillStyle = grad;
  g.fill();
  g.restore();
  g.save();
  pocketPath(g, 0, 0, POCKET.w, POCKET.h);
  g.clip();
  g.globalAlpha = 0.18; g.globalCompositeOperation = 'multiply';
  g.fillStyle = g.createPattern(grainCanvas(), 'repeat');
  g.fillRect(0, 0, POCKET.w, POCKET.h);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  // stitching
  g.setLineDash([10, 9]);
  g.strokeStyle = 'rgba(122,80,50,.55)'; g.lineWidth = 2;
  pocketPath(g, 16, 16, POCKET.w - 32, POCKET.h - 32);
  g.stroke();
  g.setLineDash([]);
  // label
  g.fillStyle = 'rgba(90,60,40,.7)';
  g.font = `500 17px ${SANS}`;
  spaced(g, 'CADEAU', POCKET.w / 2, POCKET.h - 60, 9, 'center');
  g.restore();
  pocketCv = c;
  return c;
}

const cardCv = {};
/** Gift card faces at 2px per logical unit (1240 x 760). */
export function cardCanvas(face) {
  if (cardCv[face]) return cardCv[face];
  const W = CARD.w, H = CARD.h, s = 2;
  const c = document.createElement('canvas');
  c.width = W * s; c.height = H * s;
  const g = c.getContext('2d');
  g.scale(s, s);
  g.fillStyle = face === 'front' ? '#efe3d4' : '#f7f1e7';
  g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.12; g.globalCompositeOperation = 'multiply';
  g.fillStyle = g.createPattern(grainCanvas(), 'repeat'); g.fillRect(0, 0, W, H); g.restore();
  g.strokeStyle = 'rgba(154,90,60,.5)'; g.lineWidth = 1.5;
  g.strokeRect(16, 16, W - 32, H - 32);
  if (face === 'front') {
    g.fillStyle = '#a8714f';
    g.font = `500 15px ${SANS}`;
    spaced(g, 'CADEAUBON', W / 2, 78, 10, 'center');
    g.font = `italic 400 84px ${SERIF}`;
    g.fillStyle = '#2b2420';
    g.textAlign = 'center';
    g.fillText('Een moment', W / 2, 180);
    g.fillText('om te bewaren', W / 2, 256);
    g.textAlign = 'left';
    drawLogo(g, W / 2 - 110, 290, 220, '#a8714f');
  } else {
    g.fillStyle = '#2b2420';
    g.font = `italic 400 52px ${SERIF}`;
    g.fillText('Cadeaubon', 44, 92);
    g.font = `300 20px ${SANS}`;
    const lines = ['Feestelijke cadeaubon', 'Fotoreportage naar wens', 'Bedrag zelf te bepalen'];
    lines.forEach((l, i) => {
      g.fillStyle = '#9a5a3c';
      g.beginPath(); g.arc(50, 140 + i * 34 - 7, 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2b2420';
      g.fillText(l, 66, 140 + i * 34);
    });
    g.font = `400 30px ${HAND}`;
    g.fillStyle = '#6f6157';
    g.fillText('Voor: ………………………', 360, 150);
    g.fillText('Van: ………………………', 360, 200);
    g.fillStyle = '#9a5a3c';
    g.font = `500 14px ${SANS}`;
    spaced(g, 'MAIL NAAR FOTOLOTS@GMAIL.COM', 44, H - 50, 4);
    drawLogo(g, W - 44 - 130, H - 88, 130, '#2b2420');
  }
  cardCv[face] = c;
  return c;
}
