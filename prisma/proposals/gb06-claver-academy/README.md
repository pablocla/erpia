# Claver Academy — aplicar tablas en Supabase

El archivo `01-academy-tables.sql` es idempotente (`CREATE TABLE IF NOT EXISTS`). No borra filas y no se ejecuta en el deploy.

1. Abrí el proyecto de Supabase de Claver → **SQL Editor** → **New query**.
2. Pegá el contenido de `01-academy-tables.sql` y apretá **Run**. Tiene que terminar sin error (volver a correrlo también).
3. En la máquina de desarrollo, con el schema ya en el repo: `npx prisma generate`.
4. Entrá a `/academia/demo-autos`. Esa landing es virtual y no necesita filas. El checkout real pide un curso `publicado` en `academy_cursos` (el demo virtual responde 503 en el checkout hasta que exista esa fila).

No hace falta cuenta de Bunny ni de Cloudflare. YouTube oculto, Vimeo, Loom, Meet, Zoom y Daily funcionan pegando el link. Bunny y Cloudflare responden 503 hasta que existan sus variables de entorno.
