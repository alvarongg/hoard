# Administración

Guía para quien instala y mantiene HOARD. El despliegue en el servidor Unraid está en [`DEPLOY_UNRAID.md`](DEPLOY_UNRAID.md). Los comandos usan los nombres de contenedor de `docker-compose.yml`: `hoard_db`, `hoard_backend`, `hoard_frontend` y `hoard_nginx`.

## Variables de entorno

Las lee `docker-compose.yml` desde un archivo `.env` junto a él (plantilla: [`.env.example`](../.env.example)) y las toma el backend con `pydantic-settings` (`backend/core/config.py`). **Tras cambiar el `.env` hay que recrear el contenedor** (`docker compose up -d --force-recreate backend`): `docker restart` conserva el entorno con el que se creó.

### Base de datos y servidor

| Variable | Defecto | Descripción |
|---|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | `hoard`, `hoard`, `changeme` | Credenciales del contenedor PostgreSQL 14. **Cambiá la contraseña.** |
| `DATABASE_URL` | `postgresql+asyncpg://hoard:changeme@db:5432/hoard` | Debe coincidir con las credenciales anteriores. |
| `SECRET_KEY` | `change-this…` | Firma las cookies de sesión. Usá una cadena larga y aleatoria (`openssl rand -hex 32`). Cambiarla cierra todas las sesiones. |
| `CORS_ORIGINS` | `http://localhost,http://localhost:3000` | Orígenes permitidos, separados por coma. Agregá el origen público si accedés por otro host/puerto. |
| `UPLOAD_DIR` | `/app/uploads` | Fotos subidas y espejo de fotos de catálogo (volumen `uploads`). |
| `ATTACHMENT_MAX_MB` | `20` | Tamaño máximo de cada documento adjunto a un ítem (PDF/imagen). Se guardan en `UPLOAD_DIR/_private`, que ni la API estática ni Nginx sirven. |
| `BACKUP_DIR` | `/app/backups` | Dónde se guardan los backups y `initial_admin_password.txt`. |
| `VITE_API_URL` | `/api` | Base de la API para el frontend. |

### Primer administrador

| Variable | Defecto | Descripción |
|---|---|---|
| `ADMIN_USERNAME` | `admin` | Usuario del primer admin. |
| `ADMIN_PASSWORD` | vacío | Contraseña del primer admin. Si queda vacía se genera una aleatoria. |

### Catálogos

| Variable | Defecto | Descripción |
|---|---|---|
| `CATALOG_LIBRARY_DIR` | `/app/catalogs` | Carpeta local con `manifest.json` y los catálogos. |
| `CATALOG_LIBRARY_URL` | vacío | Si se define, la biblioteca se descarga por HTTPS desde esa base (`manifest.json` + archivos, con checksum). Ejemplo: `https://raw.githubusercontent.com/alvarongg/hoard/main/catalogs`. |
| `CATALOG_LIBRARY_ALLOWED_HOSTS` | `raw.githubusercontent.com` | Hosts permitidos para la descarga (protección SSRF). |
| `SEARCH_SIMILARITY_THRESHOLD` | `0.3` | Umbral (0–1) de la búsqueda aproximada; más alto es más estricto. |

> `docker-compose.yml` monta `./backend` en `/app`, pero no monta `./catalogs`: con el compose del repo `CATALOG_LIBRARY_DIR` queda vacía. Definí `CATALOG_LIBRARY_URL` o agregá un volumen `./catalogs:/app/catalogs:ro` al servicio `backend`.

### Espejo de fotos de catálogo

El espejo descarga las imágenes externas de los ítems, las reduce a un máximo de 800 px y las guarda como WebP en `UPLOAD_DIR/catalog`, para verlas sin depender de la fuente.

| Variable | Defecto | Descripción |
|---|---|---|
| `IMAGE_MIRROR_AUTOSTART` | `true` | Reanuda el espejo al arrancar (las filas pendientes sobreviven a los reinicios). |
| `IMAGE_MIRROR_WORKERS` | `4` | Descargas en paralelo. |
| `IMAGE_MIRROR_DELAY_SECONDS` | `0.2` | Pausa entre descargas por worker. |
| `IMAGE_MIRROR_HOST_RPS` | `4.0` | Máximo de pedidos por segundo a cada host de origen (`raw.githubusercontent.com` limita fuerte). |
| `IMAGE_MIRROR_MAX_ATTEMPTS` | `3` | Intentos por imagen antes de marcarla fallida. |
| `IMAGE_MIRROR_RETRY_MAX` | `8` | Reintentos automáticos para límites de tasa y errores del servidor. |
| `IMAGE_MIRROR_RETRY_BASE_SECONDS` | `120` | Base del backoff de esos reintentos (cada 5 minutos el backend revisa lo que ya venció). |
| `IMAGE_MIRROR_MIN_FREE_GB` | `5.0` | No deja que el espejo baje el disco libre de este valor. |
| `IMAGE_MIRROR_EST_BYTES` | `80000` | Tamaño estimado por imagen, para verificar espacio antes de una corrida completa. |
| `IMAGE_MIRROR_ALLOW_PRIVATE` | `false` | Permite hosts privados/loopback (solo pruebas; la protección SSRF los bloquea). |

Se controla desde **Configuración → Catálogos → Espejo de fotos** (progreso N/M, uso de disco, iniciar/detener, reintentar fallidas, lista de fallos) o por API (`/api/catalog-images/*`, admin).

## Primer administrador

Al arrancar sin usuarios, `core/bootstrap.py` crea el admin:

- Con `ADMIN_PASSWORD` definida: se usa esa contraseña y no se pide cambiarla.
- Sin `ADMIN_PASSWORD`: se genera una aleatoria, se escribe en `BACKUP_DIR/initial_admin_password.txt` (permisos 0600, con usuario y contraseña) y el usuario queda obligado a cambiarla en el primer ingreso. Leelo con `docker exec hoard_backend cat /app/backups/initial_admin_password.txt` y borrá el archivo después.

## Reset de contraseña (`tools/set_admin_password`)

Recupera el acceso cuando se perdió la contraseña. Lee la nueva desde la variable `ADMIN_PASSWORD` (mínimo 8 caracteres) y **no la imprime**. También reactiva la cuenta y quita la obligación de cambiarla.

```bash
docker exec -e ADMIN_PASSWORD='<nueva clave>' hoard_backend python -m tools.set_admin_password [usuario]
```

Sin `usuario` se usa `ADMIN_USERNAME`. Sale con error si el usuario no existe. Otros usuarios los restablece un admin desde Configuración → Usuarios.

## Herramientas de mantenimiento (`backend/tools/`)

Se ejecutan dentro del contenedor del backend (`/app`).

### `tools/reset_data`

Borra los **datos de usuario y de prueba**: colecciones, ítems, wishlist, proveedores, precios, transacciones, catálogos (propios e importados) y sus ítems. Conserva categorías y subcategorías, usuarios, tokens de API, ajustes y cotizaciones. Después hay que recargar los catálogos oficiales. **Irreversible: hacé un backup antes.**

```bash
docker exec hoard_backend python -m tools.reset_data          # simulacro: cuenta filas por tabla
docker exec hoard_backend python -m tools.reset_data --yes    # borra de verdad
```

### `tools/unify_categories`

Fusiona categorías y subcategorías duplicadas en el árbol canónico: los alias de cada categoría principal ("Video Games", "Videogames"…) pasan a "Videojuegos", "Música", "Libros"; dentro de cada una, las subcategorías que nombran la misma plataforma ("Famicom" / "NES"…) se unifican con el nombre de la tabla de plataformas. Mueve catálogos, colecciones, esquemas de campos y componentes, borra duplicados vacíos y asegura que existan Música (Vinilos, CDs) y Libros. Es idempotente.

```bash
docker exec hoard_backend python -m tools.unify_categories         # simulacro
docker exec hoard_backend python -m tools.unify_categories --yes   # aplica
```

### Borrar toda la colección (UI)

Configuración › Datos › "Borrar toda la colección" (solo admin): frase + suma + botón,
backup `pre-wipe` generado en el momento y descargado por el admin antes de borrar. API:
`POST /api/admin/collection-wipe/challenge` (incluye `latest_backup`),
`POST /api/admin/collection-wipe/backup` (crea el backup; mismo cuerpo `challenge_id`,
`answer`, `phrase`), `GET /api/admin/collection-wipe/backup/{challenge_id}/download` y
`POST /api/admin/collection-wipe`, que exige que ese backup exista y se haya descargado. A diferencia de
`tools/reset_data`, conserva los catálogos.

## Esquema y migraciones

- **En producción el esquema no lo maneja Alembic**: en cada arranque `core/bootstrap.ensure_schema` ejecuta `create_all` (tablas faltantes), agrega con `ALTER TABLE … ADD COLUMN IF NOT EXISTS` las columnas nuevas (lista `NEW_COLUMNS`), crea los índices (`PG_INDEXES`) y corre los *backfills* idempotentes. Después `ensure_admin` y `ensure_reference_data` (categorías, plataformas, tipos de parte). `entrypoint.sh` además corre `seed.py` (categorías y subcategorías iniciales) y levanta `uvicorn --reload`.
- `backend/alembic/versions/` (001–008) documenta los mismos cambios y se usa en los tests; cada migración se escribió idempotente. Para aplicarlas a mano: `docker exec hoard_backend alembic upgrade head`.
- Como `./backend` está montado en el contenedor, el código nuevo se toma con `docker restart hoard_backend` y las columnas nuevas se agregan solas al arrancar. Un cambio de dependencias (`requirements.txt`) exige reconstruir la imagen.
- `database/schema.sql` solo inicializa una base vacía en el primer arranque de PostgreSQL.

## Espejo de imágenes y disco

- Las fotos viven en el volumen `uploads` (`/app/uploads`; nginx las sirve en `/uploads/`). El espejo de catálogo ocupa del orden de 80 KB por imagen; con decenas de miles de ítems prevé varios GB.
- El espejo se detiene solo si el disco libre cae de `IMAGE_MIRROR_MIN_FREE_GB`.
- `nginx` admite subidas de hasta 60 MB por pedido.
- Revisá fallos persistentes en Configuración → Catálogos → Espejo → fallidas; "Reintentar fallidas" las vuelve a encolar.

## Backups

- **Qué incluye**: un `.tar.gz` por backup (`hoard-backup-<fecha>-<id>.tar.gz`) con `database.dump` (`pg_dump -Fc`), `manifest.json` (con checksums) y `config.json` (solo `schema_version`; nunca `SECRET_KEY` ni `DATABASE_URL`). **No incluye las fotos** del volumen `uploads` ni el `.env`: copialos aparte.
- **Programación**: Configuración → Datos → Backups. Frecuencia diaria, semanal (defecto) o mensual; retención de 1 a 365 (defecto 7); la retención solo se aplica si el backup nuevo salió bien.
- **Dónde quedan**: en el volumen Docker persistente `backups` montado en `/app/backups` (sobrevive a rebuilds). Si tu `docker-compose.yml` local es anterior, agregá `- backups:/app/backups` al servicio `backend` y `backups:` en `volumes:`.
- **Restaurar**: botón Restaurar (verifica estructura y checksum antes). Hacelo con la app sin uso. El cliente de la imagen (pg 17) es más nuevo que el servidor (Postgres 14): el único error que se tolera es `SET transaction_timeout`, que el servidor 14 no conoce y no afecta los datos; cualquier otro error de `pg_restore` devuelve 500 con el detalle.
- **Backup manual de la base** (útil antes de un deploy): `docker exec hoard_db pg_dump -U hoard hoard > backups/pre-<cambio>-$(date +%Y%m%d-%H%M%S).sql`.
- Requiere `pg_dump` en la imagen del backend (el `Dockerfile` instala `postgresql-client`).

## Usuarios y tokens

- Roles `admin` y `user`; la API exige que quede al menos un admin activo (rechaza degradar o desactivar al último) y no deja que un admin se elimine a sí mismo.
- Tokens de API (`hoard_…`): alcance `extension` (solo `/api/extension/*` y `/api/auth/me`) o `api` (acceso completo con el rol del dueño). Se crean y revocan en Configuración → Extensión o con `POST/DELETE /api/auth/tokens`; solo se guarda el hash.
- Cotizaciones: el backend las completa solo (histórico al primer arranque y refresco cada 6 h). Si falla el proveedor reintenta en el ciclo siguiente; un admin puede forzarlo con **Actualizar cotizaciones**.

## Tests y calidad

```bash
# backend (en backend/): cobertura mínima 85 %
python -m pytest -q
ruff check .
# frontend (en frontend/)
npm test && npm run lint && npm run lint:i18n
# extensión (en extension/)
npm run build && npm run lint && npm test
```

Los E2E con Playwright están en [`DEPLOY_UNRAID.md`](DEPLOY_UNRAID.md#e2e-con-playwright).
