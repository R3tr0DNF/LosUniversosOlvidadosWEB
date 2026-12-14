// Persistencia real de los comentarios. Los visitantes solo pueden enviar mensajes
// pendientes; RLS solo deja leer los aprobados. Esta página no carga el SDK de Auth.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

export const MODO = 'supabase';

function aComentario(fila, pendienteLocal = false) {
  return {
    id: fila.id,
    nombre: fila.name,
    creado_en: fila.created_at,
    texto: fila.body,
    es_autor: fila.is_author,
    respuesta_a: fila.parent_id,
    pendiente: pendienteLocal || fila.status === 'pending',
  };
}

/** Comentarios aprobados de un capítulo o del hilo general. */
export async function cargar(hilo) {
  const params = new URLSearchParams({
    select: 'id,thread,parent_id,name,body,status,is_author,created_at',
    thread: `eq.${hilo}`,
    status: 'eq.approved',
    order: 'created_at.asc',
    limit: '1000',
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/comments?${params}`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudieron cargar los comentarios.');
  const data = await response.json();
  return (Array.isArray(data) ? data : []).map((fila) => aComentario(fila));
}

/** Envía el comentario a una función que valida contenido y limita envíos en el servidor. */
export async function enviar(hilo, { nombre, texto, respuesta_a = null, trampa }) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/submit-comment`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      thread: hilo,
      parent_id: respuesta_a || null,
      name: nombre,
      body: texto,
      website: trampa,
    }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.');
  if (!data?.comment) throw new Error('No se recibió la confirmación del comentario.');
  return aComentario(data.comment, true);
}
