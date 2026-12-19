// DOM layer: navigation, accessible text version synced to the open spread, lightbox, keyboard, deep links.
import { SHARED } from './assets.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(album, content, book) {
    this.album = album;
    this.content = content;
    this.book = book;
    this.turnedOnce = false;
    this.buildReader();
    this.buildScrub();
    this.bind();
    if (book) {
      book.on('spread', (k) => this.onSpread(k));
      book.on('action', (a, hit) => this.onAction(a, hit));
      book.on('turned', () => this.hideHint());
      book.on('card', (on) => this.onCard(on));
      book.on('overlay', (on) => document.body.classList.toggle('lifted', on));
      book.on('openstate', (on) => document.body.classList.toggle('open', on));
      book.on('cardflip', (a) => { $('#card-flip').textContent = a ? 'Voorkant' : 'Draai om'; });
    }
    if (matchMedia('(pointer: coarse)').matches) $('#hint').innerHTML = '<span class="hint-dot"></span>Veeg of sleep een pagina om te bladeren';
    this.onSpread(-1, true);
  }

  /* ---------------- reader (text version) ---------------- */
  buildReader() {
    const { brand, services, about, portfolio, contact } = this.content;
    const A = this.album;
    const sec = (k, html) => `<section data-spread="${k}" id="tekst-${A.spreads[k].slug}">${html}<p><button type="button" class="goto" data-spread="${k}">Bekijk in het album</button></p></section>`;
    const parts = [];
    parts.push(sec(0, `<h2>${esc(brand.name)}</h2><p>${esc(brand.tagline)}</p>`));
    const tocItems = A.chapters.filter((c) => c.spread > 0).map((c) => `<li><button type="button" class="goto" data-spread="${c.spread}">${esc(c.label)}</button></li>`).join('');
    parts.push(sec(1, `<p class="kicker">Inhoud</p><h2>Inhoud</h2><ul>${tocItems}</ul>`));
    services.forEach((s, i) => {
      const k = A.spreads.findIndex((sp) => sp.left.key === 'dienst-foto-' + i);
      const desc = s.description.split('\n').filter(Boolean).map((p) => `<p>${esc(p).replace(esc(contact.email), `<a href="mailto:${contact.email}">${contact.email}</a>`)}</p>`).join('');
      const inc = s.inclusions.map((x) => `<li>${esc(x)}</li>`).join('');
      const price = s.price ? `<p class="price">${esc(s.price)}</p>` : '';
      const cta = s.price
        ? `<p><button type="button" class="goto" data-spread="${A.spreads.length - 1}">Contacteer mij</button></p>`
        : `<p><a href="mailto:${contact.email}?subject=Cadeaubon">Mail mij voor een cadeaubon</a></p>`;
      parts.push(sec(k, `<p class="kicker">Diensten</p><h2>${esc(s.name)}</h2>${desc}<h3>Inbegrepen</h3><ul>${inc}</ul>${price}${cta}`));
    });
    const pk = A.chapters.find((c) => c.id === 'portfolio').spread;
    parts.push(sec(pk, `<p class="kicker">Portfolio</p><h2>Portfolio</h2><ul>${portfolio.map((sh) => {
      const k = A.spreads.findIndex((sp) => sp.left.key === 'shoot-' + portfolio.indexOf(sh) + '-a');
      return `<li><button type="button" class="goto" data-spread="${k}">${esc(sh.name)}</button> · ${esc(sh.type)}</li>`;
    }).join('')}</ul>`));
    portfolio.forEach((sh, i) => {
      const k = A.spreads.findIndex((sp) => sp.left.key === 'shoot-' + i + '-a');
      const thumbs = sh.photos.map((p, j) => `<button type="button" data-group="shoot-${i}" data-index="${j}" aria-label="${esc(sh.name)}, foto ${j + 1} groot bekijken"><img src="${SHARED + p.small}" alt="" loading="lazy" width="${p.width}" height="${p.height}"></button>`).join('');
      parts.push(sec(k, `<p class="kicker">Portfolio · ${esc(sh.type)}</p><h2>${esc(sh.name)}</h2><p>${sh.photos.length} van ${sh.totalPhotos} beelden</p><div class="thumbs">${thumbs}</div>`));
    });
    const ok = A.chapters.find((c) => c.id === 'over-mij').spread;
    parts.push(sec(ok, `<p class="kicker">Over mij</p><h2>Over mij</h2><p><button type="button" class="goto" data-group="about" data-index="0">Foto van Charlotte bekijken</button></p><p class="letter">${esc(about.text.trim())}</p>`));
    const ck = A.chapters.find((c) => c.id === 'contact').spread;
    parts.push(sec(ck, `<p class="kicker">Contact</p><h2>Contact</h2><p>${esc(contact.intro)}</p>
      <ul>
        <li>Telefoon: <a href="${contact.phoneHref}">${esc(contact.phone)}</a></li>
        <li>WhatsApp: <a href="${contact.whatsappHref}" target="_blank" rel="noopener">stuur een bericht</a></li>
        <li>E-mail: <a href="mailto:${contact.email}">${esc(contact.email)}</a></li>
        <li>Instagram: <a href="${contact.instagramHref}" target="_blank" rel="noopener">@${esc(contact.instagram)}</a></li>
      </ul>`));
    const year = new Date().getFullYear();
    parts.push(`<footer><strong>${esc(brand.name)}</strong> · ${esc(brand.photographer)} · ${esc(brand.city)}<br>Ondernemingsnummer ${esc(contact.vatNumber)}<br>© ${year} ${esc(brand.name)}. Alle rechten voorbehouden.</footer>`);
    $('#reader-body').innerHTML = parts.join('');
  }

  buildScrub() {
    const el = $('#scrub');
    const starts = new Set(this.album.chapters.map((c) => c.spread));
    el.innerHTML = this.album.spreads.map((s) => `<button type="button" data-spread="${s.k}" class="${starts.has(s.k) ? 'chap' : ''}" aria-label="${esc(s.label)}" title="${esc(s.label)}"></button>`).join('');
  }

  /* ---------------- events ---------------- */
  bind() {
    document.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { this.goChapter(go.dataset.go); this.closeMenu(); return; }
      const g = e.target.closest('[data-group]');
      if (g) { this.openLightbox(g.dataset.group, +g.dataset.index, null); return; }
      const sp = e.target.closest('[data-spread]');
      if (sp && sp.closest('#reader, #scrub')) {
        this.go(+sp.dataset.spread);
        if (sp.closest('#reader') && window.innerWidth < 900) this.toggleReader(false);
        return;
      }
      if (e.target.closest('[data-action="reader"]')) { this.closeMenu(); this.toggleReader(true); }
    });
    $('#btn-open').addEventListener('click', () => this.book?.open());
    $('#prev').addEventListener('click', () => this.book?.prev());
    $('#next').addEventListener('click', () => this.book?.next());
    $('#reader-toggle').addEventListener('click', () => this.toggleReader());
    $('#reader-close').addEventListener('click', () => this.toggleReader(false));
    $('#reader').addEventListener('focusin', () => { if (!this.readerOpen) this.toggleReader(true, false); });
    $('#menu-toggle').addEventListener('click', () => {
      const open = $('#menu-sheet').hidden;
      $('#menu-sheet').hidden = !open;
      $('#menu-toggle').setAttribute('aria-expanded', String(open));
    });
    $('#lb-close').addEventListener('click', () => this.closeLightbox());
    $('#lb-prev').addEventListener('click', () => this.stepLightbox(-1));
    $('#lb-next').addEventListener('click', () => this.stepLightbox(1));
    $('#lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox' || e.target.id === 'lb-img') this.closeLightbox(); });
    $('#card-flip').addEventListener('click', () => this.book?.flipCard());
    $('#card-close').addEventListener('click', () => this.book?.tuckCard());
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('hashchange', () => this.fromHash());
    // swipe in the lightbox
    let sx = null;
    $('#lightbox').addEventListener('pointerdown', (e) => { sx = e.clientX; });
    $('#lightbox').addEventListener('pointerup', (e) => { if (sx != null && Math.abs(e.clientX - sx) > 50) this.stepLightbox(e.clientX < sx ? 1 : -1); sx = null; });
    window.addEventListener('resize', () => { if (this.lb) this.sizeLightboxImg(); });
  }

  onKey(e) {
    if (e.target.closest?.('input, textarea')) return;
    if (this.lb) {
      if (e.key === 'Escape') this.closeLightbox();
      else if (e.key === 'ArrowRight') this.stepLightbox(1);
      else if (e.key === 'ArrowLeft') this.stepLightbox(-1);
      else if (e.key === 'Tab') this.trapFocus(e, $('#lightbox'));
      return;
    }
    if (!this.book) return;
    if (this.book.cardState === 'presented') {
      if (e.key === 'Escape') this.book.tuckCard();
      if (e.key === 'Enter' || e.key === ' ') { if (!e.target.closest('button, a')) { e.preventDefault(); this.book.flipCard(); } }
      return;
    }
    if (e.key === 'Escape') {
      if (!$('#menu-sheet').hidden) this.closeMenu();
      else if (this.readerOpen) this.toggleReader(false);
      return;
    }
    const inReader = e.target.closest?.('#reader');
    if (inReader && (e.key === ' ' || e.key.startsWith('Page'))) return;
    if (e.target.closest?.('button, a') && (e.key === ' ' || e.key === 'Enter')) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); this.book.next(); this.hideHint(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); this.book.prev(); }
    else if (k === 'Home') { e.preventDefault(); this.go(-1); }
    else if (k === 'End') { e.preventDefault(); this.go(this.album.spreads.length - 1); }
    else if (k === 'Enter' && this.book.spread < 0 && e.target === document.body) this.book.open();
  }

  trapFocus(e, root) {
    const f = [...root.querySelectorAll('button:not([disabled]), a[href]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  closeMenu() { $('#menu-sheet').hidden = true; $('#menu-toggle').setAttribute('aria-expanded', 'false'); }

  toggleReader(force, focus = true) {
    const open = force ?? !this.readerOpen;
    this.readerOpen = open;
    $('#reader').classList.toggle('open', open);
    $('#reader-toggle').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('reading', open);
    if (open) {
      this.scrollReader(false);
      if (focus) $('#reader').focus({ preventScroll: true });
    }
  }

  scrollReader(smooth = true) {
    const cur = $('#reader-body section.current');
    if (cur && this.readerOpen) cur.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  }

  /* ---------------- navigation ---------------- */
  goChapter(id) {
    const ch = this.album.chapters.find((c) => c.id === id);
    if (ch) this.go(ch.spread);
  }
  go(k) {
    if (!this.book) {
      const sec = $(`#reader-body section[data-spread="${k}"]`);
      sec?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (this.lb) this.closeLightbox();
    this.book.goTo(k);
  }

  onSpread(k, initial = false) {
    const A = this.album;
    const open = k >= 0;
    if (!this.book) document.body.classList.toggle('open', open);
    const sp = A.spreads[k];
    const chapterId = open ? sp.chapterId : 'cover';
    document.querySelectorAll('.chapters button, .menu-sheet button[data-go]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.go === chapterId)));
    document.querySelectorAll('#scrub button').forEach((b) => b.setAttribute('aria-current', String(+b.dataset.spread === k)));
    document.querySelectorAll('#reader-body section').forEach((s) => s.classList.toggle('current', +s.dataset.spread === Math.max(0, k)));
    if (this.readerOpen) this.scrollReader();
    const b = this.book;
    let label = open ? sp.label : 'Kaft';
    if (b && b.portrait && open) {
      const side = b.focus === 'left' ? sp.left : sp.right;
      label = side.folio ? `${sp.label} · p. ${side.folio}` : sp.label;
    } else if (open) {
      const f = [sp.left.folio, sp.right.folio].filter(Boolean);
      if (f.length) label += ` · ${f.join('–')}`;
    }
    $('#hud-label').textContent = label;
    $('#prev').disabled = !open;
    $('#next').disabled = open && k >= A.spreads.length - 1 && !(b?.portrait && b.focus === 'left');
    if (!initial) {
      $('#live').textContent = open ? `${sp.label}${sp.left.folio ? `, pagina ${[sp.left.folio, sp.right.folio].filter(Boolean).join(' en ')}` : ''}` : 'Album gesloten';
      const slug = open ? sp.slug : '';
      const url = slug ? '#' + slug : location.pathname + location.search;
      if (('#' + slug) !== location.hash) history.replaceState(null, '', url);
    }
    if (open && !this.hintShown) {
      this.hintShown = true;
      setTimeout(() => { if (!this.turnedOnce) $('#hint').classList.add('show'); }, 1400);
      setTimeout(() => { if (!this.turnedOnce) b?.teasePeek(); }, 2600);
      setTimeout(() => this.hideHint(), 9000);
    }
    if (open && k > 0) this.hideHint();
  }

  hideHint() {
    this.turnedOnce = true;
    $('#hint').classList.remove('show');
  }

  fromHash(initial = false) {
    const slug = decodeURIComponent(location.hash.slice(1));
    if (!slug) { if (!initial) this.go(-1); return false; }
    const sp = this.album.spreads.find((s) => s.slug === slug);
    const ch = this.album.chapters.find((c) => c.id === slug);
    const k = sp ? sp.k : ch ? ch.spread : null;
    if (k == null) return false;
    if (this.book && k === this.book.spread) return true;
    this.go(k);
    return true;
  }

  /* ---------------- actions from the 3D pages ---------------- */
  async onAction(a, hit) {
    if (a.type === 'goto') this.go(a.spread);
    else if (a.type === 'link') {
      if (a.external) window.open(a.href, '_blank', 'noopener');
      else window.location.href = a.href;
    } else if (a.type === 'card') this.book.pullCard();
    else if (a.type === 'letter') {
      this.toggleReader(true);
      const sec = document.querySelector('#reader-body section.current');
      requestAnimationFrame(() => sec?.querySelector('.letter')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    else if (a.type === 'photo') {
      const g = this.album.groups[a.group];
      const meta = g.photos[a.index];
      const ok = await this.book.liftPhoto(a, hit, { large: meta.large, max: 1600 });
      if (ok) this.openLightbox(a.group, a.index, a);
    }
  }

  onCard(on) {
    const el = $('#card-actions');
    el.hidden = !on;
    if (on) { $('#card-flip').textContent = 'Draai om'; $('#card-flip').focus({ preventScroll: true }); }
  }

  /* ---------------- lightbox ---------------- */
  async openLightbox(groupId, index, fromBook) {
    const g = this.album.groups[groupId];
    if (!g) return;
    this.lb = { groupId, index, startIndex: index, fromBook, returnFocus: document.activeElement };
    const box = $('#lightbox');
    box.hidden = false;
    await this.showLbImage();
    requestAnimationFrame(() => box.classList.add('show'));
    if (fromBook) setTimeout(() => this.book.hideLiftMesh(true), 360);
    $('#lb-close').focus({ preventScroll: true });
  }

  sizeLightboxImg() {
    const img = $('#lb-img');
    const a = (img.naturalWidth || 3) / (img.naturalHeight || 2);
    const w = Math.min(window.innerWidth * 0.9, window.innerHeight * 0.78 * a);
    img.style.width = w + 'px';
    img.style.height = (w / a) + 'px';
    img.style.maxWidth = 'none'; img.style.maxHeight = 'none';
  }

  async showLbImage() {
    const { groupId, index } = this.lb;
    const g = this.album.groups[groupId];
    const p = g.photos[index];
    const img = $('#lb-img');
    const pre = new Image();
    pre.src = SHARED + p.large;
    img.style.opacity = '0';
    try { await pre.decode(); } catch { /* show anyway */ }
    img.src = pre.src;
    img.alt = p.alt || g.title;
    this.sizeLightboxImg();
    img.style.opacity = '1';
    $('#lb-caption').textContent = g.title;
    $('#lb-count').textContent = g.photos.length > 1 ? `${index + 1} / ${g.photos.length}` : '';
    $('#lb-prev').hidden = $('#lb-next').hidden = g.photos.length < 2;
    // warm up neighbours
    [index - 1, index + 1].forEach((j) => { const q = g.photos[j]; if (q) { const i = new Image(); i.src = SHARED + q.large; } });
  }

  stepLightbox(d) {
    if (!this.lb) return;
    const g = this.album.groups[this.lb.groupId];
    const n = g.photos.length;
    if (n < 2) return;
    this.lb.index = (this.lb.index + d + n) % n;
    this.showLbImage();
  }

  closeLightbox() {
    if (!this.lb) return;
    const lb = this.lb;
    this.lb = null;
    const box = $('#lightbox');
    if (lb.fromBook) this.book.hideLiftMesh(false);
    box.classList.remove('show');
    setTimeout(() => { box.hidden = true; }, 350);
    if (lb.fromBook) this.book.dropPhoto(lb.index === lb.startIndex);
    lb.returnFocus?.focus?.({ preventScroll: true });
  }
}
