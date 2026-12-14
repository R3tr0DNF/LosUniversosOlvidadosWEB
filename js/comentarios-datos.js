// De dónde salen los comentarios.
// Versión de DISEÑO: devuelve comentarios de ejemplo y lo que se envía solo vive mientras la
// página está abierta. Cuando se conecte Supabase, este archivo se cambia por uno con las
// mismas dos funciones que lean y escriban en la tabla "comentarios"; el resto no se entera.

export const MODO = 'demo';

const hace = (dias, horas = 0) => new Date(Date.now() - (dias * 24 + horas) * 3600e3).toISOString();

// Textos de relleno, claramente de prueba: no son opiniones reales de nadie.
const EJEMPLOS = [
  {
    id: 'e1', nombre: 'Lector de ejemplo', creado_en: hace(9, 3),
    texto: 'Este es un comentario de ejemplo para ver cómo se ve un mensaje en esta sección.\n\nAquí iría lo que la persona escriba sobre lo que leyó. Si deja una línea en blanco, el texto se separa en párrafos como este.',
  },
  {
    id: 'e2', nombre: 'Alfredo Alan', es_autor: true, respuesta_a: 'e1', creado_en: hace(8, 20),
    texto: 'Respuesta de ejemplo del autor. Así se destacan los mensajes de Fredy: con su insignia y el borde del color de la parte.',
  },
  {
    id: 'e3', nombre: 'Otra lectora de ejemplo', respuesta_a: 'e1', creado_en: hace(7, 5),
    texto: 'Una respuesta de ejemplo dentro del mismo hilo, para ver la sangría de las respuestas.',
  },
  {
    id: 'e4', nombre: 'Comentario corto', creado_en: hace(2, 6),
    texto: 'Un mensaje breve de ejemplo.',
  },
  {
    id: 'e5', nombre: 'Persona con un nombre bastante largo de ejemplo', creado_en: hace(0, 4),
    texto: 'Ejemplo de un comentario más largo, para ver cómo se acomoda el texto cuando ocupa varias líneas. La caja crece con el contenido y las líneas mantienen un ancho cómodo de leer, igual que las páginas del libro. Nada de esto se guarda todavía.',
  },
];

// Para ver también cómo se ve un hilo vacío, algunos capítulos no traen ejemplos.
const VACIOS = new Set(['capitulo-2-primer-corredor', 'capitulo-4-ma-te-amo', 'capitulo-6-los-extranjeros']);

const enviados = new Map();   // hilo → comentarios enviados en esta visita

/** Comentarios aprobados de un hilo, del más antiguo al más reciente. */
export async function cargar(hilo) {
  await new Promise((ok) => setTimeout(ok, 450));   // simula la espera de la red
  const base = VACIOS.has(hilo) ? [] : EJEMPLOS.map((c) => ({ ...c }));
  return [...base, ...(enviados.get(hilo) ?? [])];
}

/** Guarda un comentario nuevo. En Supabase entra como "no aprobado" hasta que Fredy lo revise. */
export async function enviar(hilo, { nombre, texto, respuesta_a = null }) {
  await new Promise((ok) => setTimeout(ok, 700));
  const nuevo = {
    id: `n${Date.now()}`, nombre, texto, respuesta_a, creado_en: new Date().toISOString(), pendiente: true,
  };
  if (!enviados.has(hilo)) enviados.set(hilo, []);
  enviados.get(hilo).push(nuevo);
  return nuevo;
}
