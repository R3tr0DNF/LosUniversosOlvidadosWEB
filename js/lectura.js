// Páginas interiores: capítulos, partes, relatos y comentarios.
import { reduceMotion, $, $$, initNav, initImages, initLoops, initYear } from './comun.js';
import { initComentarios } from './comentarios.js';

/* ── Barra de progreso de lectura ─────────────────────────────────── */
function initProgress() {
  const bar = $('[data-progress]');
  const text = $('[data-lectura]');
  if (!bar || !text) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = text.getBoundingClientRect();
    const total = r.height - window.innerHeight * 0.6;
    const done = Math.min(1, Math.max(0, -r.top / Math.max(total, 1)));
    bar.style.transform = `scaleX(${done})`;
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
}

/* ── Canciones: el reproductor de YouTube se carga sólo al pedirlo ── */
function initSongs() {
  $$('.cancion[data-yt]').forEach((card) => {
    const link = $('.cancion__play', card);
    if (!link) return;
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // abrir en otra pestaña sigue funcionando
      e.preventDefault();
      const title = $('.cancion__title', card)?.textContent || 'Canción';
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${card.dataset.yt}?autoplay=1&rel=0`;
      frame.title = `Reproductor de YouTube: ${title}`;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture';
      frame.allowFullscreen = true;
      frame.loading = 'lazy';
      const box = document.createElement('div');
      box.className = 'cancion__player';
      box.append(frame);
      link.replaceWith(box);
      card.classList.add('is-playing');
    });
  });
}

/* ── Capítulos por tramos de páginas (1–5, 6–10…), como en el sitio original:
   se lee un tramo a la vez y los botones de arriba y de abajo pasan al siguiente.
   Cada cambio deja su propia dirección (#paginas-6-10), así que "atrás" del navegador
   y los enlaces a una página (#pag-7) también funcionan. Sin JavaScript se ve todo seguido. ── */
function initLector() {
  const libro = $('[data-libro]');
  const tramos = libro ? $$('.tramo', libro) : [];
  if (!tramos.length) return;
  const navs = $$('[data-lector-nav]');
  document.documentElement.classList.add('con-lector');
  let actual = -1;

  const buscar = (hash) => {
    if (!hash || hash === '#') return { i: 0 };
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    const tramo = el?.closest('.tramo');
    if (!tramo) return null;                      // otra ancla, p. ej. #comentarios
    return { i: tramos.indexOf(tramo), el: el === tramo ? null : el };
  };

  const pintar = () => {
    const t = tramos[actual];
    const ant = tramos[actual - 1], sig = tramos[actual + 1];
    navs.forEach((nav) => {
      $('[data-estado]', nav).textContent = `${t.dataset.desde}–${t.dataset.hasta}`;
      [[$('[data-ir="-1"]', nav), ant], [$('[data-ir="1"]', nav), sig]].forEach(([btn, destino]) => {
        if (destino) { btn.href = `#${destino.id}`; btn.removeAttribute('aria-disabled'); }
        else { btn.removeAttribute('href'); btn.setAttribute('aria-disabled', 'true'); }
      });
      $$('[data-tramo-link]', nav).forEach((a, k) => {
        if (k === actual) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    });
  };

  const mostrar = (i, { el = null, animar = true, desplazar = true } = {}) => {
    const antes = actual;
    actual = i;
    tramos.forEach((t, k) => { t.hidden = k !== i; });
    pintar();
    const t = tramos[i];
    if (animar && antes >= 0 && antes !== i && !reduceMotion) {
      t.classList.remove('entra-sig', 'entra-ant');
      void t.offsetWidth;                          // reinicia la animación
      t.classList.add(i > antes ? 'entra-sig' : 'entra-ant');
    }
    if (desplazar) (el || navs[0] || t).scrollIntoView({ block: 'start', behavior: 'instant' });
  };

  const desdeHash = (inicio) => {
    const r = buscar(location.hash);
    if (r) mostrar(r.i, { el: r.el, animar: !inicio, desplazar: !inicio || Boolean(location.hash) });
    else if (actual < 0) mostrar(0, { animar: false, desplazar: false });
  };
  window.addEventListener('hashchange', () => desdeHash(false));
  desdeHash(true);
}

/* ── Apertura y cierre de cada parte: la miniatura se vuelve el reproductor al darle play ── */
function initTele() {
  $$('.tele[data-yt]').forEach((tele) => {
    const link = $('.tele__facade', tele);
    link?.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${tele.dataset.yt}?autoplay=1&rel=0`;
      frame.title = `Reproductor de YouTube: ${tele.dataset.titulo || 'canción'}`;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      link.replaceWith(frame);
      frame.focus();
    });
  });
}

/* ── Contador de la videocasetera en la cabecera de cada parte ───── */
function initTimecode() {
  const el = $('[data-timecode]');
  if (!el || reduceMotion) return;
  const t0 = performance.now();
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const s = Math.floor((performance.now() - t0) / 1000);
    el.textContent = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  };
  setInterval(tick, 1000);
}

/* ── Modo de lectura: fondo oscuro (por defecto) o fondo claro tipo papel ── */
function initModo() {
  const btn = $('[data-modo]');
  if (!btn) return;
  const root = document.documentElement;
  const sync = () => btn.setAttribute('aria-pressed', String(root.dataset.lectura === 'claro'));
  sync();
  btn.addEventListener('click', () => {
    const claro = root.dataset.lectura !== 'claro';
    if (claro) root.dataset.lectura = 'claro'; else delete root.dataset.lectura;
    try { localStorage.setItem('lectura', claro ? 'claro' : 'oscuro'); } catch { /* sin almacenamiento */ }
    sync();
  });
}

/* ── Ilustraciones dentro del texto: si falta el archivo, no se muestra el hueco ── */
function initFigures() {
  $$('.ilustracion img').forEach((img) => {
    const fig = img.closest('figure');
    const fail = () => fig.remove();
    if (img.complete && !img.naturalWidth) fail();
    else img.addEventListener('error', fail, { once: true });
  });
}

initNav();
initImages();
initLoops();
initYear();
initLector();
initProgress();
initSongs();
initTele();
initTimecode();
initModo();
initFigures();
initComentarios();
