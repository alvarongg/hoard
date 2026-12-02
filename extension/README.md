# HOARD Price Watch (extensión de Chrome, MV3)

Vigila precio y stock de los ítems de la wishlist de HOARD. Abre las URLs que asociaste en
una pestaña inactiva de **tu** navegador (con tus cookies y sesiones), lee tres textos
(nombre, precio, stock) y los envía al backend, que los interpreta. La extensión no
interpreta precios.

- Chrome 116 o superior.
- **ID de la extensión (estable):** `bdbfgefdhpomoooamadlglbchcknmiab`
  (fijado con `manifest.key.b64`; la clave privada está fuera del repo en
  `/home/kirocrew/workspaces/_hoard-keys/extension.pem`).

## Instalar (descomprimida)

```bash
cd extension
npm install
npm run build        # genera dist/
npm run zip          # opcional: hoard-price-watch.zip (requiere `zip`)
```

1. Abrí `chrome://extensions`, activá **Modo desarrollador**.
2. **Cargar descomprimida** y elegí la carpeta `extension/dist`.
3. Para actualizar: reconstruí y pulsá "Recargar" en la misma carpeta. El ID no cambia y
   se conserva el token.

Variables de build: `APP_ORIGIN` y `BACKEND_URL` (default `http://192.168.0.9:8085`; la
app y la API comparten origen y la API vive bajo `/api`). Siempre se permite también
`http://localhost:5173` (desarrollo).

## Vincular con el backend

- **Un click desde la app:** la app llama a
  `chrome.runtime.sendMessage("bdbfgefdhpomoooamadlglbchcknmiab", {type:"link", token, backend})`
  (y `{type:"ping"}` para saber si está instalada y vinculada). Se valida `sender.origin`
  contra `externally_connectable` (`APP_ORIGIN` y `http://localhost:5173`).
- **Manual:** Opciones → URL del backend + token `hoard_...` (scope `extension`) →
  "Probar conexión" (`GET /api/extension/ping`).

El token vive solo en `chrome.storage.local` y lo usa únicamente el service worker. La
página y el content script nunca lo ven.

## Uso

1. Entrá a la página del artículo y abrí el popup → **Vigilar esta página**.
2. Buscá y elegí el ítem de la wishlist. El popup se cierra y la página entra en **modo
   selección** (panel en Shadow DOM):
   1. marcá el **nombre**, 2. marcá el **precio**, 3. marcá el **stock** (o "Omitir").
   Hover resalta, click captura, se muestra el texto leído; podés **Confirmar** o
   **Repetir**. `Esc` cancela. Si la página tiene JSON-LD `Product`, `itemprop`, meta
   `product:price:amount` u `og:title`, se ofrece una sugerencia.
3. Al terminar, el ícono muestra un badge `1`. Abrí el popup, elegí frecuencia y moneda
   y pulsá **Guardar y permitir sitio**: pide el permiso del origen (gesto del usuario) y
   hace `POST /api/extension/watches`.

### Lectura y adaptadores (v0.2.0)

En cada revisión se leen primero los **datos estructurados** de la página (JSON-LD `Product`,
microdata `itemprop`, meta `product:price:*` / `og:*`) y después tu selección (css → xpath →
texto parecido). Si el watch no tiene selector, o ya no lo encuentra, se usa el **adaptador**
de la tienda (`src/shared/adapters.ts`): Mercado Libre, eBay, Amazon, ZenMarket y PriceCharting.
Sus selectores no están validados contra páginas vivas (ver `docs/REVIEW.md`). PriceCharting
usa selectores predefinidos, lee los precios por estado como `extra_texts` y, si la página es
una lista de resultados, abre la mejor coincidencia y reporta `resolved_url`.

Guía completa para usuarios: [`../docs/EXTENSION.md`](../docs/EXTENSION.md).

### Recaptura de campos (v0.4.0)

`{type:"recapture", watchId, url?, field?}` (mensaje externo, solo orígenes de `externally_connectable`) o el botón **Recapturar en la página** / **Elegir …** del popup abren la pestaña del watch e inyectan `content.js`, que muestra el **panel de recaptura** (`src/content/recapturePanel.ts`, Shadow DOM, persistente, arrastrable, minimizable): lista nombre, precio, moneda/separadores, stock y extras con estado, selector, valor leído e interpretación del backend; `Elegir elemento` (`recapturePicker.ts`) con ▲/▼; `Guardar y releer` → `recaptureSave` (service worker → `PUT /api/extension/watches/{id}` + lectura real). La lógica del service worker está en `src/background/recapture.ts` (con E/S inyectable y testeada); la pura en `src/shared/recapture.ts`. Estado persistido en `chrome.storage.local` (`recaptureSession`, `recaptureDraft:<watchId>`). Selectores: `src/shared/selector.ts` prioriza id, `data-*`, `itemprop`, clases semánticas, `:not([attr])`/atributos para desambiguar y solo al final `nth-of-type`; guarda `xpath`, `css2` (respaldo) y `fragile`. Guía: [`../docs/EXTENSION.md`](../docs/EXTENSION.md#recapturar-los-campos-de-un-watch).

**Actualizar la extensión instalada:** `npm run build` (y `npm run zip`), luego `chrome://extensions` → en la tarjeta **HOARD Price Watch** pulsá **Recargar** (si la cargaste descomprimida desde una carpeta nueva: **Quitar** y **Cargar descomprimida** → carpeta `dist`; el ID y el token se conservan porque el ID sale de `manifest.key`). Verificá la versión `0.4.0` en la tarjeta.

### Revisión periódica

- Alarma cada 15 min, al iniciar el navegador y botón **Revisar ahora**. El backend decide
  qué watches están vencidos (`due: true`).
- De a una URL, con pausa aleatoria de 5 a 15 s entre sitios, una sola pestaña inactiva,
  máximo 20 URLs por ciclo y una URL por dominio cada 60 s.
- Por URL espera `status=complete` y hasta 15 s a que aparezca el precio (SPA). Cierra la
  pestaña siempre.
- Error → `{ok:false, error}` (≤500 caracteres). Tras 3 fallos seguidos, el watch no se
  reintenta hasta el siguiente ciclo + 30 min. Si detecta login/captcha ("requiere
  iniciar sesión") aplica ese bloqueo de inmediato.
- Pausa global (popup u Opciones) y log de las últimas 50 lecturas en Opciones.

## Privacidad y permisos

- Permisos: `storage`, `alarms`, `scripting`, `tabs`, `activeTab`. Host del backend en
  `host_permissions`; el resto (`https://*/*`, `http://*/*`) es opcional y se pide por
  sitio al guardar.
- Modo solo lectura: nunca hace clic ni envía formularios en las webs. Durante la
  selección se bloquean los eventos de la página.
- Solo se envían al backend los textos de nombre, precio y stock, no el HTML ni cookies.
- Se abren pestañas reales con tu sesión: las webs ven tu navegador. Usá frecuencias
  razonables.

## Supuestos

- La confirmación final (frecuencia, moneda y permiso del sitio) se hace en el popup, no
  en el panel de la página: `chrome.permissions.request` exige un gesto del usuario en
  una página de la extensión y no está disponible en content scripts.
- El content script se inyecta a pedido con `activeTab`, no en todas las webs.
- Textos de UI solo en español (sin i18n es/en).
- La extensión no trae iconos propios (Chrome usa uno por defecto).
- "Revisar ahora" respeta `due` del backend: no fuerza watches que aún no vencieron.

## Límites conocidos

- Un service worker MV3 puede suspenderse; el ciclo continúa mientras haya actividad de
  APIs de Chrome y se retoma en la siguiente alarma.
- Con "Esperar precio" fijo de 15 s, sitios muy lentos pueden dar falso "selector no
  encontrado".
- Los selectores se rompen si la web cambia su HTML; hay respaldo por xpath y por texto
  parecido, pero puede requerir re-marcar.
- Contenido dentro de iframes o Shadow DOM cerrado de la web no es seleccionable.
- El permiso del sitio hay que concederlo antes de la primera revisión; sin él el watch
  informa "sin permiso para <origen>".
- Chrome no actualiza solo una extensión descomprimida.

## Desarrollo

```bash
npm run build && npm run lint && npm test
```

Estructura: `src/background` (service worker, cliente, planificador, runner),
`src/content` (modo selección), `src/shared` (selectores, extractor, sugerencias),
`src/popup`, `src/options`, `test/` (vitest + jsdom).

## Capturar imágenes (v0.3.0)

Popup → **Capturar imagen** o clic derecho sobre una imagen → **Enviar a HOARD…**. Se elige un ítem de la wishlist (buscador + filtro por colección) y una o varias imágenes de la página; la extensión las descarga con tu navegador y las sube a `POST /api/extension/wishlist/{id}/images` (multipart). El backend las guarda como `unassigned` en el catálogo del ítem.

Descarga: `data:` se decodifica local; `http(s)` con fetch del service worker (cookies + permiso opcional de sitios); si falla, fetch/canvas dentro de la página; `blob:` siempre desde la página. Limitación: el service worker no puede fijar el `Referer` de la página, así que hotlink-protection estricta puede fallar.

Permiso nuevo: `contextMenus`. Hay que **recargar/reinstalar la extensión**.

### Verificación E2E con Chromium real (`e2e/`)

`e2e/recapture.e2e.mjs` carga la extensión real (service worker y content script reales) en Chromium headless con `playwright@1.58.2` y un backend/tienda simulados (`e2e/fakeServer.mjs`). Requiere una copia de `dist/` construida con `APP_ORIGIN=BACKEND_URL=http://127.0.0.1:18085` y `host_permissions` ampliado con `http://127.0.0.1:18086/*` (solo en la copia de prueba), más el HTML de una ficha de tienda (los `<script>` se quitan al servirlo). Ejemplo en el contenedor `mcr.microsoft.com/playwright:v1.58.2-noble`: `EXT_DIR=/work/ext SHOP_HTML=/work/shop.html OUT=/work/out node e2e/recapture.e2e.mjs`.
