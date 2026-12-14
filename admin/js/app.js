// Panel de Fredy: explorador de la novela, pestañas, editor de capítulos y ajustes de cada parte.
import * as A from './almacen.js';
import * as F from './formato.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ico = (id, clase = '') => `<svg class="ico ${clase}"><use href="#i-${id}"/></svg>`;
const { esc, escAttr } = F;
const numero = (n) => n.toLocaleString('es-MX');
const plantilla = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };

const ui = {
  arbol: $('[data-arbol]'), pestanas: $('[data-pestanas]'), ruta: $('[data-ruta]'),
  herramientas: $('[data-herramientas]'), lienzo: $('[data-lienzo]'), menus: $('[data-menus]'),
  dialogo: $('[data-dialogo]'), previa: $('[data-previa]'), avisos: $('[data-avisos]'),
  acceso: $('[data-acceso]'), login: $('[data-login-form]'), loginError: $('[data-login-error]'),
  estadoDoc: $('[data-estado-doc]'), estadoGuardado: $('[data-estado-guardado]'),
  estadoPagina: $('[data-estado-pagina]'), estadoPalabras: $('[data-estado-palabras]'),
  cuenta: $('[data-cuenta-cambios]'), modoTxt: $('[data-modo-txt]'), zoomTxt: $('[data-zoom-txt]'),
};

const estado = {
  libro: null,
  cambios: {},
  pestanas: [],              // [{ id, tipo, panel, editor, ... }]
  activa: null,
  expandidas: new Set(leerLocal('admin-expandidas', ['parte-primera'])),
};

function leerLocal(clave, defecto) {
  try { return JSON.parse(localStorage.getItem(clave)) ?? defecto; } catch { return defecto; }
}
function guardarLocal(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacenamiento */ }
}

function mostrarAcceso(mensaje = '') {
  ui.acceso.hidden = false;
  ui.loginError.textContent = mensaje;
}

ui.login.addEventListener('submit', async (e) => {
  e.preventDefault();
  const boton = ui.login.querySelector('[type="submit"]');
  const datos = new FormData(ui.login);
  boton.disabled = true;
  ui.loginError.textContent = 'Conectando…';
  try {
    await A.iniciarSesion(String(datos.get('email')).trim(), String(datos.get('password')));
    location.reload();
  } catch (err) {
    ui.loginError.textContent = err.message || 'No se pudo iniciar sesión.';
  } finally {
    boton.disabled = false;
  }
});

/* ══ El libro ══════════════════════════════════════════════════════ */
const idCap = (p, c) => `cap:${p.slug}/${c.slug}`;
const idParte = (p) => `parte:${p.slug}`;
const idEsc = (e) => `esc:${e.slug}`;

function buscar(id) {
  const i = id.indexOf(':');
  const tipo = id.slice(0, i), resto = id.slice(i + 1);
  const { libro } = estado;
  if (tipo === 'cap') {
    const [ps, cs] = resto.split('/');
    const p = libro.partes.find((x) => x.slug === ps);
    const c = p?.capitulos.find((x) => x.slug === cs);
    return c ? { tipo, p, c, ruta: resto } : null;
  }
  if (tipo === 'parte') {
    const p = libro.partes.find((x) => x.slug === resto);
    return p ? { tipo, p } : null;
  }
  if (tipo === 'esc') {
    const e = libro.otros_escritos.find((x) => x.slug === resto);
    return e ? { tipo, e, ruta: `otros-escritos/${resto}` } : null;
  }
  return null;
}
const capitulosEnOrden = () => estado.libro.partes.flatMap((p) => p.capitulos.map((c) => ({ p, c })));
const totalCapitulos = () => capitulosEnOrden().length;
function tramosDe(a, b) {
  const t = [];
  for (let i = a; i <= b; i += 5) t.push([i, Math.min(i + 4, b)]);
  return t;
}
function nombre(id) {
  const r = buscar(id);
  if (!r) return id;
  if (r.tipo === 'cap') return `${r.c.n}. ${r.c.titulo || 'Sin título'}`;
  if (r.tipo === 'parte') return `${r.p.titulo} · ajustes`;
  return r.e.titulo || 'Relato sin título';
}
function etiqueta(id) {
  const r = buscar(id);
  if (!r) return id;
  if (r.tipo === 'cap') return `Capítulo ${r.c.n} · ${r.c.titulo} (${r.p.titulo})`;
  if (r.tipo === 'parte') return `${r.p.titulo}: ajustes y orden`;
  return `Relato · ${r.e.titulo}`;
}
const temaDe = (id) => buscar(id)?.p?.tema ?? 'ninguno';

/** Vuelve a numerar capítulos y páginas de todo el libro (las páginas siguen de un capítulo al otro). */
async function recalcular() {
  let pag = 1, n = 1;
  const movidos = [];
  for (const { p, c } of capitulosEnOrden()) {
    const cuenta = c.paginas ? c.paginas[1] - c.paginas[0] + 1 : 1;
    const inicioViejo = c.paginas?.[0];
    c.n = n++;
    c.paginas = [pag, pag + cuenta - 1];
    c.tramos = tramosDe(pag, pag + cuenta - 1);
    if (inicioViejo !== undefined && inicioViejo !== pag) {
      const id = idCap(p, c);
      const abierta = pestana(id);
      if (abierta) { abierta.actualizarInicio(); marcarSucia(abierta); }
      else {
        const ruta = `${p.slug}/${c.slug}`;
        await A.guardarTexto(ruta, F.renumerar(await A.cargarTexto(ruta), pag));
        movidos.push(id);
      }
    }
    pag += cuenta;
  }
  for (const id of movidos) await revisar(id);
}

const normal = (h) => (h || '').replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
const estable = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));

/** Marca el documento como cambiado, o le quita la marca si coincide con la versión guardada. */
async function revisar(id) {
  const x = buscar(id);
  if (!x) return;
  if (estado.cambios[id]?.tipo === 'N') return marcar(id, 'N');
  const pub = await A.libroPublicado();
  let igual;
  if (x.tipo === 'parte') {
    const sinCaps = (p) => p && { ...p, capitulos: p.capitulos.map((c) => c.slug) };
    igual = estable(sinCaps(pub.partes.find((p) => p.slug === x.p.slug))) === estable(sinCaps(x.p));
  } else {
    const antes = x.tipo === 'cap'
      ? pub.partes.find((p) => p.slug === x.p.slug)?.capitulos.find((c) => c.slug === x.c.slug)
      : pub.otros_escritos.find((e) => e.slug === x.e.slug);
    igual = Boolean(antes) && estable(antes) === estable(x.c || x.e)
      && normal(await A.cargarTexto(x.ruta)) === normal(await A.textoPublicado(x.ruta));
  }
  return marcar(id, igual ? null : 'M');
}

async function marcar(id, tipo = 'M') {
  estado.cambios = { ...(await A.marcar(id, tipo, etiqueta(id))) };
  pintarArbol();
  pintarCuenta();
  pintarEstado();
}

/* ══ Explorador ════════════════════════════════════════════════════ */
function marcaDe(id) {
  const t = estado.cambios[id]?.tipo;
  return t ? `<span class="arbol__marca arbol__marca--${t}" title="${t === 'N' ? 'Nuevo, sin guardar versión' : 'Cambios sin guardar versión'}">${t}</span>` : '';
}
function fila({ id, icono, texto, nivel, extra = '', acciones = '', clase = '' }) {
  const actual = id === estado.activa ? ' actual' : '';
  return `<li><div class="arbol__fila"><button type="button" class="arbol__item${actual} ${clase}" style="--nivel:${nivel}" data-abrir="${escAttr(id)}" title="${escAttr(texto)}">${ico(icono)}<span class="arbol__txt">${esc(texto)}</span>${extra}${marcaDe(id)}</button>${acciones}</div></li>`;
}
function accionesDe(id, hermanos, i) {
  return `<span class="arbol__acciones">
    <button type="button" class="icono" data-mover="-1" data-id="${escAttr(id)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${ico('arriba')}</button>
    <button type="button" class="icono" data-mover="1" data-id="${escAttr(id)}" title="Bajar" ${i === hermanos - 1 ? 'disabled' : ''}>${ico('abajo')}</button>
    <button type="button" class="icono" data-borrar="${escAttr(id)}" title="Borrar">${ico('basura')}</button></span>`;
}
function grupo({ clave, texto, tema, hijos, cambiado }) {
  const abierta = estado.expandidas.has(clave);
  return `<li class="tema-${tema}${abierta ? ' abierta' : ''}">
    <div class="arbol__fila"><button type="button" class="arbol__item arbol__grupo" data-grupo="${escAttr(clave)}" aria-expanded="${abierta}">
      ${ico('flecha', 'arbol__flecha')}<span class="arbol__punto"></span><span class="arbol__txt">${esc(texto)}</span>${cambiado ? '<span class="arbol__marca arbol__marca--M" title="Tiene cambios sin guardar versión">•</span>' : ''}</button></div>
    ${abierta ? `<ul>${hijos}</ul>` : ''}</li>`;
}
function pintarArbol() {
  const { libro, cambios } = estado;
  const conCambios = (prefijo) => Object.keys(cambios).some((k) => k.startsWith(prefijo));
  let html = '<ul>';
  for (const p of libro.partes) {
    const hijos = fila({ id: idParte(p), icono: 'engrane', texto: 'Ajustes de la parte', nivel: 1 })
      + p.capitulos.map((c, i) => fila({
        id: idCap(p, c), icono: 'archivo', texto: `${c.n}. ${c.titulo || 'Sin título'}`, nivel: 1,
        clase: c.oculto ? 'arbol__oculto' : '',
        extra: c.oculto ? `<span title="Oculto en el sitio">${ico('ojo-no')}</span>` : '',
        acciones: accionesDe(idCap(p, c), p.capitulos.length, i),
      })).join('')
      + `<li><div class="arbol__fila"><button type="button" class="arbol__item arbol__nuevo" style="--nivel:1" data-nuevo-capitulo="${p.slug}">${ico('mas')}<span class="arbol__txt">Nuevo capítulo</span></button></div></li>`;
    html += grupo({ clave: p.slug, texto: p.titulo, tema: p.tema, hijos, cambiado: conCambios(`cap:${p.slug}/`) || conCambios(idParte(p)) });
  }
  const escritos = libro.otros_escritos.map((e, i) => fila({
    id: idEsc(e), icono: 'archivo', texto: e.titulo || 'Sin título', nivel: 1,
    clase: e.oculto ? 'arbol__oculto' : '',
    extra: e.oculto ? `<span title="Oculto en el sitio">${ico('ojo-no')}</span>` : '',
    acciones: accionesDe(idEsc(e), libro.otros_escritos.length, i),
  })).join('') + `<li><div class="arbol__fila"><button type="button" class="arbol__item arbol__nuevo" style="--nivel:1" data-accion="nuevo-escrito">${ico('mas')}<span class="arbol__txt">Nuevo relato</span></button></div></li>`;
  html += grupo({ clave: 'otros-escritos', texto: 'Otros escritos', tema: 'ninguno', hijos: escritos, cambiado: conCambios('esc:') });
  html += '</ul>';
  const paginas = capitulosEnOrden().reduce((s, { c }) => Math.max(s, c.paginas?.[1] ?? 0), 0);
  html += `<p class="arbol__info">${totalCapitulos()} capítulos · ${paginas} páginas</p>`;
  ui.arbol.innerHTML = html;
}

ui.arbol.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.grupo) {
    const k = b.dataset.grupo;
    if (estado.expandidas.has(k)) estado.expandidas.delete(k); else estado.expandidas.add(k);
    guardarLocal('admin-expandidas', [...estado.expandidas]);
    pintarArbol();
  } else if (b.dataset.abrir) abrir(b.dataset.abrir);
  else if (b.dataset.nuevoCapitulo) nuevoCapitulo(b.dataset.nuevoCapitulo);
  else if (b.dataset.mover) mover(b.dataset.id, Number(b.dataset.mover));
  else if (b.dataset.borrar) borrar(b.dataset.borrar);
});

/* ══ Pestañas ══════════════════════════════════════════════════════ */
const pestana = (id) => estado.pestanas.find((t) => t.id === id);
const activa = () => pestana(estado.activa);

function pintarPestanas() {
  ui.pestanas.innerHTML = estado.pestanas.map((t) => `
    <div class="pestana tema-${temaDe(t.id)}${t.sucio ? ' sucia' : ''}" role="tab" aria-selected="${t.id === estado.activa}" data-pestana="${escAttr(t.id)}" title="${escAttr(etiqueta(t.id))}">
      <span class="arbol__punto"></span><span class="pestana__txt">${esc(nombre(t.id))}</span>
      <button type="button" class="pestana__x" data-cerrar="${escAttr(t.id)}" aria-label="Cerrar ${escAttr(nombre(t.id))}" title="Cerrar">${ico('cerrar')}</button>
    </div>`).join('');
}
ui.pestanas.addEventListener('click', (e) => {
  const x = e.target.closest('[data-cerrar]');
  if (x) { cerrar(x.dataset.cerrar); return; }
  const t = e.target.closest('[data-pestana]');
  if (t) activar(t.dataset.pestana);
});
ui.pestanas.addEventListener('auxclick', (e) => {
  const t = e.target.closest('[data-pestana]');
  if (t && e.button === 1) cerrar(t.dataset.pestana);
});

function guardarSesion() {
  guardarLocal('admin-sesion', { pestanas: estado.pestanas.map((t) => t.id), activa: estado.activa });
}

async function abrir(id, { enfocar = false } = {}) {
  let t = pestana(id);
  if (!t) {
    const r = buscar(id);
    if (!r) return null;
    t = r.tipo === 'parte' ? crearAjustes(id) : await crearDocumento(id);
    estado.pestanas.push(t);
    ui.lienzo.append(t.panel);
  }
  activar(id);
  if (enfocar) t.editor?.focus();
  return t;
}

function activar(id) {
  const antes = activa();
  if (antes) antes.scroll = ui.lienzo.scrollTop;
  estado.activa = id;
  const t = activa();
  $('.bienvenida-panel', ui.lienzo)?.remove();
  for (const x of estado.pestanas) x.panel.hidden = x.id !== id;
  document.body.className = `tema-${temaDe(id)}`;
  ui.herramientas.hidden = !t?.editor;
  ui.lienzo.scrollTop = t?.scroll ?? 0;
  pintarPestanas();
  pintarArbol();
  pintarRuta();
  pintarEstado();
  guardarSesion();
}

async function cerrar(id) {
  const t = pestana(id);
  if (!t) return;
  if (t.sucio) await t.guardar();
  t.panel.remove();
  const i = estado.pestanas.indexOf(t);
  estado.pestanas.splice(i, 1);
  if (estado.activa === id) {
    const sig = estado.pestanas[i] || estado.pestanas[i - 1];
    if (sig) activar(sig.id);
    else { estado.activa = null; pintarBienvenida(); }
  } else pintarPestanas();
  guardarSesion();
}

/* ══ Documento: capítulo o relato ══════════════════════════════════ */
async function crearDocumento(id) {
  const r = buscar(id);
  const esCap = r.tipo === 'cap';
  const item = esCap ? r.c : r.e;
  const panel = plantilla(`
    <div class="panel">
      <article class="doc">
        <p class="doc__kicker"><span data-kicker></span><button type="button" class="doc__visible" data-visible></button></p>
        <input class="campo-titulo" data-campo="titulo" aria-label="Título" placeholder="${esCap ? 'Título del capítulo' : 'Título del relato'}">
        <div class="epigrafe-ed">
          <textarea rows="1" data-campo="ep-texto" aria-label="Frase de inicio" placeholder="Frase de inicio (epígrafe)…"></textarea>
          <input data-campo="ep-autor" aria-label="Autor de la frase" placeholder="— Autor de la frase">
        </div>
        ${esCap ? '' : '<div class="dedicatoria-ed"><textarea rows="1" data-campo="dedicatoria" aria-label="Dedicatoria" placeholder="Dedicatoria (opcional)…"></textarea></div>'}
        <p class="doc__meta" data-meta></p>
        <p class="pag-inicio" data-pag-inicio></p>
        <div class="texto" contenteditable="true" spellcheck="true" lang="es" role="textbox" aria-multiline="true" aria-label="${esCap ? 'Texto del capítulo' : 'Texto del relato'}"></div>
      </article>
    </div>`);
  const editor = $('.texto', panel);
  const campos = Object.fromEntries($$('[data-campo]', panel).map((c) => [c.dataset.campo, c]));
  campos.titulo.value = item.titulo || '';
  campos['ep-texto'].value = item.epigrafe?.texto || '';
  campos['ep-autor'].value = item.epigrafe?.autor || '';
  if (campos.dedicatoria) campos.dedicatoria.value = item.dedicatoria || '';

  editor.innerHTML = F.aEditor(await A.cargarTexto(r.ruta));
  await hidratarImagenes(editor);

  const t = {
    id, tipo: r.tipo, panel, editor, campos, sucio: false, timer: null, rango: null, scroll: 0, guardadoEn: null,
    inicio() { const x = buscar(id); return x?.tipo === 'cap' ? x.c.paginas[0] : 1; },
    actualizarInicio() {
      const ini = t.inicio();
      editor.style.counterReset = `pag ${ini}`;
      $('[data-pag-inicio]', panel).textContent = `Página ${ini}`;
      pintarMeta(t);
    },
    guardar: () => guardarDocumento(t),
  };
  t.actualizarInicio();
  pintarVisible(t);
  requestAnimationFrame(() => panel.querySelectorAll('textarea').forEach(autoAlto));

  panel.addEventListener('input', (e) => {
    if (e.target.matches('textarea')) autoAlto(e.target);
    if (e.target === editor) {
      normalizar(editor);
      registrar(t, /^(insertText|insertCompositionText|deleteContent)/.test(e.inputType || ''));
    }
    if (e.target === campos.titulo) { pintarPestanas(); pintarRuta(); }
    marcarSucia(t);
  });
  $('[data-visible]', panel).addEventListener('click', async () => {
    const x = buscar(id);
    const obj = x.c || x.e;
    obj.oculto = !obj.oculto;
    if (!obj.oculto) delete obj.oculto;
    pintarVisible(t);
    await A.guardarLibro(estado.libro);
    await revisar(id);
  });
  t.historial = { pila: [{ html: editor.innerHTML, caret: null }], i: 0, ultimo: 0 };
  prepararEditor(t);
  return t;
}

function pintarVisible(t) {
  const x = buscar(t.id);
  const obj = x.c || x.e;
  const b = $('[data-visible]', t.panel);
  b.classList.toggle('oculto', Boolean(obj.oculto));
  b.innerHTML = obj.oculto ? `${ico('ojo-no')}Oculto en la versión` : `${ico('ojo')}Visible en la versión`;
  b.title = obj.oculto ? 'Los lectores todavía no lo ven. Clic para incluirlo al guardar una versión.' : 'Clic para ocultarlo de la próxima versión';
}

function pintarMeta(t) {
  const x = buscar(t.id);
  if (!x) return;
  const palabras = F.contarPalabras([...t.editor.children].map((b) => b.textContent).join(' '));
  const min = Math.max(1, Math.round(palabras / 230));
  if (x.tipo === 'cap') {
    const [a, b] = x.c.paginas;
    $('[data-kicker]', t.panel).textContent = `${x.p.titulo} · Capítulo ${x.c.n} de ${totalCapitulos()}`;
    $('[data-meta]', t.panel).textContent = `Páginas ${a}–${b} · ${b - a + 1} ${b === a ? 'página' : 'páginas'} · ${x.c.tramos.length} ${x.c.tramos.length === 1 ? 'tramo' : 'tramos'} de lectura · ${min} min`;
  } else {
    const paginas = $$('.fin-pag', t.editor).length + 1;
    $('[data-kicker]', t.panel).textContent = 'Otros escritos · Relato';
    $('[data-meta]', t.panel).textContent = `${paginas} ${paginas === 1 ? 'página' : 'páginas'} · ${min} min de lectura`;
  }
  t.palabras = palabras;
}

function autoAlto(ta) { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; }

function marcarSucia(t) {
  if (!t.sucio) { t.sucio = true; pintarPestanas(); }
  clearTimeout(t.timer);
  t.timer = setTimeout(() => t.guardar().catch((err) => aviso(err.message || 'No se pudo guardar.')), 900);
  ui.estadoGuardado.textContent = 'Sin guardar…';
}

async function guardarDocumento(t) {
  clearTimeout(t.timer);
  if (!t.sucio) return;
  const x = buscar(t.id);
  if (!x) return;
  t.sucio = false;
  ui.estadoGuardado.textContent = 'Guardando…';
  try {
    const obj = x.c || x.e;
    obj.titulo = t.campos.titulo.value.trim() || 'Sin título';
    obj.epigrafe = { texto: t.campos['ep-texto'].value.trim(), autor: t.campos['ep-autor'].value.trim() };
    if (t.campos.dedicatoria) obj.dedicatoria = t.campos.dedicatoria.value.trim();
    const { html, paginas } = F.aGuardado(t.editor, t.inicio());
    await A.guardarTexto(x.ruta, html);
    if (x.tipo === 'cap' && paginas !== x.c.paginas[1] - x.c.paginas[0] + 1) {
      x.c.paginas = [x.c.paginas[0], x.c.paginas[0] + paginas - 1];
      await recalcular();
    }
    await A.guardarLibro(estado.libro);
    t.guardadoEn = new Date();
    await revisar(t.id);
    pintarMeta(t);
    pintarPestanas();
    pintarRuta();
  } catch (err) {
    t.sucio = true;
    ui.estadoGuardado.textContent = 'Error al guardar';
    pintarPestanas();
    throw err;
  }
}

async function hidratarImagenes(raiz) {
  for (const f of $$('figure.ilustracion', raiz)) {
    const img = $('img', f);
    if (!img || img.getAttribute('src')) continue;
    img.addEventListener('error', () => {
      f.classList.add('falta');
      $('figcaption', f).textContent = `No se encontró la imagen (${f.dataset.src.split('/').pop()})`;
    }, { once: true });
    img.src = await A.urlImagen(f.dataset.src);
  }
}

/* ── El editor de texto ─────────────────────────────────────────────── */
const BLOQUES = 'p, .fin-pag, .sep-ed, figure.ilustracion, .cancion-ed';

/** Mantiene el texto como una lista de párrafos y bloques (sin texto suelto ni <div> sueltos). */
function normalizar(ed) {
  const sel = getSelection();
  const nodo = sel.anchorNode, desplazamiento = sel.anchorOffset;
  let movido = false, p = null;
  for (const n of [...ed.childNodes]) {
    if (n.nodeType === 1 && n.matches(BLOQUES)) { p = null; continue; }
    if (n.nodeType === 1 && /^(DIV|H[1-6]|BLOCKQUOTE|LI|UL|OL)$/.test(n.tagName)) {
      const np = document.createElement('p');
      np.append(...n.childNodes);
      n.replaceWith(np);
      movido = true; p = null; continue;
    }
    if (n.nodeType === 3 && !n.data.trim() && !p) { n.remove(); continue; }
    if (n.nodeType !== 1 && n.nodeType !== 3) continue;
    if (!p) { p = document.createElement('p'); n.before(p); }
    p.append(n);
    movido = true;
  }
  $$(':scope > p.cont', ed).forEach((x) => { if (!x.previousElementSibling?.matches('.fin-pag')) x.classList.remove('cont'); });
  if (!ed.firstElementChild) {
    ed.innerHTML = '<p><br></p>';
    sel.collapse(ed.firstElementChild, 0);
    return;
  }
  if (movido && nodo && ed.contains(nodo)) {
    try { sel.collapse(nodo, Math.min(desplazamiento, nodo.nodeType === 3 ? nodo.length : nodo.childNodes.length)); } catch { /* el nodo cambió */ }
  }
}

function bloqueDe(nodo, ed) {
  let n = nodo;
  while (n && n.parentNode !== ed) n = n.parentNode;
  return n && n.nodeType === 1 ? n : null;
}

function rangoDe(t) {
  const sel = getSelection();
  if (sel.rangeCount && t.editor.contains(sel.anchorNode)) return sel.getRangeAt(0);
  if (t.rango) { restaurarSeleccion(t); return getSelection().getRangeAt(0); }
  const p = t.editor.lastElementChild;
  const r = document.createRange();
  r.selectNodeContents(p); r.collapse(false);
  sel.removeAllRanges(); sel.addRange(r);
  return r;
}
function restaurarSeleccion(t) {
  if (!t?.editor) return;
  if (document.activeElement !== t.editor) t.editor.focus({ preventScroll: true });
  if (t.rango && t.editor.contains(t.rango.startContainer)) {
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(t.rango);
  }
}
function caretAlInicio(el) {
  const r = document.createRange();
  r.setStart(el, 0); r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  el.scrollIntoView({ block: 'nearest' });
}
const parrafoVacio = () => plantilla('<p><br></p>');

function insertarFinPagina(t) {
  const ed = t.editor;
  const rango = rangoDe(t);
  if (!rango.collapsed) rango.deleteContents();
  const bloque = bloqueDe(rango.startContainer, ed);
  const fin = plantilla(F.htmlFinPagina());
  if (!bloque) { ed.append(fin); }
  else if (bloque.tagName !== 'P') { bloque.after(fin); }
  else {
    const antes = document.createRange();
    antes.setStart(bloque, 0); antes.setEnd(rango.startContainer, rango.startOffset);
    const despues = document.createRange();
    despues.setStart(rango.startContainer, rango.startOffset); despues.setEnd(bloque, bloque.childNodes.length);
    if (!antes.toString().trim()) {
      bloque.before(fin);
      caretAlInicio(bloque);
      return cambio(t);
    }
    if (despues.toString().trim()) {
      const nuevo = document.createElement('p');
      nuevo.className = bloque.className;
      nuevo.classList.add('cont');
      nuevo.append(despues.extractContents());
      bloque.after(fin, nuevo);
      caretAlInicio(nuevo);
      return cambio(t);
    }
    bloque.after(fin);
  }
  let sig = fin.nextElementSibling;
  if (!sig || sig.tagName !== 'P') { sig = parrafoVacio(); fin.after(sig); }
  caretAlInicio(sig);
  cambio(t);
}

function insertarBloque(t, html) {
  const ed = t.editor;
  const bloque = bloqueDe(rangoDe(t).startContainer, ed);
  const nodo = plantilla(html);
  if (bloque) bloque.after(nodo); else ed.append(nodo);
  let sig = nodo.nextElementSibling;
  if (!sig || sig.tagName !== 'P') { sig = parrafoVacio(); nodo.after(sig); }
  caretAlInicio(sig);
  cambio(t);
  return nodo;
}

function cambio(t) {
  normalizar(t.editor);
  registrar(t);
  marcarSucia(t);
  pintarRuta();
}

/* ── Deshacer y rehacer: historial propio, para que también deshaga fines de página,
   separadores, ilustraciones y estilos (el del navegador no los ve) ── */
function posicionCaret(ed) {
  const sel = getSelection();
  if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return null;
  const bloque = bloqueDe(sel.anchorNode, ed);
  if (!bloque) return null;
  const r = document.createRange();
  r.setStart(bloque, 0);
  r.setEnd(sel.anchorNode, sel.anchorOffset);
  return { i: [...ed.children].indexOf(bloque), off: r.toString().length };
}
function ponerCaret(ed, pos) {
  const bloque = pos && ed.children[Math.min(pos.i, ed.children.length - 1)];
  if (!bloque) return;
  const recorrido = document.createTreeWalker(bloque, NodeFilter.SHOW_TEXT);
  let falta = pos.off, nodo;
  while ((nodo = recorrido.nextNode())) {
    if (falta <= nodo.length) break;
    falta -= nodo.length;
  }
  const r = document.createRange();
  if (nodo) r.setStart(nodo, Math.min(falta, nodo.length)); else r.setStart(bloque, 0);
  r.collapse(true);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  (nodo?.parentElement || bloque).scrollIntoView({ block: 'nearest' });
}
function registrar(t, agrupar = false) {
  const h = t.historial;
  if (!h) return;
  const html = t.editor.innerHTML;
  if (h.pila[h.i].html === html) return;
  const ahora = Date.now();
  const entrada = { html, caret: posicionCaret(t.editor) };
  if (agrupar && h.agrupando && ahora - h.ultimo < 1200 && h.i === h.pila.length - 1 && h.i > 0) {
    h.pila[h.i] = entrada;                       // las letras seguidas se deshacen juntas
  } else {
    h.pila.splice(h.i + 1);
    h.pila.push(entrada);
    if (h.pila.length > 300) h.pila.shift();
    h.i = h.pila.length - 1;
  }
  h.agrupando = agrupar;
  h.ultimo = ahora;
}
function historia(t, paso) {
  const h = t.historial;
  const j = h.i + paso;
  if (j < 0 || j >= h.pila.length) return;
  const caretActual = posicionCaret(t.editor);
  h.i = j;
  h.agrupando = false;
  t.editor.innerHTML = h.pila[j].html;
  t.editor.focus({ preventScroll: true });
  ponerCaret(t.editor, paso < 0 ? (h.pila[j + 1]?.caret ?? caretActual) : h.pila[j].caret);
  marcarSucia(t);
  pintarRuta();
}

function bloquesSeleccionados(t) {
  const r = rangoDe(t);
  return [...t.editor.children].filter((b) => b.tagName === 'P' && r.intersectsNode(b));
}
function aplicarEstilo(t, estilo, alternar = false) {
  const ps = bloquesSeleccionados(t);
  const yaTiene = estilo && ps.length && ps.every((p) => p.classList.contains(estilo));
  ps.forEach((p) => {
    p.classList.remove(...F.ESTILOS);
    if (estilo && !(alternar && yaTiene)) p.classList.add(estilo);
    if (!p.className) p.removeAttribute('class');
  });
  cambio(t);
  pintarHerramientas();
}
function aplicarVoz(t, clase) {
  const r = rangoDe(t);
  if (r.collapsed) { aviso('Primero selecciona el texto que dice esa voz.'); return; }
  const a = bloqueDe(r.startContainer, t.editor), b = bloqueDe(r.endContainer, t.editor);
  if (a !== b || a?.tagName !== 'P') { aviso('Selecciona texto dentro de un solo párrafo.'); return; }
  const span = document.createElement('span');
  span.className = clase;
  span.append(r.extractContents());
  span.querySelectorAll('.c-verde, .c-rojo').forEach((s) => s.replaceWith(...s.childNodes));
  r.insertNode(span);
  cambio(t);
}

function comando(t, cmd) {
  if (cmd === 'undo' || cmd === 'redo') { historia(t, cmd === 'undo' ? -1 : 1); return; }
  restaurarSeleccion(t);
  if (cmd === 'removeFormat') {
    document.execCommand('removeFormat');
    const r = rangoDe(t);
    $$('.c-verde, .c-rojo', t.editor).forEach((s) => { if (r.intersectsNode(s)) s.replaceWith(...s.childNodes); });
  } else document.execCommand(cmd);
  cambio(t);
  pintarHerramientas();
}

function prepararEditor(t) {
  const ed = t.editor;
  ed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); insertarFinPagina(t); }
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      historia(t, k === 'y' || e.shiftKey ? 1 : -1);
    }
  });
  ed.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      historia(t, e.inputType === 'historyUndo' ? -1 : 1);
    }
  });
  ed.addEventListener('paste', (e) => {
    e.preventDefault();
    const html = F.limpiarPegado(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'));
    if (html) document.execCommand('insertHTML', false, html);
    cambio(t);
  });
  ed.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) e.preventDefault(); });
  ed.addEventListener('click', (e) => {
    const x = e.target.closest('[data-quitar]');
    if (!x) return;
    e.preventDefault();
    x.closest(BLOQUES)?.remove();
    cambio(t);
  });
  ed.addEventListener('dblclick', async (e) => {
    const c = e.target.closest('.cancion-ed');
    if (!c) return;
    const datos = await pedirCancion({ yt: c.dataset.yt, titulo: c.dataset.titulo });
    if (!datos) return;
    c.replaceWith(plantilla(F.htmlCancion(datos)));
    cambio(t);
  });
}

/* ── Herramientas y menús ───────────────────────────────────────────── */
const ESTADOS_CMD = ['bold', 'italic', 'underline', 'strikeThrough'];
function pintarHerramientas() {
  const t = activa();
  if (!t?.editor) return;
  const sel = getSelection();
  const dentro = sel.rangeCount && t.editor.contains(sel.anchorNode);
  ESTADOS_CMD.forEach((c) => {
    const b = $(`[data-cmd="${c}"]`, ui.herramientas);
    b.setAttribute('aria-pressed', String(Boolean(dentro && document.queryCommandState(c))));
  });
  const p = dentro ? bloqueDe(sel.anchorNode, t.editor) : null;
  const estilo = p?.tagName === 'P' ? F.ESTILOS.find((s) => p.classList.contains(s)) || '' : '';
  $('[data-estilo]').value = estilo;
  $('[data-alternar="cita"]').setAttribute('aria-pressed', String(estilo === 'cita'));
}

ui.herramientas.addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault();          // no quitarle el cursor al texto
});
ui.herramientas.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  const t = activa();
  if (!b || !t?.editor) return;
  if (b.dataset.cmd) comando(t, b.dataset.cmd);
  else if (b.dataset.insertar) ejecutar(b.dataset.insertar);
  else if (b.dataset.alternar) { restaurarSeleccion(t); aplicarEstilo(t, b.dataset.alternar, true); }
});
$('[data-estilo]').addEventListener('change', (e) => {
  const t = activa();
  if (!t?.editor) return;
  restaurarSeleccion(t);
  aplicarEstilo(t, e.target.value);
});

const MENUS = [
  ['Archivo', [
    ['Nuevo capítulo…', 'nuevo-capitulo'], ['Nuevo relato…', 'nuevo-escrito'], '-',
    ['Guardar', 'guardar', 'Ctrl+S'], ['Cerrar pestaña', 'cerrar'], '-',
    ['Guardar versión…', 'publicar'], ['Descartar todos los cambios sin guardar versión…', 'descartar'], '-',
    ['Cerrar sesión', 'salir'],
  ]],
  ['Comentarios', [['Revisar comentarios pendientes', 'moderacion']]],
  ['Editar', [['Deshacer', 'undo', 'Ctrl+Z'], ['Rehacer', 'redo', 'Ctrl+Y'], '-', ['Seleccionar todo el texto', 'seleccionar-todo', 'Ctrl+A']]],
  ['Ver', [
    ['Acercar', 'zoom-mas', 'Ctrl +'], ['Alejar', 'zoom-menos', 'Ctrl −'], ['Tamaño normal (100 %)', 'zoom-normal', 'Ctrl 0'], '-',
    ['Modo claro / oscuro', 'modo'], ['Mostrar u ocultar el explorador', 'explorador'], '-', ['Vista previa', 'vista-previa'],
  ]],
  ['Insertar', [
    ['Fin de página', 'fin-pagina', 'Ctrl+Enter'], ['Separador de escena ✦ ✦ ✦', 'separador'], '-',
    ['Ilustración…', 'imagen'], ['Referencia musical…', 'cancion'],
  ]],
  ['Formato', [
    ['Negrita', 'bold', 'Ctrl+B'], ['Cursiva', 'italic', 'Ctrl+I'], ['Subrayado', 'underline', 'Ctrl+U'], ['Tachado', 'strikeThrough'], '-',
    ['Párrafo normal', 'estilo:'], ['Párrafo centrado', 'estilo:c'], ['Cita (párrafo apartado)', 'estilo:cita'],
    ['Párrafo en voz verde', 'estilo:voz-verde'], ['Párrafo en voz roja', 'estilo:voz-rojo'], '-',
    ['Voz verde en lo seleccionado', 'voz:c-verde'], ['Voz roja en lo seleccionado', 'voz:c-rojo'], '-',
    ['Quitar formato', 'removeFormat'],
  ]],
  ['Ayuda', [['Atajos de teclado', 'atajos'], ['Cómo funcionan las páginas', 'ayuda-paginas']]],
];
ui.menus.innerHTML = MENUS.map(([titulo, items], i) => `
  <div class="menu" data-menu="${i}">
    <button type="button" class="menu__boton" aria-haspopup="true" aria-expanded="false">${titulo}</button>
    <div class="menu__lista" role="menu">${items.map((it) => (it === '-' ? '<div class="menu__sep"></div>'
    : `<button type="button" class="menu__item" role="menuitem" data-accion="${it[1]}">${esc(it[0])}${it[2] ? `<kbd>${it[2]}</kbd>` : ''}</button>`)).join('')}</div>
  </div>`).join('');

function cerrarMenus() {
  $$('.menu.abierto').forEach((m) => { m.classList.remove('abierto'); $('.menu__boton', m).setAttribute('aria-expanded', 'false'); });
}

function nombreHilo(hilo) {
  if (hilo === 'comentarios') return 'Comentarios generales';
  const slug = hilo.replace(/^capitulo-/, '');
  for (const parte of estado.libro.partes) {
    const capitulo = parte.capitulos.find((c) => c.slug === slug);
    if (capitulo) return `${parte.titulo} · ${capitulo.n}. ${capitulo.titulo}`;
  }
  return hilo;
}

async function mostrarModeracion() {
  const pendientes = await A.comentariosPendientes();
  ui.herramientas.hidden = true;
  ui.ruta.innerHTML = `${ico('libro')}<b>Comentarios pendientes</b>`;
  ui.lienzo.innerHTML = `
    <div class="panel"><section class="ajustes moderacion">
      <h1>Comentarios pendientes</h1>
      <p class="ajustes__intro">Aprueba los mensajes para mostrarlos en la web o recházalos para mantenerlos ocultos.</p>
      ${pendientes.length ? pendientes.map((c) => `
        <article class="tarjeta moderacion__item">
          <div class="moderacion__meta"><strong>${esc(c.name)}</strong><span>${esc(nombreHilo(c.thread))}</span><time>${esc(new Date(c.created_at).toLocaleString('es-MX'))}</time></div>
          <p class="moderacion__texto">${esc(c.body)}</p>
          <div class="moderacion__acciones">
            <button class="boton boton--principal" type="button" data-moderar="approved" data-id="${escAttr(c.id)}">Aprobar</button>
            <button class="boton" type="button" data-moderar="rejected" data-id="${escAttr(c.id)}">Rechazar</button>
          </div>
        </article>`).join('') : '<div class="tarjeta"><p>No hay comentarios pendientes.</p></div>'}
    </section></div>`;
}

ui.menus.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
ui.menus.addEventListener('click', (e) => {
  const boton = e.target.closest('.menu__boton');
  if (boton) {
    const m = boton.parentElement;
    const abrirlo = !m.classList.contains('abierto');
    cerrarMenus();
    if (abrirlo) { m.classList.add('abierto'); boton.setAttribute('aria-expanded', 'true'); }
  }
});
ui.menus.addEventListener('mouseover', (e) => {
  const m = e.target.closest('.menu');
  if (m && $('.menu.abierto') && !m.classList.contains('abierto')) {
    cerrarMenus();
    m.classList.add('abierto');
    $('.menu__boton', m).setAttribute('aria-expanded', 'true');
  }
});
document.addEventListener('click', (e) => {
  const accion = e.target.closest('[data-accion]');
  if (accion) {
    cerrarMenus();
    ejecutar(accion.dataset.accion).catch((err) => aviso(err.message || 'No se pudo completar la acción.'));
    return;
  }
  if (!e.target.closest('.menu')) cerrarMenus();
});

/* ── Todas las acciones del panel ───────────────────────────────────── */
async function ejecutar(accion) {
  const t = activa();
  const conEditor = (fn) => {
    if (!t?.editor) { aviso('Abre un capítulo o relato para usar esto.'); return; }
    fn(t);
  };
  if (['bold', 'italic', 'underline', 'strikeThrough', 'removeFormat', 'undo', 'redo'].includes(accion)) return conEditor((x) => comando(x, accion));
  if (accion.startsWith('estilo:')) return conEditor((x) => { restaurarSeleccion(x); aplicarEstilo(x, accion.slice(7)); });
  if (accion.startsWith('voz:')) return conEditor((x) => { restaurarSeleccion(x); aplicarVoz(x, accion.slice(4)); });
  switch (accion) {
    case 'fin-pagina': return conEditor(insertarFinPagina);
    case 'separador': return conEditor((x) => insertarBloque(x, F.htmlSeparador()));
    case 'imagen': return conEditor(insertarImagen);
    case 'cancion': return conEditor(async (x) => {
      const datos = await pedirCancion();
      if (datos) { restaurarSeleccion(x); insertarBloque(x, F.htmlCancion(datos)); }
    });
    case 'seleccionar-todo': return conEditor((x) => {
      x.editor.focus();
      const r = document.createRange(); r.selectNodeContents(x.editor);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    });
    case 'guardar': if (t?.sucio) await t.guardar(); aviso('Guardado en Supabase.'); return;
    case 'cerrar': if (t) cerrar(t.id); return;
    case 'nuevo-capitulo': return nuevoCapitulo(buscar(estado.activa ?? '')?.p?.slug);
    case 'nuevo-escrito': return nuevoEscrito();
    case 'publicar': return publicar();
    case 'descartar': return descartar();
    case 'salir': await A.cerrarSesion(); location.reload(); return;
    case 'moderacion': return mostrarModeracion();
    case 'modo': return cambiarModo();
    case 'zoom-mas': return cambiarZoom(+1);
    case 'zoom-menos': return cambiarZoom(-1);
    case 'zoom-normal': return ponerZoom(1);
    case 'explorador': document.body.parentElement.classList.toggle('sin-explorador'); return;
    case 'vista-previa': return vistaPrevia();
    case 'atajos': return mostrarAtajos();
    case 'ayuda-paginas': return ayudaPaginas();
    default:
  }
}

document.addEventListener('keydown', (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); ejecutar('guardar'); }
  // Ctrl + / Ctrl − / Ctrl 0 agrandan o achican solo el texto, no todo el panel
  if (ctrl && !e.altKey && ['+', '=', 'Add'].includes(e.key)) { e.preventDefault(); cambiarZoom(+1); }
  if (ctrl && !e.altKey && ['-', '_', 'Subtract'].includes(e.key)) { e.preventDefault(); cambiarZoom(-1); }
  if (ctrl && !e.altKey && e.key === '0') { e.preventDefault(); ponerZoom(1); }
  if (e.key === 'Escape') cerrarMenus();
});

/* ══ Zoom del texto (se recuerda en este navegador) ════════════════ */
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = ZOOMS.includes(leerLocal('admin-zoom', 1)) ? leerLocal('admin-zoom', 1) : 1;

function ponerZoom(valor, ancla) {
  const lz = ui.lienzo;
  const alto = lz.clientHeight;
  const y = ancla ?? alto / 2;   // el punto que se queda quieto: el ratón o el centro
  const proporcion = lz.scrollHeight ? (lz.scrollTop + y) / lz.scrollHeight : 0;
  zoom = valor;
  document.documentElement.style.setProperty('--zoom', zoom);
  ui.zoomTxt.textContent = `${Math.round(zoom * 100)} %`;
  guardarLocal('admin-zoom', zoom);
  lz.scrollTop = proporcion * lz.scrollHeight - y;
}
function cambiarZoom(paso, ancla) {
  const i = ZOOMS.indexOf(zoom) + paso;
  if (i >= 0 && i < ZOOMS.length) ponerZoom(ZOOMS[i], ancla);
}
// Ctrl + rueda del ratón sobre el texto
ui.lienzo.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  cambiarZoom(e.deltaY < 0 ? +1 : -1, e.clientY - ui.lienzo.getBoundingClientRect().top);
}, { passive: false });
ponerZoom(zoom);

/* ══ Seguimiento del cursor: página actual, palabras y formato ═════ */
let pendienteUI = false;
document.addEventListener('selectionchange', () => {
  const t = activa();
  const sel = getSelection();
  if (t?.editor && sel.rangeCount && t.editor.contains(sel.anchorNode)) t.rango = sel.getRangeAt(0).cloneRange();
  if (pendienteUI) return;
  pendienteUI = true;
  requestAnimationFrame(() => { pendienteUI = false; pintarRuta(); pintarHerramientas(); pintarPaginaActual(); });
});

function paginaActual(t) {
  if (!t?.editor) return null;
  const nodo = t.rango?.startContainer;
  const bloque = nodo && t.editor.contains(nodo) ? bloqueDe(nodo, t.editor) : null;
  let pag = t.inicio();
  for (const b of t.editor.children) {
    if (b === bloque) break;
    if (b.matches('.fin-pag')) pag += 1;
  }
  return bloque ? pag : null;
}
function pintarPaginaActual() {
  const t = activa();
  const pag = paginaActual(t);
  const x = t && buscar(t.id);
  if (!x || x.tipo === 'parte') { ui.estadoPagina.textContent = ''; return; }
  const total = x.tipo === 'cap' ? `${x.c.paginas[0]}–${x.c.paginas[1]}` : `1–${$$('.fin-pag', t.editor).length + 1}`;
  ui.estadoPagina.textContent = pag ? `Pág. ${pag} de ${total}` : `Págs. ${total}`;
}

function pintarRuta() {
  const t = activa();
  const x = t && buscar(t.id);
  if (!x) { ui.ruta.innerHTML = ''; return; }
  const flecha = ico('flecha');
  if (x.tipo === 'parte') {
    ui.ruta.innerHTML = `${ico('libro')}<span>${esc(x.p.titulo)}</span>${flecha}<b>Ajustes de la parte</b>`;
    return;
  }
  const pag = paginaActual(t);
  let tramo = '';
  if (pag && x.tipo === 'cap') {
    const tr = x.c.tramos.find(([a, b]) => pag >= a && pag <= b);
    if (tr) tramo = ` · tramo ${tr[0]}–${tr[1]}`;
  }
  const donde = x.tipo === 'cap' ? `<span>${esc(x.p.titulo)}</span>${flecha}<b>Capítulo ${x.c.n}: ${esc(t.campos.titulo.value || 'Sin título')}</b>`
    : `<span>Otros escritos</span>${flecha}<b>${esc(t.campos.titulo.value || 'Sin título')}</b>`;
  ui.ruta.innerHTML = `${ico('libro')}${donde}${pag ? `${flecha}<span class="ruta__pag">Página ${pag}</span><span>${tramo}</span>` : ''}`;
}

function pintarEstado() {
  const t = activa();
  const tipo = t && estado.cambios[t.id]?.tipo;
  if (!t) {
    ui.estadoDoc.textContent = '';
    ui.estadoGuardado.textContent = '';
    ui.estadoPalabras.textContent = '';
    ui.estadoPagina.textContent = '';
    return;
  }
  const x = buscar(t.id);
  const oculto = (x?.c || x?.e)?.oculto ? ' · oculto en la versión' : '';
  ui.estadoDoc.textContent = (tipo === 'N' ? '● Nuevo, sin guardar versión' : tipo === 'M' ? '● Cambios sin guardar versión' : '✓ Igual que la versión guardada') + oculto;
  if (!t.sucio) {
    ui.estadoGuardado.textContent = t.guardadoEn ? `Guardado ${t.guardadoEn.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}` : '';
  }
  ui.estadoPalabras.textContent = t.editor ? `${numero(t.palabras ?? 0)} palabras` : '';
  pintarPaginaActual();
}
function pintarCuenta() {
  const n = Object.keys(estado.cambios).length;
  ui.cuenta.hidden = !n;
  ui.cuenta.textContent = n;
}

/* ══ Ajustes de una parte ══════════════════════════════════════════ */
const TEMAS = [['rojo', 'Rojo · playa', '#ff3b4a'], ['magenta', 'Magenta · ácido', '#ff3ec8'], ['azul', 'Azul · melancolía', '#4aa3ff']];

function crearAjustes(id) {
  const { p } = buscar(id);
  const panel = plantilla(`
    <div class="panel"><div class="ajustes">
      <h1 data-h1></h1>
      <p class="ajustes__intro">Color, GIF de la portada y canciones de apertura y cierre. Los cambios se guardan solos.</p>
      <section class="tarjeta"><h2>General</h2>
        <label class="campo"><span>Título de la parte</span><input class="entrada" data-c="titulo"></label>
        <div class="campo"><span>Color de la parte</span>
          <div class="colores">${TEMAS.map(([v, txt, c]) => `<label class="color-op" style="--muestra:${c}"><input type="radio" name="tema-${p.slug}" value="${v}" data-c="tema"><span>${txt}</span></label>`).join('')}</div>
        </div>
        <label class="interruptor"><input type="checkbox" data-c="construccion"> Mostrar como «En construcción» en el sitio</label>
      </section>
      <section class="tarjeta"><h2>GIF de la portada</h2>
        <div class="gif">
          <div class="gif__vista" data-gif-vista></div>
          <div>
            <label class="campo"><span>Crédito del GIF</span><input class="entrada" data-c="credito" placeholder="@usuario"><small>Se muestra junto al GIF. Déjalo vacío si no se sabe el autor.</small></label>
            <label class="boton">${ico('subir')}Cambiar GIF<input type="file" accept="image/gif,image/png,image/jpeg,image/webp,video/mp4,video/webm" data-gif-archivo hidden></label>
          </div>
        </div>
      </section>
      ${['apertura', 'cierre'].map((m) => `
      <section class="tarjeta"><h2>Canción de ${m}</h2>
        <div class="cancion-campo">
          <div>
            <label class="campo"><span>Enlace de YouTube</span><input class="entrada" data-c="${m}-yt" placeholder="https://www.youtube.com/watch?v=…"><small data-aviso-yt="${m}"></small></label>
            <label class="campo"><span>Canción y artista</span><input class="entrada" data-c="${m}-titulo" placeholder="Battle Cry — Imagine Dragons"></label>
          </div>
          <div class="mini-yt" data-mini="${m}"></div>
        </div>
      </section>`).join('')}
    </div></div>`);
  const c = (k) => $(`[data-c="${k}"]`, panel);
  c('titulo').value = p.titulo;
  $(`input[value="${p.tema}"]`, panel).checked = true;
  c('construccion').checked = p.construccion ?? !p.capitulos.length;
  c('credito').value = p.credito || '';
  for (const m of ['apertura', 'cierre']) {
    c(`${m}-yt`).value = p[m]?.yt ? `https://www.youtube.com/watch?v=${p[m].yt}` : '';
    c(`${m}-titulo`).value = p[m]?.titulo || '';
  }
  const t = { id, tipo: 'parte', panel, sucio: false, timer: null, scroll: 0, guardar: async () => {
    clearTimeout(t.timer);
    if (!t.sucio) return;
    t.sucio = false;
    await A.guardarLibro(estado.libro);
    t.guardadoEn = new Date();
    await revisar(id);
    pintarPestanas();
  } };

  const pintar = async () => {
    $('[data-h1]', panel).textContent = p.titulo;
    const vista = $('[data-gif-vista]', panel);
    if (p.gif) {
      const url = await A.urlImagen(p.gif);
      vista.innerHTML = p.gifTipo?.startsWith('video') ? `<video src="${url}" autoplay muted loop playsinline></video>` : `<img src="${url}" alt="">`;
    } else if (p.video) {
      vista.innerHTML = `<video autoplay muted loop playsinline poster="../img/video/${p.video}.jpg"><source src="../img/video/${p.video}.webm" type="video/webm"><source src="../img/video/${p.video}.mp4" type="video/mp4"></video>`;
    }
    for (const m of ['apertura', 'cierre']) {
      const yt = p[m]?.yt;
      $(`[data-mini="${m}"]`, panel).style.backgroundImage = yt ? `url(https://i.ytimg.com/vi/${yt}/hqdefault.jpg)` : '';
    }
  };
  pintar();

  panel.addEventListener('input', (e) => {
    const k = e.target.dataset.c;
    if (!k) return;
    if (k === 'titulo') { p.titulo = e.target.value.trim() || p.titulo; $('[data-h1]', panel).textContent = p.titulo; }
    if (k === 'tema') { p.tema = e.target.value; document.body.className = `tema-${p.tema}`; }
    if (k === 'construccion') p.construccion = e.target.checked;
    if (k === 'credito') { if (e.target.value.trim()) p.credito = e.target.value.trim(); else delete p.credito; }
    const m = k.match(/^(apertura|cierre)-(yt|titulo)$/);
    if (m) {
      const [, cual] = m;
      const enlace = c(`${cual}-yt`).value, titulo = c(`${cual}-titulo`).value.trim();
      const yt = F.idYoutube(enlace);
      $(`[data-aviso-yt="${cual}"]`, panel).textContent = enlace && !yt ? 'No reconozco ese enlace de YouTube.' : '';
      if (yt || titulo) p[cual] = { yt, titulo }; else delete p[cual];
      pintar();
    }
    pintarPestanas();
    pintarArbol();
    marcarSucia(t);
  });
  $('[data-gif-archivo]', panel).addEventListener('change', async (e) => {
    const archivo = e.target.files[0];
    if (!archivo) return;
    if (archivo.size > 25 * 1024 * 1024) { aviso('Ese archivo pesa más de 25 MiB. Prueba con uno más ligero.'); return; }
    try { p.gif = await A.subirImagen(archivo); }
    catch (error) { aviso(error.message || 'No se pudo cargar el archivo.'); return; }
    p.gifTipo = archivo.type;
    await pintar();
    marcarSucia(t);
    aviso('Archivo cargado. Al guardar una versión quedará listo para el siguiente despliegue.');
  });
  return t;
}

/* ══ Crear, mover y borrar ═════════════════════════════════════════ */
function slugLibre(base, usados) {
  let s = base, i = 2;
  while (usados.includes(s)) s = `${base}-${i++}`;
  return s;
}

async function nuevoCapitulo(parteSlug) {
  const { libro } = estado;
  const datos = await dialogo({
    titulo: 'Nuevo capítulo',
    texto: 'Empieza oculto en la versión: cuando esté listo, márcalo como visible y guarda una versión.',
    cuerpo: `
      <label class="campo"><span>Parte</span><select class="entrada" name="parte">${libro.partes.map((p) => `<option value="${p.slug}"${p.slug === (parteSlug || libro.partes[0].slug) ? ' selected' : ''}>${esc(p.titulo)}</option>`).join('')}</select></label>
      <label class="campo"><span>Título del capítulo</span><input class="entrada" name="titulo" required autofocus placeholder="El nombre del capítulo"></label>`,
    ok: 'Crear capítulo',
  });
  if (!datos) return;
  const p = libro.partes.find((x) => x.slug === datos.get('parte'));
  const titulo = datos.get('titulo').trim();
  const numeroNuevo = capitulosEnOrden().filter(({ p: q }) => libro.partes.indexOf(q) <= libro.partes.indexOf(p)).length + 1;
  const c = {
    n: numeroNuevo,
    slug: slugLibre(`${numeroNuevo}-${F.slug(titulo)}`, p.capitulos.map((x) => x.slug)),
    titulo, epigrafe: { texto: '', autor: '' }, oculto: true,
  };
  p.capitulos.push(c);
  await recalcular();
  await A.guardarTexto(`${p.slug}/${c.slug}`, '');
  await A.guardarLibro(libro);
  estado.expandidas.add(p.slug);
  await marcar(idCap(p, c), 'N');
  await abrir(idCap(p, c), { enfocar: true });
}

async function nuevoEscrito() {
  const { libro } = estado;
  const datos = await dialogo({
    titulo: 'Nuevo relato',
    texto: 'Se agrega a «Otros escritos». Empieza oculto en la versión.',
    cuerpo: '<label class="campo"><span>Título del relato</span><input class="entrada" name="titulo" required autofocus></label>',
    ok: 'Crear relato',
  });
  if (!datos) return;
  const titulo = datos.get('titulo').trim();
  const e = {
    slug: slugLibre(F.slug(titulo), libro.otros_escritos.map((x) => x.slug)),
    titulo, epigrafe: { texto: '', autor: '' }, dedicatoria: '', oculto: true,
  };
  libro.otros_escritos.push(e);
  await A.guardarTexto(`otros-escritos/${e.slug}`, '');
  await A.guardarLibro(libro);
  estado.expandidas.add('otros-escritos');
  await marcar(idEsc(e), 'N');
  await abrir(idEsc(e), { enfocar: true });
}

async function mover(id, paso) {
  const x = buscar(id);
  const lista = x.tipo === 'cap' ? x.p.capitulos : estado.libro.otros_escritos;
  const obj = x.c || x.e;
  const i = lista.indexOf(obj), j = i + paso;
  if (j < 0 || j >= lista.length) return;
  for (const t of estado.pestanas) if (t.sucio) await t.guardar();
  [lista[i], lista[j]] = [lista[j], lista[i]];
  if (x.tipo === 'cap') {
    await recalcular();
    await A.guardarLibro(estado.libro);
    await revisar(idParte(x.p));
  } else {
    await A.guardarLibro(estado.libro);
    await revisar(id);
  }
  estado.pestanas.forEach((t) => t.editor && pintarMeta(t));
  pintarPestanas(); pintarRuta(); pintarArbol();
}

async function borrar(id) {
  const x = buscar(id);
  const obj = x.c || x.e;
  const ok = await dialogo({
    titulo: `¿Borrar «${obj.titulo}»?`,
    texto: 'Se quitará de la próxima versión guardada. Si te arrepientes antes, usa Archivo › Descartar todos los cambios sin guardar versión.',
    ok: 'Borrar', peligro: true,
  });
  if (!ok) return;
  await marcar(id, 'D');
  if (pestana(id)) { pestana(id).sucio = false; await cerrar(id); }
  const lista = x.tipo === 'cap' ? x.p.capitulos : estado.libro.otros_escritos;
  lista.splice(lista.indexOf(obj), 1);
  if (x.tipo === 'cap') await recalcular();
  await A.guardarLibro(estado.libro);
  estado.pestanas.forEach((t) => t.editor && pintarMeta(t));
  pintarArbol(); pintarPestanas();
  aviso(`«${obj.titulo}» se quitará al guardar la próxima versión.`);
}

/* ══ Ilustraciones y canciones ═════════════════════════════════════ */
async function insertarImagen(t) {
  const datos = await dialogo({
    titulo: 'Ilustración',
    texto: 'Se coloca después del párrafo donde está el cursor.',
    cuerpo: `
      <label class="campo"><span>Imagen</span><input class="entrada" type="file" name="archivo" accept="image/png,image/jpeg,image/gif,image/webp" required></label>
      <label class="campo"><span>Descripción</span><input class="entrada" name="alt" placeholder="Qué se ve en la imagen"><small>La leen las personas que usan lector de pantalla.</small></label>`,
    ok: 'Insertar',
  });
  if (!datos) return;
  const archivo = datos.get('archivo');
  if (!archivo?.size) return;
  let src;
  try { src = await A.subirImagen(archivo); }
  catch (error) { aviso(error.message || 'No se pudo cargar la imagen.'); return; }
  let ancho = '', alto = '';
  try { const bmp = await createImageBitmap(archivo); ancho = bmp.width; alto = bmp.height; bmp.close(); } catch { /* sin medidas */ }
  restaurarSeleccion(t);
  const fig = insertarBloque(t, F.htmlFigura({ src, alt: datos.get('alt').trim(), ancho, alto }));
  await hidratarImagenes(fig.parentNode);
}

async function pedirCancion(previo = {}) {
  const datos = await dialogo({
    titulo: 'Referencia musical',
    texto: 'Aparece en el capítulo como una tarjeta con el botón para escucharla.',
    cuerpo: `
      <label class="campo"><span>Enlace de YouTube</span><input class="entrada" name="yt" required value="${previo.yt ? `https://www.youtube.com/watch?v=${escAttr(previo.yt)}` : ''}" placeholder="https://www.youtube.com/watch?v=…"></label>
      <label class="campo"><span>Canción y artista</span><input class="entrada" name="titulo" required value="${escAttr(previo.titulo || '')}" placeholder="Hotel California — Eagles"></label>`,
    ok: previo.yt ? 'Guardar' : 'Insertar',
  });
  if (!datos) return null;
  const yt = F.idYoutube(datos.get('yt'));
  if (!yt) { aviso('No reconozco ese enlace de YouTube.'); return null; }
  return { yt, titulo: datos.get('titulo').trim() };
}

/* ══ Publicar y descartar cambios ══════════════════════════════════ */
async function guardarTodo() {
  for (const t of estado.pestanas) if (t.sucio) await t.guardar();
}

async function publicar() {
  await guardarTodo();
  const lista = Object.entries(estado.cambios);
  const tipos = { N: 'Nuevo', M: 'Cambió', D: 'Borrado' };
  const reintento = !lista.length;
  const ok = await dialogo({
    titulo: reintento ? 'Volver a desplegar la versión publicada' : 'Publicar versión en la web',
    texto: reintento
      ? 'No hay cambios nuevos. Se volverá a generar el sitio con la versión que ya está guardada en Supabase.'
      : 'Los cambios se guardan en Supabase y luego GitHub Pages regenera el sitio público. Los borradores no se incluyen.',
    cuerpo: lista.length
      ? `<ul class="lista-cambios">${lista.map(([, v]) => `<li><span class="arbol__marca arbol__marca--${v.tipo}">${v.tipo}</span><span>${tipos[v.tipo]}: ${esc(v.etiqueta)}</span></li>`).join('')}</ul>`
      : '',
    ok: reintento ? 'Desplegar ahora' : `Publicar ${lista.length} ${lista.length === 1 ? 'cambio' : 'cambios'}`,
  });
  if (!ok) return;
  if (lista.length) {
    await A.publicar();
    estado.cambios = {};
    pintarArbol(); pintarCuenta(); pintarEstado();
  }
  try {
    await A.solicitarDespliegue();
    aviso('Versión publicada. GitHub Pages está generando la web; puede tardar un minuto.');
  } catch (error) {
    aviso(`La versión quedó guardada en Supabase, pero no se pudo iniciar el despliegue: ${error.message}`);
  }
}

async function descartar() {
  const ok = await dialogo({
    titulo: '¿Descartar los cambios sin guardar versión?',
    texto: 'Todo vuelve a la versión guardada en Supabase. Esto no se puede deshacer.',
    ok: 'Descartar', peligro: true,
  });
  if (!ok) return;
  estado.pestanas.forEach((t) => { t.sucio = false; clearTimeout(t.timer); });
  await A.descartarTodo();
  location.reload();
}

/* ══ Vista previa con los estilos reales del sitio ═════════════════ */
let lecturaPrevia = '';
async function vistaPrevia() {
  const t = activa();
  if (!t?.editor) { aviso('La vista previa es para capítulos y relatos.'); return; }
  if (t.sucio) await t.guardar();
  const x = buscar(t.id);
  let n = t.inicio();
  const hojas = F.hojasDe(t.editor).map((bloques) => `<div class="hoja" id="pag-${n}">${bloques.join('\n')}<p class="hoja__num"><span class="visually-hidden">Página </span>${n++}</p></div>`).join('\n');
  let cuerpo = hojas;
  for (const [, id] of cuerpo.matchAll(/src="subida:(\w+)"/g)) cuerpo = cuerpo.replace(`src="subida:${id}"`, `src="${await A.urlImagen(`subida:${id}`)}"`);
  const ep = x.c?.epigrafe || x.e?.epigrafe || {};
  const raiz = new URL('../', location.href).href;
  const frase = ep.texto ? `<figure class="cap-top__frase"><blockquote><p>${esc(ep.texto)}</p></blockquote><figcaption>— ${esc(ep.autor || '')}</figcaption></figure>` : '';
  const cabeza = x.tipo === 'cap'
    ? `<header class="cap-top" id="inicio"><div class="cap-top__bg" aria-hidden="true"><img src="img/nebulosa.jpg" alt=""></div>
        <div class="wrap cap-top__inner"><p class="eyebrow cap-top__eyebrow"><a>${esc(x.p.titulo)}</a> · Capítulo ${x.c.n}</p>
        <h1 class="cap-top__title">${x.c.n}. ${esc(x.c.titulo)}</h1>${frase}
        <p class="cap-top__meta">Páginas ${x.c.paginas[0]}–${x.c.paginas[1]}</p></div></header>`
    : `<header class="cap-hero cap-hero--relato" id="inicio"><div class="cap-hero__bg" aria-hidden="true"><img src="img/autor-glitch.gif" alt=""></div>
        <div class="wrap cap-hero__content"><p class="eyebrow">Otros escritos · Relato</p><h1 class="cap-hero__title">${esc(x.e.titulo)}</h1>
        ${ep.texto ? `<figure class="epigrafe"><blockquote><p>${esc(ep.texto)}</p></blockquote><figcaption>— ${esc(ep.autor || '')}</figcaption></figure>` : ''}</div></header>`;
  const articulo = x.tipo === 'cap'
    ? `<article class="lectura" data-lectura data-libro><section class="tramo">${cuerpo}</section></article>`
    : `<article class="lectura lectura--relato" data-lectura>${x.e.dedicatoria ? `<p class="dedicatoria">${esc(x.e.dedicatoria)}</p>` : ''}${cuerpo}<p class="lectura__fin" aria-hidden="true">✦</p></article>`;
  const clase = x.tipo === 'cap' ? `is-reading con-modo tema-${x.p.tema}` : 'is-reading con-modo theme-relato';
  const frame = $('[data-previa-frame]');
  frame.srcdoc = `<!DOCTYPE html><html lang="es"${lecturaPrevia ? ` data-lectura="${lecturaPrevia}"` : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${raiz}">
    <link rel="stylesheet" href="css/styles.css"><link rel="stylesheet" href="css/lectura.css"></head>
    <body class="${clase}"><main id="main">${cabeza}${articulo}</main></body></html>`;
  $('[data-previa-titulo]').textContent = `Vista previa · ${nombre(t.id)}`;
  if (!ui.previa.open) ui.previa.showModal();
}
ui.previa.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.matches('[data-cerrar-previa]')) ui.previa.close();
  if (b.dataset.previaAncho !== undefined) {
    $$('[data-previa-ancho]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('.previa__marco').classList.toggle('celular', Boolean(b.dataset.previaAncho));
  }
  if (b.dataset.previaLectura !== undefined) {
    $$('[data-previa-lectura]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    lecturaPrevia = b.dataset.previaLectura;
    vistaPrevia();
  }
});

/* ══ Ayuda ═════════════════════════════════════════════════════════ */
function mostrarAtajos() {
  const filas = [
    ['Guardar ahora (también se guarda solo)', 'Ctrl+S'], ['Fin de página', 'Ctrl+Enter'],
    ['Negrita', 'Ctrl+B'], ['Cursiva', 'Ctrl+I'], ['Subrayado', 'Ctrl+U'],
    ['Deshacer / Rehacer', 'Ctrl+Z / Ctrl+Y'], ['Cerrar una pestaña', 'Clic con la rueda'],
    ['Acercar / alejar el texto', 'Ctrl + / Ctrl −'], ['Zoom con el ratón', 'Ctrl + rueda'], ['Volver al 100 %', 'Ctrl 0'],
  ];
  dialogo({
    titulo: 'Atajos de teclado', cancelar: null, ok: 'Cerrar',
    cuerpo: `<table class="atajos-tabla">${filas.map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('')}</table>`,
  });
}
function ayudaPaginas() {
  dialogo({
    titulo: 'Cómo funcionan las páginas', cancelar: null, ok: 'Entendido',
    cuerpo: `<p>Cada capítulo se divide en las páginas del libro. Pon el cursor donde termina una página y usa <b>Fin de página</b> (o <kbd>Ctrl+Enter</kbd>).</p>
      <p>Los números se ponen solos y siguen de un capítulo al otro: si agregas una página al capítulo 2, el capítulo 3 empieza una página después.</p>
      <p>En el sitio, los lectores leen de 5 en 5 páginas («Te encuentras en las páginas 6–10»). Esos tramos también se arman solos.</p>
      <p>Si el fin de página cae a media frase, el párrafo sigue en la página nueva sin cortarse.</p>`,
  });
}

/* ══ Diálogos y avisos ═════════════════════════════════════════════ */
function dialogo({ titulo, texto = '', cuerpo = '', ok = 'Aceptar', cancelar = 'Cancelar', peligro = false }) {
  const d = ui.dialogo;
  if (d.open) { d.returnValue = ''; d.close(); }      // un diálogo a la vez
  d.innerHTML = `<form method="dialog">
    <h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}${cuerpo}
    <div class="dialogo__botones">
      ${cancelar ? `<button class="boton" value="no" formnovalidate>${esc(cancelar)}</button>` : ''}
      <button class="boton ${peligro ? 'boton--peligro' : 'boton--principal'}" value="si">${esc(ok)}</button>
    </div></form>`;
  d.returnValue = '';
  d.showModal();
  ($('[autofocus]', d) || $('.boton--principal, .boton--peligro', d)).focus();
  return new Promise((listo) => {
    d.addEventListener('close', () => listo(d.returnValue === 'si' ? new FormData($('form', d)) : null), { once: true });
  });
}
function aviso(texto) {
  const a = document.createElement('div');
  a.className = 'aviso';
  a.textContent = texto;
  ui.avisos.append(a);
  setTimeout(() => a.remove(), 4200);
}

/* ══ Modo claro / oscuro ═══════════════════════════════════════════ */
function pintarModo() {
  const claro = document.documentElement.dataset.modo === 'claro';
  ui.modoTxt.textContent = claro ? 'Claro' : 'Oscuro';
}
function cambiarModo() {
  const raiz = document.documentElement;
  raiz.dataset.modo = raiz.dataset.modo === 'claro' ? 'oscuro' : 'claro';
  try { localStorage.setItem('admin-modo', raiz.dataset.modo); } catch { /* sin almacenamiento */ }
  pintarModo();
}

/* ══ Bienvenida ════════════════════════════════════════════════════ */
function pintarBienvenida() {
  document.body.className = 'tema-rojo';
  ui.herramientas.hidden = true;
  pintarPestanas(); pintarRuta(); pintarEstado(); pintarArbol();
  if ($('.bienvenida-panel', ui.lienzo)) return;
  const ultimo = capitulosEnOrden().at(-1);
  ui.lienzo.append(plantilla(`
    <div class="panel bienvenida-panel"><div class="bienvenida">
      <p class="bienvenida__logo">LOS UNIVERSOS OLVIDADOS</p>
      <h1>Hola, Fredy</h1>
      <p>Abre un capítulo en el explorador de la izquierda. Puedes tener varios abiertos a la vez, cada uno en su pestaña.</p>
      <div class="atajos">
        ${ultimo ? `<button type="button" class="atajo" data-abrir-inicio="${escAttr(idCap(ultimo.p, ultimo.c))}"><strong>Seguir con el capítulo ${ultimo.c.n}</strong><span>${esc(ultimo.c.titulo)}</span></button>` : ''}
        <button type="button" class="atajo" data-accion="nuevo-capitulo"><strong>Nuevo capítulo</strong><span>Empieza oculto hasta que lo publiques</span></button>
        <button type="button" class="atajo" data-accion="ayuda-paginas"><strong>Cómo funcionan las páginas</strong><span>Fin de página y tramos de lectura</span></button>
      </div>
    </div></div>`));
}
ui.lienzo.addEventListener('click', async (e) => {
  const mod = e.target.closest('[data-moderar]');
  if (mod) {
    mod.disabled = true;
    try {
      await A.moderarComentario(mod.dataset.id, mod.dataset.moderar);
      await mostrarModeracion();
      aviso(mod.dataset.moderar === 'approved' ? 'Comentario aprobado.' : 'Comentario rechazado.');
    } catch (err) {
      mod.disabled = false;
      aviso(err.message || 'No se pudo moderar el comentario.');
    }
    return;
  }
  const b = e.target.closest('[data-abrir-inicio]');
  if (b) abrir(b.dataset.abrirInicio, { enfocar: true }).catch((err) => aviso(err.message));
});

/* ══ Arranque ══════════════════════════════════════════════════════ */
window.addEventListener('beforeunload', (e) => {
  if (estado.pestanas.some((t) => t.sucio)) {
    guardarTodo();
    e.preventDefault();
  }
});

async function iniciar() {
  let session;
  try {
    session = await A.sesionAdmin();
  } catch (err) {
    mostrarAcceso(err.message || 'No se pudo verificar la cuenta.');
    return;
  }
  if (!session) {
    mostrarAcceso();
    return;
  }
  ui.acceso.hidden = true;
  try {
    estado.libro = await A.cargarLibro();
  } catch (err) {
    ui.lienzo.innerHTML = `<div class="panel"><div class="bienvenida"><h1>No se pudo abrir la novela</h1><p>${esc(err.message)}</p></div></div>`;
    return;
  }
  estado.libro.otros_escritos ??= [];
  estado.cambios = { ...(await A.cambios()) };
  pintarModo();
  pintarArbol();
  pintarCuenta();
  const sesion = leerLocal('admin-sesion', null);
  for (const id of sesion?.pestanas || []) if (buscar(id)) await abrir(id);
  if (sesion?.activa && pestana(sesion.activa)) activar(sesion.activa);
  if (!estado.pestanas.length) pintarBienvenida();
}
iniciar();
