# Activar el envío seguro de comentarios

Los comentarios públicos se insertan desde la Edge Function `submit-comment`. No se debe volver a conceder `INSERT` al rol `anon` en `public.comments`. La función valida origen, hilo, nombre y texto, limita cada IP a cinco envíos por hora y solo guarda una huella HMAC de la IP para aplicar ese límite.

La función obtiene la IP del encabezado de red `cf-connecting-ip` que llega a Supabase; no guarda la IP sin cifrar. La allowlist de orígenes reduce llamadas desde páginas ajenas, pero el control contra envíos repetidos se aplica en el servidor.

## Configuración única

1. Inicia sesión en Supabase CLI y vincula el proyecto:

   ```powershell
   npx --yes supabase@latest login
   npx --yes supabase@latest link --project-ref prflfditbjcvrtqtcuwu
   ```

2. En Supabase > Edge Functions > Secrets, guarda `COMMENT_RATE_LIMIT_SALT` con una cadena aleatoria de al menos 32 caracteres y `ALLOWED_ORIGINS` con los orígenes `https://losuniversosolvidados.com,https://www.losuniversosolvidados.com`. Para desarrollo local, añade temporalmente `http://localhost:5500`; quítalo en producción. No incluyas rutas ni `/` al final.
3. Ejecuta la migración y despliega la función:

   ```powershell
   npx --yes supabase@latest db push --remote=prflfditbjcvrtqtcuwu --yes
   npx --yes supabase@latest functions deploy submit-comment --remote=prflfditbjcvrtqtcuwu --no-verify-jwt --use-api --yes
   ```

La opción `--no-verify-jwt` es intencional: la función es pública, pero verifica el origen y aplica un límite del lado del servidor. Supabase inyecta la clave de servidor dentro de la función; solo el salt y la lista de orígenes se configuran aparte y no se copian al sitio ni al repositorio.

## Almacenamiento de imágenes

El panel solo acepta PNG, JPEG, GIF, WebP, MP4 y WebM de hasta 25 MiB (26.214.400 bytes). Configura también el límite y los tipos MIME `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `video/mp4` y `video/webm` en Supabase > Storage > `admin-assets`. El bucket es público: cualquiera que conozca la URL puede leer el archivo, así que no subas material privado. La escritura y administración siguen limitadas a miembros del panel mediante RLS. No concedas `SELECT` anónimo para listar objetos: las URLs públicas funcionan sin esa política.
