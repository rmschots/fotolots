// DOM layer: sheets with all real content, navigation, the lightbox and the "print in hand" controls.

const SHARED = '../shared/';
export const src = (p) => SHARED + p;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (text) => esc(text).replace(/\n/g, '<br>');

const ICONS = {
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 8.6c0 3.3 3 6.4 6.4 6.4l1-1.5-2-1-1 .8a5 5 0 0 1-2.7-2.7l.8-1-1-2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg>',
  insta: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6"/></svg>',
  go: '<svg class="contact-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
};

export class UI {
  constructor(content, handlers) {
    this.c = content;
    this.h = handlers;
    this.panel = document.getElementById('panel');
    this.scroll = document.getElementById('panel-scroll');
    this.sheets = Object.fromEntries([...document.querySelectorAll('.sheet')].map((s) => [s.dataset.sheet, s]));
    this.current = null;
    this.returnFocus = null;
    this.focusUI = document.getElementById('focus-ui');
    this.lb = document.getElementById('lightbox');
    this.panel.inert = true;
    this.keyboard = false;
    window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') this.keyboard = true; }, true);
    window.addEventListener('pointerdown', () => { this.keyboard = false; }, true);

    this.fillStatic();
    this.renderDiensten();
    this.renderPortfolio();
    this.renderAbout();
    this.renderContact();
    this.bind();
  }

  fillStatic() {
    const { brand, contact } = this.c;
    document.getElementById('hero-city').textContent = brand.city;
    document.getElementById('hero-sub').textContent = brand.tagline;
    document.getElementById('vat').textContent = contact.vatNumber;
    document.getElementById('year').textContent = String(new Date().getFullYear());
  }

  serviceBlock(s, i, { detailed }) {
    const incl = `<ul class="incl">${s.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const price = s.price ? esc(s.price) : 'Bedrag naar keuze';
    if (!detailed) {
      return `<li class="svc">
        <div class="svc-head"><h3>${esc(s.name)}</h3><span class="svc-price">${price}</span></div>
        <p>${para(s.description)}</p>
        ${incl}
        <div class="svc-actions">
          <a class="cta" href="#contact" data-action="contact">Contacteer mij ${ICONS.arrow}</a>
          <button type="button" class="link-btn" data-action="service" data-index="${i}">Open de envelop</button>
        </div>
      </li>`;
    }
    return '';
  }

  renderDiensten() {
    const el = this.sheets.diensten;
    el.innerHTML = `
      <p class="eyebrow">wat ik voor je doe</p>
      <h2 id="h-diensten">Diensten</h2>
      <p class="lead muted">Van de eerste koffie tot de laatste dans, of gewoon een uurtje in het bos. Kies wat bij jullie past.</p>
      <ul class="svc-list">${this.c.services.map((s, i) => this.serviceBlock(s, i, { detailed: false })).join('')}</ul>`;
  }

  renderService(i) {
    const s = this.c.services[i];
    const n = this.c.services.length;
    const prev = this.c.services[(i - 1 + n) % n], next = this.c.services[(i + 1) % n];
    const isGift = !s.price;
    const el = this.sheets.dienst;
    el.setAttribute('aria-labelledby', 'h-dienst');
    el.innerHTML = `
      <p class="eyebrow">${isGift ? 'iets om weg te geven' : 'dienst ' + (i + 1) + ' van ' + n}</p>
      <h2 id="h-dienst">${esc(s.name)}</h2>
      <figure class="service-photo"><img src="${src(s.photo.small)}" alt="Voorbeeldfoto bij ${esc(s.name)}" width="600" height="400" loading="lazy"><figcaption>${esc(s.name)} · Fotolots</figcaption></figure>
      <p class="lead">${para(s.description)}</p>
      <h3>Inbegrepen</h3>
      <ul class="incl">${s.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="price-row">
        <div><span class="price-label">${isGift ? 'Waarde' : 'Prijs'}</span><div class="price">${isGift ? 'Zelf te kiezen' : esc(s.price)}</div></div>
        <a class="cta" href="${isGift ? 'mailto:' + esc(this.c.contact.email) + '?subject=Cadeaubon' : '#contact'}" ${isGift ? '' : 'data-action="contact"'}>${isGift ? 'Mail voor een bon' : 'Contacteer mij'} ${ICONS.arrow}</a>
      </div>
      ${isGift ? `<p class="muted" style="margin-top:14px">Liever bellen? <a href="#contact" data-action="contact">Contacteer mij</a>.</p>` : ''}
      <div class="sheet-nav">
        <button type="button" class="link-btn" data-action="service" data-index="${(i - 1 + n) % n}">← ${esc(prev.name)}</button>
        <button type="button" class="link-btn" data-action="diensten">Alle diensten</button>
        <button type="button" class="link-btn" data-action="service" data-index="${(i + 1) % n}">${esc(next.name)} →</button>
      </div>`;
  }

  renderPortfolio() {
    const el = this.sheets.portfolio;
    const types = ['Alle', ...new Set(this.c.portfolio.map((s) => s.type))];
    el.innerHTML = `
      <p class="eyebrow">uit mijn fotodoos</p>
      <h2 id="h-portfolio">Portfolio</h2>
      <p class="muted">Tien shoots, elk met hun eigen verhaal. Tik op een shoot om de foto's groot te bekijken, of pak een foto van de tafel en draai hem om.</p>
      <div class="chips" role="group" aria-label="Filter op soort">
        ${types.map((t, i) => `<button type="button" class="chip" data-filter="${esc(t)}" aria-pressed="${i === 0}">${esc(t)}</button>`).join('')}
      </div>
      <ul class="shoots">
        ${this.c.portfolio.map((s, i) => `
          <li class="shoot-li" data-type="${esc(s.type)}">
            <button type="button" class="shoot-btn" data-action="shoot" data-index="${i}" style="--r:${((i * 37) % 7) - 3}deg">
              <img src="${src(s.photos[0].small)}" alt="" loading="lazy" width="300" height="375">
              <span class="shoot-meta"><span class="shoot-name">${esc(s.name)}</span><span class="shoot-type">${esc(s.type)} · ${s.photos.length} foto's</span></span>
            </button>
          </li>`).join('')}
      </ul>`;
  }

  renderAbout() {
    const a = this.c.about;
    const paras = a.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    // the last paragraph is the photo credit; the one before ends with the signature
    const credit = paras.length && /^Foto:/i.test(paras[paras.length - 1]) ? paras.pop() : `Foto: ${a.photoCredit}`;
    const sign = paras.length && /Charlotte\s*$/.test(paras[paras.length - 1]) ? paras.pop() : null;
    const el = this.sheets['over-mij'];
    el.innerHTML = `
      <p class="eyebrow">een briefje van mij</p>
      <h2 id="h-over">Over mij</h2>
      <div class="about-text">
        <figure class="about-photo"><img src="${src(a.photo.small)}" alt="${esc(a.photoAlt)}" width="400" height="600" loading="lazy"><figcaption>Foto: ${esc(a.photoCredit)}</figcaption></figure>
        ${paras.map((p) => `<p>${para(p)}</p>`).join('')}
        ${sign ? `<p class="about-sign">${para(sign)}</p>` : ''}
      </div>
      <p class="about-credit">${esc(credit)}</p>
      <p style="margin-top:18px"><a class="cta" href="#contact" data-action="contact">Zeg eens hallo ${ICONS.arrow}</a></p>`;
  }

  renderContact() {
    const c = this.c.contact;
    const el = this.sheets.contact;
    const row = (href, ico, label, value, ext) => `<li><a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}><span class="contact-ico">${ico}</span><span><span class="contact-label">${label}</span><span class="contact-value">${esc(value)}</span></span>${ICONS.go}</a></li>`;
    el.innerHTML = `
      <p class="eyebrow">tot snel?</p>
      <h2 id="h-contact">Contact</h2>
      <p class="lead">${esc(c.intro)}</p>
      <ul class="contact-list">
        ${row(c.phoneHref, ICONS.phone, 'Bellen', c.phone)}
        ${row(c.whatsappHref, ICONS.whatsapp, 'WhatsApp', c.phone, true)}
        ${row('mailto:' + c.email, ICONS.mail, 'E-mail', c.email)}
        ${row(c.instagramHref, ICONS.insta, 'Instagram', '@' + c.instagram, true)}
      </ul>
      <p class="legal">${esc(this.c.brand.photographer)} · ${esc(this.c.brand.name)} · ${esc(this.c.brand.city)}<br>Ondernemingsnummer ${esc(c.vatNumber)}</p>`;
  }

  bind() {
    // nav + any element with data-open
    document.addEventListener('click', (e) => {
      const open = e.target.closest('[data-open]');
      if (open) {
        e.preventDefault();
        this.closeMenu();
        this.h.onNav(open.dataset.open, open);
        return;
      }
      const act = e.target.closest('[data-action]');
      if (!act) return;
      const a = act.dataset.action;
      if (a === 'contact') { e.preventDefault(); this.h.onNav('contact', act); }
      else if (a === 'service') { e.preventDefault(); this.h.onService(+act.dataset.index); }
      else if (a === 'diensten') { e.preventDefault(); this.h.onNav('diensten', act); }
      else if (a === 'shoot') { e.preventDefault(); this.openLightbox(+act.dataset.index, 0, act); }
    });
    document.querySelector('.brand').addEventListener('click', (e) => { e.preventDefault(); this.h.onHome(); });

    this.panel.querySelector('.panel-close').addEventListener('click', () => this.h.onPanelClose());

    // portfolio filter
    this.sheets.portfolio.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const f = chip.dataset.filter;
      this.sheets.portfolio.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      this.sheets.portfolio.querySelectorAll('.shoot-li').forEach((li) => { li.hidden = f !== 'Alle' && li.dataset.type !== f; });
    });

    // mobile menu
    const toggle = document.querySelector('.menu-toggle');
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      document.getElementById('mainnav').classList.toggle('is-open', open);
    });

    // focus ui
    this.focusUI.addEventListener('click', (e) => {
      const b = e.target.closest('[data-focus]');
      if (b) this.h.onFocusAction(b.dataset.focus);
    });

    // lightbox
    this.lb.querySelector('.lb-close').addEventListener('click', () => this.closeLightbox());
    this.lb.querySelector('.lb-prev').addEventListener('click', () => this.lbGo(-1));
    this.lb.querySelector('.lb-next').addEventListener('click', () => this.lbGo(1));
    this.lb.querySelector('#lb-strip').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) this.lbShow(+b.dataset.i);
    });
    let sx = null;
    const stage = this.lb.querySelector('.lb-stage');
    stage.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    stage.addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) this.lbGo(dx < 0 ? 1 : -1);
    });
    this.lb.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        const f = [...this.lb.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!this.lb.hidden) {
        if (e.key === 'Escape') this.closeLightbox();
        else if (e.key === 'ArrowLeft') this.lbGo(-1);
        else if (e.key === 'ArrowRight') this.lbGo(1);
        return;
      }
      if (e.key === 'Escape') this.h.onEscape();
    });
  }

  closeMenu() {
    document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'false');
    document.getElementById('mainnav').classList.remove('is-open');
  }

  // ---------- panel ----------

  openSheet(name, { index, returnFocus } = {}) {
    if (name === 'dienst') this.renderService(index);
    for (const [k, el] of Object.entries(this.sheets)) el.hidden = k !== name;
    // restart entrance animation
    const el = this.sheets[name];
    el.querySelectorAll(':scope > *').forEach((c) => { c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; });
    this.scroll.scrollTop = 0;
    this.current = name;
    this.panel.inert = false;
    this.panel.setAttribute('aria-hidden', 'false');
    this.panel.classList.add('is-open');
    if (returnFocus !== undefined) this.returnFocus = returnFocus;
    const nav = name === 'dienst' ? 'diensten' : name;
    document.querySelectorAll('.mainnav a').forEach((a) => a.setAttribute('aria-current', String(a.dataset.open === nav)));
    const heading = el.querySelector('h2');
    if (heading) { heading.tabIndex = -1; setTimeout(() => heading.focus({ preventScroll: true }), 60); }
    history.replaceState(null, '', '#' + (name === 'dienst' ? 'diensten' : name));
  }

  closePanel() {
    if (!this.current) return;
    this.current = null;
    this.panel.classList.remove('is-open');
    this.panel.setAttribute('aria-hidden', 'true');
    this.panel.inert = true;
    this.keyboard = false;
    window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') this.keyboard = true; }, true);
    window.addEventListener('pointerdown', () => { this.keyboard = false; }, true);
    document.querySelectorAll('.mainnav a').forEach((a) => a.removeAttribute('aria-current'));
    history.replaceState(null, '', location.pathname + location.search);
    const rf = this.returnFocus;
    this.returnFocus = null;
    if (rf && document.contains(rf)) rf.focus({ preventScroll: true });
  }

  // ---------- focus ui ----------

  showFocus(caption) {
    document.getElementById('focus-caption').textContent = caption;
    this.focusUI.hidden = false;
    requestAnimationFrame(() => this.focusUI.classList.add('is-visible'));
    if (this.keyboard) setTimeout(() => this.focusUI.querySelector('[data-focus="flip"]').focus({ preventScroll: true }), 400);
  }

  hideFocus() {
    this.focusUI.classList.remove('is-visible');
    setTimeout(() => { if (!this.focusUI.classList.contains('is-visible')) this.focusUI.hidden = true; }, 450);
  }

  // ---------- lightbox ----------

  openLightbox(shootIndex, photoIndex = 0, returnFocus = null) {
    this.lbShoot = typeof shootIndex === 'object' ? shootIndex : this.c.portfolio[shootIndex];
    this.lbReturn = returnFocus || document.activeElement;
    const strip = this.lb.querySelector('#lb-strip');
    strip.innerHTML = this.lbShoot.photos.map((p, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}" style="background-image:url('${src(p.small)}')"></button>`).join('');
    document.getElementById('lb-title').textContent = this.lbShoot.name;
    this.lb.hidden = false;
    requestAnimationFrame(() => this.lb.classList.add('is-open'));
    this.lbShow(photoIndex);
    this.lb.querySelector('.lb-close').focus({ preventScroll: true });
    this.h.onLightbox?.(true);
  }

  lbShow(i) {
    const photos = this.lbShoot.photos;
    const n = photos.length;
    this.lbIndex = (i + n) % n;
    const p = photos[this.lbIndex];
    const img = document.getElementById('lb-img');
    const stage = this.lb.querySelector('.lb-stage');
    img.classList.add('is-loading');
    stage.classList.add('is-loading');
    const token = (this.lbToken = (this.lbToken || 0) + 1);
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = src(p.large);
    const show = () => {
      if (token !== this.lbToken) return;
      img.src = pre.src;
      img.width = p.width; img.height = p.height;
      img.alt = `${this.lbShoot.name}, ${this.lbShoot.type.toLowerCase()}, foto ${this.lbIndex + 1} van ${n}`;
      img.classList.remove('is-loading');
      stage.classList.remove('is-loading');
    };
    (pre.decode ? pre.decode() : Promise.resolve()).then(show, show);
    document.getElementById('lb-count').textContent = `${String(this.lbIndex + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    this.lb.querySelectorAll('#lb-strip button').forEach((b, k) => b.setAttribute('aria-current', String(k === this.lbIndex)));
    // warm the neighbours
    [1, -1].forEach((d) => { const q = new Image(); q.src = src(photos[(this.lbIndex + d + n) % n].large); });
  }

  lbGo(d) { this.lbShow(this.lbIndex + d); }

  closeLightbox() {
    this.lb.classList.remove('is-open');
    setTimeout(() => { this.lb.hidden = true; }, 300);
    this.h.onLightbox?.(false);
    if (this.lbReturn && document.contains(this.lbReturn)) this.lbReturn.focus({ preventScroll: true });
  }
}
