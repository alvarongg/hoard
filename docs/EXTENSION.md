# Extensión de Chrome — HOARD Price Watch

Extensión MV3 (v0.4.0, Chrome 116 o superior) que vigila **precio y stock** de los ítems de tu wishlist. Abre las páginas que asociaste en una pestaña inactiva de **tu** navegador (con tus cookies y sesiones), lee tres textos (nombre, precio y stock) y los envía al backend, que los interpreta y guarda el historial. El servidor nunca visita las tiendas ni PriceCharting.

Código en [`extension/`](../extension/); resumen técnico en [`extension/README.md`](../extension/README.md) y revisión de diseño en [`extension/docs/REVIEW.md`](../extension/docs/REVIEW.md).

## Instalar

```bash
cd extension
npm install
npm run build    # genera extension/dist/
npm run zip      # opcional: extension/hoard-price-watch.zip (requiere el comando `zip`)
```

1. Abrí `chrome://extensions` y activá **Modo desarrollador**.
2. **Cargar descomprimida** y elegí la carpeta `extension/dist`.
3. Para actualizar: volvé a ejecutar `npm run build` y pulsá "Recargar" en la tarjeta de la extensión. El ID (`bdbfgefdhpomoooamadlglbchcknmiab`, fijado con `manifest.key.b64`) y el token se conservan. Chrome no actualiza solo una extensión descomprimida.

Variables de build: `APP_ORIGIN` y `BACKEND_URL` (por defecto `http://192.168.0.9:8085`; la app y la API comparten origen y la API vive en `/api`). Siempre se permite también `http://localhost:5173`. Ejemplo para otro servidor:

```bash
APP_ORIGIN=https://hoard.ejemplo.com BACKEND_URL=https://hoard.ejemplo.com npm run build
```

> El botón "Descargar la extensión" de **Configuración → Extensión** apunta a `/downloads/hoard-price-watch.zip`. Esa carpeta (`frontend/public/downloads/`) está en `.gitignore`: hay que copiar ahí el zip generado (`cp extension/hoard-price-watch.zip frontend/public/downloads/`) en cada servidor.

## Vincular con tu cuenta

La extensión se autentica con un **token de API** `hoard_…` con alcance `extension`, que solo puede usar `/api/extension/*` y `/api/auth/me`.

- **Un click desde la app**: Configuración → Extensión → ponele un nombre a la clave → **Crear clave** → **Vincular la extensión**. La app envía el token a la extensión (`chrome.runtime.sendMessage`), que valida que el origen de la app sea uno de los permitidos (`externally_connectable`). El token se muestra una sola vez; revocalo desde la misma pantalla si perdés el equipo.
- **Manual**: Opciones de la extensión → URL del backend + token → **Probar conexión** (`GET /api/extension/ping`).

El token vive solo en `chrome.storage.local` y lo usa únicamente el service worker; la página y los content scripts nunca lo ven.

## Vigilar una página

1. Entrá a la página del artículo (por ejemplo una publicación de Mercado Libre) y abrí el popup → **Vigilar esta página**.
2. Buscá y elegí el ítem de tu wishlist. La página entra en **modo selección** (panel en Shadow DOM): marcá el **nombre**, el **precio** y el **stock** (o "Omitir"). Hover resalta, click captura y muestra el texto leído; podés **Confirmar** o **Repetir**; `Esc` cancela. Si la página publica datos estructurados se ofrece una sugerencia.
3. Elegí frecuencia y moneda y pulsá **Guardar y permitir sitio**. Chrome pide el permiso del sitio (hay que concederlo antes de la primera revisión) y se crea el watch (`POST /api/extension/watches`).

El popup también lista los watches con último precio, stock y error, permite **Revisar ahora** (por watch o todos; ignora el plazo y los backoffs), **Permitir sitio** cuando falta el permiso (por ejemplo en los watches de PriceCharting creados por el backend) y **Pausar/Reanudar** globalmente. En **Opciones** hay un registro de las últimas 50 lecturas.

### Cómo lee

1. **Datos estructurados** (siempre primero): JSON-LD `Product`/`ProductGroup`/`AggregateOffer`, microdata `itemprop` y meta `product:price:*`/`og:price:*`. Si hay ofertas con precios distintos (variantes), se marca ambiguo y se usa el elemento que marcaste.
2. **Tu selección**: selector CSS → XPath → texto parecido al visto cuando marcaste (Jaccard ≥ 0,6).
3. **Adaptador de la tienda** (si el watch no tiene selector o ya no lo encuentra).

Precios partidos en varios nodos (símbolo + parte entera + centavos) se recomponen. El backend interpreta el texto (`parse_price`, `parse_stock`) y reconoce USD, ARS, EUR, GBP, JPY y BRL.

### Adaptadores incluidos

| Adaptador | Sitios |
|---|---|
| `mercadolibre` | `mercadolibre.*`, `mercadolivre.*` |
| `ebay` | `ebay.*` |
| `amazon` | `amazon.*` |
| `zenmarket` | `zenmarket.jp` |
| `pricecharting` | `pricecharting.com` |

Los selectores de los adaptadores se escribieron contra la estructura documentada de cada tienda y **no están validados contra páginas vivas** (ver "Pendiente de validar" en `extension/docs/REVIEW.md`; ZenMarket y el stock de Mercado Libre/eBay son los más inciertos). Cualquier otra tienda funciona con datos estructurados o selección manual.

**PriceCharting** usa selectores predefinidos (sin selección manual): lee los precios por estado (suelto, CIB, nuevo, graduado, solo caja, solo manual) como `extra_texts`; si la página es una lista de resultados, abre la mejor coincidencia (título + consola) y reporta `resolved_url`, con lo que el backend corrige y verifica el enlace del ítem. Se lee una vez por día.

## Recapturar los campos de un watch

Cuando una tienda cambia su diseño o un selector quedó frágil, no hace falta borrar el watch:

1. En la app (ficha del ítem de wishlist → página vigilada, o diálogo **Editar**) pulsá **Recapturar en la extensión** (o **Elegir precio / nombre / stock**). También podés hacerlo desde el popup: **Editar** → **Recapturar en la página** / **Elegir …**.
2. La extensión abre o enfoca una pestaña con la URL del watch y muestra el **panel de recaptura** (Shadow DOM, siempre visible, arrastrable con el mouse o con las flechas del teclado desde la cabecera, minimizable). No se cierra al hacer clic en la página.
3. Por cada campo (nombre, precio, moneda/separadores, stock, extras) ves estado, selector, valor leído e interpretación de la app. **Elegir elemento** activa el modo de selección de ESE campo: resalta con etiqueta y tamaño, clic marca, `Esc` cancela. **▲ / ▼** suben o bajan por el DOM antes de **Usar este elemento**. **Probar** relee y **Restablecer** descarta el cambio.
4. **Guardar y releer** guarda con el historial de configuración y muestra el resultado real; **Cancelar** descarta todo.

Se guarda además un XPath y un segundo selector (`css2`) que la lectura usa si el principal deja de funcionar; un selector basado solo en posiciones se marca **frágil**. Los borradores se guardan en `chrome.storage.local` (`recaptureDraft:<watchId>`) y la pestaña reabre el panel si recarga.

La app habla con la extensión por `externally_connectable` con `{type:"recapture", watchId, url?, field?}`; el service worker valida el origen (solo `APP_ORIGIN` y `http://localhost:5173`), que `watchId` sea un UUID de un watch de tu cuenta, que `url` sea http(s) de hasta 2000 caracteres y que `field` sea `name`, `price`, `stock` o `extra:<clave>`. Si falta el permiso del sitio (una página externa no puede otorgarlo) la pestaña queda abierta y el popup muestra **Permitir sitio y empezar**. Los watches de PriceCharting no se recapturan por selector.

Las cadenas del panel están en español e inglés (según el idioma del navegador); la app web tiene los cinco idiomas.

## Revisión periódica

- Alarma cada 15 minutos, al iniciar el navegador y con **Revisar ahora**. El backend decide qué watches están vencidos (`due`) según su frecuencia (por defecto 360 min; mín. 15 min).
- De a una URL por vez, con pausa aleatoria de 5 a 15 s, una sola pestaña inactiva y silenciada, máximo 20 URLs por ciclo y una URL por dominio cada 60 s. Por URL espera `status=complete` (hasta 45 s) y hasta 15 s a que aparezca el precio. La pestaña se cierra siempre.
- Tras 3 fallos seguidos el watch no se reintenta hasta el ciclo siguiente + 30 min.
- Un service worker MV3 puede suspenderse; mientras corre un ciclo hay un keep-alive y la alarma retoma lo pendiente.

## Qué hace y qué no

- **Solo lectura**: nunca hace clic ni envía formularios en las webs; durante la selección bloquea los eventos de la página.
- **Sin captchas**: si detecta Cloudflare, captcha (reCAPTCHA, hCaptcha, Turnstile, PerimeterX) o login, informa "requiere verificación del navegador / iniciar sesión" y se retira (backoff de 3 h para ese watch y su dominio); **nunca intenta resolverlo ni evadirlo**. Para destrabarlo, abrí la tienda vos mismo en el navegador y resolvé la verificación.
- Solo envía al backend los **textos** de nombre, precio y stock (y la moneda/disponibilidad estructuradas, los precios extra de PriceCharting y la URL resuelta). No envía HTML ni cookies.
- Las webs ven un navegador real con tu sesión: usá frecuencias razonables.

## Permisos

| Permiso | Para qué |
|---|---|
| `storage` | Token, ajustes y registro de lecturas. |
| `alarms` | Ciclo cada 15 minutos. |
| `scripting` | Inyectar el selector y el extractor en la página. |
| `tabs` | Abrir y cerrar la pestaña de lectura. |
| `activeTab` | Inyectar el content script a pedido en la página actual. |
| `host_permissions`: backend | Hablar con la API de HOARD. |
| `optional_host_permissions`: `https://*/*`, `http://*/*` | Se piden **por sitio** al guardar el watch. |
| `externally_connectable` | Solo la app (`APP_ORIGIN` y `http://localhost:5173`) puede vincularla y consultarle si está instalada. |

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| "sin permiso para <origen>" | Falta el permiso del sitio. Popup → **Permitir sitio**. |
| "selector de precio no encontrado" | La tienda cambió su HTML, o es muy lenta (espera fija de 15 s). Volvé a marcar el precio. |
| "requiere verificación del navegador" / "iniciar sesión" | Captcha o login. Abrí la tienda en tu navegador, resolvelo, y usá **Revisar ahora**. |
| "La extensión instalada es anterior a la 0.4.0" al recapturar | Descargá el zip nuevo desde Configuración → Extensión, reemplazá la carpeta y pulsá **Recargar** en `chrome://extensions`. |
| "No detectada" en Configuración → Extensión | No está instalada, o la app corre en un origen distinto de `APP_ORIGIN`: reconstruí con el origen correcto. |
| "No se pudo vincular" | Mismo caso (origen no permitido) o token revocado. Creá otra clave. |
| 401 al probar conexión | Token mal pegado o revocado. |
| El log dice "no se pudo informar al backend" | Red caída o 401. Revisá la URL del backend y el token. |
| Contenido dentro de iframes o Shadow DOM cerrado | No se puede seleccionar; usá datos estructurados si la página los tiene. |
| "Revisar ahora" no revisa un watch | En el popup, "Revisar ahora" por watch fuerza la lectura; el botón global respeta `due`. |

Limitaciones: sin iconos propios, textos de interfaz en español (el panel de recaptura, también en inglés), y no hay adaptador específico para Facebook Marketplace.

## Desarrollo

```bash
cd extension
npm run build && npm run lint && npm test
```

Estructura: `src/background` (service worker, cliente, planificador, runner), `src/content` (modo selección), `src/shared` (selectores, extractor, adaptadores, sugerencias), `src/popup`, `src/options`, `test/` (vitest + jsdom; las fixtures HTML son mínimas escritas a mano, no capturas reales).

Contrato con el backend (observaciones, `extra_texts`, `resolved_url`, selectores `extra`/`adapter`): [`specs/CATALOG_FORMAT.md`](specs/CATALOG_FORMAT.md#price-tracking-contract-backend--extension).
