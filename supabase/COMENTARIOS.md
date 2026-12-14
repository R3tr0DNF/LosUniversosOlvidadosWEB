# Activar el envío seguro de comentarios

Los comentarios públicos se insertan desde la Edge Function `submit-comment`. No se debe volver a conceder `INSERT` al rol `anon` en `public.comments`. La función valida origen, hilo, nombre y texto, limita cada IP a cinco envíos por hora y solo guarda una huella HMAC de la IP para aplicar ese límite.

La función obtiene la IP del encabezado de red `cf-connecting-ip` que llega a Supabase; no guarda la IP sin cifrar. La allowlist de orígenes reduce llamadas desde páginas ajenas, pero el control contra envíos repetidos se aplica en el servidor.

## Configuración única

1. En Supabase > Edge Functions > Secrets, guarda `COMMENT_RATE_LIMIT_SALT` con una cadena aleatoria de al menos 32 caracteres y `ALLOWED_ORIGINS` como una lista separada por comas de los orígenes exactos, por ejemplo `http://localhost:5500,https://tudominio.com,https://www.tudominio.com`. No incluyas rutas ni `/` al final. Deja `localhost` solo mientras pruebas; quítalo en producción si ya no lo necesitas.
2. En Supabase > SQL Editor, ejecuta `002_comment_submissions_via_function.sql` después de la migración inicial.
3. Desde la raíz del repo, vincula el proyecto y despliega la función:

   ```powershell
   supabase login
   supabase link --project-ref prflfditbjcvrtqtcuwu
   supabase functions deploy submit-comment --no-verify-jwt
   ```

La opción `--no-verify-jwt` es intencional: la función es pública, pero verifica el origen y aplica un límite del lado del servidor. Supabase inyecta la clave de servidor dentro de la función; solo el salt y la lista de orígenes se configuran aparte y no se copian al sitio ni al repositorio. Para enviar localmente, añade el origen exacto que use tu servidor, como `http://localhost:5500`.

## Almacenamiento de imágenes

El panel solo acepta PNG, JPEG, GIF, WebP, MP4 y WebM de hasta 25 MiB (26.214.400 bytes). En Supabase > Storage > `admin-assets` > configuración del bucket, fija también ese límite y los tipos MIME `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `video/mp4` y `video/webm`. El bucket es público solo para lectura de los recursos publicados; la escritura sigue limitada a miembros del panel mediante RLS.
