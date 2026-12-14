// Portada
import { reduceMotion, $, $$, initNav, initImages, initLoops, initYear } from './comun.js';
import { OPINIONES } from './opiniones.js';

/* ── 1. Sección activa en el menú ─────────────────────────────────── */
function initScrollSpy() {
  const links = $$('[data-spy]');
  const map = new Map(links.map((a) => [a.dataset.spy, a]));
  const group = { novela: 'inicio', argumento: 'inicio' };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const id = group[entry.target.id] || entry.target.id;
      links.forEach((a) => a.removeAttribute('aria-current'));
      map.get(id)?.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section[id]').forEach((s) => io.observe(s));
}

/* ── 2. Entrada de la portada (una vez, al cargar) ────────────────── */
function initHeroEnter() {
  $$('[data-enter]').forEach((el, i) => el.style.setProperty('--i', i));
  const go = () => document.documentElement.classList.add('is-loaded');
  requestAnimationFrame(go);
  setTimeout(go, 60); // respaldo si la pestaña carga en segundo plano
}

/* ── 3. Títulos que se escriben letra por letra y bloques que entran al hacer scroll ── */
function initReveal() {
  $$('[data-letters]').forEach((el) => {
    const text = el.textContent.trim();
    el.setAttribute('aria-label', text);
    el.innerHTML = [...text].map((ch, i) =>
      ch === ' ' ? ' ' : `<span class="l" aria-hidden="true" style="--l:${i}">${ch}</span>`).join('');
  });
  const items = $$('[data-letters], [data-reveal]');
  if (reduceMotion) { items.forEach((el) => el.classList.add('is-in')); return; }
  // escalonar los bloques hermanos
  items.forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
    el.style.setProperty('--r', Math.max(0, sibs.indexOf(el)));
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -12% 0px' });
  items.forEach((el) => io.observe(el));
}

/* ── 4. La portada del libro se inclina siguiendo el cursor ───────── */
function initTilt() {
  if (reduceMotion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  $$('[data-tilt]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
    });
    el.addEventListener('pointerleave', () => { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); });
  });
}

/* ── 5. Agujero negro: partículas que giran y caen hacia el centro ── */
function initSwirl() {
  const canvas = $('[data-swirl]');
  if (!canvas || reduceMotion) return;
  const ctx = canvas.getContext('2d');
  const IMG_W = 1560, IMG_H = 728;
  const CENTER = { x: 0.505, y: 0.5 };       // centro del agujero dentro de la foto
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let w = 0, h = 0, cx = 0, cy = 0, scale = 1, raf = 0, running = false, last = 0;
  const parts = [];

  const spawn = (p, fresh) => {
    p.r = fresh ? 60 + Math.random() * 460 : 380 + Math.random() * 160;
    p.a = Math.random() * Math.PI * 2;
    p.v = 0.25 + Math.random() * 0.5;           // velocidad angular base
    p.fall = 6 + Math.random() * 14;            // px por segundo hacia el centro
    p.hue = Math.random() < 0.75 ? 210 + Math.random() * 20 : 30 + Math.random() * 20;
    p.size = 0.6 + Math.random() * 1.4;
    return p;
  };
  for (let i = 0; i < 260; i++) parts.push(spawn({}, true));

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // misma cuenta que object-fit: cover para ubicar el centro de la foto
    scale = Math.max(w / IMG_W, h / IMG_H);
    cx = (w - IMG_W * scale) / 2 + CENTER.x * IMG_W * scale;
    cy = (h - IMG_H * scale) / 2 + CENTER.y * IMG_H * scale;
  };

  const tick = (t) => {
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const k = scale * 1.6;
    for (const p of parts) {
      const x0 = cx + Math.cos(p.a) * p.r * k;
      const y0 = cy + Math.sin(p.a) * p.r * k * 0.26;   // disco visto casi de canto
      p.a += (p.v * 60 / Math.max(p.r, 40)) * dt * 6;
      p.r -= p.fall * dt * (120 / Math.max(p.r, 30));
      if (p.r < 34) spawn(p, false);
      const x1 = cx + Math.cos(p.a) * p.r * k;
      const y1 = cy + Math.sin(p.a) * p.r * k * 0.26;
      const near = Math.max(0, 1 - p.r / 520);
      ctx.strokeStyle = `hsla(${p.hue}, 90%, ${70 + near * 25}%, ${0.15 + near * 0.6})`;
      ctx.lineWidth = p.size * (0.6 + near);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    raf = requestAnimationFrame(tick);
  };

  const start = () => { if (!running) { running = true; last = 0; raf = requestAnimationFrame(tick); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  new ResizeObserver(resize).observe(canvas);
  resize();
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(canvas);
}

/* ── 6. Opiniones de los lectores (se eligen en js/opiniones.js) ──── */
function initOpiniones() {
  const list = $('[data-opiniones]');
  const empty = $('[data-opiniones-empty]');
  if (!list) return;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const items = OPINIONES.filter((o) => o && o.texto && o.nombre);
  list.innerHTML = items.map((o) => `
    <li class="opinion" data-reveal>
      <blockquote><p>${esc(o.texto)}</p></blockquote>
      <p class="opinion__who"><span class="opinion__name">${esc(o.nombre)}</span>${o.detalle ? ` · ${esc(o.detalle)}` : ''}</p>
    </li>`).join('');
  list.hidden = !items.length;
  if (empty) empty.hidden = items.length > 0;
}

/* ── 7. Instagram y redes (Elfsight): el script se pide sólo al llegar a la sección ── */
function initFeeds() {
  const box = $('[data-elfsight]');
  if (!box) return;
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    const s = document.createElement('script');
    s.src = 'https://elfsightcdn.com/platform.js';
    s.async = true;
    document.head.append(s);
  }, { rootMargin: '600px 0px' });
  io.observe(box);
}

initNav();
initOpiniones();
initScrollSpy();
initHeroEnter();
initReveal();
initTilt();
initImages();
initLoops();
initSwirl();
initYear();
initFeeds();
