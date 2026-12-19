import { loadContent, loadFonts, loadLogo, getImage } from './assets.js';
import { buildAlbum, setLogo } from './pages.js';
import { UI } from './ui.js';

const fill = document.getElementById('loader-fill');
const text = document.getElementById('loader-text');
let shown = 0;
const progress = (f, msg) => {
  shown = Math.max(shown, f);
  fill.style.width = Math.round(shown * 100) + '%';
  if (msg) text.textContent = msg;
};

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

async function start() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  progress(0.05);
  const [content] = await Promise.all([loadContent(), loadFonts()]);
  progress(0.3, 'Papier en linnen worden klaargelegd…');
  setLogo(await loadLogo());
  const album = buildAlbum(content);

  if (!hasWebGL()) {
    document.body.classList.add('no-webgl', 'ready');
    new UI(album, content, null);
    document.getElementById('loader').classList.add('done');
    return;
  }

  // the cover + first spreads are needed for a good first impression
  const first = [album.sides[0], album.sides[1], album.sides[2]];
  const imgs = first.flatMap((s) => s.images || []);
  let done = 0;
  const imgPromise = Promise.all(imgs.map((im) => getImage(im.path, im.max).then(() => progress(0.3 + 0.4 * (++done / imgs.length)))));

  const { Book } = await import('./book.js');
  progress(0.75, 'De foto’s worden ingeplakt…');
  const book = new Book(document.getElementById('scene'), album, { reducedMotion: reduced });
  const ui = new UI(album, content, book);
  window.__album = { book, ui, album };
  await imgPromise;
  book.scheduleTextures();
  // wait (briefly) for the first high-res pages
  const t0 = performance.now();
  await new Promise((resolve) => {
    const check = () => {
      const ready = first.every((s) => book.textures.entry(s).hi);
      if (ready || performance.now() - t0 > 5000) resolve(); else setTimeout(check, 60);
    };
    check();
  });
  progress(1, 'Klaar.');
  await new Promise((r) => setTimeout(r, 250));
  document.getElementById('loader').classList.add('done');
  document.body.classList.add('ready');
  book.playIntro();
  if (location.hash) setTimeout(() => ui.fromHash(true), reduced ? 100 : 1100);
}

start().catch((e) => {
  console.error(e);
  text.textContent = 'Er ging iets mis bij het laden. Vernieuw de pagina om opnieuw te proberen.';
});
