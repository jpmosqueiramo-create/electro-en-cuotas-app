# Historial privado de pagarés independientes

## Uso
En Administración → Documentación, completar el pagaré y confirmar **Guardar pagaré y preparar PDF**. El guardado conserva datos y PDF, pero no acredita firma ni pago. La firma sigue siendo manual. En **Ver historial de pagarés**, buscar por inicio del nombre completo o de una palabra del nombre/apellido (sin distinguir mayúsculas ni acentos), o DNI completo de 7/8 dígitos. Reimprimir recupera exactamente los bytes originales.

Los documentos descargados antes de esta funcionalidad no se importan automáticamente. No hay edición, eliminación ni vinculación a contratos; cambiar datos y guardar crea una nueva copia.

## Datos y compatibilidad
Nueva colección `independent_promissory_notes`, sin cambios a colecciones existentes. ID UUID v4 aleatorio, nunca DNI o nombre. Campos: schemaVersion=1, rendererVersion=INDEPENDENT_ARS_V1, input (snapshot validado del formulario), amountCents entero, searchKeys (prefijos normalizados), savedAt ISO UTC de servidor, savedBy UID, fingerprint SHA-256 del contenido/actor, pdfBytes Buffer y pdfSha256. PDF máximo 256 KiB, todo en una transacción. Los datos de esta colección son personales y requieren la misma protección y política de conservación que la documentación administrativa.

API administrativa POST `/api/admin/documentacion/pagares-independientes` con acciones SAVE/LIST; descarga GET `/:id/pdf`. Auth y permisos administrativos se verifican en cada petición. SAVE exige confirmed=true e ID estable del intento. Mismo ID/contenido/actor devuelve el registro existente; diferencias devuelven 409. Reintentos tras respuesta perdida no duplican mientras se conserve el comando del formulario. Tras cerrar o recargar antes de recibir confirmación, consultar primero el historial: una nueva confirmación usa otro ID y puede crear una copia adicional.

El endpoint previo singular de PDF continúa sin escrituras. El renderer y los modelos legales existentes no cambian. No se asignan números CH ni se escriben solicitudes, contratos, presupuestos, cuotas o pagos.

Reglas: excluir la nueva raíz del permiso genérico de administrador; ningún cliente Firestore accede directamente, tampoco administradores. Solo la API Admin SDK autenticada. Publicar las reglas requiere autorización explícita. Sin esa regla, la política de acceso directo anterior permitiría a administradores modificar la colección.

LIST devuelve únicamente datos de la tarjeta; búsqueda por cuerpo POST, sin nombres/DNI en URLs. Páginas de 20 registros. Recientes por savedAt descendente; búsquedas por ID para usar índices simples automáticos. No orden alfabético en resultados filtrados. PDF privado/no-store, identificador opaco, descarga sin información personal en nombre de archivo; integridad SHA-256 verificada. No registro de contenido, credenciales ni datos personales en logs de aplicación.

## Verificación
- `scripts/testIndependentNoteHistoryEmulator.ts`: autorización, confirmación, concurrencia, reintentos, conflictos, búsqueda, paginación, PDF exacto/corrupción, reglas directas y ausencia de contratos/pagos.
- `scripts/testIndependentPromissoryNoteBrowser.ts`: respuesta perdida después del guardado real en emulador, reintento, edición, recarga, búsqueda DNI/nombre, descarga byte a byte, escritorio/móvil.
- Regresiones: `testIndependentPromissoryNoteEmulator.ts`, `testContractContingencyEmulator.ts`, validación pura `testIndependentPromissoryNote.ts`.
- Emuladores aislados demo-cuenta-hogar: Auth 9099 y Firestore 38080; sin importación de datos. El navegador bloquea el emulador ajeno 8080 y Firebase externo. La bandeja ajena al módulo puede mostrar errores de conexión por ese aislamiento; esta prueba verifica el módulo de pagarés, no toda la bandeja.
- TypeScript, ESLint y build sin red externa ni credenciales administrativas. No despliegue ni modificaciones productivas.

Resultado local: PASS en las cuatro suites de emuladores/navegador y en la suite pura, TypeScript, ESLint y build completo (incluye verificación del manifiesto de 39 archivos del renderer y artefacto de despliegue). Datos exclusivamente sintéticos. Las esperas del test de navegador se ajustaron para hidratación, carga inicial del historial y finalización de la descarga; no se retiraron comprobaciones. Comprobación visual a 1280 y 390 px, sin desbordamiento horizontal.

## Versión de impresión final (24/12/2026)

Los nuevos PDF usan `INDEPENDENT_ARS_V2`: se elimina únicamente la leyenda
«Verificá todos los datos antes de firmar. La preparación o impresión de este
documento no sustituye la firma manuscrita.» El contenido del pagaré, los datos
y el espacio de firma se conservan. El historial sigue devolviendo los bytes
guardados: los documentos V1 no se migran ni se sustituyen al descargarlos o
reintentar una confirmación anterior. El modelo de contingencia no cambia.

Validación: TypeScript, ESLint, suite del PDF y regresión de historial en
Auth/Firestore/Storage Emulator demo-cuenta-hogar: PASS. Build sin red: PASS.
Inspección visual de muestras sintéticas normal y de longitud máxima: una página,
sin leyenda de preparación y conservando la firma. No se modificaron documentos
productivos, modelos de contingencia ni reglas; sin despliegue.

## Eliminación definitiva con confirmación

En cada resultado del historial se ofrece «Eliminar definitivamente». La
confirmación identifica nombre, DNI, importe y vencimiento y advierte que no se
puede recuperar. Cancelar no hace ninguna petición de eliminación. Solo una sesión
administrativa vigente puede ejecutar la acción `DELETE`, con `confirmed: true`,
ID UUID y `expectedSavedAt` correspondientes al registro mostrado.

La transacción elimina el documento de `independent_promissory_notes`, incluyendo
el PDF embebido, datos personales, importes y fechas. No es un archivado: desaparece
de las búsquedas y la descarga responde 404. Se conserva únicamente una barrera
técnica en `independent_promissory_notes/{uuid}/lifecycle/deleted` con
`schemaVersion`, `deletedAt` y `deletedBy` (UID administrativo). No contiene datos
del deudor ni PDF y evita que un SAVE antiguo resucite un registro eliminado. El
SAVE lee esa barrera en la misma transacción; DELETE repetido es idempotente.
Las reglas existentes ya bloquean el acceso directo a toda esta colección y sus
subcolecciones; no se modificaron reglas ni permisos.

Los enlaces PDF preparados en el componente del historial se descartan al
confirmar. No es posible retirar copias ya descargadas, impresas o abiertas en
otras pestañas. No se eliminan solicitudes de datos, documentos del cliente,
contratos, cuotas ni pagos relacionados con otros circuitos.

Suite `testIndependentNoteDeletionEmulator.ts`: confirmación ausente, permisos,
confirmación desactualizada, concurrencia, respuesta perdida y reintento, bloqueo
del guardado antiguo, PDF no disponible, conservación de otros pagarés, reglas,
cancelación y confirmación en navegador de escritorio/móvil. Solo datos sintéticos
con Auth/Firestore/Storage Emulator y proyecto demo-cuenta-hogar.

Validación de eliminación: suite nueva y regresión de historial PASS; navegador
1280/390 PASS; TypeScript, ESLint y build sin red PASS. Solo registros sintéticos
fueron eliminados. Sin despliegue ni cambios en datos productivos.
