// Persistencia compartida del editor en Supabase.
import { supabase } from '../../js/supabase-client.js';

export const MODO = 'supabase';

function errorDe(error) {
  return new Error(error?.message || 'No se pudo conectar con Supabase.');
}

async function leer(clave) {
  const { data, error } = await supabase
    .from('admin_data')
    .select('value')
    .eq('key', clave)
    .maybeSingle();
  if (error) throw errorDe(error);
  return data?.value;
}

async function escribir(clave, valor) {
  const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
  if (errorSesion) throw errorDe(errorSesion);
  const fila = {
    key: clave,
    value: valor,
    updated_at: new Date().toISOString(),
    updated_by: session?.user?.id ?? null,
  };
  const { error } = await supabase.from('admin_data').upsert(fila, { onConflict: 'key' });
  if (error) throw errorDe(error);
}

async function borrar(clave) {
  const { error } = await supabase.from('admin_data').delete().eq('key', clave);
  if (error) throw errorDe(error);
}

export async function sesionAdmin() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw errorDe(error);
  if (!session) return null;

  const { data, error: errorAdmin } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (errorAdmin) throw errorDe(errorAdmin);
  if (!data) {
    await supabase.auth.signOut();
    throw new Error('Esta cuenta todavía no tiene acceso al panel.');
  }
  return session;
}

export async function iniciarSesion(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw errorDe(error);

  const { data: admin, error: errorAdmin } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (errorAdmin) throw errorDe(errorAdmin);
  if (!admin) {
    await supabase.auth.signOut();
    throw new Error('Esta cuenta todavía no tiene acceso al panel.');
  }
  return data.session;
}

export async function cerrarSesion() {
  const { error } = await supabase.auth.signOut();
  if (error) throw errorDe(error);
}

/* ── Libro y capítulos ─────────────────────────────────────────── */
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

export async function textoPublicado(ruta) {
  const guardado = await leer(`pub:texto:${ruta}`);
  if (guardado != null) return guardado;
  const r = await fetch(`../contenido/${ruta}.html`, { cache: 'no-cache' });
  return r.ok ? r.text() : '';
}

export async function cargarTexto(ruta) {
  return (await leer(`borrador:texto:${ruta}`)) ?? textoPublicado(ruta);
}
export const guardarTexto = (ruta, html) => escribir(`borrador:texto:${ruta}`, html);

let cambiosCache;
export async function cambios() {
  cambiosCache ??= (await leer('cambios')) ?? {};
  return cambiosCache;
}

export async function marcar(clave, tipo, etiqueta) {
  const c = { ...(await cambios()) };
  const antes = c[clave]?.tipo;
  if (!tipo || (tipo === 'D' && antes === 'N')) delete c[clave];
  else if (tipo === 'M' && antes === 'N') c[clave].etiqueta = etiqueta ?? c[clave].etiqueta;
  else c[clave] = { tipo, etiqueta: etiqueta ?? c[clave]?.etiqueta ?? clave };
  await escribir('cambios', c);
  cambiosCache = c;
  return c;
}

/* Guarda la versión en Supabase; el alojamiento estático no consume pub: todavía. */
export async function publicar() {
  const { data, error } = await supabase.from('admin_data').select('key, value').like('key', 'borrador:%');
  if (error) throw errorDe(error);
  for (const fila of data ?? []) {
    await escribir(`pub:${fila.key.slice('borrador:'.length)}`, fila.value);
  }
  const keys = (data ?? []).map((fila) => fila.key);
  if (keys.length) {
    const { error: errorBorradores } = await supabase.from('admin_data').delete().in('key', keys);
    if (errorBorradores) throw errorDe(errorBorradores);
  }
  cambiosCache = {};
  await escribir('cambios', cambiosCache);
}

export async function solicitarDespliegue() {
  const { error } = await supabase.functions.invoke('publish-site');
  if (error) throw errorDe(error);
}

export async function descartarTodo() {
  const { data, error } = await supabase.from('admin_data').select('key').like('key', 'borrador:%');
  if (error) throw errorDe(error);
  for (const fila of data ?? []) await borrar(fila.key);
  cambiosCache = {};
  await escribir('cambios', cambiosCache);
}

export async function comentariosPendientes() {
  const { data, error } = await supabase
    .from('comments')
    .select('id, thread, parent_id, name, body, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) throw errorDe(error);
  return data ?? [];
}

export async function moderarComentario(id, status) {
  if (!['approved', 'rejected'].includes(status)) throw new Error('Estado de moderación no válido.');
  const { error } = await supabase.from('comments').update({ status }).eq('id', id);
  if (error) throw errorDe(error);
}

// Se conserva el nombre usado por el panel; ahora cierra la sesión de este navegador.
export async function reiniciar() { await cerrarSesion(); }

/* ── Imágenes del editor ───────────────────────────────────────── */
const TIPOS_ASSET = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
});
const MAX_ASSET_BYTES = 25 * 1024 * 1024;

export async function subirImagen(archivoImagen) {
  const ext = TIPOS_ASSET[archivoImagen?.type];
  if (!ext) throw new Error('Formato no permitido. Usa PNG, JPEG, GIF, WebP, MP4 o WebM.');
  if (archivoImagen.size > MAX_ASSET_BYTES) throw new Error('El archivo supera el límite de 25 MiB.');
  if (!archivoImagen.size) throw new Error('El archivo está vacío.');
  const ruta = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('admin-assets').upload(ruta, archivoImagen, {
    contentType: archivoImagen.type,
    upsert: false,
  });
  if (error) throw errorDe(error);
  const { data } = supabase.storage.from('admin-assets').getPublicUrl(ruta);
  return data.publicUrl;
}

export async function urlImagen(src) {
  return src || '';
}
