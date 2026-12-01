# Catálogos oficiales de H.O.A.R.D.

Esta carpeta contiene los **catálogos maestros versionados** que la app descubre y carga (Configuración → Catálogos → Catálogos oficiales). Un [`manifest.json`](manifest.json) indexa los catálogos y cada catálogo vive en su archivo `<id>.v1.json`. Hoy: 78 catálogos (32 de juegos, 28 de consolas `hw-*`, 17 de accesorios `acc-*` y 1 de libros) con 75 273 ítems.

- Formato (v2 + addendum v2.1): [`../docs/specs/CATALOG_FORMAT.md`](../docs/specs/CATALOG_FORMAT.md)
- Fuentes, generación, actualización mensual y cómo agregar plataformas: [`../docs/CATALOGS.md`](../docs/CATALOGS.md)
- Detalle de los generadores: [`../scripts/gen_catalog/README.md`](../scripts/gen_catalog/README.md)

**No edites estos archivos a mano.** Se generan sin conexión con `python3 -m scripts.gen_catalog.build --system <id>` (juegos), `…hardware` (consolas y accesorios) y `…books` (libros), de forma determinista (claves ordenadas, UTF-8, indent 2). La app nunca consulta las fuentes en runtime, y una regeneración mensual propone los cambios como PR.

## Índice: `manifest.json`

```json
{
  "schema_version": "1.0",
  "catalogs": [
    {
      "id": "32x",
      "name": "Sega 32X",
      "description": "Todas las ediciones físicas de 32X",
      "system": "32x",
      "version": "1.1.0",
      "item_count": 56,
      "updated_at": "2026-12-01T03:45:10Z",
      "path": "32x.v1.json",
      "checksum": "sha256:<hex del archivo>"
    }
  ]
}
```

`checksum` es el SHA-256 de los bytes del archivo; la carga remota (`CATALOG_LIBRARY_URL`) lo valida antes de importar. `version` sube la menor cuando cambian ítems y la mayor cuando cambian los ids.

## Archivo de catálogo (resumen)

```json
{
  "schema_version": "2.0",
  "entity_type": "catalog",
  "catalog": {
    "id": "gameboy", "name": "…", "system": "gameboy", "version": "…",
    "kind": "videogame", "brand": "Nintendo", "platform": "Game Boy", "media": "cartridge",
    "components": [ { "key": "cartridge", "role": "primary", "default": true, "…": "…" } ],
    "sources": [ { "name": "…", "url": "…", "kind": "data" } ],
    "target_sub_category": { "category": "Videojuegos", "sub_category": "Game Boy" }
  },
  "items": [
    {
      "external_id": "nointro:gbc:<crc>",
      "title": "…", "region": "NA", "release_year": 1989,
      "related_items_group": "<uuid de las ediciones del mismo juego>",
      "images": [ { "url": "…", "type": "box_front", "source": "…", "page_url": "…" } ],
      "sources": [ ], "external_links": [ { "site": "pricecharting", "url": "…", "verified": false } ],
      "custom_fields": { "platform": "Game Boy Color", "genre": "…" }
    }
  ]
}
```

Reglas de contenido: `release_date` solo con fecha completa conocida (nunca inventada); los grados de condición, precios y valor **no** van en el catálogo (son estado del ejemplar y viven en `collection_items`); lo digital (PSN, eShop, DSiWare…) queda fuera. Todas las claves y sus valores permitidos están en la especificación enlazada arriba.
