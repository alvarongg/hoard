# Generadores de catálogos de videojuegos (offline)

Generan `catalogs/<id>.v1.json` en **formato v2** (ver
`hoard-specs/CATALOG_FORMAT_V2.md`: `schema_version "2.0"`, `kind`, `brand`,
`platform`, `media`, `components`, `release_year`, `images[]`). Corren **local o
en Unraid**; la app nunca consulta las fuentes en runtime.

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
3. `python3 -m scripts.gen_catalog.build --system <id>` y probar la importación:
   `cd backend && PYTHONPATH=. python ../../hoard-import-probe.py ../catalogs/<id>.v1.json`.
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
- El importador del backend aún acepta sólo `schema_version "1.0"` y archivos ≤ 10 MB
  (`nes`, `nds`, `psx` y `ps2` los superan): hay que ampliarlo del lado de `backend/api`.

## Legado (Wikidata)

`mapper.py`, `wikidata.py` y `covers.apply_covers` son el generador SPARQL anterior de NES y
Genesis; ya no se usa desde `build.py` (NES/Genesis salen ahora de No-Intro).
