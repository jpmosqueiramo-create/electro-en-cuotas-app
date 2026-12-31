# Datos del cliente en una venta anterior guardada

Administración → Ventas anteriores → abrir venta → Datos del cliente → Completar datos del cliente.

Reutiliza HistoricalClientPicker y sus seis fuentes verificadas. La elección rellena un borrador editable; no guarda. La acción “Guardar datos del cliente” muestra los valores anteriores y nuevos y exige confirmación. Cancelar descarta el borrador. Los datos faltantes de la ficha elegida quedan vacíos y pueden completarse manualmente. El nombre es obligatorio.

## Persistencia y compatibilidad

Se agrega SET_CLIENT al mecanismo histórico existente, con permisos administrativos y correo verificado en la misma ruta POST. Payload estricto: clientName, clientDocument, phone y locality, todos string con los límites existentes. No admite cuotas, pagos, vendedor ni campos adicionales. Mantiene revision, expectedRevision, actor y comando idempotente. Una modificación concurrente invalida la revisión; debe reabrirse la venta para obtener la versión actual.

No cambia el schema de la venta ni requiere migraciones, reglas o índices. Los cuatro campos ya existen. En ventas_anteriores_v1/{id}/commands/{commandId}, solo SET_CLIENT agrega previousClient (los cuatro strings anteriores); el campo data conserva los nuevos valores, actor y at el responsable y fecha. Este registro es compatible con comandos anteriores que no tienen previousClient.

La venta muestra los datos actualizados en los consumidores que leen la ficha vigente, incluido seguimiento. No modifica fichas de origen, documentos ya emitidos ni snapshots de comisiones anteriores. Conserva producto, fecha, seguimiento, asignación, cuotas, saldos, contadores y documentos de pagos.

## Verificación — 2026-12-26

- TypeScript y ESLint de los cuatro archivos TS/TSX afectados: PASS.
- scripts/testHistoricalSavedClientEmulator.ts: PASS, con demo-cuenta-hogar, Auth 9099, Firestore 38080 y Storage 9199; datos y usuarios sintéticos.
- Casos: seis fuentes, homónimos, paginación, revalidación, autorización, tipos inválidos, payload con campos financieros rechazado, reintentos concurrentes del mismo comando, comando reutilizado con datos distintos, revisión obsoleta y dos actualizaciones simultáneas.
- Comparación completa de todos los campos ajenos al cliente y metadatos, más datos y updateTime de cada documento de pago antes/después: sin alteraciones.
- Navegador aislado: selección sin escritura, cancelación de confirmación, cancelación del editor, guardado confirmado y reapertura. Regresión de la carga nueva y de sus campos comerciales conservados. Escritorio 1280 y móvil 390 sin desbordamiento.
- La suite reutiliza las validaciones unitarias de scripts/testHistoricalSales.ts (PASS). No se considera ejecutada la suite general de comisiones que requiere otro puerto.
- npm run build: PASS (compilación aislada con red denegada, sin credenciales administrativas; validación del artefacto incluida).

Pruebas ejecutadas con el runner tsx instalado y Firebase CLI, sin dependencias nuevas. La suite requiere emuladores nuevos, NEXT_PUBLIC_ADMIN_EMAIL autorizado en sus reglas, Java, Chrome/CDP y localhost:3000 disponible. No ejecutar contra servicios reales. El helper existente redirige el navegador a Firestore 38080.

No se desplegó ni se modificaron datos productivos. OpenAI permanece desactivado en las pruebas.
