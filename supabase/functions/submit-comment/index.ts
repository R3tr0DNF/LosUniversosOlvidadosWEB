import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const allowedOrigins = new Set(
  (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
);

const jsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function response(status: number, body: Record<string, unknown>, origin?: string) {
  const headers = new Headers(jsonHeaders);
  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function countCharacters(value: string) {
  return Array.from(value).length;
}

function getSecretKey() {
  const keysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keysJson) {
    try {
      const keys = JSON.parse(keysJson) as Record<string, string>;
      if (keys.default) return keys.default;
      const firstKey = Object.values(keys).find(Boolean);
      if (firstKey) return firstKey;
    } catch {
      // Permite la variable heredada para proyectos aún no migrados a sb_secret keys.
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

async function huellaIp(ip: string, salt: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const hash = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(ip)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')?.replace(/\/$/, '');
  if (!origin) {
    return response(403, { error: 'Origen no permitido.' });
  }
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return response(403, { error: 'Origen no permitido.' });
  }
  const localOrigin = originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1';
  if (originUrl.origin !== origin
    || (originUrl.protocol !== 'https:' && !(localOrigin && originUrl.protocol === 'http:'))
    || !allowedOrigins.has(origin)) {
    return response(403, { error: 'Origen no permitido.' });
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
      },
    });
  }
  if (request.method !== 'POST') return response(405, { error: 'Método no permitido.' }, origin);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return response(415, { error: 'Tipo de solicitud no permitido.' }, origin);
  }

  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 16_000) {
      return response(413, { error: 'Solicitud demasiado grande.' }, origin);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return response(400, { error: 'Solicitud no válida.' }, origin);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return response(400, { error: 'Solicitud no válida.' }, origin);
  }

  // El campo trampa solo existe para detectar bots sencillos; no se guarda.
  if (typeof payload.website === 'string' && payload.website.trim()) {
    return response(201, {
      comment: {
        id: crypto.randomUUID(),
        thread: String(payload.thread ?? ''),
        parent_id: payload.parent_id ?? null,
        name: String(payload.name ?? ''),
        body: String(payload.body ?? ''),
        status: 'pending',
        is_author: false,
        created_at: new Date().toISOString(),
      },
    }, origin);
  }

  const thread = typeof payload.thread === 'string' ? payload.thread : '';
  const parentId = payload.parent_id == null ? null : String(payload.parent_id);
  const name = typeof payload.name === 'string'
    ? payload.name.normalize('NFC').trim().replace(/\s+/g, ' ')
    : '';
  const body = typeof payload.body === 'string'
    ? payload.body.normalize('NFC').replace(/\r\n?/g, '\n').trim()
    : '';

  if (thread.length > 120 || !/^(comentarios|capitulo-[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(thread)) {
    return response(400, { error: 'Hilo no válido.' }, origin);
  }
  if (parentId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parentId)) {
    return response(400, { error: 'Respuesta no válida.' }, origin);
  }
  if (countCharacters(name) < 2 || countCharacters(name) > 60 || /[\u0000-\u001f\u007f]/.test(name)) {
    return response(400, { error: 'El nombre debe tener entre 2 y 60 caracteres.' }, origin);
  }
  if (body.includes('\0') || countCharacters(body) < 3 || countCharacters(body) > 3000) {
    return response(400, { error: 'El comentario debe tener entre 3 y 3000 caracteres.' }, origin);
  }
  const url = Deno.env.get('SUPABASE_URL');
  const secretKey = getSecretKey();
  const rateLimitSalt = Deno.env.get('COMMENT_RATE_LIMIT_SALT');
  if (!url || !secretKey || !rateLimitSalt || rateLimitSalt.length < 32) {
    console.error('Falta configurar el acceso interno de Supabase para submit-comment.');
    return response(503, { error: 'El envío de comentarios no está configurado.' }, origin);
  }

  // Supabase entrega la IP del visitante en cf-connecting-ip. En desarrollo local,
  // todos los envíos comparten el mismo límite, sin guardar una IP de loopback.
  const ip = request.headers.get('cf-connecting-ip')?.trim()
    || (localOrigin ? 'local-development' : '');
  if (!ip || ip.length > 100) {
    return response(503, { error: 'No se pudo verificar el origen del envío. Inténtalo más tarde.' }, origin);
  }

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const fingerprint = await huellaIp(ip, rateLimitSalt);
  const { data: permitido, error: errorLimite } = await admin.rpc('take_comment_submission_slot', {
    p_fingerprint: fingerprint,
    p_limit: 5,
    p_window_seconds: 3600,
  });
  if (errorLimite) {
    console.error('No se pudo comprobar el límite de comentarios.', errorLimite.code);
    return response(503, { error: 'El envío de comentarios no está disponible ahora.' }, origin);
  }
  if (permitido !== true) {
    const limited = response(429, { error: 'Ya enviaste varios comentarios. Espera un momento antes de intentarlo otra vez.' }, origin);
    limited.headers.set('Retry-After', '3600');
    return limited;
  }

  const { data, error } = await admin
    .from('comments')
    .insert({
      thread,
      parent_id: parentId,
      name,
      body,
      status: 'pending',
      is_author: false,
    })
    .select('id, thread, parent_id, name, body, status, is_author, created_at')
    .single();

  if (error) {
    console.error('No se pudo guardar un comentario.', error.code);
    return response(400, { error: 'No se pudo guardar el comentario.' }, origin);
  }
  return response(201, { comment: data }, origin);
});
