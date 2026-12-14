// Dónde vive lo que Fredy escribe.
// Versión LOCAL: los borradores se guardan en este navegador (IndexedDB) y lo "publicado"
// son los archivos de contenido/. Cuando se conecte Supabase, este archivo se cambia por uno
// con las mismas funciones que lea y escriba allá; el resto del panel no se entera.

export const MODO = 'local';

const BD = 'luo-admin';
const TABLA = 'kv';
let conexion;

function bd() {
  conexion ??= new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  return conexion;
}

async function operar(modo, fn) {
  const d = await bd();
  return new Promise((ok, mal) => {
    const t = d.transaction(TABLA, modo);
    const pedido = fn(t.objectStore(TABLA));
    t.oncomplete = () => ok(pedido?.result);
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error);
  });
}
const leer = (k) => operar('readonly', (s) => s.get(k));
const escribir = (k, v) => operar('readwrite', (s) => s.put(v, k));
const borrar = (k) => operar('readwrite', (s) => s.delete(k));
const claves = () => operar('readonly', (s) => s.getAllKeys());

const archivo = (ruta) => `../contenido/${ruta}.html`;

/* ── El libro (partes, capítulos, epígrafes, canciones…) ─────────── */
export async function libroPublicado() {
  const guardado = await leer('pub:libro');
  if (guardado) return guardado;
  const r = await fetch('../contenido/libro.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('No se pudo leer contenido/libro.json');
  return r.json();
}
export async function cargarLibro() {
  return (await leer('borrador:libro')) ?? structuredClone(await libroPublicado());
}
export const guardarLibro = (libro) => escribir('borrador:libro', libro);

/* ── El texto de cada capítulo o relato (ruta = "parte-primera/3-pollos-hermanos") ── */
export async function textoPublicado(ruta) {
  const guardado = await leer(`pub:texto:${ruta}`);
  if (guardado != null) return guardado;
  const r = await fetch(archivo(ruta), { cache: 'no-cache' });
  return r.ok ? r.text() : '';
}
export async function cargarTexto(ruta) {
  return (await leer(`borrador:texto:${ruta}`)) ?? textoPublicado(ruta);
}
export const guardarTexto = (ruta, html) => escribir(`borrador:texto:${ruta}`, html);

/* ── Lista de cambios sin publicar: { "cap:parte-primera/3-…": "M" | "N" | "D" } ── */
let cambiosCache;
export async function cambios() {
  cambiosCache ??= (await leer('cambios')) ?? {};
  return cambiosCache;
}
export async function marcar(clave, tipo, etiqueta) {
  const c = await cambios();
  const antes = c[clave]?.tipo;
  if (!tipo || (tipo === 'D' && antes === 'N')) delete c[clave];   // sin cambios, o se creó y se borró sin publicar
  else if (tipo === 'M' && antes === 'N') c[clave].etiqueta = etiqueta ?? c[clave].etiqueta;
  else c[clave] = { tipo, etiqueta: etiqueta ?? c[clave]?.etiqueta ?? clave };
  await escribir('cambios', c);
  return c;
}

/* ── Publicar (en local solo se simula: lo publicado pasa a ser el borrador) ── */
export async function publicar() {
  for (const k of await claves()) {
    if (typeof k !== 'string' || !k.startsWith('borrador:')) continue;
    await escribir(`pub:${k.slice(9)}`, await leer(k));
    await borrar(k);
  }
  cambiosCache = {};
  await escribir('cambios', cambiosCache);
}

/* ── Descartar todo lo que no se ha publicado ────────────────────── */
export async function descartarTodo() {
  for (const k of await claves()) {
    if (typeof k === 'string' && k.startsWith('borrador:')) await borrar(k);
  }
  cambiosCache = {};
  await escribir('cambios', cambiosCache);
}

/* ── Borrar todo lo guardado en este navegador (vuelve a los archivos del sitio) ── */
export async function reiniciar() {
  (await bd()).close();
  conexion = null;
  cambiosCache = null;
  await new Promise((ok) => {
    const r = indexedDB.deleteDatabase(BD);
    r.onsuccess = r.onerror = r.onblocked = () => ok();
  });
}

/* ── Imágenes subidas: en local se guardan aquí y se nombran "subida:abc123" ── */
export async function subirImagen(archivoImagen) {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  await escribir(`img:${id}`, archivoImagen);
  return `subida:${id}`;
}
const urls = new Map();
export async function urlImagen(src) {
  if (!src || !src.startsWith('subida:')) return src;
  if (!urls.has(src)) {
    const blob = await leer(`img:${src.slice(7)}`);
    urls.set(src, blob ? URL.createObjectURL(blob) : '');
  }
  return urls.get(src);
}
