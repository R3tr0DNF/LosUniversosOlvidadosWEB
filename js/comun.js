// Piezas compartidas por la portada y las páginas de lectura.
export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ── 2. Navegación: fondo al hacer scroll, menú móvil, desplegable ── */
export function initNav() {
  const nav = $('[data-nav]');
  const hero = $('#inicio');
  if (nav && hero) {
    const io = new IntersectionObserver(([entry]) => {
      nav.classList.toggle('is-solid', !entry.isIntersecting);
    }, { rootMargin: '-80px 0px 0px 0px' });
    io.observe(hero);
  }

  // Menú móvil
  const toggle = $('[data-menu-toggle]');
  const sheet = $('[data-sheet]');
  const setMenu = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    document.body.classList.toggle('menu-open', open);
    if (open) {
      sheet.hidden = false;
      requestAnimationFrame(() => sheet.classList.add('is-open'));
    } else {
      sheet.classList.remove('is-open');
      setTimeout(() => { if (!sheet.classList.contains('is-open')) sheet.hidden = true; }, reduceMotion ? 0 : 220);
    }
  };
  if (toggle && sheet) {
    toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
    });
    window.matchMedia('(min-width: 1024px)').addEventListener('change', (m) => { if (m.matches) setMenu(false); });
  }

  // Desplegable del índice (hover con intención + teclado)
  $$('[data-drop]').forEach((drop) => {
    const btn = $('.nav__drop-btn', drop);
    let timer;
    const open = (v) => { drop.classList.toggle('is-open', v); btn.setAttribute('aria-expanded', String(v)); };
    drop.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(() => open(true), 120); } });
    drop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(() => open(false), 160); } });
    drop.addEventListener('focusin', () => open(true));
    drop.addEventListener('focusout', (e) => { if (!drop.contains(e.relatedTarget)) open(false); });
    drop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { open(false); btn.focus(); } });
  });

  // Índice del menú: primero se elige la parte y luego el capítulo
  $$('[data-tabs]', nav || document).forEach((t) => initTabs(t, { hover: true }));
}

/* ── Pestañas accesibles: [data-tabs] con botones [role=tab] y paneles [role=tabpanel] ── */
export function initTabs(root, { hover = false } = {}) {
  const tabs = $$('[role="tab"]', root);
  const select = (tab, focus = false) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    if (hover) tab.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') select(tab); });
    tab.addEventListener('keydown', (e) => {
      const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (e.key in keys) {
        e.preventDefault();
        select(tabs[(i + keys[e.key] + tabs.length) % tabs.length], true);
      } else if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
      else if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
    });
  });
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
}

/* ── 6. Imágenes: aparecen suavemente cuando terminan de cargar ───── */
export function initImages() {
  $$('.panel__bg img, .hero__media img, .cover img, .follow__moon img, .frame img, .part-card__art img, .cap-hero__bg img').forEach((img) => {
    const done = () => img.classList.add('is-ready');
    if (img.complete && img.naturalWidth) done();
    else img.addEventListener('load', done, { once: true });
  });
  // Los videos muestran su póster al instante
  $$('video[data-loop]').forEach((v) => v.classList.add('is-ready'));
}

/* ── 6b. Animaciones en video: se cargan y reproducen sólo en pantalla ── */
export function initLoops() {
  const videos = $$('video[data-loop]');
  if (!videos.length || reduceMotion) return; // con movimiento reducido se queda el póster
  const io = new IntersectionObserver((entries) => {
    entries.forEach(({ target: v, isIntersecting }) => {
      if (isIntersecting) {
        if (v.preload !== 'auto') { v.preload = 'auto'; v.load(); }
        v.play().catch(() => {}); // si el navegador bloquea el autoplay, queda el póster
      } else {
        v.pause();
      }
    });
  }, { rootMargin: '200px 0px' });
  videos.forEach((v) => io.observe(v));
}

/* ── 7. Año del pie ───────────────────────────────────────────────── */
export function initYear() {
  const y = $('[data-year]');
  if (y) y.textContent = new Date().getFullYear();
}

