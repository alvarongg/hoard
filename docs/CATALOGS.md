# Catálogos oficiales

Los catálogos oficiales son archivos JSON versionados en [`catalogs/`](../catalogs/) con un índice [`catalogs/manifest.json`](../catalogs/manifest.json). Se generan **sin conexión** con los scripts de [`scripts/gen_catalog/`](../scripts/gen_catalog/README.md) y la app solo los **carga** (Configuración → Catálogos → Catálogos oficiales). La app nunca consulta las fuentes en tiempo de ejecución.

Estado actual del `manifest.json`: **78 catálogos y 75 273 ítems**.

| Tipo | Ids | Catálogos | Ítems | Fuente principal |
|---|---|---:|---:|---|
| Juegos (`kind: videogame`) | `nes`, `snes`, `gameboy`, `psx`, `ps2`… (tabla abajo) | 32 | 74 451 | No-Intro, Redump, Wikipedia |
| Consolas (`kind: console`) | `hw-<plataforma>` | 28 | 474 | consolevariations.com, Wikipedia, curado |
| Accesorios (`kind: accessory`) | `acc-<plataforma>` | 17 | 151 | consolevariations.com, Wikipedia, curado |
| Libros (`kind: book`) | `books-minotauro-tolkien` | 1 | 197 | Open Library, Google Books |

## Formato

El contrato completo (envelope, `catalog`, `items[]`, componentes por tipo, nombres de plataforma, fuentes, enlaces externos y contrato de precios) está en [`specs/CATALOG_FORMAT.md`](specs/CATALOG_FORMAT.md), que unifica v2 y el addendum v2.1. Puntos clave:

- Envelope `{"schema_version": "2.0", "entity_type": "catalog", "catalog": {…}, "items": […]}`. Es un superconjunto de v1: las claves desconocidas se ignoran y los archivos viejos siguen importándose.
- `catalog`: `id`, `name`, `system`, `version` (semver), `description`, `kind`, `brand`, `platform`, `media`, `components` (plantilla de partes), `sources` y `target_sub_category`.
- Ítem: `external_id` (clave natural para deduplicar, por ejemplo `nointro:<id>:<crc>`), `title`, `region`, `release_date` (solo si la fecha completa es conocida, **nunca inventada**), `release_year`, `country`, `related_items_group` (agrupa las ediciones de un mismo juego/modelo), `images[]` (`url`, `type`, `source`, `page_url`), `components`, `sources`, `external_links` y `custom_fields`.
- **Lo que no va en el catálogo**: condición, precio pagado y valor. Es estado del ejemplar del usuario.
- El `manifest.json` lista por catálogo `id`, `name`, `description`, `system`, `version`, `item_count`, `updated_at`, `path` y `checksum` (`sha256:` del archivo); la carga remota valida el checksum de cada archivo.
- Archivos deterministas (claves ordenadas, UTF-8, indent 2) para que los diffs sean revisables.

## Fuentes por catálogo

Cada catálogo e ítem registra su procedencia en `sources` (visible en la ficha). Los DATs son de [libretro-database](https://github.com/libretro/libretro-database) (`metadat/no-intro` y `metadat/redump`) y las imágenes de [libretro-thumbnails](https://github.com/libretro-thumbnails); los datos de contexto (desarrollador, editor, año, género, serial) salen de los metadatos por CRC de libretro cuando existen.

| Id | Catálogo | Ítems | Fuente de datos |
|---|---|---:|---|
| `nes` | NES / Famicom | 5 980 | [No-Intro](https://no-intro.org/) vía libretro |
| `fds` | Famicom Disk System | 632 | No-Intro |
| `snes` | SNES / Super Famicom (+ Sufami Turbo) | 3 270 | No-Intro |
| `vb` | Virtual Boy | 28 | No-Intro |
| `n64` | Nintendo 64 | 1 986 | No-Intro |
| `n64dd` | 64DD | 7 | No-Intro |
| `gameboy` | Game Boy + Game Boy Color | 3 405 | No-Intro |
| `gba` | Game Boy Advance | 2 964 | No-Intro |
| `nds` | Nintendo DS (cartuchos, incl. DSi-enhanced) | 7 428 | No-Intro |
| `3ds` | Nintendo 3DS + New 3DS | 2 068 | No-Intro |
| `pokemini` | Pokémon mini | 35 | No-Intro |
| `gc` | GameCube | 1 906 | [Redump](http://redump.org/) vía libretro |
| `wii` | Wii | 3 636 | Redump |
| `wiiu` | Wii U (solo disco) | 211 | Wikipedia: [List of Wii U games](https://en.wikipedia.org/wiki/List_of_Wii_U_games) |
| `switch` | Nintendo Switch (solo físicos) | 4 359 | Wikipedia: [List of Nintendo Switch games](https://en.wikipedia.org/wiki/List_of_Nintendo_Switch_games) (7 páginas) |
| `switch2` | Nintendo Switch 2 | 772 | Wikipedia: [List of Nintendo Switch 2 games](https://en.wikipedia.org/wiki/List_of_Nintendo_Switch_2_games) |
| `sg1000` | SG-1000 | 206 | No-Intro |
| `sms` | Master System / Mark III | 585 | No-Intro |
| `gg` | Game Gear | 475 | No-Intro |
| `genesis` | Mega Drive / Genesis | 1 841 | No-Intro |
| `segacd` | Mega-CD / Sega CD | 430 | Redump |
| `32x` | 32X | 56 | No-Intro |
| `pico` | Sega Pico | 337 | No-Intro |
| `saturn` | Saturn | 1 930 | Redump |
| `dreamcast` | Dreamcast | 1 386 | Redump |
| `neogeo` | Neo Geo AES / MVS (cartuchos) | 148 | Wikipedia: [List of Neo Geo games](https://en.wikipedia.org/wiki/List_of_Neo_Geo_games) |
| `neogeocd` | Neo Geo CD | 110 | Redump |
| `ngp` | Neo Geo Pocket + Color | 112 | No-Intro |
| `psx` | PlayStation | 9 303 | Redump |
| `ps2` | PlayStation 2 | 11 029 | Redump |
| `ps3` | PlayStation 3 | 4 441 | Redump |
| `psp` | PSP (UMD) | 3 375 | Redump |

- **Consolas y accesorios** (`hw-*`, `acc-*`): fuente primaria [consolevariations.com](https://consolevariations.com/) (con atribución y enlace a la ficha en cada ítem), enriquecida por Wikipedia (tablas de modelos de los artículos de cada plataforma) y por un listado curado en `scripts/gen_catalog/hardware/<id>.json`. Las fotos salen solo de Wikimedia Commons (licencia y autor en `images[].source`) o de las fichas de consolevariations.
- **Libros** ([`books-minotauro-tolkien`](../catalogs/books-minotauro-tolkien.v1.json)): ediciones de Minotauro sobre J.R.R. Tolkien, desde [Open Library](https://openlibrary.org/) (≤ 1 req/s) y [Google Books](https://developers.google.com/books) (`inpublisher:minotauro`), unidas por ISBN-13.
- **PriceCharting**: los ítems de juegos, consolas y accesorios llevan en `external_links` una URL **candidata** (`verified: false`); la extensión la verifica al leer la página.
- **Fotos de respaldo** cuando no hay miniatura exacta, en orden (`custom_fields.image_match`): `exact` → `same_game` → `fuzzy` → `wikipedia` (infobox) → `wikidata` (P18/P3383/P154).
- **Exclusiones**: prototipos, betas, demos, samples, hacks, piratas, homebrew, BIOS, relanzamientos en compilaciones y todo lo digital (PSN, eShop, DSiWare/WiiWare, Satellaview, UMD Video). Los sin licencia se incluyen con `custom_fields.unlicensed = true`.
- **Lagunas conocidas**: `vita` no se genera (el DAT de libretro solo trae contenido digital); los catálogos Redump no tienen desarrollador/editor/año (libretro solo publica `serial`) y quedan nulos; PS2/PS3/PSP tienen muchos ítems sin foto.

## Cómo generar

Desde la raíz del repo, con el `python3` del sistema (solo biblioteca estándar):

```bash
python3 -m scripts.gen_catalog.build --system snes            # una plataforma
python3 -m scripts.gen_catalog.build --system all             # todas
python3 -m scripts.gen_catalog.build --system all --no-network   # solo desde .cache
python3 -m scripts.gen_catalog.hardware --system all          # consolas y accesorios
python3 -m scripts.gen_catalog.books [--no-network]           # libros
```

Cada corrida reescribe el catálogo de forma determinista, recalcula el `checksum` y actualiza `catalogs/manifest.json`. Los ítems descartados quedan en `scripts/gen_catalog/.cache/<id>.report.txt`. Antes de publicar, verificá que importan (`backend/`: `PYTHONPATH=. python <script-de-import> catalogs/<id>.v1.json`, como en el README del generador) y corré `backend/tests/unit/test_services/test_catalog_*.py`.

Reglas de cortesía de red que respetan todos los generadores: User-Agent `hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)`; Wikipedia ≤ 1 req/s con `maxlag=5`; Open Library y Google Books ≤ 1 req/s; respetar `robots.txt`, 429 y `Retry-After`; nunca evadir Cloudflare, captchas ni logins.

## Actualización mensual

[`scripts/gen_catalog/monthly_update.sh`](../scripts/gen_catalog/monthly_update.sh) regenera todo en un worktree descartable y propone el cambio como PR:

1. `git fetch origin main` y crea/reinicia el worktree `/home/kirocrew/workspaces/hoard-wt-monthly` (variable `HOARD_WT`) sobre `origin/main`.
2. Borra de `.cache` lo que tenga más de 25 días (`HOARD_CACHE_DAYS`).
3. Corre `build --system all` (tope 50 min) y `hardware` (tope 5 min).
4. Si `catalogs/` no cambió, termina con "no changes" (código 0).
5. Si cambió: rama `catalog/auto-AAAAMM`, commit, `git push -u origin` y `gh pr create --base main` con una tabla de deltas por catálogo. **Nunca mergea**: lo revisa una persona.

El log queda en `/home/kirocrew/workspaces/hoard-monthly.log` (`HOARD_LOG`). El script **no se agenda solo**; lo registra quien orquesta el job mensual (por ejemplo un cron en el servidor de CI/automatización). Requiere `git`, `gh` autenticado, `python3` y red.

## consolevariations.com

Fuente primaria de consolas y accesorios. El sitio autorizó su uso (comunicado por el propietario del proyecto el 2026-11-30) y se conserva atribución y enlace a la ficha en cada ítem (`custom_fields.source_url`, `custom_fields.attribution`). Su `robots.txt` pide `Crawl-delay: 10` y bloquea bots de IA por nombre, así que el crawler:

- se identifica solo con el UA `hoard-catalog-generator/1.0`;
- espera ≥ 10 s entre páginas HTML (≤ 1 req/s al CDN) y hace backoff en 429/5xx;
- se detiene (código 3) tras 3 respuestas 403/captcha seguidas, sin intentar evadirlas;
- es reanudable: salta lo ya guardado salvo que el `lastmod` del sitemap sea más nuevo.

```bash
python3 -m scripts.gen_catalog.consolevariations crawl  --cache DIR [--brands nintendo,sega,sony,neo-geo]
python3 -m scripts.gen_catalog.consolevariations status --cache DIR
python3 -m scripts.gen_catalog.consolevariations build  --cache DIR      # sin red; reescribe hw-* y acc-*
```

El crawl tarda decenas de horas: correrlo desacoplado (contenedor en el servidor). Las fotos se guardan en `DIR/images/<slug>/<n>.webp` como respaldo, pero los catálogos conservan las URLs originales del CDN y la app las espeja. `build` mapea la plataforma a los ids del contrato (las desconocidas se omiten y se informan); consolas → `hw-<id>`, mandos y accesorios → `acc-<id>`; se omiten prototipos, kits de desarrollo y kioscos. Las filas curadas o de Wikipedia que no casan con consolevariations se conservan con `custom_fields.unverified = true`, y las dudosas llevan `custom_fields.possible_duplicate_of`.

## Cómo agregar una plataforma

1. Agregar una entrada a `PLATFORMS` en `scripts/gen_catalog/platforms.py` (`_single` o `_multi`) con el nombre exacto del DAT (`metadat/<fuente>/<nombre>.dat`), el repo de thumbnails, marca, medio y plantilla de componentes.
2. Si la fuente es Wikipedia: entrada con `wiki_page`, páginas en `wikipedia.PAGES` y un parser de filas en `wikipedia.ROW_PARSERS`.
3. Agregar la plataforma a `backend/core/reference_data.py` (`PLATFORMS`) para que exista su subcategoría, y a la tabla de nombres de [`specs/CATALOG_FORMAT.md`](specs/CATALOG_FORMAT.md#platform-names-platform-sub-category-catalog-id).
4. Opcional, para consolas: `scripts/gen_catalog/hardware/<id>.json` con las filas curadas y la entrada de `PLATFORMS[<id>]["articles"]`.
5. Generar (`python3 -m scripts.gen_catalog.build --system <id>`), comprobar que importa y agregar o ajustar tests en `backend/tests/unit/test_services/test_catalog_*.py`.
6. Commit del archivo y del `manifest.json`; abrir un PR.

## Libros Minotauro (Tolkien)

`python3 -m scripts.gen_catalog.books` arma `catalogs/books-minotauro-tolkien.v1.json` (subcategoría Libros → Minotauro):

- Open Library (búsqueda → obras → ediciones, filtradas por editorial "Minotauro") y Google Books (se omite si se agotó la cuota diaria). Las respuestas se cachean en `scripts/gen_catalog/.cache/books/`, por lo que `--no-network` funciona sin red.
- Se unen por ISBN-13 (los ISBN-10 se convierten); sin ISBN, por título + año + formato.
- Las obras (`related_items_group`) salen de reglas curadas en `scripts/gen_catalog/books/works.py`; lo que no casa cae en un grupo por título (`other-*`).
- Tests sin red: `backend/tests/unit/test_services/test_catalog_books.py`.

## Cargar catálogos en la app

- **Biblioteca oficial**: Configuración → Catálogos → Catálogos oficiales → **Cargar**. La fuente es local (`CATALOG_LIBRARY_DIR`) o remota (`CATALOG_LIBRARY_URL`, por ejemplo `https://raw.githubusercontent.com/alvarongg/hoard/main/catalogs`, restringida por `CATALOG_LIBRARY_ALLOWED_HOSTS`, con validación de checksum). La carga es idempotente (crea, actualiza u omite por `external_id`) y marca el catálogo como oficial. Luego el espejo de fotos descarga las imágenes en segundo plano.
- **Archivo propio**: Configuración → Catálogos → Importar catálogo (JSON con vista previa; no se marca como oficial). Para agregar ítems a un catálogo existente, un CSV desde la página del catálogo (`POST /api/catalogs/{id}/import-csv`, admin).
