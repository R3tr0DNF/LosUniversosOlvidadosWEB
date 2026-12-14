// Persistencia real de los comentarios. Los visitantes solo pueden enviar mensajes
// pendientes; las políticas RLS permiten leer los aprobados.
import { supabase } from './supabase-client.js';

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
  const { data, error } = await supabase
    .from('comments')
    .select('id, thread, parent_id, name, body, status, is_author, created_at')
    .eq('thread', hilo)
    .eq('status', 'approved')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((fila) => aComentario(fila));
}

/** Envía un comentario a revisión y lo muestra al autor solo en esta visita. */
export async function enviar(hilo, { nombre, texto, respuesta_a = null }) {
  const fila = {
    id: crypto.randomUUID(),
    thread: hilo,
    parent_id: respuesta_a || null,
    name: nombre,
    body: texto,
  };
  const { error } = await supabase.from('comments').insert(fila);
  if (error) throw error;

  return aComentario({ ...fila, status: 'pending', is_author: false, created_at: new Date().toISOString() }, true);
}
