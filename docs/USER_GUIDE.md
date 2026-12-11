# 🐉 H.O.A.R.D. — Guía del usuario

Guía de todo lo que se puede hacer en la aplicación. Para instalar y administrar el sistema ver [`ADMIN.md`](ADMIN.md) y [`DEPLOY_UNRAID.md`](DEPLOY_UNRAID.md); para la extensión de Chrome, [`EXTENSION.md`](EXTENSION.md).

Menú principal (barra de navegación): **Inicio · Colecciones · Catálogos · Wishlist · Buscar · Mis ítems · Pendientes · Estadísticas · Accesorios · Configuración**. La búsqueda del encabezado busca en tus ítems.

## Índice

1. [Ingreso y usuarios](#ingreso-y-usuarios)
2. [Configuración](#configuración)
3. [Catálogos](#catálogos)
4. [Colecciones](#colecciones)
5. [Wishlist](#wishlist)
6. [Página principal (dashboard)](#página-principal-dashboard)
7. [Dólar vs peso](#dólar-vs-peso)
8. [Offline](#offline)
9. [Importar, exportar y backups](#importar-exportar-y-backups)
10. [Accesibilidad e idiomas](#accesibilidad-e-idiomas)
11. [Otras secciones](#otras-secciones)

---

## Ingreso y usuarios

- Toda la aplicación requiere sesión. La pantalla de ingreso pide **Usuario** y **Contraseña**. La sesión dura 7 días (cookie `hoard_session`, `HttpOnly`).
- Después de 5 intentos fallidos en 15 minutos (misma IP y usuario) el ingreso se bloquea temporalmente ("Demasiados intentos").
- El primer administrador se crea al arrancar por primera vez (ver [`ADMIN.md`](ADMIN.md#primer-administrador)). Si su contraseña fue generada, la app obliga a cambiarla en el primer ingreso.
- Roles: **Administrador** (todo, incluida la edición de catálogos, la gestión de usuarios, la cotización y el espejo de fotos) y **Usuario** (usa colecciones, wishlist, dashboard y la extensión).
- **Solo lectura** (`viewer`): puede navegar toda la aplicación pero no modificar nada. El servidor responde 403 («Read-only account») a cualquier POST/PUT/PATCH/DELETE salvo cambiar su propia contraseña; no puede crear tokens, disparar sincronizaciones, subir archivos ni ver Usuarios ni Respaldos. La interfaz muestra un aviso «modo solo lectura» y oculta los botones de crear de Colecciones, Wishlist y Proveedores (el resto de las acciones de escritura se rechazan desde el servidor). El administrador asigna este rol al crear o editar un usuario.
- Los usuarios los crea un administrador en **Configuración → Usuarios** con una contraseña temporal (mínimo 8 caracteres); el usuario debe cambiarla al ingresar. Desde la misma tabla el admin cambia el rol, activa/desactiva, restablece la clave o elimina.

## Configuración

Módulo con siete pestañas (`/settings/<pestaña>`); **Usuarios** solo la ve el administrador.

| Pestaña | Qué contiene |
|---|---|
| **General** | Tema (claro, oscuro o automático) e idioma (se guardan en este navegador). **Moneda a mostrar**: Dólares, Pesos argentinos o Ambos. **Tipo de dólar** (oficial, blue, MEP, contado con liqui, mayorista, tarjeta, cripto) y **cotización usada** (compra o venta) con la que se convierten todos los precios. |
| **Mi cuenta** | Tu usuario y rol, cierre de sesión y cambio de contraseña. |
| **Usuarios** (admin) | Alta, rol, activo, restablecer clave, eliminar. |
| **Catálogos** | **Catálogos oficiales** (cargar desde la biblioteca del proyecto), crear catálogo, importar catálogo, **espejo de fotos** (progreso, iniciar/detener, reintentar fallidas), **biblioteca de tipos de parte** y la **estructura** categoría → subcategoría → catálogo. |
| **Datos** | Accesos a Importar, Exportar y Backups. Solo admin: **Borrar toda la colección** (ver abajo). |
| **Extensión** | Estado de la extensión (vinculada / instalada sin vincular / no detectada), descarga, creación y revocación de claves (`hoard_…`) y vinculación con un click. |
| **Cotización** | Última cotización de cada tipo de dólar, botón **Actualizar cotizaciones** (admin) y gráfico del último año. |

## Catálogos

Un **catálogo** describe productos (no tu copia): juegos por plataforma, consolas (`hw-*`), accesorios (`acc-*`) y libros. Vienen unos 78 catálogos oficiales y ~75 000 ítems (ver [`CATALOGS.md`](CATALOGS.md)). Los administradores los cargan desde **Configuración → Catálogos → Catálogos oficiales** (botón **Cargar**: crea, actualiza u omite ítems de forma idempotente) o importan un archivo propio.

### Buscar

- **Búsqueda global** (`Buscar`, `/search`): una caja para todos los catálogos ("Buscar en todos los catálogos…"). La búsqueda tolera errores de tipeo (umbral de similitud configurable, `SEARCH_SIMILARITY_THRESHOLD`).
- **Búsqueda dentro de un catálogo**: en la página del catálogo ("Buscar en este catálogo…"). Desde una colección, la búsqueda se limita a los catálogos asociados a ella (o a los de su subcategoría).
- **Filtros facetados** con conteos: tipo, marca, región, país de publicación, plataforma, variación, editor, desarrollador, género, idioma, sello, formato, rango de años y "solo sin licencia". Orden: título, año (más nuevo/antiguo) o agregados recientemente. Paginación de 48 resultados por página (hasta 120).
- El estado de la búsqueda vive en la URL: el botón **Volver a los resultados** y el botón atrás del navegador conservan filtros y página.

### Ítem de catálogo

- **Ediciones** ("Otras ediciones"): las variantes de un mismo juego/modelo (regiones, revisiones, colores) comparten un grupo y se listan juntas.
- **Fuentes**: cada ítem y catálogo muestra de dónde salen sus datos y fotos (DAT de No-Intro/Redump, Wikipedia, consolevariations.com, Open Library, Wikimedia Commons) con enlaces a la página exacta, más la nota de atribución.
- **Fotos**: galería con los tipos disponibles (caja frente/dorso, cartucho, disco, manual, pantalla de título, captura, consola, foto). Las fotos externas se **espejan en disco** como WebP (máx. 800 px) para verlas sin depender de la fuente; mientras tanto se muestra la original. Un ítem sin foto muestra un marcador y la sugerencia de subir una.
- **Edición (administrador)**: editar título, región, fabricante, editor, desarrollador, variante, detalle de la variante, notas y **enlace de PriceCharting**; **gestionar fotos** (subir varias imágenes o sacarlas con la cámara, elegir tipo, reordenar, borrar). Los campos editados quedan marcados "Editado", sobreviven a una recarga del catálogo oficial y aparecen en el widget de calidad del dashboard.
- **Partes editables** (administrador): cada catálogo trae una plantilla de partes (por ejemplo, cartucho/caja/manual) que se puede cambiar para todo el catálogo o para un ítem concreto. La biblioteca de **tipos de parte** (Configuración → Catálogos) permite agregar, renombrar y borrar tipos propios; los de fábrica y los que están en uso no se pueden borrar.
- **Agregar a colección / Agregar a wishlist** desde la ficha. El aviso de propiedad dice si ya lo tenés en alguna colección.
- **Precio global (PriceCharting)**: ver [Wishlist](#wishlist).

## Colecciones

Una **colección** agrupa tus ejemplares. Tipos: *Categoría única* (restringida a una subcategoría, por ejemplo "Juegos de N64"), *Multi categoría* (temática, por ejemplo "Todo de Zelda") y *Mixta* (sin restricciones). Pueden tener una meta de cantidad de ítems (`goal`), que alimenta el avance del dashboard.

### Totales en la lista de colecciones

Cada tarjeta de `/collections` muestra dos chips con ícono y texto accesible: la **cantidad de ítems** de la colección (incluye ejemplares compartidos con otras colecciones; no cuenta los de la papelera) y la **cantidad de ítems en wishlist** pendientes de esa colección (incluye los de wishlist vinculados a varias colecciones; no cuenta los ya adquiridos ni los de la papelera). El primer chip abre la colección y el segundo abre la colección en su sección de wishlist.

### Tarjetas alineadas

Las tarjetas de colecciones, ítems, wishlist, catálogos y búsqueda comparten una grilla de filas de igual altura: título recortado a 2 líneas, bloque de precio/estado de altura mínima y botones del mismo tamaño siempre al pie. Dentro de una colección, las tarjetas propias y las grises de wishlist usan el mismo tamaño, relleno y ancho de columna.

### Varias subcategorías en una colección de categoría única

Una colección de *Categoría única* puede tener **varias subcategorías de la misma categoría**, por ejemplo "Famicom" y "Famicom Disk System", o "Nintendo Switch 1" y "Nintendo Switch 2". Al crearla, elegí la categoría y marcá las subcategorías (casillas). No se pueden mezclar subcategorías de categorías distintas, y los ítems de otra subcategoría de la misma categoría la agregan automáticamente.

- **Catálogos automáticos.** Al elegir subcategorías, los catálogos activos que existan para ellas se vinculan solos a la colección. El formulario muestra cuáles se van a asignar.
- **Editar después.** En la tarjeta de la colección, el botón *Subcategorías* abre el editor. Al agregar subcategorías se vinculan los catálogos nuevos (sin duplicar los ya vinculados). Debajo del editor podés quitar o agregar catálogos a mano.
- **Quitar una subcategoría** no borra ítems: los ya cargados siguen en la colección y el editor avisa cuántos quedaron fuera. Los catálogos ya vinculados tampoco se desvinculan solos.
- Las colecciones existentes conservan su subcategoría actual (se migra automáticamente).
- **Asignación automática al agregar.** Al agregar un ítem a una colección (o a su wishlist) cuyo catálogo todavía no está vinculado, el catálogo se vincula solo. En *Multi categoría* y *Mixta* basta con eso. En *Categoría única*, si la subcategoría del ítem es de la **misma categoría** que las de la colección, también se agrega esa subcategoría (y los catálogos activos de ella). Un aviso al pie de la pantalla dice qué se asignó, con enlace a la colección. Lo asignado no se quita solo; se puede quitar a mano desde *Subcategorías* y la lista de catálogos.
- **Otra categoría.** Un ítem de otra categoría (por ejemplo un libro en una colección de videojuegos de *Categoría única*) no se agrega: el mensaje indica ambas categorías y *Agregar ítem* ofrece **Convertir la colección a multi-categoría y agregar**, con confirmación. La conversión nunca es automática. En *Agregar ítem* esos ítems se ven deshabilitados con el motivo.
- **Catálogos a mano.** El selector de catálogos de la colección ofrece todos; al vincular uno de otra subcategoría de la misma categoría se agrega también esa subcategoría.
- **Catálogo rápido.** En una colección de *Categoría única*, el catálogo creado con *Nuevo* queda en la subcategoría de la colección.
- **Errores.** Si algo no se puede guardar, el formulario dice por qué y en qué campo, en el idioma elegido.

### Alta de un ejemplar

Desde la colección → **Agregar ítem** se busca en todos los catálogos (el del ítem elegido se asocia solo a la colección) y se elige la edición exacta. Dos modos:

- **Simple**: colección, estado general, autenticidad, medio de compra, precio y moneda, fecha, proveedor, ubicación física y notas. Las partes se crean automáticamente con la plantilla del ítem (las "normalmente incluidas" quedan presentes).
- **Avanzado** ("partes y condición por parte"): además marcás qué partes tenés y la condición de cada una (sellado, mint, near mint, excelente, bueno, regular, malo) y notas por parte.

### Partes y estados

El resumen de la copia se calcula a partir de las **partes** presentes, según su rol en la plantilla:

| Estado | Cuándo |
|---|---|
| Sellado | Todas las partes presentes están selladas (o la condición general es sellado). |
| CIB (completo en caja) | Parte principal + embalaje (+ documentación si la plantilla la tiene). |
| Completo sin manual | Principal + embalaje, falta la documentación. |
| Solo caja / Solo manual | Solo esa parte. |
| Suelto | Solo la parte principal. |
| Parcial | Cualquier otra combinación. |

Este estado también decide qué precio de PriceCharting se usa para valorar la copia (ver [dashboard](#cómo-se-calcula-el-valor)).

### Ítems repetidos y copias

- **Ya lo tenés en otra colección.** Al elegir un ítem en «Agregar ítem», si esa misma edición ya está cargada, aparece un aviso con las copias existentes. «Usar la copia existente» la vincula a la colección actual (una sola copia compartida por ambas, sin duplicar datos). Si preferís otra copia física, seguí con el formulario y se crea una nueva.
- **Copias iguales en una colección.** Cada alta de la misma edición es una copia distinta. En la lista se ven agrupadas en una tarjeta con la marca «×2» y un botón para desplegar cada copia con su estado.
- **Comparar copias.** En la página de cualquiera de las copias aparece «Comparar copias»: una tabla con el estado general y el de cada parte (caja, manual, cartucho/disco, inserts…) lado a lado. Las filas que difieren se resaltan y llevan la etiqueta «Difiere» (no solo color).
- **Editar por copia y por parte.** Cada celda es un selector: cambiás el estado de una copia o de una parte, o la marcás como «Falta». El cambio se guarda al instante.

### Página de una copia: solapas

La página de una copia (en pantallas anchas) tiene una cabecera fija con la portada, el título, las etiquetas de categoría y plataforma, el estado y la ubicación, y cinco solapas. La solapa activa queda en la URL (`?tab=precios`), así que se puede copiar el enlace y sobrevive al recargar. Se navega con las flechas del teclado; en pantallas angostas la lista de solapas se desplaza horizontalmente.

- **General**: comparar copias, datos de la copia, objetivos (con el botón Guardar), partes y su estado, ubicación, etiquetas, campos personalizados, fotos, adjuntos y relaciones.
- **Mantenimiento**: tareas programadas y materiales. La solapa muestra cuántas tareas hay pendientes.
- **Préstamo**: prestar la copia, marcarla devuelta e historial de préstamos. Muestra un contador si hay un préstamo activo.
- **Precios**: precio de compra, precio global de PriceCharting con su gráfico, el enlace de PriceCharting editable y las transacciones con el resumen de inversión.
- **Historial y configuración**: auditoría de cambios, colecciones que contienen la copia y la zona de peligro (eliminar la copia).

### Autenticidad, compra y fotos

- **Autenticidad**: Original, Repro o Bootleg (con notas). Es un filtro de "Mis ítems".
- **Medio de compra**: proveedor registrado (con alta rápida "+ Agregar proveedor"), tienda física, feria/convención, regalo u otro, o un marketplace de la lista de opciones fijas. Se guarda en `acquisition_source` y es filtro.
- **Fotos por parte**: cada foto puede etiquetarse con la parte que muestra (caja, manual, etc.).
- **Un ejemplar en varias colecciones**: desde la página del ítem, "Agregar también a la colección" lo hace miembro de otra colección sin duplicarlo; "Quitar de…" lo saca de una; "Eliminar la copia" lo borra de todas. Los totales de cada colección cuentan al ejemplar una vez en cada una.
- **Incompleto / A mejorar**: marcas para objetivos. *Incompleto* ("quiero completarlo") y *A mejorar* (con las partes a mejorar y la condición objetivo de cada una) muestran insignias en las listas y filtran.
- Cada copia admite historial de transacciones, mantenimiento programado (por ejemplo cambio de batería) y el valor se puede refrescar a pedido.

### Identificación, garantía, documentos y relaciones

- **Serie, lote y región**: cada ejemplar tiene número de serie, lote y región propios (PAL, NTSC-U, NTSC-J…). La región del ejemplar manda sobre la del catálogo en filtros y facetas. El buscador de "Mis ítems" encuentra por serie y lote. Se incluyen en la exportación JSON, en el CSV de la colección (`/api/export/collections/{id}?format=csv`) y en la importación JSON.
- **Garantía**: la ficha tiene fecha de compra y vencimiento de la garantía, con un aviso de estado (vigente, por vencer, vencida). Las garantías que vencen en los próximos 30 días aparecen en las alertas del dashboard y llevan a la ficha.
- **Documentos**: en la ficha, "Documentos" adjunta facturas, manuales o certificados de grading (PDF, JPEG, PNG o WebP). Se guardan en el disco del servidor, bajo `UPLOAD_DIR/_private`, y solo se descargan con la sesión iniciada. Hay vista previa, descarga y borrado. El tamaño máximo es `ATTACHMENT_MAX_MB` (20 MB por defecto) y se valida el contenido del archivo, no solo su extensión.
- **Ítems relacionados**: "Ítems relacionados" vincula esta copia con otras que ya tenés (manual, caja, DLC, consola, accesorio o relacionado) y se ve desde ambas fichas. Las partes de una misma copia (caja y manual en el mismo paquete) siguen en "Partes y estados".

### Buscadores

- **Buscador de colecciones** (`Mis ítems`, `/my-items`, y la caja del encabezado): texto (título, edición, notas o etiquetas), colección, tipo, plataforma, región, país, años, condición, partes, autenticidad, dónde se compró, rangos de pagado y valor en USD, fechas de adquisición, fotos (con/sin) y estado (incompleto, a mejorar). Orden por recientes, título, valor, pagado, variación % o fecha de adquisición; vista grilla o lista; desde cada resultado se puede agregar a otra colección.

## Wishlist

- **Alta**: desde un ítem de catálogo ("Agregar a wishlist") o desde la página de la wishlist. Se define prioridad, urgencia, **precio máximo** y moneda (ARS/USD), condición deseada, si debe estar completo, variante específica y notas de búsqueda.
- **Qué ítem es cada tarjeta**: las tarjetas y fichas de la wishlist, las tarjetas grises de wishlist dentro de una colección, las tarjetas y fichas de ejemplares y los resultados de "Mis ítems" muestran chips con el origen del ítem: **categoría › subcategoría** (por ejemplo "Videojuegos › Nintendo 64"), plataforma o catálogo cuando aportan algo distinto, **región** (por ejemplo "NA"), idioma y año. Las insignias de la wishlist dicen "Prioridad: …" y "Urgencia: …".
- **Avistamientos**: registrás dónde y a qué precio viste el ítem; se calculan agregados (promedio, mínimo y máximo, y cantidad de avistamientos).
- **Varias colecciones, un solo registro**: un ítem de wishlist puede buscarse para varias colecciones. Se registra una vez (si lo agregás de nuevo para otra colección, se suma esa colección al mismo registro). La wishlist muestra las colecciones destino como chips y se filtra por colección. Se editan en "Editar".
- **Dentro de la colección**: el detalle de la colección tiene una sola vista de buscar, filtrar y listar. Los ítems de wishlist de esa colección aparecen ahí como tarjetas grises con la insignia "Wishlist" (se pueden ocultar con la casilla) y llevan al ítem de la wishlist. "Agregar a la wishlist" asigna un ítem de los catálogos de la colección.
- **Adquirido**: hay dos caminos. Con varias colecciones, "Ya lo conseguí" deja elegir en cuál se crea el ejemplar. "Ya lo conseguí" crea el ejemplar en la colección a partir de la wishlist. "Marcar como adquirido" vincula un ejemplar que ya existe. También se puede agregar un ejemplar que ya tenés a la colección de la wishlist.
- **Otra edición**: si ya tenés otra edición del mismo juego/modelo (mismo título o mismo grupo de ediciones), la wishlist y el dashboard lo avisan ("Ya tenés otra edición").
- **Vigilancia de precios**: asociás páginas de tiendas al ítem con la extensión ([`EXTENSION.md`](EXTENSION.md)). La ficha del ítem muestra cada página con último precio, stock, error, historial, **Revisar ahora**, **Pausar/Reanudar** y el veredicto real vs cambiario. Frecuencia por defecto: 360 minutos (mínimo 15, máximo 7 días).
- **Editar una página vigilada**: en cada página de la ficha, **Editar** abre un diálogo con la URL, el nombre, la frecuencia, **qué elementos leer** (selector CSS o XPath de nombre, precio y stock), la **moneda** de los precios de esa página, el **formato de números** y una regex de stock propia. Cada cambio se guarda en el **historial de configuración** (versión, fecha y campos cambiados). Si cambia lo que significa una lectura (URL, selectores, moneda o formato), las lecturas anteriores dejan de mostrarse en gráficos y análisis (siguen en la base y se pueden pedir con `include_stale=true`), y la extensión vuelve a leer la página enseguida. Cambiar solo el nombre, la frecuencia o pausar no invalida nada.
- **Moneda y separadores por página**: la moneda se detecta sola (símbolo o código en el texto, después `priceCurrency` del JSON-LD o la meta de la página, después el valor por defecto de la tienda) y cada lectura guarda cómo se decidió (`manual`, datos de la página, símbolo, tienda). Podés forzarla con **Moneda de los precios de esta página**. El formato de números puede ser automático, `1.234,56` o `1,234.56`. La conversión a USD/ARS usa el servicio de cotizaciones de siempre (respeta `OFFLINE_MODE` y las cotizaciones manuales). Una serie nunca mezcla monedas: el análisis usa la moneda de la última lectura y avisa cuántas lecturas en otra moneda quedaron afuera.
- **Probar la lectura**: en el diálogo, pegá el texto del precio y del stock que muestra la tienda y **Probar** muestra el precio, la moneda (y de dónde salió) y el estado de stock con el motivo, sin guardar nada. En el popup de la extensión, **Editar** de cada página agrega **Probar en la página** (corre el extractor en la pestaña abierta y muestra lo que lee y cómo lo interpreta la app) y **Recapturar en la página** y **Elegir nombre / precio / stock**: abren el mismo panel flotante descrito arriba, directo en el campo elegido.
- **Recapturar los elementos que lee una página** (extensión ≥ 0.4.0): en cada página vigilada de la ficha y en el diálogo **Editar** está **Recapturar en la extensión** (el diálogo agrega **Elegir nombre / precio / stock**). Abre la URL del watch en una pestaña (si editaste la URL en el diálogo, abre esa; se quitan los parámetros de seguimiento y se conservan los de variante, como `color` o `sku`) con un **panel flotante** de la extensión. El panel no se cierra al hacer clic en la página; se arrastra (o se mueve con las flechas del teclado desde su cabecera), se minimiza y recuerda su estado si la página recarga. Lista cada campo con su rol: **Nombre del producto**, **Precio**, **Moneda y separadores** (ISO y `1.234,56` / `1,234.56`), **Stock / disponibilidad** (con regex opcional) y los **Extras** que tenga el watch. Cada campo muestra su estado (✔ configurado, ⚠ sin configurar, ✖ no lee), el selector actual y el **valor que lee ahora** con cómo lo interpreta la app (`$95.000,00 → 95000 ARS`), más **Elegir elemento** (resalta lo que está bajo el cursor, un clic marca, `Esc` cancela), **Probar** y **Restablecer**. Al marcar un elemento ves el valor y el selector generado, y con **▲ / ▼** subís al elemento padre o bajás al hijo antes de **Usar este elemento**. **Guardar y releer** aplica los cambios (versionados en el historial de configuración, invalida las lecturas viejas) y muestra el resultado real de la relectura; **Cancelar** no cambia nada. El selector se genera lo más estable posible (id, `data-*`, `itemprop`, clases semánticas, y recién al final posiciones) y se guardan un XPath y un segundo selector de respaldo; si solo se pudo apoyar en posiciones, el panel avisa que es **frágil**. Los watches de PriceCharting no se recapturan por selector: se corrige su URL. Si la extensión no está instalada, es anterior a 0.4.0 o no está vinculada, la app muestra qué hacer con un enlace a **Ajustes → Extensión**; si falta el permiso del sitio, abrí el popup de la extensión y pulsá **Permitir sitio y empezar**.
- **Stock detectado en texto**: además del botón de compra y de los datos estructurados (JSON-LD `availability` e `inventoryLevel`, `og:availability`, atributos `data-stock`), la extensión busca frases de stock en la página y la app las interpreta en español, inglés, portugués, francés, alemán, italiano y japonés básico. Estados: **En stock**, **Poco stock**, **Última unidad**, **Agotado**, **Preventa** (y la cantidad cuando el texto la dice: «only 2 left», «quedan 2», «nur noch 2», «残り3点»). Cada lectura guarda el estado, la cantidad y **por qué se detectó** (por ejemplo «Texto: only 2 left»), visible en la lista de páginas, en la tabla diaria y en el tooltip del gráfico. Si la tienda usa otra frase, definí una **regex de stock** por página (con un grupo para la cantidad, p. ej. `Restan (?P<qty>\d+) pzs`) y, si querés, el estado fijo cuando coincide. Una página agotada que ya no muestra precio igual registra el stock.
- **Avisos de stock**: el centro de avisos (campana) muestra «última unidad» cuando una página pasa a ese estado y «volvió el stock» cuando pasa de agotado a disponible; cada aviso dura 7 días y enlaza al ítem de la wishlist.
- **PriceCharting (precio global)**: al agregar un ítem a cualquier wishlist el backend crea un watch `pricecharting` (una lectura por día) con selectores predefinidos. El servidor **no** consulta PriceCharting; lo lee la extensión desde tu navegador. La tarjeta "Precio global" muestra el estado (pendiente, verificando en el navegador, error, actualizado), el enlace (verificado o no), el historial y los precios por estado: suelto, completo (CIB), nuevo/sellado, graduado, solo caja, solo manual. Si el enlace del catálogo era un candidato, la extensión lo corrige y lo marca verificado.
- **Corregir la URL de PriceCharting**: PriceCharting tiene una página por edición, versión o consola, y el enlace del catálogo puede apuntar a otra. En la ficha del ítem de catálogo, en tu ejemplar de la colección y en la entrada de wishlist hay un bloque "Página de PriceCharting" con el campo de URL, **Abrir en PriceCharting**, **Buscar en PriceCharting** (por título y plataforma) y **Restablecer**. Pegá la URL correcta (`https://www.pricecharting.com/game/...` o `/console/...`); el servidor solo valida la sintaxis y nunca consulta PriceCharting. Precedencia: ejemplar de la colección > wishlist > catálogo. Un texto indica el origen (catálogo o manual). Al cambiar la URL, el watch apunta a la nueva página, las lecturas anteriores dejan de mostrarse como precio actual (el historial las marca como de la URL previa) y la extensión vuelve a leer desde tu navegador. Bajo el campo se muestra el nombre que la extensión leyó en la página; si no coincide con el ítem aparece un aviso para que verifiques que es el producto correcto. Cada edición del catálogo es un ítem propio, así que cada una tiene su URL. El ejemplar de la colección no tiene lecturas propias: su URL sirve para abrir y confirmar la página.
- **Menor precio avistado (tarjeta y lista de la wishlist)**: cada ítem muestra el **menor precio** entre las páginas vigiladas de tiendas, con el **estado** de esa tienda (condición y completitud), el **stock** (con texto, no solo color), la **tienda**, la **fecha de la lectura** y, si el estado está definido y hay referencia, el **% contra PriceCharting**. "Menor" se compara en USD con tus tasas (las manuales primero, sin internet); se usa la última lectura de cada página, se descartan las agotadas salvo que todas lo estén (entonces se marca "Sin stock en todas las tiendas") y los watches de PriceCharting no cuentan como avistamiento. Si no hay tipo de cambio se muestra el precio original sin convertir, y una moneda supuesta lleva `*`. Con el precio en moneda original se ve el equivalente en USD cuando existe. Un clic en el precio abre el ítem. Si el ítem **no se avistó en ninguna tienda**, se muestra el precio de **PriceCharting** con su ícono (archivo local, sin internet) y la nota "Referencia PriceCharting, no avistado en ninguna tienda" (se elige el estado CIB, suelto, nuevo, graduado, solo caja, solo manual, en ese orden). Lo mismo se ve en las tarjetas grises de wishlist dentro del detalle de una colección (el clic en el título o en el precio abre el ítem de la wishlist).
- **Estado del ítem en cada tienda vs PriceCharting**: en **Editar** de cada página vigilada (no en la de PriceCharting) elegís el **estado en esa tienda**: *Condición* (nuevo/sellado, usado, graduado) y, si es usado, *Completitud* (completo/CIB, suelto, solo caja, solo manual). Se traduce al precio de PriceCharting del mismo estado (sellado → nuevo, graduado → graded, usado completo → CIB, suelto → loose, solo caja, solo manual). Si el texto de la tienda dice algo como "usado", "sealed", "CIB" o "sin caja", el diálogo ofrece una **sugerencia** que solo se aplica si la aceptás. La tarjeta muestra, por ejemplo, **▼ 12% por debajo de PriceCharting (Loose, US$ 50)**, **▲ por encima** o **≈ coincide** (tolerancia ±5%, configurable con `PUT /api/price-watches/compare-settings`). La referencia es la última lectura de PriceCharting guardada por la extensión, siempre en USD; el precio de la tienda se convierte con tus tasas (las manuales primero, sin internet). Nunca se inventa un precio: si no hay lectura para ese estado la tarjeta lo dice y enlaza al editor de la URL de PriceCharting; si falta tipo de cambio o precio también lo avisa; una referencia con más de 30 días se marca como vieja con su fecha, y una moneda supuesta (símbolo `$` ambiguo) se indica.

## Página principal (dashboard)

La portada (`/`) muestra ocho widgets; cada uno tiene "Ver todo" (`/dashboard/<widget>`). Todo el dinero se muestra en USD y ARS según la preferencia de moneda.

| Widget | Qué muestra | Cómo se calcula |
|---|---|---|
| **Resumen** | Ítems, colecciones, pagado, valor estimado, ganancia no realizada, avance hacia las metas. | Pagado = suma de lo pagado convertido a USD al día de compra. Valor = ver abajo. Ganancia % = (valor − pagado) / pagado, **solo** sobre ítems que tienen ambos datos. "N sin precio de compra" cuenta los ítems sin pagado. Avance = ítems de la colección / meta (tope 100 %). |
| **Lista de deseos** | Cantidad, presupuesto, ofertas bajo tu máximo, las más cercanas, agregadas recientemente, "ya tenés otra edición". | Presupuesto = suma de los precios máximos en USD. Oferta = mejor precio observado (menor USD, con stock o stock desconocido) de las páginas vigiladas. Bajo objetivo si oferta ≤ máximo; "más cerca" ordena por cuánto se pasa del máximo. |
| **Últimos escaneados** | Últimas lecturas de la extensión, lecturas con error ("Requiere acción" si es login/captcha), próximo chequeo. | Cambios de stock contra la lectura anterior ("volvió el stock", "se agotó"). Próximo chequeo = menor `última lectura + frecuencia` (o ya, si pediste "Revisar ahora"). |
| **Movimientos de precio** | Mayores subas y bajas a 7, 30 o 90 días, para la wishlist y para tu colección. | Compara el primer y el último precio del período en USD y en ARS y aplica el veredicto real vs cambiario (ver [Dólar vs peso](#dólar-vs-peso)). Wishlist: lecturas de las tiendas. Colección: serie de PriceCharting (o lecturas observadas). Se ordena por % en USD; top 5. |
| **Alertas** | Ofertas bajo tu máximo, "volvió el stock", "nuevo mínimo" y "lectura fallando". | Ventana de 14 días. Nuevo mínimo = último precio menor a todos los anteriores. Fallando = 3 lecturas seguidas con error. Cada alerta se puede descartar (y restaurar). |
| **Actividad reciente** | Ítems agregados, ítems modificados (más de 5 min después de crearse) y wishlist adquiridos. | Orden por fecha, últimos 10. |
| **Valor en el tiempo** | Gráfico de pagado vs valor, en USD o ARS. | Hasta 48 puntos entre la primera adquisición y hoy; en cada fecha suma solo lo adquirido hasta entonces, con el valor y la cotización de esa fecha. |
| **Calidad de datos** | Ítems sin foto, ítems de catálogo editados a mano y (admin) ítems sin verificar. | Contadores y los 8 más recientes con enlace para corregirlos. |

### Cómo se calcula el valor

El valor en USD de cada ejemplar es, en este orden:

1. **PriceCharting**: último precio del estado de sus partes (sellado → nuevo, CIB → cib, suelto → loose, solo caja → box_only, solo manual → manual_only; si está graduado se prueba primero "graded"), con una cadena de respaldo (por ejemplo, sellado prueba nuevo → cib → suelto).
2. **Observado**: último precio leído por las páginas vigiladas del mismo ítem.
3. **Lo pagado**.

Cada widget indica cuántos ítems usaron cada fuente.

## Dólar vs peso

Los precios se guardan en la moneda original y se convierten a USD y ARS con la cotización **del día en que se registraron** (o la anterior más cercana). La cotización se carga **a mano** (Configuración → Cotización: cualquier par de monedas, con fecha y fuente) o, si se activa, desde un proveedor online opcional (dolarapi.com y argentinadatos.com; viene apagado). Con `OFFLINE_MODE=true` el proveedor online queda bloqueado. Por defecto se usa el dólar **blue**, lado **venta**; se cambia en Configuración → General.

**Cotizaciones manuales y moneda base.** En Configuración → Cotización cargás tasas del tipo «1 EUR = 1,08 USD» para cualquier moneda; las conversiones entre monedas sin tasa directa cruzan por USD. La **moneda base** define en qué moneda se expresan los totales. El valor de la colección usa estas tasas.

## Importar precios desde un archivo

Configuración → Datos → **Importar precios**: subí un CSV o JSON local, elegí qué columna es el precio y cómo identificar el ítem (id de catálogo, EAN/UPC/SKU/ISBN o nombre exacto), mirá la **vista previa** con los errores por fila (sin match, ambiguo, precio inválido) y confirmá. Los precios van al historial de precios; si ya existe el mismo (ítem, estado, fecha, fuente) se omite o se actualiza según elijas. Funciona sin internet.

## Alertas de precio con fuente local

Los precios importados o cargados a mano también disparan alertas en el centro de avisos de la página principal: si el último precio de un ítem de la wishlist está por debajo de su precio máximo, aparece «Bajo tu objetivo» sin necesitar la extensión.

## Scraper opcional

`docker compose --profile scraper up -d scraper` levanta un servicio aparte (apagado por defecto) que lee las páginas de los seguimientos vencidos. Solo visita los hosts de `SCRAPER_ALLOWED_HOSTS`, respeta robots.txt y espera `SCRAPER_MIN_INTERVAL_SECONDS` entre pedidos al mismo host. Lee precios de JSON-LD (schema.org) o meta tags.

**Veredicto de un movimiento** (se compara el precio inicial y final en USD y en ARS; ±2 % cuenta como "sin cambio"):

| Veredicto | Significado |
|---|---|
| Sin cambios | Ambos varían menos del 2 %. |
| Subió / Bajó de verdad | El precio en USD sube/baja (y el de ARS acompaña, o el USD se mueve aunque el ARS no). |
| Subió / Bajó solo por el dólar | El precio en pesos se mueve pero en dólares no: lo explica la cotización, no la tienda. |
| Movimiento mixto | Direcciones contrarias o sin patrón claro. |
| Sin comparación / Pocos datos | Faltan lecturas con cotización (hacen falta al menos 2). |

## Préstamos, mantenimiento y avisos

- **Préstamos** (menú *Préstamos* y panel en la página de cada ejemplar): registrá a quién se lo prestaste, fecha, devolución esperada y contacto. Un ejemplar solo puede estar prestado una vez a la vez. La vista *Prestados ahora* ordena por devolución esperada y destaca los **vencidos** (con texto "N días vencido", no solo color); *Marcar devuelto* cierra el préstamo. El historial por ejemplar conserva todos los préstamos anteriores.
- **Mantenimiento** (menú *Mantenimiento* y panel en cada ejemplar): programá tareas con fecha límite y, opcionalmente, un **intervalo en días**. Al marcar una tarea recurrente como hecha se crea sola la siguiente (fecha de hecho + intervalo). El planificador ofrece vista **lista** (pendientes, vencidos, hechos) y vista **calendario** mensual.
- **Links y manuales de una tarea**: cada tarea de mantenimiento admite links externos (manual, diagrama, video, compra u otro). Al pegar la URL el sistema detecta si es YouTube (o Vimeo) o una web normal y sugiere el tipo (por ejemplo tiendas como Amazon o MercadoLibre → *Compra*, un `.pdf` → *Manual*); el tipo se puede cambiar con el selector. Los links de YouTube tienen el botón **Ver video**, que abre un reproductor embebido (youtube-nocookie) solo después de tu clic y avisa que cargará contenido de YouTube; sin conexión queda solo el enlace. Los links de *Compra* aparecen como atajo **Comprar** junto a los materiales. Al completar una tarea recurrente, los links se copian a la siguiente. El servidor nunca visita las URL (solo valida su sintaxis). Migración: `027_maintenance_links`.
- **Avisos** (campana del encabezado): lista préstamos vencidos o por vencer (3 días) y mantenimientos vencidos o próximos (14 días). Se calcula en el servidor al consultar (`GET /api/notifications`), sin servicios externos ni internet.
- Para desarrolladores: `backend/core/events.py` es un bus de eventos interno (`loan.created`, `loan.returned`, `maintenance.created`, `maintenance.completed`) donde otros módulos pueden suscribirse con `subscribe()`; no envía nada fuera del servidor.
- Migración: `010_loans_maintenance` (tabla `item_loans`, columna `maintenance_schedules.interval_days`); en producción también se aplica de forma idempotente al arrancar.

## Offline

La aplicación es una PWA instalable (la actualización se ofrece con un aviso, no es automática). Sin conexión:

- Un banner avisa "Sin conexión — los cambios se guardarán y sincronizarán al reconectar".
- Las altas, ediciones y bajas (JSON) se guardan en una **cola local** (IndexedDB) en orden de llegada y se aplican al volver la conexión. Las lecturas usan la caché local.
- No se encolan operaciones que necesitan al servidor en el momento: backups, importación de catálogos, biblioteca de catálogos y consulta de precios.
- Antes de reenviar una edición o baja se compara la fecha de modificación del servidor: si cambió desde que encolaste, queda en **conflicto** y elegís "Mantener mi cambio" o "Descartar mi cambio". Un error 4xx marca la operación como **fallida** (se puede reintentar o descartar). Un error de red reintenta hasta 5 veces.
- El panel **Estado de sincronización** muestra pendientes, aplicadas, en conflicto y fallidas.

### Portadas sin internet

Las portadas de wishlist, ejemplares, "Mis ítems", estantería y faltantes usan la **copia local** de la imagen del catálogo (`/uploads/catalog/...`, la misma que ve la página del catálogo). Si la portada todavía no está copiada, la tarjeta muestra la imagen remota mientras tanto y el servidor la deja en cola para el espejo; si no hay portada, usa la primera imagen de tipo caja frontal; si nada carga, se ve el marcador gris. Algunas fuentes (por ejemplo libretro-thumbnails para revisiones "Rev 1/Rev 2") guardan la imagen como un enlace simbólico de git: la URL remota devuelve texto y no una imagen, así que esa portada solo se ve desde la copia local.

## Importar, exportar y backups

- **Importar** (`/import`): JSON (máx. 10 MB) con **vista previa** que informa lo que se va a crear/actualizar/omitir antes de escribir. Los administradores importan catálogos propios (JSON con `entity_type: "catalog"`) en `/settings/catalog-import`, también con vista previa, y cargan ítems en un catálogo existente desde un **CSV** en la página del catálogo (encabezados validados, tamaño máximo por archivo).
- **Exportar** (`/export`): una colección en JSON, un catálogo en JSON o CSV, y la wishlist en JSON.
- **Backups** (`/settings/backups`): crear uno a pedido, descargar, **restaurar** (con confirmación), borrar y configurar el automático (diario, semanal o mensual, y cuántos conservar: 1 a 365; por defecto semanal y 7). Cada backup es un `.tar.gz` con un volcado `pg_dump -Fc`, `manifest.json` y checksums; el servidor lo verifica antes de restaurar. La retención solo se aplica si el backup nuevo salió bien. Las fotos (carpeta de uploads) **no** van dentro del backup: respaldalas aparte (ver [`ADMIN.md`](ADMIN.md#backups)).

## Accesibilidad e idiomas

- **Idiomas**: español, inglés, portugués, francés y alemán (selector en el encabezado y en Configuración → General). Se detecta el del navegador y se recuerda; el inglés es el idioma de respaldo.
- **Accesibilidad** (objetivo WCAG 2.1 AA): enlace "saltar al contenido", navegación por teclado, estados anunciados a lectores de pantalla (regiones `aria-live`), color nunca como único indicador, gráficos con tabla de datos equivalente, respeto de `prefers-reduced-motion` y temas claro/oscuro con contraste verificado. Detalle en [`ACCESSIBILITY.md`](ACCESSIBILITY.md).

## Otras secciones

- **Proveedores**: tiendas y vendedores con país; alta rápida desde el formulario de compra; listado de compras por proveedor.
- **Pendientes** (`/pending`): datos faltantes de altas rápidas (proveedores, catálogos, ítems de catálogo). Cada tarjeta muestra **a qué se refiere** (portada, título, catálogo, región, año, colección y subcategoría) y **qué falta** como chips con el nombre del campo. El título y **Abrir ítem** llevan a la ficha (el ítem de catálogo se abre con el editor y el foco en el primer campo que falta; si lo tenés en una colección, «Ver en mi colección» abre tu ejemplar). **Completar** abre un formulario solo con los campos faltantes (desplegable cuando la lista es cerrada, p. ej. tipo de proveedor); al guardar se escriben en el ítem real y el pendiente se cierra por esos campos. **Marcar como completado sin datos** (con confirmación) quita el pendiente sin guardar nada. Filtros por tipo, dato faltante y colección; «Mostrar más» de a 20. Una cuenta de solo lectura puede abrir los ítems pero no completar.
- **Accesorios**: stock de protectores (cajas, fundas) con alerta de stock bajo y asignación a ítems.
- **Estadísticas** (`/stats`): totales por colección y categoría, valoración, línea de tiempo y ROI.

## Borrar toda la colección (Configuración › Datos, solo admin)

Elimina todas las colecciones, ejemplares, partes, fotos propias, wishlist, vigilancias de
precio y alertas. **No** toca catálogos, usuarios, proveedores, stock de accesorios ni la
configuración. Pide tres confirmaciones, todas verificadas también por el servidor:

1. Escribir la frase `BORRAR MI COLECCION`.
2. Resolver una suma al azar (vence a los 5 minutos y sirve una sola vez).
3. **Generar y descargar backup**: se crea en ese momento un backup completo de la base y
   el navegador descarga el archivo (`hoard-backup-….tar.gz`). Si no había ningún backup,
   la pantalla lo avisa; si había uno, muestra cuál y de qué fecha, pero igual genera uno
   nuevo con los datos actuales. El backup también queda en Configuración › Datos › Copias.
4. Confirmar con el botón "Sí, borrar todo", que recién se habilita después de descargar
   el backup. El servidor rechaza el borrado si el backup de este paso no se generó o no
   se descargó.

Si el backup no se puede crear, no se borra nada. Para volver atrás, restaurá el archivo
descargado en Configuración › Datos › Copias.

## Animaciones / Animations

La interfaz usa micro-animaciones (transiciones de página, indicador de navegación, feedback al pulsar botones, tarjetas, modales). Se desactivan automáticamente si tu sistema pide reducir el movimiento (`prefers-reduced-motion`). También puedes desactivarlas en **Ajustes → General → Reducir animaciones**; la preferencia se guarda en este navegador.

Gráficos y listas también se animan: las líneas se dibujan, las barras y áreas aparecen desde la base, las cifras de las métricas (valor, inversión, ROI con color y flecha según el signo) cuentan hasta su valor, y al pasar el cursor sobre la leyenda se atenúan las demás series. En las listas y tablas las filas entran con un fundido corto (solo las primeras ~20), las altas y bajas se animan y las cargas muestran un esqueleto con la forma de la lista. Para mantener la fluidez, las listas de más de 60 elementos y las vistas virtualizadas (estantería) no animan elemento por elemento. Con **Reducir animaciones** activado los gráficos aparecen ya dibujados y las listas sin movimiento.
## Etiquetas y listas inteligentes

- **Etiquetas**: en la ficha de cada ítem (sección *Etiquetas*) escribí una etiqueta y
  presioná Enter. Se ignoran duplicados (sin distinguir mayúsculas) y hay un máximo de 20
  por ítem. Se sugieren las que ya usaste.
- **Filtrar**: en *Mis ítems* aparecen las etiquetas con su cantidad; marcar varias
  muestra los ítems que las tienen todas. También hay filtros *Foto* y *Precio de compra*.
- **Listas inteligentes**: con filtros activos, escribí un nombre y *Guardar*. Quedan en la
  barra lateral de *Mis ítems* y se aplican con un clic. Cada usuario ve solo las suyas.
  Ejemplo: «Sin foto ni precio» = Foto *Sin fotos* + Precio *Sin precio*.

## Papelera

Eliminar un ítem de colección, de catálogo o de la wishlist lo envía a la **Papelera**
(menú principal). Desde ahí cualquier usuario puede **restaurarlo**. Un ítem de catálogo
no se puede eliminar mientras una colección tenga una copia, y para restaurar un ítem de
colección o wishlist su ítem de catálogo no debe estar en la papelera.

El admin puede eliminar para siempre, vaciar la papelera y elegir cuántos días se
conservan los ítems (por defecto 30; `0` = solo se vacía a mano). La depuración por plazo
se ejecuta con `POST /api/trash/purge-expired`.

## Historial de cambios

La ficha de cada ítem de colección tiene una sección **Historial de cambios**: quién,
cuándo, qué campo y valor anterior → nuevo, además de creación, envío a la papelera,
restauración y borrado definitivo. El admin ve el registro global en
*Configuración › Registro de cambios*, filtrable por tipo de ítem y usuario.

## Campos personalizados por categoría (Configuración › Campos personalizados, admin)

Elegí categoría y subcategoría y definí campos de tipo texto, número, fecha, sí/no o lista
de opciones (opcionalmente obligatorios). Aparecen en el formulario de alta y en la ficha
de los ítems de esa subcategoría, y el servidor valida tipo, opciones y obligatoriedad.
La clave y el tipo no se pueden cambiar una vez creado el campo. Eliminar un campo no
borra los valores ya guardados en los ítems.
## Ubicaciones, etiquetas QR y auditoría de inventario

**Ubicaciones** (menú *Ubicaciones*): árbol jerárquico de profundidad libre (casa › habitación › mueble › caja). Cada nodo muestra la ruta (breadcrumbs), cuántos ítems tiene y la vista *Qué hay aquí* (con o sin sububicaciones). En *Ítems sin ubicación* se seleccionan varios ítems y se mueven en lote a cualquier ubicación. Al eliminar una ubicación, sus ítems y sububicaciones suben al padre.

**Tipo de ubicación**: se elige de una lista (casa, habitación, mueble, estante, armario, cajón, caja) o *Otro…* para un texto propio. Se guarda una clave estable y se muestra traducida; los valores antiguos guardados como texto (por ejemplo «habitación») se leen como su clave. Script opcional para normalizar la base: `scripts/normalize_location_kinds.py` (por defecto solo informa; `--apply` escribe).

**Desplegables con valores existentes**: tipo de mantenimiento (sugerencias fijas como *Cambio de pila*, *Limpieza*, *Lubricación*, *Calibración* más los tipos ya usados), categoría de accesorio, temática de colección, y los filtros de fabricante, editorial, desarrollador y marca de la búsqueda de catálogo ofrecen los valores ya cargados y *Otro…* para uno nuevo. Las etiquetas de un ítem se eligen de las existentes o se escriben nuevas con Enter.

**Asignar ubicaciones desde el ítem**: en la ficha de un ítem (sección *Ubicación*) se ve la ruta completa actual (por ejemplo *Casa > Estantería > Caja 2*) con enlace al panel de la ubicación. *Cambiar ubicación* abre un selector con búsqueda sobre todo el árbol; *Quitar ubicación* deja el ítem sin ubicación y *Crear ubicación nueva* permite crearla ahí mismo (con su padre) y usarla.

**Agregar ítems desde la ubicación**: en el panel de una ubicación, *Agregar ítems* lista los ítems de tus colecciones (filtro por colección y texto). Los que ya tienen otra ubicación muestran de dónde se moverán y un aviso. Se marcan varios y *Agregar* los asigna en lote. En la lista *Qué hay aquí*, *Quitar de la ubicación* deja los seleccionados sin ubicación. Los ítems en la papelera no cuentan ni aparecen. No hay historial de movimientos: el modelo actual solo guarda la ubicación vigente.

**Etiquetas QR**: desde una ubicación (*Imprimir etiqueta de la ubicación*) o desde la selección de ítems (*Imprimir etiquetas de la selección*) se abre una hoja A4 imprimible en tres tamaños (38, 63 y 95 mm) con descarga individual en PNG o SVG. El QR codifica `<PUBLIC_BASE_URL>/l/<id>` (ubicación) o `/i/<id>` (ítem); si `PUBLIC_BASE_URL` está vacío se usa el origen desde el que se pide la hoja. Los QR se generan en el servidor (librería `qrcode`), sin internet. Al abrir el enlace, la app resuelve el destino y redirige a la ficha.

**Auditoría de inventario**: *Iniciar auditoría* en una ubicación crea una sesión con los ítems esperados. Se marcan como *encontrados* o *faltantes* (a mano o pegando el código/enlace de la etiqueta). Un ítem leído que figura en otra ubicación queda como *sobrante*. Al cerrar, lo no revisado pasa a *faltante*. *Aplicar correcciones* mueve los sobrantes a la ubicación auditada y, opcionalmente, quita la ubicación de los faltantes.

Variable de entorno nueva: `PUBLIC_BASE_URL` (opcional). Migración: `012_locations`.
## Escanear y capturar con la cámara (menú «Escanear»)

Elegí una colección y uno de los tres modos:

- **Código de barras / QR**: abre la cámara (usa `BarcodeDetector` del navegador si existe, y si no el decodificador ZXing incluido en la app, sin CDN). Hay linterna (si el dispositivo la tiene) y un campo para escribir el código a mano. El código se normaliza (UPC-A → EAN-13, ISBN-10 → ISBN-13) y se busca en `GET /api/lookup?code=` entre los ítems de catálogo locales (columna `barcode`, más `ean`/`upc`/`isbn` heredadas). Te propone coincidencias; **Agregar** hace el alta rápida en la colección, guarda el código en la copia y asocia el catálogo si hacía falta. Sin coincidencia podés crear el ítem mínimo (título + catálogo).
- **Foto de la tapa (OCR)**: opcional y 100 % local con tesseract.js. El worker y el núcleo wasm se copian solos a `frontend/public/ocr/` al hacer `npm run build`/`dev` (`npm run ocr:assets`). Los **datos de idioma no se incluyen**: descargá una vez `eng.traineddata.gz`, `spa.traineddata.gz`, etc. (paquete `tessdata_fast`) y dejalos en `frontend/public/ocr/lang/` (o montá un volumen en `/ocr/lang` en nginx). Si falta algo, el modo muestra «OCR no instalado» y no pide nada a internet. El texto leído se busca por título en `GET /api/lookup/title?q=`.
- **Captura por lote**: sacá N fotos seguidas; quedan en IndexedDB (base `hoard-capture`) aunque cierres la pestaña, y después asignás cada una a un ítem de la colección (se sube como foto del ítem) o la descartás.

Los catálogos importados por CSV pueden traer columnas `barcode`, `ean`, `upc` o `isbn`, y los JSON de catálogo los mismos campos por ítem.

### La cámara exige un contexto seguro

Los navegadores solo dejan usar la cámara en **HTTPS o `localhost`**. En un homelab accedido por `http://192.168.x.x` la cámara queda bloqueada (la app lo avisa y deja el ingreso manual). Soluciones: publicar HOARD con TLS en nginx (certificado propio o de una CA interna instalada en el móvil; ver `nginx/conf.d/`), por ejemplo un `server { listen 443 ssl; ssl_certificate ...; ssl_certificate_key ...; location / { proxy_pass http://frontend; } location /api/ { proxy_pass http://backend; } }`; o, solo en Chrome para pruebas, marcar el origen en `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
## ROI y ganancias reales (Estadísticas)

En Estadísticas, la sección **Ganancias y pérdidas (ROI)** calcula por ítem, colección,
categoría y total:

- **Costo** = compra + envío + impuestos + comisiones (transacciones de compra/canje). Si un
  ítem no tiene transacciones de compra se usa su precio de compra.
- **Realizado**: ítems con venta; resultado = venta menos gastos del vendedor, menos costo.
- **No realizado**: ítems en mano; valor actual (valor de mercado del ítem o último precio
  del catálogo) menos costo.
- ROI % = resultado / costo. Elegí la moneda del informe (USD o ARS); se convierte con las
  cotizaciones guardadas, sin internet. Los ítems con un monto sin cotización se excluyen y
  se avisa cuántos.
- **Exportar CSV** descarga una fila por ítem más una fila TOTAL.

## Informe de seguro (Estadísticas)

Elegí una colección y la moneda, y descargá el **PDF** (foto en miniatura, serie, condición,
valor estimado, total, fecha y moneda) o abrí la **versión imprimible** (HTML) para imprimir
desde el navegador. El valor usa el valor asegurado del ítem, si no el de mercado, si no el
último precio del catálogo. Todo se genera localmente en el servidor, sin servicios externos.
Por API: `GET /api/reports/insurance?collection_id=…&format=pdf|html&currency=USD|ARS`
(también acepta `item_ids` para una selección).
## Búsqueda tolerante, lagunas y estantería virtual

**Búsqueda de catálogo.** Ignora mayúsculas y acentos ("pokemon" encuentra "Pokémon"), tolera errores de tipeo ("zelad" muestra "The Legend of Zelda" con un aviso), ordena por relevancia (coincidencia al inicio primero) y resalta lo encontrado. Filtros combinables: categoría/tipo, colección, año, con o sin foto y rango del último precio en USD. En PostgreSQL usa índices `pg_trgm` y texto completo (se crean solos si la base lo permite; si no, la búsqueda sigue funcionando con coincidencia por vocabulario). Todo funciona sin internet.

**Lagunas** (`Colección → Lagunas`). Por cada catálogo vinculado a la colección muestra el porcentaje de completitud, cuántos ítems faltan y el costo estimado para completar (último precio conocido, preferiendo "loose"). Al elegir un catálogo se listan los faltantes con precio; se pueden ordenar por precio, año o prioridad de wishlist y agregarse a la wishlist con un clic.

**Estantería virtual** (`Colección → Estantería virtual`). Grilla de carátulas (foto propia o de catálogo) o de lomos, con zoom, agrupada por ubicación, plataforma, tipo o condición y ordenada por título, año o adquisición. Carga las imágenes de forma diferida y solo dibuja las filas visibles, por lo que soporta miles de ítems.

## Seguimiento de precios: estado del escaneo, precio diario y gráfico

**Por qué una página "no se escanea".** La extensión revisa cada 5 minutos (alarma de Chrome) las páginas vencidas. Causas habituales, ahora visibles:
- **Falta el permiso del sitio** (p. ej. `pricecharting.com`): el ícono de la extensión muestra un número rojo y el popup tiene el botón «Permitir todos». Al concederlo se escanea de inmediato.
- **No vinculada / token inválido / backend inalcanzable**: el ícono muestra «!» y el popup dice el motivo.
- **Chrome cerrado**: sin Chrome abierto no hay escaneo. En la ficha del ítem, el aviso «La extensión no contacta al servidor hace N min» lo indica.
- Un escaneo fallido se reintenta a los 30 minutos (no espera el intervalo completo).

**Por watch** (app y popup): estado (Pendiente de primer escaneo / OK / Vencido / Error / Pausado), último escaneo, próximo escaneo, motivo del error, «Escanear ahora» y actividad reciente. La extensión guarda además un log (Opciones y popup).

**Un precio por día.** Cada watch guarda una entrada por día (día calendario en la zona `PRICE_TIMEZONE`, por defecto `America/Argentina/Buenos_Aires`), aunque el precio no cambie: «Primera lectura», «Cambió» o «Sin cambio». Los días en que no hubo lectura quedan como «Sin lectura» o «Error», sin precio (no se inventan valores). Se ve en «Mostrar historial › Precio diario».

**Gráfico.** Ya no se corta el eje izquierdo; al pasar el mouse sobre un punto (o con los botones «Punto anterior / siguiente» por teclado) aparece el valor, fecha, moneda, condición (loose/cib/new…) y fuente.

## Variantes por región e idioma en el catálogo

Cuando una misma edición (mismo título, plataforma, revisión y edición limitada) solo cambia de región o idioma (NA / PAL / JP, listas de idiomas), la búsqueda del catálogo la muestra **una sola vez** con chips de regiones («NA · PAL · JP»). Ediciones distintas (Rev 1, Taikenban, Limited Edition, versiones v1.01, otras plataformas o remakes con otro título) **no** se agrupan.

- **Ficha:** la sección «Variantes por región e idioma» enlaza a cada variante, que sigue siendo un ítem propio (portada, código de barras, SKU, precio y PriceCharting propios), y compara los campos que difieren. Para la colección o la wishlist se elige la variante concreta; el aviso de duplicado y las copias ×N siguen contando por variante exacta.
- **Filtros:** si filtrás por región (por ejemplo JP), el grupo aparece representado por su variante JP. Los conteos de las facetas cuentan grupos.
- **Ajustes › General › Variantes en la búsqueda:** activar o desactivar la agrupación (activa por defecto) y elegir región e idioma preferidos para la variante que representa cada grupo. Se guardan en este navegador.
- **Datos:** la clave de agrupación (`variant_key`) se calcula al importar o editar un ítem y se rellena sola al arrancar para los ítems existentes. Ese relleno corre **en segundo plano** (el servidor atiende mientras tanto; en Postgres con ~79.000 ítems tarda alrededor de un minuto): hasta que termina, los ítems sin clave aparecen sin agrupar, como en la búsqueda plana.

## Llevar imágenes de una web al catálogo de un ítem (extensión)

La extensión del navegador (v0.3.0) puede capturar imágenes de cualquier web y subirlas al catálogo de un ítem de **tu wishlist**. Llegan **sin clasificar**: después elegís a qué parte corresponde cada una.

1. **Capturar**: en la página, popup de la extensión → **Capturar imagen**, o clic derecho sobre una imagen → **Enviar a HOARD…** (esa imagen queda preseleccionada).
2. **Elegir el ítem**: buscador de la wishlist con filtro por colección. Se muestran los ítems con cuántas imágenes tienen pendientes.
3. **Elegir imágenes**: el panel lista las imágenes detectadas (`<img>` con `srcset` y lazy-load, `background-image`, `og:image`, JSON-LD y enlaces directos a la imagen grande), las más grandes primero y con vista previa. Se pueden marcar varias; también con el modo **Elegir haciendo clic en la página**. Se usa siempre la mayor resolución disponible.
4. **Enviar**: la extensión descarga la imagen desde tu navegador (con tus cookies) y sube los bytes a HOARD. El servidor no descarga la URL. Se guarda la URL de origen y la página como atribución. Una imagen repetida (mismo contenido) se rechaza como duplicada.

Límites: JPEG, PNG, WebP, GIF o BMP reales (se valida el contenido, no la extensión), lado mínimo 48 px, máximo 16000 px, tamaño por archivo según `EXTENSION_IMAGE_MAX_MB` (15 por defecto). La imagen va al ítem exacto (la variante regional elegida), no al grupo.

En la app: en la ficha del ítem de catálogo aparece **Imágenes sin clasificar** con un contador. Un administrador elige la parte (frente/dorso de caja, cartucho, disco, manual, inserto, etc.), puede reordenar, eliminar o usar una como **portada**. Las imágenes sin clasificar nunca se usan de portada. La wishlist y los resultados del catálogo muestran un aviso cuando un ítem tiene imágenes pendientes.

**Permisos de la extensión (reinstalar):** la v0.3.0 agrega el permiso `contextMenus` (menú clic derecho). Chrome puede pedir aceptar el cambio de permisos: recargá la extensión en `chrome://extensions`. La primera captura pide además el permiso opcional de sitios (`http(s)://*/*`) para leer imágenes de CDNs; sin él solo se usa la descarga desde la propia página, que falla con imágenes protegidas por CORS.

## Moneda de un precio con el símbolo «$»

Un precio que dice solo «$» es ambiguo (pesos argentinos, dólares, pesos mexicanos o chilenos…).
HOARD decide la moneda en este orden y guarda cuál fue el criterio en cada lectura:

1. La moneda fijada a mano en el seguimiento (`Cambiar` en el chip de moneda o `Editar`).
2. Un código o símbolo inequívoco en el texto (`US$`, `USD`, `AR$`, `R$`, `€`…).
3. La moneda declarada por la página (JSON-LD / meta, cuando la extensión la envía).
4. La moneda por defecto de la tienda.
5. El ajuste **Ajustes → Monedas → Moneda que representa el símbolo $**. En «Automática» se asume
   la moneda local de la app (pesos argentinos si la moneda base es USD). Un precio con formato
   estadounidense (`$59.99`) en una tienda que no es de Latinoamérica se asume en dólares.

Cuando la moneda es una suposición, la tarjeta del seguimiento muestra el chip
**«Moneda asumida: ARS (el símbolo $ es ambiguo) · Cambiar»**. Al elegir otra moneda se recalculan
las lecturas ya guardadas (sin tocar el precio leído). Si no hay moneda, el precio se muestra igual,
con la leyenda «moneda sin definir». Las conversiones a USD/ARS aparecen solo si hay cotización:
si falta, la pantalla lo dice («Sin cotización ARS->USD: configurala en Ajustes → Monedas») y el
gráfico dibuja el precio en su moneda original. Con `OFFLINE_MODE` no se consulta ninguna fuente
online: usá cotizaciones manuales.

Al actualizar HOARD, las lecturas antiguas sin moneda se completan en segundo plano (una sola vez,
sin bloquear el arranque; el log muestra cuántas filas se actualizaron).

## Lista de deseos: vista Lista y búsqueda

Arriba a la derecha elegí **Tarjetas | Lista** (se recuerda en el navegador). La vista Lista es una
tabla densa con portada, título, categoría › plataforma, colecciones destino, prioridad, urgencia,
precio máximo, **mejor precio actual** (con stock, p. ej. «Última unidad (1)»), última lectura y
estado. Los títulos de columna ordenan; el buscador filtra por título, notas, etiquetas y categoría,
además de los filtros de colección, prioridad, urgencia y estado. Toda la fila (y toda la tarjeta)
abre el ítem; los botones Editar/Eliminar y los enlaces internos no navegan.

## Ítem de la lista de deseos: editar búsqueda y «Ya lo conseguí»

- **Editar búsqueda** (arriba del detalle y junto al bloque «Búsqueda») abre el formulario con todos
  los campos de la búsqueda (condición, completitud, precio máximo y moneda, variante, prioridad,
  urgencia, notas, etiquetas, colecciones destino y URL de PriceCharting).
- **Ya lo conseguí** es el único botón para cerrar la búsqueda. Pregunta qué hacer:
  - *Agregarlo a mi colección ahora*: crea el ítem en la colección elegida (condición, precio pagado,
    fecha) y marca la búsqueda como adquirida.
  - *Ya lo tengo cargado: vincular con un ítem existente*: usa una copia que ya está en tu colección.
  - *Sólo marcar como adquirido*: no crea nada en la colección (se avisa antes de confirmar).
- **Reabrir búsqueda** deshace la adquisición (con confirmación); el ítem de la colección no se borra.

## Stock de consumibles y materiales de mantenimiento (menú «Stock»)

La vista `/accessories` (menú *Stock*) ahora controla el **stock de consumibles**: pilas, baterías, líquidos de limpieza, herramientas, paños, etc. Tiene dos solapas:

- **Consumibles** (la que abre por defecto) y **Protección (fundas, estuches)**. Los *accesorios* que existían antes (fundas, estuches y similares que se asignan a ítems, con cantidad en uso) **no se tocaron ni se migraron**: siguen intactos con todos sus datos en la segunda solapa. Son otra cosa (se asignan a ítems), por eso no se convirtieron en consumibles.
- **Alta, edición y baja** de consumibles: nombre, categoría (16 predefinidas agrupadas: *Energía* —pilas, baterías recargables, pilas de botón/respaldo CR2032, cargadores y cables, iluminación—, *Limpieza y conservación* —limpieza, paños y hisopos, conservación, adhesivos y químicos—, *Taller* —herramientas, repuestos—, *Embalaje y organización* —protección y embalaje, almacenamiento, papelería y etiquetado, impresión— y otros; sigue siendo texto libre, podés escribir una propia y queda en *Otros*; los datos anteriores conservan su categoría). El filtro por categoría muestra cuántos consumibles hay en cada una y cada tarjeta muestra su categoría con ícono, unidad (u, ml, l...), cantidad inicial, **stock mínimo**, ubicación opcional (del árbol de *Ubicaciones*), notas y foto opcional. Borrar es un borrado lógico: desaparece del stock pero las tareas de mantenimiento que lo usan conservan su nombre.
- **Movimientos**: *Mover stock* registra una **entrada**, una **salida** o un **ajuste** (en el ajuste se indica el nuevo nivel real) con motivo y fecha. *Historial* muestra todos los movimientos con su saldo. Una salida no puede superar el stock.
- **Bajo stock**: con stock mínimo mayor que cero, el consumible queda en *Stock bajo* cuando la cantidad llega a ese mínimo y en *Sin stock* si llega a cero (con texto e ícono, no solo color). El resumen superior cuenta y lista los bajos, y la **campana** del encabezado los avisa (`consumable_low` / `consumable_out`).
- Filtros por texto, categoría y «solo stock bajo», y vista **tarjetas** (todas de la misma altura) o **lista**.

**Materiales en un mantenimiento**: al programar una tarea (panel *Mantenimiento* de cada ejemplar) se pueden agregar consumibles con la cantidad necesaria de cada uno. La tarea los muestra en el panel, en el planificador y en el calendario (con aviso ⚠ si el stock actual **no alcanza**; el cálculo es por tarea, no suma las demás tareas pendientes). Al marcar la tarea como hecha, si tiene materiales, se pregunta si **descontarlos del stock**: confirmar crea movimientos de *salida* vinculados a la tarea, una sola vez (no se vuelve a descontar). Nunca deja el stock en negativo: lo que falta se informa como no descontado. Las tareas recurrentes copian los materiales a la siguiente.

- Migración: `025_consumables` (tablas `consumables`, `consumable_movements`, `maintenance_materials` y columna `maintenance_schedules.stock_deducted_at`); en producción también se aplica de forma idempotente al arrancar.

### Consumibles v2: herramientas, unidades y vencimientos

- **Categoría**: en el alta y la edición es un desplegable real con las 16 categorías agrupadas (Energía, Limpieza y conservación, Taller, Embalaje y organización, Otros), cada una con ícono y nombre traducido, más **Otra categoría...** para escribir una propia (se guarda tal cual y aparece en *Otros*). Antes era un campo con sugerencias que, con «Otros» prellenado, ocultaba las demás.
- **Herramientas (reutilizables)**: el interruptor **Es reutilizable (no se gasta al usarse)** marca un consumible que el mantenimiento necesita pero no consume. Por defecto está activo solo en la categoría *Herramientas* (los repuestos sí se consumen) y se puede cambiar. Los consumibles que ya estaban en *Herramientas* pasaron a reutilizables una única vez al actualizar. Al completar una tarea, el diálogo lista **qué se descuenta** y **qué no**; las herramientas no generan movimiento. Una herramienta con stock 0 se avisa como «herramienta no disponible» y no como faltante de stock. Los reutilizables llevan la etiqueta **Reutilizable: no se descuenta** en el selector de materiales, en las listas y en las tarjetas.
- **Unidades**: la unidad es un selector agrupado: unidades (u, par, caja, paquete, rollo), masa (mg, g, kg), volumen (ml, l), longitud (mm, cm, m) y **Otra unidad...** de texto libre; los datos anteriores (`u`, etc.) siguen siendo válidos. El campo de cantidad admite decimales: paso 1 para unidades contadas y 0,01 para medidas. Al pedir materiales en un mantenimiento se puede elegir otra unidad de la **misma familia** (por ejemplo, 250 ml de un stock en litros): el faltante se calcula en la unidad pedida y, al descontar, se convierte a la unidad del stock. No se convierte entre unidades contadas (una caja no equivale a unidades) ni entre familias.
- **Vencimiento**: cada consumible tiene una **fecha de vencimiento** opcional y los **días de aviso** (30 por defecto). Estados: *Vencido*, *Vence pronto* (dentro de los días de aviso) y *Vence el ...* (ok), siempre con texto e ícono. La barra suma los filtros **Por vencer / Vencidos / Con fecha** y el orden **por vencimiento**; el resumen superior cuenta vencidos y por vencer junto al bajo stock. Una **entrada** de stock puede registrar la nueva fecha. La campana avisa `consumable_expiring` (aviso) y `consumable_expired` (crítico): se calculan al abrir, sin repetirse cada día, y una nueva fecha genera un aviso nuevo.
- **Calendario de mantenimiento**: los vencimientos aparecen como eventos de borde punteado, con ícono (⏳ / ⌛) y texto «Vence: ...» / «Vencido: ...», distintos de las tareas, y enlazan al consumible. Una tarea cuyo material estará vencido para su fecha lo marca con **material vencido**.
- **Limitación**: un consumible tiene **una sola fecha de vencimiento**; no hay lotes. Si comprás unidades con fechas distintas, la fecha refleja la que cargaste en la última entrada (cargá la más cercana si querés el aviso más conservador) o creá un consumible por lote.
- Migración: `026_consumables_v2` (`consumes_on_use`, `expires_on`, `expiry_warn_days`); producción la aplica con `ensure_schema`.


## QA automatizado con el usuario de solo lectura

- Crear el usuario `qa-viewer` (idempotente; la contraseña va solo a un archivo 600 del host, nunca a logs ni pantalla):
  `umask 077; docker exec -i hoard_backend python - < scripts/create_viewer_user.py > /mnt/user/appdata/hoard-qa/viewer.cred`.
  Borrarlo: `docker exec -i hoard_backend python - --delete < scripts/create_viewer_user.py`. Requiere el código con el rol `viewer` desplegado.
- Recorrido: `frontend/scripts/qa-crawl.mjs` (parámetros `BASE_URL`, `QA_USER`, `QA_PASS` o `QA_CRED_FILE`, `QA_SESSION_COOKIE`, `THEME`, `VIEWPORT`, `ROUTES`, `OUT_DIR`; ver el encabezado del archivo). Revisa en claro/oscuro y 1920x1080, 1280x800 y 390x844: errores de consola, requests 4xx/5xx, desbordes, objetivos táctiles <44 px, axe, selects con texto bajo la flecha, imágenes rotas y texto cortado. Escribe `report.md`, `report.json` y capturas en `/mnt/user/appdata/hoard-qa/<fecha>/`.
- `scripts/qa_stack_up.sh up|down` levanta una copia descartable (Postgres con un `pg_dump` de la base real, backend con el código de la rama y el frontend compilado) en la red Docker `hoardqa`, sin tocar producción.
## Wishlist en el celular (en la tienda)

- **¿Ya lo tengo?**: arriba de la Wishlist hay un buscador grande (título, plataforma o región). Busca a la vez en tu wishlist y en tus colecciones y responde con un veredicto grande: *Ya lo tienes* (con colección y estado), *Lo estás buscando* (con el menor precio avistado) o *No está en tus listas*. Si no se pueden revisar tus colecciones (por ejemplo sin conexión) el veredicto es *No se pudieron revisar tus colecciones*: en ese caso no te fíes de «no está». El botón **Escanear** abre el escáner de códigos de barras.
- **Lista compacta**: en pantallas de menos de 640 px la vista por defecto es una lista compacta (portada, título, plataforma/región, precio avistado y *Lo tengo* / *Buscando*). Toda la fila abre el ítem. Si ya elegiste Tarjetas o Lista, se respeta tu elección. Se muestran 30 filas y un botón *Mostrar más*.
- **Filtros** en una hoja inferior (botón *Filtros*, con el número de filtros activos).
- **Navegación**: en celular y tablet vertical hay una barra inferior con Wishlist, Mis ítems, Colecciones y Escanear; *Más* abre el resto del menú.
- **Ficha del ítem**: una sola columna, con las acciones principales fijas abajo.
- **Sin conexión**: se muestra la última wishlist guardada con un aviso; los precios pueden estar desactualizados.

## Tema (claro / oscuro)

En **Ajustes → General** (y en el selector del encabezado) se elige **Claro**, **Oscuro** o **Automático** (sigue el tema del sistema). La elección se guarda en el navegador y se aplica antes de pintar la página, así que no hay parpadeo al cargar. Al cambiar de tema los colores se funden suavemente; con «reducir movimiento» activado el cambio es instantáneo.

- Todos los colores salen de una sola paleta de tokens (superficie, texto, borde, acento, peligro, éxito, aviso) pensada para cumplir contraste **WCAG AA** (4,5:1 en texto normal) en ambos temas.
- Las listas desplegables comparten un mismo estilo: la flecha tiene su propio espacio, el texto largo se recorta con «…» y nunca queda debajo de la flecha.
- Auditoría automática: `npm run test:theme` (con `THEME_AUDIT=1`, `BASE_URL` y `THEME_TOKEN`) recorre todas las rutas en claro y oscuro a 1920×1080, 1280×800 y 390×844, ejecuta axe `color-contrast` y revisa el solapamiento de los desplegables. Ver `frontend/tests/e2e/theme-contrast.spec.ts`.

## Moneda por ítem y listas desplegables

### Cambiar la moneda de un ítem
- **Wishlist**: en el formulario de alta/edición, junto al precio máximo, el desplegable *Moneda* lista todas las monedas ISO 4217 (primero las habituales: moneda base, ARS, USD, EUR, JPY, GBP, BRL, MXN, CLP, UYU; luego el resto por orden alfabético).
- **Ítem de la colección**: solapa *Precios*, panel *Moneda*: moneda de compra y moneda del valor actual. Las transacciones eligen su moneda al crearlas.
- Por defecto el cambio **solo reetiqueta**: el importe se conserva (corrige un «puse mal la moneda»). Si hay un importe y una tasa USD/ARS, aparece la casilla *Convertir el importe con la tasa actual* con una vista previa (por ejemplo `$ 95.000 → US$ 56,55`). Sin tasa para ese par la casilla queda deshabilitada y se explica por qué. Los totales, ROI, estadísticas y la comparación con PriceCharting se recalculan al leerlos; el cambio queda en el historial de auditoría. Las cuentas de solo lectura no pueden guardar.
- La API rechaza con 422 un código que no sea ISO 4217. Los códigos ya guardados se conservan.

### Componentes compartidos (para desarrolladores)
`frontend/src/components/ui/index.ts` exporta `CurrencySelect` (ISO 4217, «USD -- US Dollar», grupos *Habituales/Todas*), `CountrySelect` (ISO 3166-1 alfa-2; un valor antiguo como «Japan» se muestra como JP) y `LanguageSelect` (ISO 639-1), todos con la misma API: `value`, `onChange(value)`, `label`, `id?`, `required?`, `includeEmpty?`, `disabled?`, `error?`. Los nombres salen de `Intl.DisplayNames` en el idioma activo. `CurrencyChangeField` envuelve a `CurrencySelect` con la casilla de conversión. En el backend, `core/currencies.py` y el tipo `CurrencyCode` (`api/schemas/_types.py`) validan los códigos.

## Monedas y estados en listas cerradas (wishlist y precios)

- **Moneda**: en historial de precios, importación de precios, avistamientos, watches (moneda manual, con «Automática» como opción vacía), informes de ROI y seguro, y tipos de cambio manuales, la moneda se elige de una lista ISO 4217 (con las más usadas arriba). Un código antiguo fuera de la lista se conserva como opción al editar. El servidor rechaza códigos inexistentes (`XX`) y pasa `usd` a `USD`.
- **Estado deseado, estado mínimo y estado del avistamiento** usan los mismos valores que las copias: Sellado, Mint, Near Mint, Excelente, Bueno, Regular y Malo. Los valores viejos se leen como equivalentes (`new` → Sellado, `like_new` → Mint, `acceptable` → Regular).
- **Estado de un precio** (historial e importación): lista del mercado PriceCharting (Nuevo, Graduado, Solo caja, Completo en caja, Suelto, Solo manual) más los estados de coleccionista.
- **Método de contacto** de un avistamiento: correo, teléfono, mensaje o en persona.
- Los informes de ROI y seguro aceptan cualquier moneda; las filas sin tipo de cambio guardado quedan fuera y se informan.

## Región, idioma, país y listas de valores en los formularios

- **Región**: en la copia y en la ficha de catálogo se eligen con casillas (JP, NA, PAL, TW, CN, ASIA, KR, BR, RU, WORLD), una o varias. Se guarda con `/` en un orden fijo (por ejemplo `JP/NA/PAL`). Los valores antiguos `NTSC-U/J/K/C` y `Region free` se muestran y se guardan como `NA/JP/KR/CN/WORLD`. Un valor fuera de la lista queda visible como casilla marcada hasta que lo quites.
- **Idiomas** (ficha de catálogo): se agregan de una lista (ISO 639-1) y se ven como etiquetas con una ✕ para quitarlas. Se guardan como `En,Fr,De`.
- **País** y **moneda**: listas ISO (por ejemplo `JP`, `AR`, `USD`). El servidor rechaza con error 422 códigos que no existen.
- **Editorial, desarrollador, fabricante, variante**: lista con los valores que ya usaste (más usados primero) y la opción «Otro…» para escribir uno nuevo.
- En la copia, el estado de cada componente es una lista (sellado, mint, near mint, excellent, good, fair, poor).
- La ficha de catálogo solo envía región, idioma y país si los cambiaste, así un dato importado antiguo no impide guardar otros cambios.
- Script de normalización (no se ejecuta solo): `scripts/normalize_regions_languages.py` (`--dry-run` por defecto) lista los cambios `antes -> después`; `--apply` los escribe.
