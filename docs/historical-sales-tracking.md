# Ventas anteriores — seguimiento independiente

Ruta administrativa `/admin/ventas-anteriores`, accesible desde el menú. Permite
cargar cliente, referencia/documento y teléfono opcionales, producto, fecha original,
referencia de venta y notas; entre 1 y 12 cuotas desde el panel con vencimientos e importes
originales editables antes de guardar. Cada cuota puede incorporar un pago total o
parcial y la fecha efectiva, ingresada explícitamente sin asumir la fecha de hoy. Se revisan total, pagado y saldo antes de confirmar.

El calendario mensual es una sugerencia con ajuste al último día del mes. No aplica
factores, tasas, intereses, impuestos ni recálculos de precios. La lectura de saldos
reutiliza `financialSummary`, el motor existente de cuotas. Los pagos se registran
primero contra los saldos parciales arrastrados, luego contra la cuota elegida y por último contra cuotas futuras. Se rechaza el exceso sobre el saldo disponible. La última cuota conserva cualquier faltante. Cada parte guarda su importe original y, cuando corresponde, los pesos proporcionales recibidos. Los centavos se distribuyen por acumulación sin perder el total del recibo. El identificador opcional paymentGroup vincula las partes para revertirlas juntas, y collectionNumber identifica la cuota elegida. El contador opcional collectionCount por cuota distingue un cobro de un adelanto. Para ventas antiguas se reconstruye con los pagos vigentes al registrar un nuevo cobro.

El detalle permite agregar pagos de seguimiento o pagos anteriores faltantes,
consultar fechas, revertir un pago con motivo y volver a cargarlo correctamente.
Los registros originales y la corrección se conservan. El listado tiene búsqueda
por nombre/apellido sin distinción de acentos u orden, documento, producto o
referencia; filtros por cuotas vencidas, al día, pagadas y fecha original de venta.
El orden habitual permite cargar más ventas por página. Al elegir el último pago del cliente (fecha efectiva) o el último cobro registrado (momento de carga), el panel consulta todas las páginas antes de ordenar de más reciente a más antiguo. Las ventas sin pagos vigentes quedan al final. Para los pagos distribuidos entre cuotas, la tarjeta presenta el importe del cobro completo y la cuota elegida al cobrar.

## Moneda, vendedor afiliado y pagos

El selector del panel admite de 1 a 12 cuotas. La consulta y el seguimiento conservan los plazos de ventas existentes. La venta guarda currency (ARS o USD). Los registros sin moneda se leen como ARS. Los campos amountCents y paidByInstallment conservan centésimos de la moneda de la venta.

En una cuota en USD, cada pago guarda los centavos de dólar aplicados y receivedArsCents, los centavos de pesos efectivamente recibidos. El operador indica ambos importes, también al incorporar pagos anteriores. Los pagos parciales pueden tener equivalencias distintas. La reversión conserva el recibo y devuelve al saldo la cantidad aplicada en la moneda original. Para la comisión manual de una cuota en USD completamente pagada, la base en pesos es la suma de los recibos vigentes de esa cuota.

### Reasignar una venta y sus comisiones

En el detalle de **Ventas anteriores**, Administración puede elegir **Reasignar
venta** y seleccionar un vendedor afiliado activo. Las comisiones anteriores se
conservan por defecto. Al marcar una o varias cuotas, el resumen indica el total
en pesos que se trasladará al confirmar. También se pueden trasladar después al
vendedor afiliado actual. Solo se puede dejar la venta sin asignar si todavía no
tiene comisiones. Las nuevas comisiones siguen requiriendo autorización por cuota
y usan la configuración vigente del vendedor afiliado de la venta.

El comando `SET_VENDOR` acepta `vendorId` (string) y `commissionInstallments`
(array de números de cuota enteros, sin repetir). Para una venta con comisiones
el array es obligatorio. Una lista vacía cambia únicamente la venta. El formato
anterior sigue siendo válido para ventas sin comisiones. La venta mantiene
`vendorId` y `vendorName`. Cada entrada de `commissionByInstallment` conserva
el importe en pesos, la base, el porcentaje, la configuración, el autor y la
fecha originales. Solo cambian su vendedor afiliado y el `movementId` vigente.

El traslado requiere los permisos de escritura de comisiones. Al abrir la
reasignación, el panel consulta `GET /api/admin/ventas-anteriores?assignment=<id>`.
La respuesta contiene la revisión de la venta y los números de cuota disponibles
en `transferable`. Si la verificación falla, solo se permite cambiar la venta.
Al guardar, la transacción vuelve a verificar la revisión y la disponibilidad
íntegra de cada movimiento mediante el cálculo FIFO de las liquidaciones. Si una cuota tiene una reversa o
está incluida, incluso parcialmente, en una liquidación confirmada o pagada,
el envío completo se rechaza. Se puede desmarcar esa cuota y confirmar el resto.

Por cada comisión trasladada se agrega una `REVERSA_COMISION` vinculada al
movimiento original y un `AJUSTE_ADMINISTRATIVO` del mismo importe para el
destino en `ledger_comisiones_movimientos`. Ambos conservan `historicalSaleId`
y `cuotaNumero`. La cuenta corriente y las liquidaciones leen estos movimientos
sin cambios. La venta, los movimientos y el comando se guardan juntos. El
comando incluye `assignmentAudit` con `previousVendorId`, `vendorId` (strings)
y `transfers` (array de objetos con `number` entero, `previousVendorId`,
`previousMovementId`, `reversalId` y `movementId` strings). Repetir el mismo
envío no duplica movimientos. No se requiere migración de ventas ni de comandos.

## Persistencia y compatibilidad

Colección nueva `ventas_anteriores_v1/{saleId}`. Es aditiva; no migra ni modifica
colecciones existentes. Schema `HISTORICAL_SALE_V1`:

- `id` string; `revision` entero positivo.
- `clientName`, `clientDocument`, `phone`, `product`, `originalReference`, `notes`: strings.
- `saleDate`: fecha calendario YYYY-MM-DD.
- `installments`: array de `{number, dueDate, amountCents}` con numeración consecutiva.
- `paidByInstallment`: array de enteros en centavos, alineado con cuotas.
- `lastPaidOnByInstallment`: array de fechas YYYY-MM-DD o null, incluyendo cuotas
  cuyos pagos no están en la página visible del historial.
- `createdAt`, `updatedAt`: instantes ISO UTC; `createdBy`, `updatedBy`: UID.

Subcolección `payments`: documentos con id, installmentNumber, amountCents, paidOn,
kind (`HISTORICAL` o `FOLLOW_UP`), reference, recordedAt/by y reversedAt/by/reason.
Los pagos iniciales usan IDs determinísticos `initial_NNN`; los adicionales se
vinculan al commandId. La fecha efectiva se conserva separada de la fecha de carga.

Subcolección `commands`: schema `HISTORICAL_SALE_COMMAND_V1`, digest del comando y
actor, at, action, data, result. CREATE, PAY y REVERSE son transacciones atómicas.
Reintentar un commandId devuelve el mismo resultado sin duplicar dinero; reutilizarlo
con otros datos falla. expectedRevision evita sobrepagos y pérdidas concurrentes.
Una reversa resta el pago una sola vez y recalcula la última fecha de pago activa
para esa cuota, sin alterar vencimientos ni importes originales.

API `/api/admin/ventas-anteriores`: GET paginado de 100 ventas, detalle con historial
de 50 pagos por página y POST con cuerpo JSON acotado a 64 KiB. Listado ordenado por
ID; historial por recordedAt descendente con cursor de documento. Usa índices
simples existentes. Respuestas privadas no-store; requiere administrador vigente
con correo verificado. Las reglas actuales por defecto son sólo Administración:
no se modifican ni despliegan Rules. Cliente y vendedor afiliado no tienen acceso.

El módulo no crea contratos, pagarés, recibos X, cuentas de cliente, movimientos de
ledger ni custodia de efectivo por el solo registro del pago. Generar una comisión requiere un comando administrativo independiente. Tampoco aparece en sus totales actuales.
La navegación, página y API son sus únicos consumidores. Una eventual integración
con esos circuitos requiere una tarea separada; esta carga no presume nuevos cobros.

## Verificación

- testHistoricalSales: centavos, importes originales, cuotas parciales/pagadas,
  vencidas, fechas históricas, calendario y validaciones.
- testHistoricalSalesEmulator: idempotencia, concurrencia, sobrepago, reversa,
  fechas, aislamiento, autorización, reglas existentes y paginación.
- runHistoricalSalesBrowser: carga y revisión, fechas originales, pago parcial,
  pago nuevo, reversa, búsqueda, persistencia tras recarga y reintento de carga
  guardada con respuesta interrumpida, sin duplicación, en 1280/390 px.
- testHistoricalReassignmentEmulator cubre traspasos parciales, importes originales
  de ventas en USD, liquidaciones, concurrencia y reintentos. Con
  `TEST_HISTORICAL_BROWSER=1` incluye el flujo en Chrome a 390 y 1280 px.
- TypeScript, ESLint y build; sin datos productivos en las pruebas.

El filtro **Con cuotas vencidas · más de un mes sin cobros** incluye ventas con saldo pendiente cuando pasó más de un mes calendario desde el último pago efectivo vigente, incluso parcial. Sin pagos se usa la fecha original de venta. Se toma el día de Argentina y, si el mes siguiente es más corto, su último día. El filtro ordena todas las páginas desde la fecha de referencia más antigua y conserva los vencimientos originales de las cuotas.

El panel de Ventas anteriores guarda la localidad en el campo opcional `locality` (texto de hasta 120 caracteres) de cada venta en `ventas_anteriores_v1`. Las ventas sin este campo siguen disponibles y se pueden completar desde el detalle, sin migración. El filtro admite coincidencias parciales y busca en todas las páginas del listado.

El listado abre el detalle de la venta en una ventana. El seguimiento admite una fecha de promesa `promisedOn` (AAAA-MM-DD) y un comentario `followUpComment` (hasta 1000 caracteres), ambos opcionales. Guardar el seguimiento actualiza estos campos y la localidad en una transacción con control de revisión. Los datos se pueden quitar dejando el campo vacío.

Desde el detalle, **Eliminar venta** retira la venta del listado y del seguimiento al confirmar. La transacción conserva la ficha previa en `ventas_anteriores_v1/{id}/archive/deleted` con `sale`, `deletedAt` (fecha ISO), `deletedBy` (UID) y `revision` (número). Los pagos, comandos y movimientos de comisión conservan sus identificadores para auditoría. El ID eliminado queda reservado. Las ventas anteriores existentes admiten esta operación sin migración.
