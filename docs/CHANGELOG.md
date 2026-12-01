# Historial de cambios

Pull requests mergeados en `alvarongg/hoard` (rama `main`), del más antiguo al más nuevo. Fuente: `gh pr list --state merged`. Estado al escribir este documento: `main` en `de974e3` (PR #24).

## 2026-09-14 — Base de la aplicación

| PR | Cambio |
|---|---|
| #1 | Cierre del Bloque 1 (Fase 2 núcleo): build, tests, cobertura e i18n en verde. |
| #2 | Bloque 2 (Fase 3 avanzada): historial de precios, transacciones, estadísticas, gráficos, accesorios, exportar/importar, backups y PWA/offline. |
| #3 | Refuerzo de accesibilidad, suites de auditoría y specs E2E. |
| #4 | Accesibilidad: anuncios para lectores de pantalla en los flujos CRUD. |
| #5 | CI: ejecuta los specs Playwright contra el stack completo (hoy el workflow es solo manual). |
| #6 | Biblioteca de catálogos oficiales y separación Colección / Configuración. |
| #7 | Descarga remota de catálogos oficiales desde el repositorio (`CATALOG_LIBRARY_URL`). |

## 2026-11-30 — Flujo del coleccionista, usuarios y primeros catálogos

| PR | Cambio |
|---|---|
| #8 | Flujo del coleccionista: agregar a colección, wishlist, altas rápidas, pendientes, mantenimiento y precio a pedido. |
| #9 | Cola de sincronización offline (tarea 43). |
| #10 | Deja de versionar la caché de hypothesis. |
| #11 | Backend: ruff en verde. |
| #12 | Administración: usuarios y roles, login con sesión, dólar vs peso, vigilancia de precios con la extensión y catálogos con fotos. |
| #13 | Catálogo Game Boy + Game Boy Color con todas las ediciones. |
| #14 | Catálogo Game Boy Advance con todas las ediciones. |

## 2026-12-01 — Catálogos completos, partes, PriceCharting y dashboard

| PR | Cambio |
|---|---|
| #15 | Catálogo con búsqueda facetada, "volver atrás", ediciones, imágenes offline (espejo) y edición admin. |
| #16 | Juegos de todas las consolas Nintendo, Sega, Sony y SNK. |
| #17 | Catálogos de hardware y accesorios (consolevariations.com, Wikipedia y curado). |
| #18 | Partes y estados por ítem, alta simple y avanzada, fotos por parte y wishlist entre colecciones. |
| #19 | Corrección: los insertos ya no vienen incluidos por defecto en consolas y accesorios. |
| #20 | Fuentes visibles, precio global de PriceCharting para la wishlist, espejo de fotos robusto y partes editables. |
| #21 | Fuentes por ítem, enlaces de PriceCharting y más fotos en los catálogos. |
| #22 | Catálogo de libros de Minotauro sobre J.R.R. Tolkien. |
| #23 | Extensión v0.2.0: datos estructurados, adaptadores por tienda y PriceCharting. |
| #24 | Buscador de colecciones y página principal con wishlist, escaneos y movimientos de precio. |

Las regeneraciones mensuales de catálogos (`catalog/auto-AAAAMM`) se proponen como PR automáticos; ver [`CATALOGS.md`](CATALOGS.md#actualización-mensual).
