# HOARD catalog format v2 + v2.1 (shared contract)

Every official catalog is one JSON file in `catalogs/` plus an entry in
`catalogs/manifest.json` (id, name, description, system, version, item_count,
updated_at, path, checksum `sha256:` of the file bytes). Files are written with
`scripts/gen_catalog/build.py::_dump` (sorted keys, UTF-8, indent 2, trailing
newline) so diffs are reviewable and checksums deterministic.

v2 is a strict superset of v1: old files keep importing. Unknown keys are ignored
by the importer, so generators may add data before the app uses it.

## Envelope

```json
{
  "schema_version": "2.0",
  "entity_type": "catalog",
  "catalog": { ... },
  "items": [ ... ]
}
```

## `catalog`

| key | type | notes |
|---|---|---|
| `id` | str | stable id, also the manifest id (`gameboy`, `snes`, `hw-snes`) |
| `name` | str | display name |
| `system` | str | same as id for platform catalogs |
| `version` | str | semver; bump minor when items change, major when ids change |
| `description` | str | Spanish |
| `kind` | str | `videogame` \| `console` \| `accessory` \| `music_vinyl` \| `music_cd` \| `book` |
| `brand` | str | platform maker for games/consoles (`Nintendo`, `Sega`, `Sony`, `SNK`); label for music; publisher for books |
| `platform` | str \| null | commercial platform name (see table below); null for music/books |
| `media` | str \| null | `cartridge` \| `disc` \| `card` \| `game_key_card` \| `mixed` \| null |
| `components` | list | default part template for items of this catalog (see Components) |
| `source_type` / `source_name` / `source_url` | str | provenance |
| `target_sub_category` | obj | `{"category": "Videojuegos", "sub_category": "<platform>"}` |

Hardware catalogs (`kind: console` or `accessory`) use the **same**
`target_sub_category` as the platform's games, so a "Game Boy" collection can
hold both games and consoles. Category names are Spanish; the main category for
all games, consoles and accessories is `Videojuegos`.

## `items[]`

All v1 keys stay valid (`external_id`, `title`, `subtitle`, `region`,
`language`, `developer`, `publisher`, `manufacturer`, `brand`, `release_date`
ISO `YYYY-MM-DD` only when the full date is known, `variation`,
`variation_details`, `related_items_group` (UUID, same for every edition of one
game/model), `cover_image_url`, `custom_fields`). New in v2:

| key | type | notes |
|---|---|---|
| `release_year` | int \| null | first release year of this edition (filter "año") |
| `country` | str \| null | country of publication, for music/books (filter "país"); games use `region` |
| `images` | list | `[{"url": str, "type": str, "source": str}]`, best first. `type` ∈ `box_front`, `box_back`, `cartridge`, `disc`, `manual`, `title_screen`, `screenshot`, `console`, `photo`, `other` |
| `components` | list \| null | per-item override of the catalog template (e.g. a Switch 2 Game-Key Card) |

`cover_image_url` stays = `images[0].url` for v1 readers.

Region codes: `NA`, `PAL`, `JP`, `BR`, `KR`, `CN`, `TW`, `ASIA`, `RU`, `WORLD`,
joined with `/` for multi-region editions (`NA/PAL`).

Useful `custom_fields` keys (keep names stable, they become filters):
`platform` (sub-platform, e.g. `Game Boy Color`, `New Nintendo 3DS`),
`regions`, `countries`, `languages`, `genre`, `franchise`, `serial`,
`crc32`, `no_intro_name` / `redump_name`, `unlicensed` (bool),
`image_match` (`exact` | `same_game`), `game_key_card` (bool, Switch 2),
`model_number`, `color`, `edition`, `bundle` (hardware), `artist`, `label`,
`format`, `author`, `isbn`.

## Components

A component = one physical part of an owned copy. Template entries:

```json
{"key": "cartridge", "name_es": "Cartucho", "name_en": "Cartridge",
 "role": "primary", "default": true}
```

`role`: `primary` (the thing itself), `packaging`, `documentation`,
`insert`, `accessory`. `default: true` means "normally included".
Exactly one `primary` per template.

Standard templates (use these keys verbatim):

- **videogame / cartridge**: cartridge (primary), box, manual, tray,
  inserts, spine_card, protective_sleeve, registration_card
- **videogame / disc**: disc (primary), case, manual, inserts, spine_card,
  registration_card
- **videogame / game_key_card** (Switch 2 key-card editions):
  game_key_card (primary), case, inserts
- **console**: console (primary), box, manual, inserts, tray, bags,
  warranty_card, power_supply, av_cable, controllers, accessories
- **accessory**: accessory (primary), box, manual, inserts
- **music_vinyl**: record (primary), jacket, inner_sleeve, insert, obi,
  poster, hype_sticker
- **music_cd**: disc (primary), case, booklet, back_inlay, obi, slipcase
- **book**: book (primary), dust_jacket, slipcase, obi, extras

Spanish names: Cartucho, Caja, Manual, Bandeja / protector interno,
Insertos, Spine card / obi, Funda / bolsa, Tarjeta de registro / garantía,
Disco, Estuche, Game-Key Card, Consola, Bolsas, Garantía, Fuente de
alimentación, Cable AV, Controles, Accesorios, Accesorio, Disco de vinilo,
Tapa, Funda interna, Inserto, Obi, Póster, Sticker promocional, Librillo,
Contratapa, Slipcase, Libro, Sobrecubierta, Estuche, Extras.

## Platform names (`platform`, sub-category, catalog id)

| id | platform | source |
|---|---|---|
| nes | NES / Famicom | No-Intro |
| fds | Famicom Disk System | No-Intro |
| snes | SNES / Super Famicom | No-Intro (+ Sufami Turbo as sub-platform) |
| vb | Virtual Boy | No-Intro |
| n64 | Nintendo 64 | No-Intro |
| n64dd | 64DD | No-Intro |
| gc | GameCube | Redump |
| wii | Wii | Redump |
| wiiu | Wii U | Wikipedia (physical only) |
| switch | Nintendo Switch | Wikipedia (physical only) |
| switch2 | Nintendo Switch 2 | Wikipedia (physical only; `game_key_card`) |
| gameboy | Game Boy | No-Intro GB + GBC (sub-platform in custom_fields.platform) |
| gba | Game Boy Advance | No-Intro |
| nds | Nintendo DS | No-Intro DS + DSi |
| 3ds | Nintendo 3DS | No-Intro 3DS + New 3DS |
| pokemini | Pokémon mini | No-Intro |
| sg1000 | SG-1000 | No-Intro |
| sms | Master System | No-Intro |
| gg | Game Gear | No-Intro |
| genesis | Mega Drive / Genesis | No-Intro |
| segacd | Mega-CD / Sega CD | Redump |
| 32x | 32X | No-Intro |
| saturn | Saturn | Redump |
| dreamcast | Dreamcast | Redump |
| pico | Sega Pico | No-Intro |
| neogeo | Neo Geo AES / MVS | Wikipedia |
| neogeocd | Neo Geo CD | Redump |
| ngp | Neo Geo Pocket / Color | No-Intro NGP + NGPC |
| psx | PlayStation | Redump |
| ps2 | PlayStation 2 | Redump |
| ps3 | PlayStation 3 | Redump |
| psp | PSP | Redump (UMD) |
| vita | PS Vita | No-Intro (game cards) |

Hardware catalogs use id `hw-<id>` with the same platform/sub-category.

Never include digital-only releases (`(Digital)`, `(PSN)`, `(Download Play)`,
eShop/PSN-only lists, Satellaview broadcasts, UMD Video/Music).

---

## Addendum v2.1 (fuentes, enlaces externos y contrato de seguimiento de precios)


Backward compatible (`schema_version` stays "2.0"; new keys are optional and the
importer must accept files without them).

### Sources (data provenance) — catalog and item level

```json
"catalog": {
  "sources": [
    {"name": "No-Intro DAT (libretro-database)", "url": "https://github.com/libretro/libretro-database/blob/master/metadat/no-intro/Nintendo%20-%20Game%20Boy.dat", "kind": "data"},
    {"name": "libretro-thumbnails", "url": "https://github.com/libretro-thumbnails/Nintendo_-_Game_Boy", "kind": "image"}
  ]
}
"items[]": {
  "sources": [
    {"name": "Wikipedia: List of Nintendo Switch games", "url": "https://en.wikipedia.org/wiki/List_of_Nintendo_Switch_games", "kind": "data"},
    {"name": "consolevariations.com", "url": "https://consolevariations.com/collectibles/<slug>", "kind": "data"},
    {"name": "Open Library", "url": "https://openlibrary.org/books/OL123M", "kind": "data"},
    {"name": "Wikimedia Commons: File:X.jpg (CC BY-SA 4.0, Autor)", "url": "https://commons.wikimedia.org/wiki/File:X.jpg", "kind": "image"}
  ]
}
```

- `kind` ∈ `data` | `image` | `metadata` (enrichment such as genre/year).
- Every item lists the concrete page/file its data came from when one exists
  (Wikipedia article or list, consolevariations page, Open Library edition,
  No-Intro/Redump DAT file of the platform, the exact thumbnail file page on
  GitHub `https://github.com/libretro-thumbnails/<repo>/blob/master/<kind>/<file>`).
  Image sources also stay in `images[].source` (text) — add `images[].page_url`
  with the human page (GitHub blob / Commons file page).
- Catalog `sources` lists every source used to build the file.

### External links (price tracking)

```json
"items[]": {
  "external_links": [
    {"site": "pricecharting", "url": "https://www.pricecharting.com/game/gameboy/tetris", "verified": false}
  ]
}
```

- Generators emit a **candidate** PriceCharting URL for game, console and
  accessory items: `https://www.pricecharting.com/game/<console-slug>/<title-slug>`
  where `<title-slug>` = lowercase title, `&` → `and`, apostrophes/periods/colons
  removed, every other run of non-alphanumerics → `-`, trimmed. Console slugs
  (NA editions): `nes`, `famicom-disk-system`, `super-nintendo`, `virtual-boy`,
  `nintendo-64`, `gamecube`, `wii`, `wii-u`, `nintendo-switch`, `nintendo-switch-2`,
  `gameboy`, `gameboy-color`, `gameboy-advance`, `nintendo-ds`, `nintendo-3ds`,
  `sega-master-system`, `sega-game-gear`, `sega-genesis`, `sega-cd`, `sega-32x`,
  `sega-saturn`, `sega-dreamcast`, `neo-geo-aes`, `neo-geo-cd`, `neo-geo-pocket-color`,
  `playstation`, `playstation-2`, `playstation-3`, `psp`, `playstation-vita`.
  Region prefixes: PAL editions `pal-<slug>`, Japan `jp-<slug>`
  (e.g. `pal-gameboy`, `jp-super-famicom` for SNES JP, `jp-nintendo-64`).
  Use `famicom` / `jp-famicom` for Famicom-only releases. Platforms without a known
  slug get no link. `verified: false` always (the browser extension verifies it).
- The search fallback the app/extension may use:
  `https://www.pricecharting.com/search-products?type=prices&q=<urlencoded title + platform>`.

### Price-tracking contract (backend ↔ extension)

PriceCharting is behind a Cloudflare JS challenge: the server must NOT fetch it
(no bypass attempts). Global price is read by the browser extension from the
user's own browser, like any other shop.

- When a catalog item is added to ANY wishlist, the backend creates (idempotent)
  a price watch with `source = "pricecharting"` on that wishlist entry, using the
  item's PriceCharting link (or the search URL if none), and with preset
  selectors (no user picking):
  `{"name": {"css": "h1#product_name"}, "price": {"css": "#complete_price .price"},
    "extra": {"loose": {"css": "#used_price .price"}, "cib": {"css": "#complete_price .price"},
              "new": {"css": "#new_price .price"}, "graded": {"css": "#graded_price .price"},
              "box_only": {"css": "#box_only_price .price"}, "manual_only": {"css": "#manual_only_price .price"}}}`
  plus `"adapter": "pricecharting"`. When the item leaves every wishlist the
  watch is disabled (kept for history). It is tracked at most once a day.
- Watch selectors accept the extra keys `extra` (map key → selector) and
  `adapter` (string) in addition to `name`, `price`, `stock`. Size cap 8 KB.
- Observations accept `extra_texts: {"loose": "$12.34", ...}` (≤ 20 keys, each
  ≤ 200 chars) and an optional `resolved_url` (when the extension followed the
  search page to the product page). The backend parses each text (USD), stores
  them, records the `cib` (else `loose`) as the main price, and when
  `resolved_url` differs it updates the item's PriceCharting link and marks it
  `verified: true`.
- Extension adapter `pricecharting`: if the page is a search result list, open the
  best match (title + console) and report `resolved_url`; read all `extra`
  selectors; Cloudflare challenge page or login → report `ok:false` with
  "requiere verificación del navegador" and back off; never try to solve it.
