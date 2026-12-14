# Publicar desde el panel

Al pulsar **Publicar versión**, el panel copia los borradores a las claves `pub:` de Supabase y solicita un despliegue a GitHub Actions. El workflow descarga únicamente esas claves mediante `get_published_content()`, regenera las páginas HTML y las publica en GitHub Pages. Los borradores `borrador:` nunca se incluyen en la respuesta pública.

## Configuración única

1. En GitHub, el repositorio debe ser público para usar Pages con el plan Free. En **Settings > Pages**, elige **GitHub Actions** como origen. Mantén el dominio personalizado `www.losuniversosolvidados.com`.
2. Crea un fine-grained personal access token de GitHub para el propietario `R3tr0DNF`, con acceso solo al repositorio `LosUniversosOlvidadosWEB` y permiso de repositorio **Actions: Read and write**.
3. Guarda ese token como secreto de Edge Functions llamado `GITHUB_PUBLISH_TOKEN` en Supabase. Nunca lo pongas en GitHub, archivos del sitio ni en el navegador.

Después, cada publicación desde el panel inicia un workflow. Los cambios directos al código en `main` también vuelven a desplegar la última versión publicada en Supabase. Si Supabase confirma que guardó la versión pero GitHub no inició el workflow, pulsa **Publicar versión** otra vez para reintentar cuando el secreto esté configurado.

La función RPC `get_published_content()` es pública y solo devuelve las claves `pub:`; no concede lectura de la tabla `admin_data` ni de los borradores.
