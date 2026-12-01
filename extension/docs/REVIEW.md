# Revisión de la extensión HOARD Price Watch (control de precio y stock)

Alcance: `extension/src` de la v0.1.0. Estado al cierre: v0.2.0 (este PR).
Limitación de la revisión: no hay navegador ni acceso estable a las tiendas desde el
entorno de desarrollo (Cloudflare/captchas, sin sesiones). Las fixtures de
`test/fixtures/` son HTML mínimos escritos a mano con la estructura documentada de
cada tienda, **no capturas reales**. Los selectores de cada adaptador hay que
validarlos contra páginas vivas (ver "Pendiente de validar").

## Cómo funciona hoy

- **Alta (picking)**: el popup busca un ítem de la wishlist, inyecta `content.js` y
  el usuario marca nombre → precio → stock. `buildFieldSelector` guarda `css`
  (id estable > data-* > itemprop > aria-label > clases estables > ruta nth),
  `xpath` absoluto, `sample` (texto visto) y `attr` (`content` en meta).
- **Lectura**: el service worker abre la URL en una pestaña inactiva, espera
  `status=complete` (45 s), inyecta `extractInPage` y cierra la pestaña. La cadena es
  css → xpath → texto parecido (Jaccard ≥ 0,6 sobre `sample`); reintenta hasta 15 s
  esperando el precio (SPA).
- **Ciclo**: alarma cada 15 min; el backend decide qué watches están vencidos
  (`due`). Tope de 20 URLs por ciclo, 1 URL por dominio cada 60 s, pausa aleatoria de
  5–15 s, 3 fallos seguidos → backoff de 45 min, login → backoff inmediato.
- **Reporte**: se envían textos crudos (`name_text`, `price_text`, `stock_text`); el
  backend los interpreta (`parse_price`, `parse_stock`). El token vive solo en el
  service worker.

## Problemas encontrados

| # | Sev. | Problema | Estado en 0.2.0 |
|---|------|----------|-----------------|
| 1 | Alta | Solo se leía el elemento marcado: si la tienda cambia el markup el watch muere, aunque la página tuviera JSON-LD/microdata/meta con el precio. | Corregido: `readStructured` lee JSON-LD (`Product`, `ProductGroup`, `AggregateOffer`, `priceSpecification`), microdata `itemprop` y meta `product:price:*`/`og:price:*` en cada revisión, y manda moneda y disponibilidad. |
| 2 | Alta | Precios partidos en varios nodos (Mercado Libre: símbolo + `andes-money-amount__fraction` + `__cents`) se leían como "458.999" sin centavos o con saltos. | Corregido: `moneyText` recompone `$ 458.999,50`. |
| 3 | Alta | Moneda: solo se confiaba en el símbolo del texto; `$` es ambiguo (ARS/USD/MXN…). | Parcial: la moneda de datos estructurados viaja en el texto (`USD 12.34`). El backend solo reconoce USD/ARS/EUR/GBP/JPY/BRL (ver brecha de contrato). |
| 4 | Alta | Varias variantes/precios en una página: el selector podía caer en otra variante y el JSON-LD de un `ProductGroup` mezcla precios. | Corregido: si hay ofertas con precios distintos, el dato estructurado se marca `ambiguous` y manda el elemento marcado. El selector se acota al contenedor estable más cercano (`buildScopedCss`). La URL se guarda con sus parámetros de variante (se quitan solo utm/fbclid/gclid/ref/fragmento). |
| 5 | Alta | Stock: solo lo que el usuario marcaba. Sin señal si no marcó nada, y `OutOfStock` de schema.org no matchea el regex del backend ("out of stock"). | Corregido: disponibilidad estructurada traducida a palabras ("Out of stock"/"In stock"), botón de compra deshabilitado, botones "Agotado"/"Sold out", `p.stock.out-of-stock` de WooCommerce. Las señales de DOM solo se usan si no hay dato estructurado ni selector de stock. |
| 6 | Alta | Cloudflare/captcha se informaba como "selector de precio no encontrado" y se reintentaba cada ciclo. | Corregido: detección (título "Just a moment", `#challenge-form`, Turnstile, reCAPTCHA/hCaptcha, `validateCaptcha`, PerimeterX) → `ok:false` "requiere verificación del navegador", backoff de 3 h para el watch y para todo el dominio. Nunca se intenta resolver. |
| 7 | Alta | MV3: el service worker muere a los ~30 s sin eventos; con espera de 60 s entre URLs del mismo dominio el ciclo se cortaba a mitad. | Corregido: keep-alive (`runtime.getPlatformInfo` cada 20 s) mientras corre un ciclo; el estado ya se guardaba tras cada watch y la alarma retoma lo pendiente. |
| 8 | Media | Watches creados por el backend (PriceCharting) no tienen permiso de host: la lectura falla con "sin permiso" sin forma de concederlo. | Corregido: el popup lista los watches y ofrece "Permitir sitio" (gesto de usuario) cuando falta el permiso. |
| 9 | Media | Si el backend rechazaba la observación (red, 401) el resultado se perdía en silencio. | Corregido: el log muestra "no se pudo informar al backend (…)". |
| 10 | Media | Sin forma de revisar un solo watch ni ver el último resultado/error por watch. | Corregido: popup con último precio/stock/error por watch y botón "Revisar ahora" por watch (ignora `due`/backoff). |
| 11 | Media | Pestañas de lectura podían reproducir audio. | Corregido: se silencian. La pestaña sigue creándose inactiva y se cierra siempre en `finally`. |
| 12 | Media | Un único SPA con carga perezosa solo esperaba el selector de precio. | Corregido: la espera termina también cuando aparece un precio estructurado. |
| 13 | Media | Muchos watches: tope de 20 por ciclo cada 15 min y 60 s por dominio; con 30 watches del mismo dominio un ciclo supera 30 min. | Sin cambio (decisión de diseño): los vencidos se difieren al ciclo siguiente; `deferred` queda en el resumen. Se recomienda que el backend priorice por antigüedad de `last_checked_at`. |
| 14 | Baja | Heurística de login solo por `input[type=password]` o URL con "login". | Ampliada a `sign_in`, `/ap/signin`, `accounts.*`. |
| 15 | Baja | Facebook Marketplace: contenido en SPA con clases hash y login obligatorio sin sesión; no hay JSON-LD fiable. | No soportado de forma específica: depende de la sesión del usuario y de selectores marcados a mano; sin adaptador. Riesgo alto de fragilidad. |
| 16 | Info | Generic Shopify/WooCommerce/Tiendanube/VTEX: los tres primeros publican JSON-LD/microdata/meta (cubiertos por 1); VTEX publica JSON-LD `Product` en la mayoría de los temas. | Cubiertos por la lectura estructurada; fixtures de Woo, Tiendanube (microdata) y Shopify (variantes). |

## Adaptadores incluidos (0.2.0)

Mercado Libre, eBay, Amazon, ZenMarket y PriceCharting (`src/shared/adapters.ts`).
Se usan como respaldo cuando el watch no tiene selector o ya no encuentra el
elemento; los datos estructurados siempre se leen antes. PriceCharting aplica el
contrato "Price-tracking contract" de `CATALOG_FORMAT_V2_1.md`: selectores
preestablecidos, `extra_texts`, y si la página es una lista de resultados abre la
mejor coincidencia (título + consola) y reporta `resolved_url`.

## Pendiente de validar con páginas reales

- Selectores de ZenMarket (markup no documentado: hoy depende sobre todo de JSON-LD).
- Selectores de stock de Mercado Libre y eBay.
- Que `#complete_price .price` etc. de PriceCharting se mantengan (provisto por el contrato).
- Comportamiento real con Cloudflare en PriceCharting desde el navegador del usuario.

## Brechas de contrato con el backend (no se tocó el backend)

1. `ObservationIn` hoy no acepta `extra_texts` ni `resolved_url` (Pydantic los
   ignora): hasta que el otro agente los agregue, PriceCharting solo guardará
   `price_text` (el `cib`).
2. `structured_price_text` y `picked_price_text` se envían como campos extra de
   diagnóstico; el backend los ignora hoy. Si se quiere persistirlos, hay que
   agregarlos al esquema.
3. `parse_price` solo reconoce USD/ARS/EUR/GBP/JPY/BRL por texto; otras monedas
   ISO de JSON-LD (MXN, CLP, COP…) caen al `currency_hint`.
4. `price_text` tiene `max_length=200` y `stock_text` 300; la extensión recorta a esos límites.
5. Para PriceCharting el backend debe aceptar observaciones con `price_text`
   ausente cuando solo vienen `extra_texts`.
