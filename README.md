# 🐉 H.O.A.R.D. — Hobby Organization, Archive & Registry Database

> **Build your H.O.A.R.D.** Aplicación web self-hosted para catalogar, valorizar y vigilar colecciones (videojuegos, consolas, accesorios, música, libros).

**English summary.** HOARD is a self-hosted collection manager (FastAPI + React PWA + PostgreSQL, Docker). It ships ~78 offline-generated official catalogs (games, consoles, accessories, Tolkien books by Minotauro; ~75k items), tracks each copy's parts, condition, authenticity and price paid, values the collection with PriceCharting and shop prices, watches wishlist prices through a Chrome extension that reads pages from your own browser, and tells real price moves from USD/ARS exchange-rate moves. The UI is available in es/en/pt/fr/de, works offline (queued writes) and targets WCAG 2.1 AA. Docs are in Spanish under [`docs/`](docs/).

---

## Qué hace

| Área | Resumen | Documentación |
|---|---|---|
| Catálogos oficiales | 78 catálogos generados offline (No-Intro, Redump, Wikipedia, consolevariations, Open Library). Búsqueda global con filtros facetados, ediciones, fuentes por ítem, fotos espejadas en disco, edición admin. | [Guía](docs/USER_GUIDE.md#catálogos), [Catálogos](docs/CATALOGS.md) |
| Colecciones | Alta simple o avanzada, partes y estado por parte, autenticidad, medio de compra, fotos por parte, un ejemplar en varias colecciones, "Incompleto" / "A mejorar". | [Guía](docs/USER_GUIDE.md#colecciones) |
| Wishlist | Precio máximo, avistamientos, "ya lo conseguí", aviso de otra edición, vigilancia de precios, precio global PriceCharting. | [Guía](docs/USER_GUIDE.md#wishlist) |
| Página principal | Resumen, wishlist, escaneos, mayores movimientos, alertas, actividad, valor en el tiempo, calidad de datos. | [Guía](docs/USER_GUIDE.md#página-principal-dashboard) |
| Dólar vs peso | Cotizaciones (oficial, blue, MEP…) y veredicto "movimiento real" vs "movimiento cambiario". | [Guía](docs/USER_GUIDE.md#dólar-vs-peso) |
| Extensión de Chrome | Lee precio/stock de tiendas desde tu navegador y los envía al backend. Solo lectura. | [Extensión](docs/EXTENSION.md) |
| Offline y PWA | Cola de escrituras sin conexión con detección de conflictos; instalable. | [Guía](docs/USER_GUIDE.md#offline) |
| Datos | Importar/exportar JSON y CSV, backups `pg_dump` programables. | [Guía](docs/USER_GUIDE.md#importar-exportar-y-backups) |
| Administración | Usuarios, variables de entorno, herramientas de mantenimiento, deploy. | [Admin](docs/ADMIN.md), [Unraid](docs/DEPLOY_UNRAID.md) |
| API | Grupos de endpoints, autenticación por sesión o token. | [API](docs/API.md) |

Historial de cambios: [`docs/CHANGELOG.md`](docs/CHANGELOG.md). Accesibilidad: [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md).

---

## Arquitectura

```mermaid
flowchart LR
  subgraph Browser["Navegador del usuario"]
    PWA["React PWA<br/>(React Query + cola offline en IndexedDB)"]
    EXT["Extensión Chrome MV3<br/>HOARD Price Watch"]
  end
  NGINX["nginx :80<br/>/api, /uploads, /"]
  FE["frontend<br/>Vite :3000"]
  BE["backend FastAPI :8000<br/>/api/*, /health, /uploads"]
  DB[("PostgreSQL 14<br/>:5432")]
  UP[("volumen uploads<br/>fotos + espejo WebP")]
  CAT["catalogs/*.v1.json<br/>(repo / raw.githubusercontent.com)"]
  FX["dolarapi.com<br/>argentinadatos.com"]
  SHOPS["Tiendas / PriceCharting<br/>(vistas desde tu navegador)"]
  GEN["scripts/gen_catalog<br/>(offline, mensual)"]

  PWA -->|"cookie hoard_session"| NGINX
  EXT -->|"Bearer hoard_… (scope extension)"| NGINX
  NGINX --> FE
  NGINX --> BE
  NGINX --> UP
  BE --> DB
  BE --> UP
  BE -->|"carga de catálogos"| CAT
  BE -->|"cada 6 h"| FX
  EXT -->|"pestaña inactiva"| SHOPS
  GEN -->|"PR mensual"| CAT
```

- **Backend:** FastAPI + SQLAlchemy async + Pydantic v2, Python 3.11 (`backend/`). Al arrancar crea tablas/columnas faltantes, el primer admin y los datos de referencia (`core/bootstrap.py`, `core/reference_data.py`). Los tests corren con pytest (cobertura mínima 85 %).
- **Frontend:** React 18 + Vite + Tailwind/shadcn + React Query + i18next (es, en, pt, fr, de) + PWA (`frontend/`).
- **Extensión:** Chrome MV3 en TypeScript (`extension/`).
- **Generadores de catálogos:** Python solo con stdlib (`scripts/gen_catalog/`); la app nunca consulta las fuentes en runtime.

---

## Inicio rápido

### Docker (desarrollo / pruebas)

```bash
git clone https://github.com/alvarongg/hoard.git && cd hoard
cp .env.example .env
# editar .env: SECRET_KEY (cadena aleatoria larga, `openssl rand -hex 32`) y ADMIN_PASSWORD (≥ 8 caracteres;
# si queda vacía se genera una, ver docs/ADMIN.md)
docker compose up -d --build
```

- App: <http://localhost> (nginx). API bajo <http://localhost/api>. Documentación OpenAPI de FastAPI: <http://localhost:8000/docs> (el puerto 8000 del backend está publicado en `docker-compose.yml`; nginx solo reenvía `/api/`).
- Ingresá con `ADMIN_USERNAME` (por defecto `admin`) y tu `ADMIN_PASSWORD`.
- Para cargar catálogos oficiales desde **Configuración → Catálogos** el backend necesita `CATALOG_LIBRARY_URL` (o un volumen con `catalogs/` en `CATALOG_LIBRARY_DIR`); ver [`docs/ADMIN.md`](docs/ADMIN.md#variables-de-entorno).

### Modo sin internet y scraper opcional

- `OFFLINE_MODE=true` (en `.env`) bloquea todo lo que necesita internet: proveedor online de cotizaciones, biblioteca remota de catálogos, espejo de imágenes y consulta de PriceCharting. El núcleo funciona igual con cotizaciones manuales y precios importados desde archivo.
- El scraper de precios es un servicio aparte y apagado por defecto: `docker compose --profile scraper up -d scraper` (requiere `SCRAPER_API_TOKEN` y `SCRAPER_ALLOWED_HOSTS`; respeta robots.txt y limita la frecuencia por host). El núcleo no depende de él.

### Unraid

Ver [`docs/DEPLOY_UNRAID.md`](docs/DEPLOY_UNRAID.md): clon en `/mnt/user/appdata/hoard`, `docker-compose.yml` local con puerto 8085, rebuild con la imagen `docker:27-cli`, backup previo y E2E con Playwright.

### Tests

```bash
# backend (desde backend/, con el venv del proyecto)
python -m pytest -q && ruff check .
# frontend (desde frontend/)
npm test && npm run lint && npm run lint:i18n
# E2E contra un stack levantado (frontend/)
E2E_USER=admin E2E_PASSWORD=… PLAYWRIGHT_BASE_URL=http://localhost npm run test:e2e
# extensión (desde extension/)
npm run build && npm run lint && npm test
```

El workflow de GitHub Actions `E2E` (`.github/workflows/e2e.yml`) es **solo manual** (`workflow_dispatch`); el día a día se corre en local o en Unraid.

---

## Estructura del repositorio

```
backend/        API FastAPI (api/routes, api/services, api/models, core/, tools/, alembic/, tests/)
frontend/       PWA React (src/pages, src/components, src/offline, public/locales, tests/e2e)
extension/      Extensión Chrome MV3 (src/background, content, popup, options, shared)
catalogs/       Catálogos oficiales *.v1.json + manifest.json
scripts/gen_catalog/   Generadores de catálogos y job mensual (monthly_update.sh)
docs/           Documentación (guía, extensión, catálogos, admin, API, changelog, specs/)
nginx/          Reverse proxy
database/       schema.sql inicial de PostgreSQL
```

Documentos históricos de planificación en la raíz (`PROJECT_STRUCTURE.md`, `PACKAGE_INDEX.md`, `KIRO_HANDOFF.md`) y `docs/DOCKER_ARCHITECTURE.md`, `docs/BRANDING.md` describen el diseño original y pueden no reflejar el estado actual; la referencia vigente son los documentos listados arriba.

## Licencia

Ver [`LICENSE`](LICENSE).
