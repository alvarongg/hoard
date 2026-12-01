# API REST

La API es FastAPI. El detalle exacto de cada endpoint (parámetros, esquemas de request/response y errores) lo publica la propia aplicación:

| Recurso | URL (backend, puerto 8000) |
|---|---|
| Swagger UI | `/docs` |
| ReDoc | `/redoc` |
| OpenAPI JSON | `/openapi.json` |
| Salud | `/health` → `{"status": "ok"}` (sin autenticación) |

La documentación interactiva no pasa por nginx (nginx solo reenvía `/api/` al backend): usá el puerto 8000 del backend (`http://<host>:8000/docs`) si está publicado. Todos los endpoints de la aplicación cuelgan de `/api`. Este documento resume los grupos y quién puede llamarlos.

## Autenticación

Todo `/api/*` exige credenciales salvo `POST /api/auth/login` y `POST /api/auth/logout`.

| Mecanismo | Cómo | Alcance |
|---|---|---|
| **Sesión** | `POST /api/auth/login` con `{"username", "password"}` devuelve el usuario y fija la cookie `hoard_session` (`HttpOnly`, `SameSite=Lax`, `Secure` bajo https, 7 días). Es lo que usa la web. | Todos los endpoints permitidos al rol del usuario. |
| **Token `api`** | `Authorization: Bearer hoard_…` creado en `POST /api/auth/tokens` con `{"name", "scope": "api"}`. | Igual que la sesión del dueño del token. |
| **Token `extension`** (por defecto) | Mismo header, creado desde Configuración → Extensión. | **Solo** `/api/extension/*` y `/api/auth/me`; cualquier otro endpoint responde `403 Token scope does not allow this endpoint`. |

Notas:

- El token completo se devuelve una sola vez al crearlo; el servidor guarda solo su hash. `DELETE /api/auth/tokens/{id}` lo revoca.
- El login se limita a 5 fallos cada 15 minutos por IP y usuario (`429`).
- Un usuario desactivado o un token revocado responde `401`.
- Rol **admin**: los endpoints marcados "admin" responden `403 Admin only` a un usuario común.
- Los errores usan `{"detail": "…"}`; `404` recurso inexistente, `409` duplicado, `422` validación, `503` herramienta no disponible (por ejemplo `pg_dump`).

Ejemplo con token de API:

```bash
curl -s -H "Authorization: Bearer $HOARD_TOKEN" http://localhost:8000/api/dashboard/summary
```

## Grupos de endpoints

"Sesión/API" = sesión o token `api`. "Admin" = además rol administrador (cuando solo algunas operaciones lo son, se indican).

### Cuenta y administración

| Prefijo | Qué hace | Permiso |
|---|---|---|
| `/api/auth` | login, logout, `me`, cambio de contraseña, tokens (`GET/POST /tokens`, `DELETE /tokens/{id}`) | login/logout públicos; el resto sesión/API (`me` también con token `extension`) |
| `/api/users` | alta, listado, edición y baja de usuarios | **Admin** |
| `/api/fx` | `latest`, `series`, `convert`, `settings` (GET/PUT), `refresh` | Sesión/API; `PUT /settings` y `POST /refresh` **Admin** |
| `/api/backups` | listar, crear, descargar, restaurar, borrar y `config` | Sesión/API (**sin restricción de rol**; ver nota) |

> Los endpoints de backups no exigen rol admin: cualquier usuario autenticado puede crear, descargar, restaurar o borrar backups. La pantalla está en Configuración → Datos.

### Catálogos

| Prefijo | Qué hace | Permiso |
|---|---|---|
| `/api/categories`, `/api/subcategories` | árbol de categorías y subcategorías | Sesión/API |
| `/api/catalogs` | CRUD de catálogos, `items` (listar/crear), `import-csv`, plantilla `components` | Lectura sesión/API; crear, editar, borrar, `components`, `items` POST e `import-csv` **Admin** |
| `/api/catalog-items` | ítem (GET/PUT/DELETE), `variants`, `components`, `images` y `photos`, `search`, `ownership`, `global-price`, `price-history` | Lectura sesión/API; PUT/DELETE, `components`, `images` y `photos` **Admin** |
| `/api/catalog-search/items` | búsqueda facetada paginada (filtros, `facets`, `collection_id`, orden) | Sesión/API |
| `/api/search/catalog-items` | búsqueda simple de ítems de catálogo | Sesión/API |
| `/api/catalog-library` | `manifest`, `preview`, `load` de la biblioteca oficial | `manifest` sesión/API; `preview` y `load` **Admin** |
| `/api/catalog-import` | `preview` y `execute` de un catálogo propio (JSON) | **Admin** |
| `/api/catalog-images` | espejo de fotos: `status`, `start`, `stop`, `failures` | **Admin** |
| `/api/part-types` | biblioteca de tipos de parte | Lectura sesión/API; crear/editar/borrar **Admin** |
| `/api/price-history`, `/api/catalog-items/{id}/price-history` | historial de precios de catálogo | Sesión/API |

### Colección

| Prefijo | Qué hace | Permiso |
|---|---|---|
| `/api/collections` | CRUD, `items` (listar/agregar), `items/grouped`, `items/quick`, `stats`, `catalogs` asociados (`quick`) | Sesión/API |
| `/api/items` | ejemplares: GET/PUT/DELETE, `parts` (GET/PUT), `images` (+ `order`), `collections/{id}` (agregar/quitar de otra colección) | Sesión/API |
| `/api/images` | `DELETE` y `PATCH` de una foto | Sesión/API |
| `/api/my-items/search` | buscador de la colección (filtros, rangos, orden, paginación) | Sesión/API |
| `/api/collection-items/{id}/…` | `components` (+ `template`), `accessories`, `maintenance`, `transactions`, `investment`, `refresh-value` | Sesión/API |
| `/api/item-components`, `/api/item-accessories`, `/api/accessories` | partes por ejemplar, asignación y stock de accesorios (`low-stock`) | Sesión/API |
| `/api/maintenance`, `/api/transactions`, `/api/pending` | mantenimiento vencido (`due`), transacciones, pendientes (`resolve`) | Sesión/API |
| `/api/suppliers` | CRUD, `quick`, `purchases` | Sesión/API |

### Wishlist y precios

| Prefijo | Qué hace | Permiso |
|---|---|---|
| `/api/wishlist` | CRUD, `ownership`, `acquire`, `acquire-and-add`, `acquire-existing`, `sightings` | Sesión/API |
| `/api/sightings` | editar y borrar un avistamiento | Sesión/API |
| `/api/price-watches` | listar, editar y borrar watches, `check` (pedir lectura), `observations`, `analysis` | Sesión/API |
| `/api/extension` | `ping`, `wishlist` (candidatos), `watches` (GET/POST), `watches/{id}/observations` (POST) | Sesión/API **o token `extension`** |

### Estadísticas y datos

| Prefijo | Qué hace | Permiso |
|---|---|---|
| `/api/dashboard` | agregado y un endpoint por widget: `summary`, `wishlist`, `scans`, `movers`, `alerts` (+ `dismiss`, `restore`), `activity`, `value-history`, `quality` | Sesión/API (`quality` agrega ítems sin verificar solo para admins) |
| `/api/stats` | `dashboard`, `valuation`, `collections`, `categories`, `timeline` | Sesión/API |
| `/api/export` | `collections/{id}` (JSON), `catalogs/{id}?format=json\|csv`, `wishlist` | Sesión/API |
| `/api/import` | `preview` y `execute` de un archivo JSON (≤ 10 MB) | Sesión/API |

### Archivos estáticos

`/uploads/…` sirve las fotos (nginx en el despliegue; el backend las monta con `StaticFiles` si la carpeta existe).

## Flujo de la extensión

1. `GET /api/extension/ping` confirma el token.
2. `GET /api/extension/wishlist?q=` lista los ítems vigilables.
3. `POST /api/extension/watches` crea un watch (`wishlist_item_id`, `url`, `interval_minutes` de 15 a 10 080, `currency_hint`, `source` y `selectors` con las claves `name`, `price`, `stock`, `extra` y `adapter`).
4. `GET /api/extension/watches` devuelve los watches habilitados con `due` (si toca leerlos).
5. `POST /api/extension/watches/{id}/observations` envía los textos leídos (`ok`, `error`, `name_text`, `price_text`, `stock_text`, `structured_price_text`, `picked_price_text`, `extra_texts`, `resolved_url`). El backend interpreta precio y stock y convierte a USD/ARS.

Contrato completo del seguimiento de PriceCharting: [`specs/CATALOG_FORMAT.md`](specs/CATALOG_FORMAT.md#price-tracking-contract-backend--extension).
