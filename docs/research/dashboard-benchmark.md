
# Benchmark: buscador de colección y dashboard de inicio (R2)

Fuentes: páginas y documentación públicas, consultadas el 2026-12-01 (sin scraping
masivo). Lo que no pudimos verificar en una página pública se marca como "no
verificado".

## Qué hace cada herramienta

| Herramienta | Widgets / lógica relevante | Qué tomamos |
|---|---|---|
| **PriceCharting – Collection Tracker / Premium** ([tracker](https://www.pricecharting.com/page/collection-tracker), [premium](https://blog.pricecharting.com/2021/06/premium-collection-features-sort-see.html), [costo vs ganancia](https://blog.pricecharting.com/2022/02/chart-showing-historic-collection-cost.html), [mejoras](https://blog.pricecharting.com/2020/09/collection-tracker-improvements.html)) | Valor de la colección en el tiempo; panel con gráficos por consola/set, tabla de ítems más valiosos y cambio de valor vs. el año anterior; gráfico mensual de lo invertido y la ganancia acumulada; el valor depende de lo "incluido" (suelto / CIB / nuevo / graded). | Gráfico de área "pagado acumulado vs. valor estimado"; valor por resumen de partes (Sellado→nuevo, CIB→CIB, suelto→suelto); ganancia no realizada en %. |
| **CLZ Games / Collectorz** ([clz.com/games](https://clz.com/games), [Check Value](https://clz.com/games/mobile/whatsnew/2024/03/20/clz-games-9-feature-hilite-the-new-check-value-screen), [colecciones](https://clz.com/games/mobile/whatsnew/2024/03/19/clz-games-9-feature-hilite-the-new-collections-tab-bar)) | Valores diarios vía PriceCharting según Loose/CIB/New; estadísticas y totales **por colección**; wishlist y vendidos aparte. | Tarjeta Resumen con totales y desglose por colección; wishlist como widget propio; el valor usa el mismo estado de partes. |
| **Discogs** ([colección](https://www.discogs.com/about/features/collection), [ventas](https://www.discogs.com/about/features/sales-history/)) | Valor de colección como mínimo / mediana / máximo calculado con ventas recientes; "último ítem agregado". | Mostrar el valor con su fuente (PriceCharting / observado / pagado) en vez de una cifra opaca; "agregados recientemente" en Actividad. Min/med/max no aplica: PriceCharting da un precio por estado, no un rango. |
| **Keepa / CamelCamelCamel** ([comparativa](https://www.cloudspress.com/keepa-vs-camelcamelcamel-which-amazon-price-tracker-is-better/), [alertas](https://profitpath.com/en/blog/how-to-set-up-amazon-price-alerts-with-keepa)) | Alertas por precio objetivo absoluto, por % de baja o rango; disponibilidad (back in stock); gráfico histórico por producto. | Alertas: precio bajo el objetivo (`max_price`), vuelve el stock, mínimo histórico nuevo, watch fallando. Notificación externa (mail/push) queda fuera: solo lista in-app. |
| **VGCollect, GameEye, Retro Game Collection, Gamevaro, MyGameCollection** ([VGCollect](https://vgcollect.com/), [GameEye](https://apps.apple.com/us/app/gameye/id1105342771), [Retro Game Collection](https://apps.apple.com/us/app/retro-game-collection-tracker/id6759779934), [Gamevaro](https://play.google.com/store/apps/details?id=com.gamevaro.app)) | Progreso de completitud por consola/set, wishlist, valor de mercado y "precios que se mueven", filtros/orden/agrupación extensos sobre la lista. | Progreso hacia la meta de cada colección; buscador con filtros y facetas (el valor diferencial de estas apps es el filtrado rápido). |
| **Backloggd / HowLongToBeat** ([roadmap](https://backloggd.com/roadmap/)) | Centrados en backlog/juego, no en valor. Dashboard = listas y actividad reciente. | Solo la idea de "actividad reciente" como feed; el resto no aplica a una colección física. |

No verificado (sin página pública accesible sin cuenta): el detalle exacto de los
"biggest movers" de PriceCharting y de los paneles de GameEye/VGCollect. Para
"movimientos" nos guiamos por la lógica pública de Keepa/Camel (variación % sobre
una ventana) y por el análisis ya existente de HOARD (real vs. tipo de cambio).

## Búsqueda y filtros (patrón común)

CLZ, GameEye y MyGameCollection ofrecen texto libre + filtros por plataforma,
región, condición, completitud, año y rango de precio, orden y vista lista/grilla.
Discogs agrega orden por valor. Usamos: texto, facetas con conteo, vista grilla/lista,
estado en la URL (compartible) y orden por valor / variación.

## Lo que implementamos y por qué

1. **Buscador global** (`/mis-items`, caja en el encabezado): texto sobre
   título/edición/notas/tags; filtros por colección, tipo, plataforma, región, país,
   año, condición, partes, autenticidad, Incompleto / A mejorar, origen de compra,
   pagado, valor, fecha de adquisición, con fotos; facetas con conteo; orden;
   paginación; URL como estado. Es lo que más repiten las apps de colección.
2. **Dashboard** de 8 widgets, cada uno con "ver todo":
   - Resumen (pagado vs. valor, ganancia %, meta por colección): PriceCharting + CLZ.
   - Wishlist (ofertas bajo el objetivo, más cerca): Keepa/Camel.
   - Últimos escaneados y próximo chequeo: específico de HOARD (extensión).
   - Movimientos 7/30/90 d con sparkline y veredicto real-vs-tipo-de-cambio: Keepa
     (% de variación) + análisis propio, relevante por el dólar en Argentina.
   - Alertas descartables (solo in-app).
   - Actividad reciente: Discogs/CLZ ("recién agregado").
   - Valor en el tiempo USD/ARS: PriceCharting.
   - Calidad de datos: específico de HOARD (ítems sin foto, catálogo editado,
     filas de hardware sin verificar, solo admin).
3. **Valor de un ítem**: último precio PriceCharting según resumen de partes; si no
   hay, último precio observado en un watch; si no hay, lo pagado. Cada cifra expone
   su fuente para no mezclar estimaciones con datos duros.
