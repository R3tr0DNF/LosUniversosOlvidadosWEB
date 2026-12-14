// La publishable key está diseñada para usarse en el navegador. RLS protege los datos.
// Nunca pongas aquí una secret key ni una service_role key.
// La versión del SDK y su integridad quedan fijadas para impedir cambios silenciosos en el CDN.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
const SDK_INTEGRITY = 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';

let sdkPromise;
function cargarSDK() {
  if (globalThis.supabase?.createClient) return Promise.resolve(globalThis.supabase);
  sdkPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.integrity = SDK_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.onload = () => globalThis.supabase?.createClient
      ? resolve(globalThis.supabase)
      : reject(new Error('El SDK de Supabase no está disponible.'));
    script.onerror = () => reject(new Error('No se pudo cargar el SDK de Supabase.'));
    document.head.append(script);
  });
  return sdkPromise;
}

const { createClient } = await cargarSDK();

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
