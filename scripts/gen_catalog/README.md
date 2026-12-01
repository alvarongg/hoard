# Generadores de catálogos de videojuegos (offline)

Generan `catalogs/<id>.v1.json` en **formato v2/v2.1** (ver
[`docs/specs/CATALOG_FORMAT.md`](../../docs/specs/CATALOG_FORMAT.md): `schema_version "2.0"`, `kind`, `brand`,
`platform`, `media`, `components`, `release_year`, `images[]`, `sources`, `external_links`). Corren **local o
en Unraid**; la app nunca consulta las fuentes en runtime. Guía general: [`docs/CATALOGS.md`](../../docs/CATALOGS.md).

## Uso

```bash
# Desde la raíz del repo (python3 del sistema, sólo stdlib)
python3 -m scripts.gen_catalog.build --system snes
python3 -m scripts.gen_catalog.build --system all          # todas las plataformas
python3 -m scripts.gen_catalog.build --system all --no-network   # sólo desde .cache
```

Cada corrida escribe el archivo de forma **determinista** (claves ordenadas, UTF-8,
indent 2), recalcula el `checksum` y actualiza `catalogs/manifest.json`
(`updated_at` no cambia si el archivo no cambió). Los ítems descartados y los
campos truncados quedan en `scripts/gen_catalog/.cache/<id>.report.txt`.

## Plataformas (`platforms.py`)

Una entrada por id de catálogo: fuente, nombres de DAT, repos de thumbnails,
sub-plataformas, marca, medio y plantilla de componentes.

| fuente | ids |
|---|---|
| No-Intro | nes, fds, snes (+Sufami Turbo), vb, n64, n64dd, gameboy (GB+GBC), gba, nds, 3ds (3DS+New 3DS), pokemini, sg1000, sms, gg, genesis, 32x, pico, ngp (NGP+NGPC) |
| Redump | gc, wii, segacd, saturn, dreamcast, neogeocd, psx, ps2, ps3, psp |
| Wikipedia | wiiu, switch, switch2, neogeo |
| no generado | vita (ver Lagunas) |

`nes` y `genesis` se **reemplazan** (versión 2.0.0, ids `nointro:<id>:<crc>`); `gameboy` y
`gba` conservan los mismos `external_id`.

## Fuentes

- **No-Intro / Redump**: DATs de
  [libretro-database](https://github.com/libretro/libretro-database)
  (`metadat/no-intro|redump/<Sistema>.dat`) y metadatos por CRC
  (`developer, publisher, releaseyear, releasemonth, genre, serial, franchise`).
  Imágenes de `libretro-thumbnails` (boxart > title > snap). `images[]` lista
  todos los tipos disponibles de la edición exacta (`box_front`, `title_screen`,
  `screenshot`); si no hay, los del mismo juego (`custom_fields.image_match =
  same_game`). Los ítems sin imagen se conservan (la app muestra un marcador y el
  admin puede subir la foto); `--require-image` los descarta. Los listados de GitHub usan `gh auth token`
  o `GH_TOKEN`/`GITHUB_TOKEN` si existen (repos grandes como PS2 no entran en un
  árbol recursivo y se listan carpeta por carpeta).
- **Redump multi-disco**: una entrada por edición; los `Disc N` van a
  `custom_fields.discs` (`disc`, `redump_name`, `crc32`, `serial`) y
  `disc_count`. Un segundo "Disc 1" con otro CRC es otra edición (otra prensada).
  El `external_id` usa el CRC del primer disco (`redump:<id>:<crc>`).
- **Wikipedia** (`wikipedia.py`): tablas "List of … games" por la API
  (`action=parse&prop=wikitext`), `User-Agent` identificado, 1 request cada 1,5 s,
  `maxlag=5` y reintentos con backoff. Imágenes: `prop=pageimages` con
  `pilicense=any` del artículo enlazado (sólo si el enlace es el artículo del
  propio juego), tipo `box_front` (`other` para flyers arcade). Los catálogos de
  Wikipedia pueden tener ítems sin imagen.
  - `wiiu`: sólo filas con `{{dagger}}` (lanzadas en disco). Fechas por región.
  - `switch`: 7 páginas; se omiten filas con la insignia **D** (digital only) y
    las no lanzadas. La tabla no distingue más (puede quedar algún digital sin marcar).
  - `switch2`: la tabla no tiene columna física/digital ni marca Game-Key Card
    (sólo se mencionan en la introducción), por lo que **no** se setea
    `game_key_card` en ningún ítem. Se omiten filas con fecha TBA/futura.
  - `neogeo`: columnas MVS/AES/CD; sólo cartuchos (los CD están en `neogeocd`).

## Exclusiones

Proto, Beta, Demo, Sample, Sampler, Preview, Pre-Release, Trial, Kiosk, Debug, Hack,
Pirate, Aftermarket, Homebrew, BIOS, Test Program, relanzamientos en compilaciones
(Collection, Virtual Console, Switch Online, Classic Mini, Nintendo Power, e-Reader) y
todo lo digital: `(Digital)`, `(PSN)`, `(Download Play)`, eShop, DSiWare/WiiWare,
Satellaview, UMD Video/Music. Los sin licencia (`Unl`) se incluyen con
`custom_fields.unlicensed = true`.

## Cómo agregar una plataforma

1. Agregar una entrada a `PLATFORMS` en `platforms.py` (`_single` o `_multi`) con el
   nombre exacto del DAT (`metadat/<fuente>/<nombre>.dat`) y el repo de thumbnails.
2. Para Wikipedia: entrada con `wiki_page`, páginas en `wikipedia.PAGES` y un parser
   de filas en `wikipedia.ROW_PARSERS`.
3. `python3 -m scripts.gen_catalog.build --system <id>` y probar la importación con el
   `CatalogImportService` del backend (por ejemplo cargando el archivo desde Configuración →
   Catálogos → Importar catálogo en un stack de prueba, o con un script propio que llame al servicio).
4. Agregar/ajustar tests en `backend/tests/unit/test_services/test_catalog_*.py`.

## Actualización mensual (`monthly_update.sh`)

Usa su propio worktree descartable (`/home/kirocrew/workspaces/hoard-wt-monthly`,
creado desde `origin/main` o reseteado a él), borra de `.cache` lo que tenga más de 25
días, corre `--system all` (y `hardware.py` si existe) con tope de 55 min y, si
`catalogs/` cambió, crea la rama `catalog/auto-AAAAMM`, hace commit, `git push -u origin`
y `gh pr create --base main` con una tabla de deltas por catálogo. Nunca mergea.
Sin cambios sale con 0 ("no changes"). Log: `/home/kirocrew/workspaces/hoard-monthly.log`.
El script no se agenda solo: el job mensual lo registra quien lo orquesta.

## Lagunas conocidas

- **vita**: el DAT No-Intro de libretro (`Sony - PlayStation Vita`) sólo contiene
  `.pkg/.vpk` de PSN (digital); no hay volcados de game cards, así que no se genera.
- **nds**: el DAT "Nintendo DSi" de libretro es DSiWare (digital) y se excluye; los
  cartuchos DSi-enhanced están en el DAT de DS.
- libretro-database no publica metadatos (desarrollador, publisher, año, género) para
  los sistemas Redump: sólo `serial`. Quedan nulos, nunca inventados; el enriquecimiento
  con Wikipedia (opcional) no se hizo porque no es barato a esta escala.
- Redump PS3/PSP/PS2 tienen muchos ítems sin imagen en libretro-thumbnails: se incluyen sin foto.

## Catálogos de hardware (`hw-*`)

Un catálogo por plataforma con todas las consolas/portátiles y sus variantes
(modelo, región, color, edición especial, bundle). `kind: console`, id `hw-<plataforma>`,
misma `target_sub_category` que los juegos de la plataforma. Los modelos de una
misma familia comparten `related_items_group` (UUID5 de `hw:<plataforma>:<modelo>`).

```bash
python3 -m scripts.gen_catalog.hardware --system all          # los 28 catálogos
python3 -m scripts.gen_catalog.hardware --system hw-gameboy   # uno solo
python3 -m scripts.gen_catalog.hardware --system all --no-images
```

Solo depende de `build.py` por `_dump` y `_update_manifest`. Las respuestas de la API se cachean en
`scripts/gen_catalog/.cache/wiki/` (ignorado por git); sin red se regenera desde la caché.

Fuentes, por prioridad de ítem:

1. **Curado** `scripts/gen_catalog/hardware/<id>.json` (`source: curated`). Filas
   `{"model", "c" (n.º de modelo o null), "r" (región), "col", "ed", "b" (bundle), "y" (año),
   "d" (fecha completa), "mf", "note", "ref"}`; `ref` por archivo (o por fila). Solo productos
   de retail reales; sin n.º de modelo seguro se deja `c` ausente. Los catálogos agrupan además los
   complementos que no tienen id propio (`hw-nes` incluye Disk System, `hw-n64` el 64DD, `hw-genesis`
   Mega-CD/32X, `hw-snes` Satellaview/Sufami Turbo, `hw-neogeo` Neo Geo CD).
2. **Wikipedia** (`en.wikipedia.org`, API `action=parse&prop=wikitext`, UA propio, ≤1 req/s, `maxlag=5`,
   backoff): tablas de modelos, viñetas en secciones de modelos/colores/ediciones y menciones de códigos
   de modelo de los artículos de `PLATFORMS[<id>]["articles"]`. Un ítem de Wikipedia solo se crea para
   un código no cubierto por el curado; si el curado ya lo tiene, se marca `wikipedia_verified`.
3. **Imágenes**: solo Wikimedia Commons (licencias libres; licencia y autor en `images[].source`).
   Una imagen se asocia si el título del archivo contiene el n.º de modelo (o el nombre del modelo y el
   color) y no es logo/mando/captura/etc. (`title_matches`). Los ítems pueden quedar sin imagen.
4. **consolevariations.com** (fuente primaria, ver abajo). Autorización del sitio comunicada por el usuario
   el 2026-11-30; atribución y link a la ficha en cada ítem. El borrador de solicitud se conserva en
   `hoard-specs/consolevariations-request.md` solo como registro.

Los catálogos `hw-*` y `acc-*` usan `schema_version "2.0"` (`hardware.SCHEMA_VERSION`).

### consolevariations.com (`consolevariations.py`, `consolevariations_build.py`)

Autorización del sitio comunicada por el usuario el 2026-11-30; atribución y link a la ficha en cada ítem
(`custom_fields.source_url`, `custom_fields.attribution`). `robots.txt`: `Crawl-delay: 10` y bots de IA
bloqueados por nombre, por eso el crawler usa solo el UA `hoard-catalog-generator/1.0`, espera ≥ 10 s entre
páginas HTML (≤ 1 req/s al CDN), hace backoff en 429/5xx y se detiene (exit 3) tras 3 × 403/captcha sin
intentar evadirlo.

```bash
python3 -m scripts.gen_catalog.consolevariations crawl  --cache DIR [--brands nintendo,sega,sony,neo-geo]
python3 -m scripts.gen_catalog.consolevariations status --cache DIR
python3 -m scripts.gen_catalog.consolevariations build  --cache DIR      # sin red; reescribe hw-*/acc-*
```

El crawl tarda decenas de horas: correrlo desacoplado (contenedor en Unraid). Es reanudable: salta lo que
ya está en `DIR/items/` salvo que el `lastmod` del sitemap sea más nuevo. Las fotos se guardan en
`DIR/images/<slug>/<n>.webp` como respaldo; los catálogos conservan las URLs originales del CDN (la app las
espeja). `build` mapea la plataforma (breadcrumb) a los ids del contrato (las desconocidas se omiten y se
informan), consolas → `hw-<id>`, mandos/accesorios → `acc-<id>`; prototipos, devkits y kioscos se omiten.
CV es la fuente primaria; las filas curadas/Wikipedia que casan (modelo + color/edición + región) lo enriquecen,
las que no casan se conservan con `custom_fields.unverified = true` si ningún artículo de Wikipedia las
confirma, y las ambiguas llevan `custom_fields.possible_duplicate_of`.

## Legado (Wikidata)

`mapper.py`, `wikidata.py` y `covers.apply_covers` son el generador SPARQL anterior de NES y
Genesis; ya no se usa desde `build.py` (NES/Genesis salen ahora de No-Intro).

## Fuentes, PriceCharting y fotos de respaldo (formato v2.1)

- **`sources`** (catálogo e ítem) e **`images[].page_url`**: DAT de la plataforma y DATs de
  metadatos usados (blob de GitHub de libretro-database), página exacta de cada thumbnail,
  artículo/lista de Wikipedia, ficha de consolevariations y archivo de Commons.
  Hardware/accesorios: `python3 -m scripts.gen_catalog.hwsources` enriquece los `hw-*`/`acc-*`
  existentes sin red ni cambiar ids (y `hardware.finalize` ya lo emite en cada build).
- **PriceCharting** (`pricecharting.py`): `external_links` con la URL candidata (`verified:false`)
  según la regla de `CATALOG_FORMAT_V2_1.md`; plataformas sin slug no llevan link.
- **Fotos de respaldo**, en orden, con `custom_fields.image_match`: `exact` > `same_game` >
  `fuzzy` (normalizador estricto, `fuzzy.py`, mismo repo de thumbnails) > `wikipedia`
  (infobox del artículo, `wikiimages.py`; sólo si es `Infobox video game`, la plataforma figura
  en `platforms` y el título coincide) > `wikidata` (P18/P3383/P154 del artículo aceptado).
  Todo se cachea en `.cache/wikipedia/gameimages.json` y `wikidata-images.json`: el job mensual
  sólo consulta lo que falta (`--no-network` usa sólo caché).

## Libros Minotauro (Tolkien)

`python3 -m scripts.gen_catalog.books [--no-network]` builds
`catalogs/books-minotauro-tolkien.v1.json` (kind `book`, sub-category
Libros → Minotauro) and updates the manifest entry.

- Sources: Open Library (search → works → editions, filtered to publisher
  "Minotauro", ≤ 1 req/s) and Google Books (`inpublisher:minotauro`; skipped
  when the daily quota is exhausted). Responses are cached under
  `scripts/gen_catalog/.cache/books/`, so re-runs and `--no-network` are offline.
- Merge by ISBN-13 (ISBN-10 converted); without ISBN by title+year+format.
- Works (`related_items_group`) come from curated rules in
  `scripts/gen_catalog/books/works.py`; unmatched titles fall back to a
  title-based group (`other-*`).
- The `books/` package takes the place of a `books.py` module; the code lives
  in `books/catalog.py`, `collect.py`, `fetch.py`.
- Tests: `backend/tests/unit/test_services/test_catalog_books.py` (no network).
