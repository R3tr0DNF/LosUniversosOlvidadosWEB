// Comentarios propios: un hilo por capítulo y otro general. Todo lo que escribe el lector se pinta como texto.
const MAX_NOMBRE = 60;
const MAX_TEXTO = 3000;
const POR_TANDA = 6;            // cuántos hilos se muestran antes de "Ver más"

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function leerNombre() { try { return localStorage.getItem('comentario-nombre') ?? ''; } catch { return ''; } }
function guardarNombre(n) { try { localStorage.setItem('comentario-nombre', n); } catch { /* sin almacenamiento */ } }

/* ── Detalles de cada comentario ──────────────────────────────────── */
const inicial = (nombre) => (nombre.trim()[0] ?? '?').toUpperCase();
function tono(nombre) {         // el mismo nombre siempre tiene el mismo color
  let h = 0;
  for (const ch of nombre.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 5;
}
function avatar(c) {
  if (c.es_autor) return '<span class="cm-avatar cm-avatar--autor" aria-hidden="true">Ψ</span>';
  return `<span class="cm-avatar" data-tono="${tono(c.nombre)}" aria-hidden="true">${esc(inicial(c.nombre))}</span>`;
}

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
function fecha(iso) {
  const d = new Date(iso);
  const dos = (n) => String(n).padStart(2, '0');
  const sello = `${dos(d.getDate())} ${MESES[d.getMonth()]} ${d.getFullYear()} · ${dos(d.getHours())}:${dos(d.getMinutes())}`;
  const min = Math.round((Date.now() - d) / 60000);
  let texto = sello;           // como la fecha que imprimía la cámara en la cinta
  if (min < 1) texto = 'ahora mismo';
  else if (min < 60) texto = relativo.format(-min, 'minute');
  else if (min < 60 * 24) texto = relativo.format(-Math.round(min / 60), 'hour');
  else if (min < 60 * 24 * 7) texto = relativo.format(-Math.round(min / 1440), 'day');
  return `<time class="cm__fecha" datetime="${esc(d.toISOString())}" title="${esc(sello)}">${esc(texto)}</time>`;
}

function parrafos(texto) {
  return texto.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

function comentario(c, { respuesta = false } = {}) {
  const clases = ['cm', c.es_autor && 'cm--autor', c.pendiente && 'cm--pendiente', respuesta && 'cm--respuesta'].filter(Boolean).join(' ');
  return `
    <article class="${clases}" id="comentario-${esc(c.id)}" data-id="${esc(c.id)}">
      <header class="cm__cab">
        ${avatar(c)}
        <div class="cm__quien">
          <p class="cm__nombre">${esc(c.nombre)}${c.es_autor ? ' <span class="cm__insignia">Autor</span>' : ''}</p>
          ${fecha(c.creado_en)}
        </div>
      </header>
      <div class="cm__texto">${parrafos(c.texto)}</div>
      ${c.pendiente
    ? '<p class="cm__aviso"><span aria-hidden="true">●</span> En revisión · aún no es público</p>'
    : `<footer class="cm__pie"><button type="button" class="cm__responder" data-responder="${esc(c.id)}">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4 2 8l4 4M2.5 8H10a4 4 0 0 1 4 4v1"/></svg>Responder</button></footer>`}
    </article>`;
}

/* ── El formulario (el principal y el de cada respuesta) ──────────── */
function formulario({ respuestaA = null, aQuien = '', sobre = 'el capítulo' } = {}) {
  const nombre = leerNombre();
  const id = respuestaA ? `r-${respuestaA}` : 'principal';
  return `
    <form class="cm-form${respuestaA ? ' cm-form--respuesta' : ''}" data-form novalidate${respuestaA ? ` data-respuesta-a="${esc(respuestaA)}"` : ''}>
      ${respuestaA ? `<p class="cm-form__a">Respondiendo a <strong>${esc(aQuien)}</strong></p>` : `<p class="cm-form__titulo">Deja tu comentario</p>`}
      <div class="cm-form__nombre">
        <span class="cm-avatar cm-avatar--vacio" data-tono="${nombre ? tono(nombre) : ''}" data-vista-avatar aria-hidden="true">${nombre ? esc(inicial(nombre)) : '?'}</span>
        <label class="cm-campo">
          <span class="cm-campo__label">Tu nombre</span>
          <input name="nombre" type="text" maxlength="${MAX_NOMBRE}" autocomplete="nickname" required value="${esc(nombre)}" placeholder="Como quieres aparecer" id="cm-nombre-${id}">
        </label>
      </div>
      <label class="cm-campo">
        <span class="cm-campo__label">${respuestaA ? 'Tu respuesta' : 'Comentario'}</span>
        <textarea name="texto" rows="${respuestaA ? 3 : 5}" maxlength="${MAX_TEXTO}" required
          placeholder="${respuestaA ? 'Escribe tu respuesta…' : `¿Qué te pareció ${esc(sobre)}?`}"></textarea>
      </label>
      <label class="cm-trampa" aria-hidden="true">No llenes este campo <input name="sitio" tabindex="-1" autocomplete="off"></label>
      <p class="cm-form__error" data-error role="alert"></p>
      <div class="cm-form__pie">
        <p class="cm-form__nota">Sin cuenta ni correo. Se publica cuando Fredy lo revise.</p>
        <span class="cm-form__cuenta" data-cuenta>0 / ${MAX_TEXTO}</span>
        ${respuestaA ? '<button type="button" class="cm-boton cm-boton--fantasma" data-cancelar>Cancelar</button>' : ''}
        <button type="submit" class="cm-boton">
          <span data-enviar-txt>${respuestaA ? 'Responder' : 'Enviar comentario'}</span>
          <span class="cm-boton__vcr" aria-hidden="true">▶</span>
        </button>
      </div>
    </form>`;
}

/* ── Un hilo completo ─────────────────────────────────────────────── */
function montar(caja, D) {
  const hilo = caja.dataset.hilo;
  const sobre = caja.dataset.sobre || 'el capítulo';
  const estado = { lista: [], orden: 'recientes', visibles: POR_TANDA };

  caja.innerHTML = `
    ${D.MODO === 'demo' ? '<p class="cm-demo"><span>DEMO</span> Comentarios de ejemplo para ver el diseño. Todavía no se guarda nada.</p>' : ''}
    ${formulario({ sobre })}
    <div class="cm-barra">
      <p class="cm-total" data-total aria-live="polite"></p>
      <div class="cm-orden" role="group" aria-label="Ordenar comentarios">
        <button type="button" data-orden="recientes" aria-pressed="true">Recientes</button>
        <button type="button" data-orden="antiguos" aria-pressed="false">Antiguos</button>
      </div>
    </div>
    <div class="cm-lista" data-lista><p class="cm-cargando"><span></span><span></span><span></span> Cargando comentarios</p></div>`;

  const lista = caja.querySelector('[data-lista]');
  const total = caja.querySelector('[data-total]');

  function pintar() {
    const raices = estado.lista.filter((c) => !c.respuesta_a);
    const respuestas = (id) => estado.lista.filter((c) => c.respuesta_a === id)
      .sort((a, b) => new Date(a.creado_en) - new Date(b.creado_en));
    raices.sort((a, b) => (estado.orden === 'recientes' ? -1 : 1) * (new Date(a.creado_en) - new Date(b.creado_en)));

    const n = estado.lista.filter((c) => !c.pendiente).length;
    total.innerHTML = n ? `<strong>${n}</strong> ${n === 1 ? 'comentario' : 'comentarios'}` : '';
    caja.querySelector('.cm-barra').hidden = raices.length < 2;

    if (!raices.length) {
      lista.innerHTML = `
        <div class="cm-vacio">
          <p class="cm-vacio__osd" aria-hidden="true">SIN SEÑAL</p>
          <p class="cm-vacio__txt">Todavía nadie ha comentado ${esc(sobre)}.<br>Sé la primera persona en dejar algo aquí.</p>
        </div>`;
      return;
    }
    const mostrar = raices.slice(0, estado.visibles);
    const faltan = raices.length - mostrar.length;
    lista.innerHTML = `
      <ol class="cm-hilos">${mostrar.map((c) => {
    const rs = respuestas(c.id);
    return `<li class="cm-hilo">${comentario(c)}${rs.length ? `<ol class="cm-respuestas">${rs.map((r) => `<li>${comentario(r, { respuesta: true })}</li>`).join('')}</ol>` : ''}</li>`;
  }).join('')}</ol>
      ${faltan ? `<button type="button" class="cm-boton cm-boton--fantasma cm-mas" data-mas>Ver más comentarios (${faltan})</button>` : ''}`;
  }

  async function cargar() {
    try {
      estado.lista = await D.cargar(hilo);
      pintar();
    } catch {
      lista.innerHTML = '<p class="comentarios__estado">No se pudieron cargar los comentarios. Revisa tu conexión e inténtalo de nuevo.</p>';
    }
  }

  /* Contador, avatar que sigue al nombre y botones */
  caja.addEventListener('input', (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    if (e.target.name === 'texto') {
      const n = e.target.value.length;
      const cuenta = form.querySelector('[data-cuenta]');
      cuenta.textContent = `${n.toLocaleString('es-MX')} / ${MAX_TEXTO.toLocaleString('es-MX')}`;
      cuenta.classList.toggle('cerca', n > MAX_TEXTO * 0.9);
      e.target.style.height = 'auto';
      e.target.style.height = `${e.target.scrollHeight + 2}px`;
    }
    if (e.target.name === 'nombre') {
      const v = e.target.value.trim();
      const a = form.querySelector('[data-vista-avatar]');
      a.textContent = v ? inicial(v) : '?';
      a.dataset.tono = v ? tono(v) : '';
    }
    form.querySelector('[data-error]').textContent = '';
  });

  caja.addEventListener('click', (e) => {
    const orden = e.target.closest('[data-orden]');
    if (orden) {
      estado.orden = orden.dataset.orden;
      caja.querySelectorAll('[data-orden]').forEach((b) => b.setAttribute('aria-pressed', String(b === orden)));
      pintar();
      return;
    }
    if (e.target.closest('[data-mas]')) { estado.visibles += POR_TANDA; pintar(); return; }

    const responder = e.target.closest('[data-responder]');
    if (responder) {
      caja.querySelector('.cm-form--respuesta')?.remove();
      const c = estado.lista.find((x) => x.id === responder.dataset.responder);
      const raiz = c.respuesta_a ?? c.id;           // las respuestas cuelgan siempre del primer comentario
      const hiloLi = responder.closest('.cm-hilo');           // el formulario va al final del hilo, después de las respuestas
      hiloLi.insertAdjacentHTML('beforeend', formulario({ respuestaA: raiz, aQuien: c.nombre }));
      const nuevo = hiloLi.lastElementChild;
      nuevo.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      nuevo.querySelector(nuevo.querySelector('[name=nombre]').value ? 'textarea' : 'input').focus();
      return;
    }
    if (e.target.closest('[data-cancelar]')) e.target.closest('[data-form]').remove();
  });

  caja.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const error = form.querySelector('[data-error]');
    const nombre = form.nombre.value.trim().replace(/\s+/g, ' ');
    const texto = form.texto.value.trim();
    if (form.sitio.value) return;                    // lo llenó un robot
    if (nombre.length < 2) { error.textContent = 'Escribe tu nombre (al menos 2 letras).'; form.nombre.focus(); return; }
    if (texto.length < 3) { error.textContent = 'Escribe tu comentario antes de enviarlo.'; form.texto.focus(); return; }

    const boton = form.querySelector('[type=submit]');
    const txt = form.querySelector('[data-enviar-txt]');
    const antes = txt.textContent;
    boton.disabled = true;
    txt.textContent = 'Enviando…';
    try {
      const nuevo = await D.enviar(hilo, {
        nombre,
        texto,
        respuesta_a: form.dataset.respuestaA ?? null,
        trampa: form.sitio.value,
      });
      guardarNombre(nombre);
      estado.lista.push(nuevo);
      if (form.classList.contains('cm-form--respuesta')) form.remove();
      else {
        form.texto.value = '';
        form.texto.style.height = '';
        form.querySelector('[data-cuenta]').textContent = `0 / ${MAX_TEXTO.toLocaleString('es-MX')}`;
        form.insertAdjacentHTML('beforeend', '<p class="cm-gracias" role="status">¡Gracias! Tu comentario llegó y aparecerá cuando Fredy lo revise.</p>');
        setTimeout(() => form.querySelector('.cm-gracias')?.remove(), 7000);
      }
      if (!nuevo.respuesta_a && estado.orden === 'antiguos') estado.visibles = Infinity;
      pintar();
      const el = caja.querySelector(`#comentario-${CSS.escape(nuevo.id)}`);
      el?.classList.add('cm--nuevo');
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (err) {
      error.textContent = err?.message || 'No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      boton.disabled = false;
      txt.textContent = antes;
    }
  });

  cargar();
}

/* Se arma al acercarse al final de la página, como antes Disqus */
export function initComentarios() {
  document.querySelectorAll('[data-comentarios]').forEach((caja) => {
    const io = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) {
        io.disconnect();
        import('./comentarios-datos.js')
          .then((D) => montar(caja, D))
          .catch(() => {
            caja.innerHTML = '<p class="comentarios__estado">No se pudo conectar con los comentarios. Inténtalo de nuevo más tarde.</p>';
          });
      }
    }, { rootMargin: '600px 0px' });
    io.observe(caja);
  });
}
