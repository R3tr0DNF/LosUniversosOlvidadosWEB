// Traducción entre el texto guardado (el mismo HTML que usa construir.py, con las marcas
// <span class="folio" id="pag-N">) y lo que se ve en el editor (bloques "Fin de página").
// En el editor no hay números de página: se cuentan solos a partir de la primera página.

export const ESTILOS = ['c', 'cita', 'voz-verde', 'voz-rojo'];
const VOCES = ['c-verde', 'c-rojo'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
export { esc, escAttr };

export const folio = (n) => `<span class="folio" id="pag-${n}" aria-label="Página ${n}">${n}</span>`;

/* ── Bloques especiales del editor (no se escriben por dentro) ─────── */
function botonQuitar(titulo) {
  return `<button type="button" class="bloque__x" data-quitar title="${titulo}" aria-label="${titulo}" tabindex="-1">×</button>`;
}
export function htmlFinPagina() {
  return `<div class="fin-pag" contenteditable="false">${botonQuitar('Quitar fin de página')}</div>`;
}
export function htmlSeparador() {
  return `<div class="sep-ed" contenteditable="false"><span>✦ ✦ ✦</span>${botonQuitar('Quitar separador')}</div>`;
}
export function htmlFigura({ src, alt = '', ancho = '', alto = '' }) {
  return `<figure class="ilustracion" contenteditable="false" data-src="${escAttr(src)}" data-alt="${escAttr(alt)}" data-ancho="${ancho}" data-alto="${alto}">`
    + `<img alt="${escAttr(alt)}">${botonQuitar('Quitar ilustración')}`
    + `<figcaption>${alt ? esc(alt) : 'Ilustración sin descripción'}</figcaption></figure>`;
}
export function htmlCancion({ yt, titulo }) {
  return `<aside class="cancion-ed" contenteditable="false" data-yt="${escAttr(yt)}" data-titulo="${escAttr(titulo)}" title="Doble clic para cambiar la canción">`
    + `<span class="cancion-ed__label">Referencia musical</span><span class="cancion-ed__titulo">${esc(titulo)}</span>`
    + `<span class="cancion-ed__yt">youtube.com/watch?v=${esc(yt)}</span>${botonQuitar('Quitar canción')}</aside>`;
}

/* ── Del texto guardado al editor ─────────────────────────────────── */
export function aEditor(html) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html || ''}</body>`, 'text/html');
  const body = doc.body;

  // Las marcas de página se vuelven bloques "Fin de página"; si la página empezaba a media
  // frase, el párrafo se parte en dos y el segundo se marca como continuación (class="cont").
  [...body.querySelectorAll('.folio')].forEach((f, i) => {
    if (i === 0) { f.remove(); return; }
    let bloque = f;
    while (bloque.parentNode !== body) bloque = bloque.parentNode;
    const fin = doc.createElement('div');
    fin.className = 'fin-pag';
    if (bloque === f) { f.replaceWith(fin); return; }
    const r = doc.createRange();
    r.setStart(bloque, 0);
    r.setEndBefore(f);
    if (!r.toString().trim()) { f.remove(); bloque.before(fin); return; }
    const antes = r.extractContents();
    const nuevo = doc.createElement(bloque.tagName);
    for (const a of bloque.attributes) nuevo.setAttribute(a.name, a.value);
    nuevo.append(antes);
    bloque.before(nuevo, fin);
    f.remove();
    if (bloque.tagName === 'P') bloque.classList.add('cont');
  });

  const partes = [];
  for (const n of [...body.childNodes]) {
    if (n.nodeType === 3) {
      if (n.data.trim()) partes.push(`<p>${esc(n.data.trim())}</p>`);
      continue;
    }
    if (n.nodeType !== 1) continue;
    const t = n.tagName;
    if (t === 'P') {
      const clases = [...n.classList].filter((c) => ESTILOS.includes(c) || c === 'cont');
      const dentro = inline(n);
      partes.push(`<p${clases.length ? ` class="${clases.join(' ')}"` : ''}>${dentro || '<br>'}</p>`);
    } else if (n.matches('.fin-pag')) partes.push(htmlFinPagina());
    else if (t === 'HR') partes.push(htmlSeparador());
    else if (t === 'FIGURE') {
      const img = n.querySelector('img');
      if (img) partes.push(htmlFigura({ src: img.getAttribute('src'), alt: img.getAttribute('alt') || '', ancho: img.getAttribute('width') || '', alto: img.getAttribute('height') || '' }));
    } else if (t === 'ASIDE' && n.classList.contains('cancion')) {
      partes.push(htmlCancion({ yt: n.dataset.yt || '', titulo: n.querySelector('.cancion__title')?.textContent.trim() || '' }));
    } else if (/^(H[1-6]|DIV|BLOCKQUOTE|LI)$/.test(t)) {
      const dentro = inline(n);
      if (dentro.trim()) partes.push(`<p${t === 'BLOCKQUOTE' ? ' class="cita"' : ''}>${dentro}</p>`);
    } else {
      const dentro = inline(n);
      if (dentro.trim()) partes.push(`<p>${dentro}</p>`);
    }
  }
  return partes.join('') || '<p><br></p>';
}

/* ── Contenido de un párrafo, solo con el formato permitido ────────── */
export function inline(nodo) {
  let s = '';
  for (const n of nodo.childNodes) {
    if (n.nodeType === 3) { s += esc(n.data.replace(/ /g, ' ')); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.tagName;
    if (t === 'BR') { s += '<br>'; continue; }
    if (n.classList.contains('folio') || n.classList.contains('bloque__x')) continue;
    const dentro = inline(n);
    if (!dentro) continue;
    const estilo = n.getAttribute('style') || '';
    if (t === 'B' && /font-weight:\s*(normal|[1-4]00)/.test(estilo)) s += dentro;   // envoltura de Google Docs
    else if (t === 'B' || t === 'STRONG' || /font-weight:\s*(bold|[6-9]00)/.test(estilo)) s += `<strong>${dentro}</strong>`;
    else if (t === 'I' || t === 'EM' || /font-style:\s*italic/.test(estilo)) s += `<em>${dentro}</em>`;
    else if (t === 'U' || /text-decoration[^;]*underline/.test(estilo)) s += `<u>${dentro}</u>`;
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /text-decoration[^;]*line-through/.test(estilo)) s += `<s>${dentro}</s>`;
    else if (t === 'SPAN' && VOCES.some((v) => n.classList.contains(v))) s += `<span class="${VOCES.find((v) => n.classList.contains(v))}">${dentro}</span>`;
    else s += dentro;
  }
  return s;
}
const sinBrFinal = (s) => s.replace(/(<br>\s*)+$/, '');
const vacio = (s) => !s.replace(/<[^>]+>/g, '').replace(/\s+/g, '');

/* ── Del editor al texto guardado ─────────────────────────────────── */
export function bloqueGuardado(b) {
  if (b.matches('.sep-ed')) return '<hr class="sep">';
  if (b.matches('figure.ilustracion')) {
    const { src, alt = '', ancho, alto } = b.dataset;
    const medidas = ancho && alto ? ` width="${ancho}" height="${alto}"` : '';
    return `<figure class="ilustracion">\n  <img src="${escAttr(src)}" alt="${escAttr(alt)}"${medidas} loading="lazy" decoding="async">\n</figure>`;
  }
  if (b.matches('.cancion-ed')) {
    const { yt, titulo } = b.dataset;
    return `<aside class="cancion" data-yt="${escAttr(yt)}">\n  <p class="cancion__label">Referencia musical (opcional)</p>\n  <p class="cancion__title">${esc(titulo)}</p>\n  <a class="cancion__play" href="https://www.youtube.com/watch?v=${escAttr(yt)}" target="_blank" rel="noopener">Escuchar en YouTube</a>\n</aside>`;
  }
  return null;
}

const clasesDe = (p) => [...p.classList].filter((c) => ESTILOS.includes(c));
const abreP = (clases) => `<p${clases.length ? ` class="${clases.join(' ')}"` : ''}>`;

/** Devuelve { html, paginas } a partir del editor, numerando desde `inicio`. */
export function aGuardado(editor, inicio = 1) {
  const salida = [];          // [{ p: bool, clases, html }]
  let pag = inicio;
  let pendiente = true;       // falta poner la marca de la página que empieza
  let trasFin = false;
  let paginas = 0;
  let diferida = false;      // el texto empieza con una ilustración o canción: la marca espera al primer párrafo

  for (const b of editor.children) {
    if (b.matches('.fin-pag')) {
      if (diferida) { salida.unshift({ p: false, html: folio(pag) }); paginas += 1; pendiente = false; diferida = false; }
      if (!pendiente) { pag += 1; pendiente = true; }
      trasFin = true;
      continue;
    }
    const marca = pendiente ? folio(pag) : '';
    if (b.tagName === 'P') {
      const dentro = sinBrFinal(inline(b));
      if (vacio(dentro)) continue;
      const ultimo = salida[salida.length - 1];
      if (marca && trasFin && b.classList.contains('cont') && ultimo?.p) {
        ultimo.html += marca + dentro;                         // la frase sigue en la página nueva
      } else {
        salida.push({ p: true, clases: clasesDe(b), html: marca + dentro });
      }
    } else {
      const g = bloqueGuardado(b);
      if (!g) continue;
      if (marca && (diferida || !salida.length)) {   // inicio del texto: la marca va en el primer párrafo, como en los archivos
        salida.push({ p: false, html: g });
        diferida = true;
        trasFin = false;
        continue;
      }
      if (marca) salida.push({ p: false, html: marca });
      salida.push({ p: false, html: g });
    }
    if (marca) paginas += 1;
    diferida = false;
    pendiente = false;
    trasFin = false;
  }
  if (diferida) { salida.unshift({ p: false, html: folio(pag) }); paginas += 1; }
  const html = salida.map((s) => (s.p ? `${abreP(s.clases)}${s.html}</p>` : s.html)).join('\n');
  return { html: html ? `${html}\n` : '', paginas: Math.max(paginas, 1) };
}

/** Las páginas tal como se verán en el sitio, para la vista previa: [[html, …], …] */
export function hojasDe(editor) {
  const hojas = [[]];
  for (const b of editor.children) {
    if (b.matches('.fin-pag')) { if (hojas[hojas.length - 1].length) hojas.push([]); continue; }
    if (b.tagName === 'P') {
      const dentro = sinBrFinal(inline(b));
      if (vacio(dentro)) continue;
      const clases = clasesDe(b);
      if (b.classList.contains('cont') && b.previousElementSibling?.matches('.fin-pag')) clases.unshift('cont');
      hojas[hojas.length - 1].push(`${abreP(clases)}${dentro}</p>`);
    } else {
      const g = bloqueGuardado(b);
      if (g) hojas[hojas.length - 1].push(g);
    }
  }
  if (!hojas[hojas.length - 1].length && hojas.length > 1) hojas.pop();
  return hojas;
}

/** Cambia los números de las marcas de página para que empiecen en `inicio`. */
export function renumerar(html, inicio) {
  let n = inicio;
  return html.replace(/<span class="folio" id="pag-\d+"[^>]*>\d+<\/span>/g, () => folio(n++));
}

/* ── Texto pegado (de Word, Google Docs, una página…): solo párrafos y formato básico ── */
export function limpiarPegado(html, texto) {
  if (!html) {
    return (texto || '').split(/\r?\n\s*\r?\n|\r?\n/).map((l) => l.trim()).filter(Boolean)
      .map((l) => `<p>${esc(l)}</p>`).join('');
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, meta, link, title, img, iframe, svg, object').forEach((n) => n.remove());
  const bloques = [];
  let actual = '';
  const cerrar = () => { if (actual.trim()) bloques.push(`<p>${actual.trim()}</p>`); actual = ''; };
  const recorrer = (nodo) => {
    for (const n of nodo.childNodes) {
      if (n.nodeType === 3) { actual += esc(n.data.replace(/\s+/g, ' ')); continue; }
      if (n.nodeType !== 1) continue;
      if (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|TR|SECTION|ARTICLE)$/.test(n.tagName)) { cerrar(); recorrer(n); cerrar(); }
      else if (n.tagName === 'BR') cerrar();
      else {
        const envoltura = document.createElement('div');
        envoltura.append(n.cloneNode(true));
        actual += inline(envoltura);
      }
    }
  };
  recorrer(doc.body);
  cerrar();
  return bloques.join('');
}

/* ── Enlaces de YouTube: acepta el enlace completo, youtu.be, shorts o el código ── */
export function idYoutube(valor) {
  const v = (valor || '').trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : '';
}

export function slug(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sin-titulo';
}

export const contarPalabras = (texto) => (texto.match(/\S+/g) || []).length;
