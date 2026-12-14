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

function getSecretKey() {
  const keysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keysJson) {
    try {
      const keys = JSON.parse(keysJson) as Record<string, string>;
      if (keys.default) return keys.default;
      const firstKey = Object.values(keys).find(Boolean);
      if (firstKey) return firstKey;
    } catch {
      // Compatibilidad con proyectos que aún usan la clave heredada.
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')?.replace(/\/$/, '');
  if (!origin || !allowedOrigins.has(origin)) {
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

  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = getSecretKey();
  const githubToken = Deno.env.get('GITHUB_PUBLISH_TOKEN');
  if (!accessToken || !supabaseUrl || !serviceKey) {
    return response(401, { error: 'Inicia sesión como administrador para publicar.' }, origin);
  }
  if (!githubToken) {
    return response(503, { error: 'Falta configurar la credencial privada de despliegue en Supabase.' }, origin);
  }

  const { createClient } = await import('npm:@supabase/supabase-js@2.120.0');
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: errorUsuario } = await admin.auth.getUser(accessToken);
  if (errorUsuario || !user) {
    return response(401, { error: 'La sesión ya no es válida. Vuelve a iniciar sesión.' }, origin);
  }
  const { data: miembro, error: errorAdmin } = await admin
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (errorAdmin) {
    console.error('No se pudo verificar el permiso de publicación.', errorAdmin.code);
    return response(503, { error: 'No se pudo verificar el permiso de publicación.' }, origin);
  }
  if (!miembro) return response(403, { error: 'Esta cuenta no tiene permiso para publicar.' }, origin);

  let githubResponse: Response;
  try {
    githubResponse = await fetch(
      'https://api.github.com/repos/R3tr0DNF/LosUniversosOlvidadosWEB/actions/workflows/publish-site.yml/dispatches',
      {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${githubToken}`,
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ ref: 'main' }),
      },
    );
  } catch {
    return response(502, { error: 'No se pudo contactar GitHub para iniciar el despliegue.' }, origin);
  }
  if (githubResponse.status !== 204) {
    console.error('GitHub rechazó el despliegue.', githubResponse.status);
    return response(502, { error: 'GitHub rechazó el despliegue. Revisa la credencial y la configuración de Pages.' }, origin);
  }
  return response(202, { status: 'queued' }, origin);
});
