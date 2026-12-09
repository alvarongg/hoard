# Consumibles v2: análisis previo del código

Hallazgos de la lectura del código antes de implementar (rama `feat/consumables-v2`,
base `integration/hoard-wave3` en `0a03db6`).

## 1. Bug del selector de categoría (confirmado)

`frontend/src/components/consumables/ConsumableForm.tsx` usa `<Input list={datalistId}>`
con `category` inicializado en `"other"`. Un `<datalist>` filtra las sugerencias por el
texto ya escrito. Con `other` prellenado el navegador solo ofrece la opción que contiene
ese texto, así que las 16 categorías que sí devuelve `GET /consumables/categories` no se
ven. Además Chrome muestra el `value` crudo (`button_cell`), no la etiqueta traducida.
jsdom no filtra datalist, por eso los tests existentes no lo detectaron
(`ConsumableForm.test.tsx` solo comprueba el `<datalist>`).
El filtro de la barra (`ConsumablesToolbar`) ya usa un `<Select>` con `<optgroup>`; no
tiene el bug. Solo el formulario necesitaba cambio.

## 2. Descuento de stock al completar

- `MaintenanceMaterialService.deduct` (`maintenance_material_service.py`) genera un
  movimiento `out` por material, limitado al stock disponible (nunca negativo), y marca
  `MaintenanceSchedule.stock_deducted_at` para que sea idempotente.
- No distinguía herramientas de consumibles: un destornillador se "gastaba".
- El `unit` de `MaintenanceMaterial` es un snapshot del `unit` del consumible; la
  cantidad pedida y el stock se comparaban sin convertir unidades.
- `annotate` marcaba faltante con `quantity > available` sin considerar vencimiento.

## 3. Unidades

`Consumable.unit` era `String(30)` libre (default `u`). La cantidad ya es `Float` con
redondeo a 3 decimales, así que los decimales funcionaban en backend. El frontend usaba
`step="any"` sin agrupar unidades. No hay conversión.

## 4. Alertas y calendario

- `NotificationService._consumable_items` calcula las alertas al vuelo; la clave estable
  (`consumable:{id}:{kind}`) evita duplicados. Los vencimientos usan el mismo esquema, con
  la fecha de vencimiento dentro de la clave (una reposición con nueva fecha genera una
  alerta nueva).
- `GET /maintenance` solo devuelve tareas; el calendario no tenía forma de recibir otros
  eventos.
- La campana enlaza todo `consumable_*` a `/accessories`, por lo que los nuevos kinds
  heredan el enlace.

## 5. Producción usa `ensure_schema`, no Alembic

Las columnas nuevas van en `core/bootstrap.py::NEW_COLUMNS` y en la migración
`026_consumables_v2` (idempotente). El pase que marca las herramientas existentes como
reutilizables solo corre cuando la columna `consumes_on_use` se agrega por primera vez,
para no pisar ediciones posteriores del usuario en cada arranque.

## Decisiones

- Campo `consumes_on_use` (default `true`; `false` por defecto en categoría `tools`;
  `spare_parts` sigue consumiéndose).
- Un consumible = una fecha de vencimiento (`expires_on`), sin lotes. Limitación
  documentada en el USER_GUIDE.
- Conversión de unidades solo dentro de la misma familia medible (masa, volumen,
  longitud). Las unidades de conteo (`u`, `par`, `caja`...) no se convierten entre sí.
- `GET /maintenance/expiries?start&end` entrega los vencimientos al calendario.
