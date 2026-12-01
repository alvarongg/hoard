# Despliegue en Unraid

HOARD corre en el servidor Unraid de la casa como un stack Docker Compose. Este documento describe el patrón de despliegue usado; los valores propios del servidor (puerto, variables del compose local) no están versionados en el repo. Variables de entorno y herramientas: [`ADMIN.md`](ADMIN.md).

## Disposición en el host

| Elemento | Valor |
|---|---|
| Clon del repo | `/mnt/user/appdata/hoard` (checkout de la rama a desplegar) |
| Compose | `docker-compose.yml` **local y sin commitear** en ese clon (no se pisa con los checkouts, ver abajo) |
| Puerto de la app | **8085** → nginx (`http://192.168.0.9:8085`); la API vive bajo `/api` en el mismo origen |
| Contenedores | `hoard_db`, `hoard_backend`, `hoard_frontend`, `hoard_nginx` |
| Backups SQL manuales | `/mnt/user/appdata/hoard/backups/` |
| Otros servicios que **no** hay que tocar | `hoard-cv-crawler` y `/mnt/user/appdata/hoard-cv` (crawler de consolevariations.com) |

### Puertos

El `docker-compose.yml` del repo publica: nginx `80`, backend `8000`, frontend `3000` y PostgreSQL `5432`. En Unraid varios de esos puertos suelen estar ocupados: el compose local remapea nginx a **8085** y conviene no publicar `5432`, `8000` ni `3000` hacia la red. La app se usa solo por nginx; si publicás el puerto del backend, ahí también está la documentación OpenAPI en `/docs`.

### Compose local

El compose del host difiere del del repo, al menos en:

- el puerto de nginx (`8085:80`);
- variables de entorno propias del host, leídas de su `.env` (entre ellas `ADMIN_USERNAME` / `ADMIN_PASSWORD`, que usan los E2E; ver [`ADMIN.md`](ADMIN.md#variables-de-entorno) para el resto, incluido `CORS_ORIGINS` con el origen público);
- `IMAGE_MIRROR_WORKERS=8` (el espejo de fotos corre con más workers que el valor por defecto de 4);
- `CATALOG_LIBRARY_URL=https://raw.githubusercontent.com/alvarongg/hoard/main/catalogs` para cargar la biblioteca oficial desde `main`.

Las credenciales (`.env`) viven solo en el host; no las copies a chats ni al repo.

## Desplegar una versión

Cada paso corre en el host (por SSH). No se usa GitHub Actions ni servicios pagos.

1. **Backup de la base** antes de tocar nada:

   ```bash
   cd /mnt/user/appdata/hoard
   docker exec hoard_db pg_dump -U hoard hoard > backups/pre-<cambio>-$(date +%Y%m%d-%H%M%S).sql
   ls -la backups | tail -3
   ```

2. **Cambiar de rama sin perder el compose local.** El `docker-compose.yml` local tiene cambios sin commitear que un `checkout -f` descartaría: guardalo y restauralo.

   ```bash
   cp docker-compose.yml /mnt/user/appdata/hoard-compose.local.$(date +%Y%m%d-%H%M%S).bak
   git fetch -q origin <rama>:refs/remotes/origin/<rama>
   git checkout -q -f -B <rama> origin/<rama>
   cp /mnt/user/appdata/hoard-compose.local.<timestamp>.bak docker-compose.yml
   git log --oneline | head -1
   ```

3. **Reiniciar o reconstruir:**

   - Solo cambió código (`backend/` o `frontend/`, ambos montados como volumen): `docker restart hoard_backend hoard_frontend`, esperar ~25 s y mirar `docker logs --tail 25 hoard_backend`. Las columnas e índices nuevos se agregan solos al arrancar (ver [`ADMIN.md`](ADMIN.md#esquema-y-migraciones)).
   - Cambió `requirements.txt`, `package.json` o un `Dockerfile`: reconstruir.
   - Cambió el `.env` o variables del compose: **recrear** (`--force-recreate`); `docker restart` no relee el entorno.

4. **Verificar**: `docker ps --format '{{.Names}} {{.Status}}' | grep hoard`, `curl -s http://127.0.0.1:8085/api/…` o abrir la app, y comprobar que el espejo de fotos retomó (Configuración → Catálogos → Espejo de fotos). El espejo pendiente se reanuda al arrancar (`IMAGE_MIRROR_AUTOSTART=true`); no lo detengas para desplegar.

### Docker Compose en Unraid

El Unraid base no trae `docker compose`. Se usa la imagen oficial `docker:27-cli` con el socket montado, **montando el repo en la misma ruta del host** (los volúmenes relativos del compose los resuelve el daemon del host, no el cliente):

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /mnt/user/appdata/hoard:/mnt/user/appdata/hoard \
  -w /mnt/user/appdata/hoard docker:27-cli \
  docker compose up -d --build backend frontend
```

Para recrear con variables nuevas: `docker compose up -d --force-recreate --no-deps backend`.

## E2E con Playwright

Los E2E (`frontend/tests/e2e/*.spec.ts`) corren contra el stack **ya desplegado**. El workflow `.github/workflows/e2e.yml` es solo manual y no se usa (consume minutos de Actions). La suite exige credenciales por `E2E_USER` y `E2E_PASSWORD`; `global-setup.ts` inicia sesión por la API y guarda la cookie. En el host se leen del `.env` sin mostrarlas:

```bash
cd /mnt/user/appdata/hoard
export E2E_USER=$(grep '^ADMIN_USERNAME=' .env | cut -d= -f2-)
export E2E_PASSWORD=$(grep '^ADMIN_PASSWORD=' .env | cut -d= -f2-)
docker run --rm --network host \
  -v /mnt/user/appdata/hoard/frontend:/work -w /work \
  -e PLAYWRIGHT_BASE_URL=http://127.0.0.1:8085 -e CI=1 -e E2E_USER -e E2E_PASSWORD \
  mcr.microsoft.com/playwright:v1.58.2-noble \
  sh -c "npm ci --no-audit --no-fund >/dev/null 2>&1 && npx playwright test --reporter=line"
```

- La versión de la imagen de Playwright (`v1.58.2`) debe coincidir con la de `@playwright/test` que instala `npm ci`.
- Para correr un solo spec, agregá su nombre al final del comando `npx playwright test`.
- En local contra un stack propio: `E2E_USER=… E2E_PASSWORD=… PLAYWRIGHT_BASE_URL=http://localhost npm run test:e2e` desde `frontend/` (primera vez: `npx playwright install --with-deps chromium`).

## Rollback

1. Volvé a la rama o commit anterior (mismo procedimiento de checkout con respaldo del compose) y reiniciá.
2. Si hubo cambios de datos, restaurá el SQL previo: `docker exec -i hoard_db psql -U hoard hoard < backups/pre-<cambio>-<timestamp>.sql` (con la app detenida) o usá un backup desde la pantalla de Backups.
3. Las columnas agregadas por el arranque son aditivas: el código anterior las ignora.
