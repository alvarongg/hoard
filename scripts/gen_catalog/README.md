# Generadores de catálogos (offline)

Generan los archivos de `catalogs/` a partir de **Wikidata vía SPARQL**
(datos estructurados), no scrapeando el HTML de Wikipedia. Corren **local o en
Unraid**; la app nunca consulta la fuente en runtime.

## Uso

```bash
# Desde la raíz del repo
python -m scripts.gen_catalog.build --system nes
python -m scripts.gen_catalog.build --system genesis
python -m scripts.gen_catalog.build --system gameboy   # Game Boy + Game Boy Color (No-Intro)
python -m scripts.gen_catalog.build --system gba       # Game Boy Advance (No-Intro)

# Reconstruir sólo desde la caché en disco (sin red)
python -m scripts.gen_catalog.build --system nes --no-network
```

Cada corrida:
- Consulta el Wikidata Query Service (con caché en `scripts/gen_catalog/.cache/`).
- Escribe `catalogs/<system>.v1.json` de forma **determinista** (claves ordenadas,
  UTF-8, orden estable por `(title, region)`) para diffs revisables.
- Recalcula el `checksum` y actualiza `catalogs/manifest.json`.
- Registra campos faltantes en `scripts/gen_catalog/.cache/<system>.report.txt`.

## Diseño de datos

- Regiones: se derivan del país de "place of publication" (P291) de cada fecha de
  publicación (P577). Mapa país→región en `mapper.py` (`JP`, `NA`, `PAL`, `BR`).
- Campos irresolubles quedan **nulos** (nunca inventados) y van al reporte.
- Condición (CIB/mint) y precios NO se generan: son del ejemplar, no del catálogo.

## Advertencias

- **Términos de uso**: respetar la [política de WDQS](https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service).
  El User-Agent identifica al proyecto; no abusar del endpoint.
- **Fragilidad**: la cobertura de Wikidata para consolas retro es **parcial** y
  cambia con el tiempo. El resultado puede tener menos ítems que la lista
  completa de Wikipedia y faltar regiones. La caché fija el resultado para que el
  PR sea reproducible; regenerá conscientemente.
- Dependencias: sólo stdlib (`urllib`). Sin librerías nuevas de runtime.

## Catálogos desde No-Intro (`gameboy`)

`nointro.py` arma **un ítem por edición** (cada región, revisión y versión es un ítem
distinto) a partir de los DAT No-Intro de
[libretro-database](https://github.com/libretro/libretro-database):

- `metadat/no-intro/<Sistema>.dat`: todas las ediciones conocidas.
- `metadat/{developer,publisher,releaseyear,releasemonth,genre,serial,franchise}/`:
  metadatos por CRC del ROM (los `???` se limpian).
- Imágenes de libretro-thumbnails con coincidencia **exacta** por nombre No-Intro;
  si no hay, la del mismo juego en otra región (`custom_fields.image_match = same_game`).

Se excluyen dumps que no son cartuchos de venta: Proto, Beta, Demo, Sample, Kiosk,
Hack, Pirate, Aftermarket, Homebrew y relanzamientos en compilaciones (Collection,
Virtual Console, Switch Online). Los cartuchos sin licencia (`Unl`) se incluyen con
`custom_fields.unlicensed = true`. Las ediciones de un mismo juego comparten
`related_items_group` (UUID determinista). Las ediciones sin ninguna imagen se
omiten salvo `--keep-imageless`, y quedan en `.cache/<sistema>.report.txt`.

Para agregar otra consola No-Intro, sumá una entrada a `NOINTRO_SYSTEMS` en `build.py`
con el nombre del DAT y del repo de thumbnails.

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

`schema_version` se emite como `"1.0"` hasta que `CatalogImportService.SUPPORTED_VERSIONS` acepte `"2.0"`
(`hardware.SCHEMA_VERSION`). Los campos v2 (`release_year`, `images`, `kind`, `components`) ya van incluidos
y el importador actual los ignora.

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
