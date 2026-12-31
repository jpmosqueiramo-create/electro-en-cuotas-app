# Guías de traslado X — módulo independiente

## Alcance

Ruta administrativa: `/admin/guias-traslado`. Emisión de guías para redespacho de mercadería de terceros, referenciando el Remito R original del proveedor. No es integración fiscal ni certificación de suficiencia legal para circular. Sin CAE/CAI ni conexión ARCA. El responsable debe confirmar CUIT y domicilio real del depósito antes de emitir.

Se reutilizan autenticación administrativa, estilos del panel, logo oficial, jsPDF, jsPDF-autotable y la proyección existente de solicitudes. No se invocan ni modifican los renderizadores ni las operaciones de remitos de ventas, contratos, presupuestos, stock o pagos.

## Uso

1. Administración → Guías de traslado X → Nueva guía X.
2. Confirmar razón social, CUIT y domicilio real del depósito. Es posible guardar el origen como predeterminado. Los cambios no alteran documentos anteriores.
3. Completar transporte. Se recuerdan patente y chofer de la última emisión.
4. Elegir destinatario de `solicitudes` o `solicitudes_cuenta`, o completar manualmente. La selección conserva colección e ID; las correcciones del formulario nunca escriben en la ficha original.
5. Completar proveedor, número y fecha del Remito R, mercadería y salida. Las fechas se guardan como fechas civiles, sin conversión horaria; hoy usa Argentina.
6. Revisar y confirmar emisión. Solo entonces se asigna el número definitivo. El botón se bloquea mientras responde el servidor. Ante respuesta perdida, reintentar en el mismo formulario conserva el identificador; antes de abandonarlo revisar el historial. Un formulario nuevo representa una emisión nueva y no deduplica traslados por nombre o número R (un R puede respaldar varios redespachos).
7. Ver / Imprimir PDF: Original u Original + Duplicado. Descargar o abrir el PDF y usar la impresión A4 del visor. No se imprime automáticamente ni se envían mensajes.
8. Cambiar estado mediante confirmación. Anular requiere motivo. La guía emitida no se edita: duplicar abre un formulario con nueva fecha y sin número ni aprobación. La nueva emisión requiere confirmación.

## Modelo privado y compatibilidad

Colecciones nuevas, sin migraciones de colecciones anteriores:

- `dispatch_guides/{commandId}`: `GuideDraft` normalizado, `id`, `number`, `type=REMITO_X_TRASLADO`, `status`, `revision`, timestamps ISO y UIDs de creación/actualización, `pdfVersion=1`, huella de actor+contenido. `recipientRef` opcional con colección+ID. Emisor y destinatario son snapshots.
- `dispatch_guides/{id}/pdfs/{1|2}`: bytes Firestore del PDF original o de ambas copias, SHA-256 y versión. Se guardan atómicamente con la guía; no se usa Storage ni URL pública.
- `dispatch_guides/{id}/events/{commandId}`: acción, actor, fecha, revisión, estado, estado anterior/motivo cuando corresponden y huella de idempotencia. Solo servidor.
- `dispatch_guide_counters/0001`: `lastNumber` entero. Serie exclusiva `X-0001-00000001` hasta `99999999`, sin reseteo ni reutilización de números anulados.
- `dispatch_guide_settings/issuer`: issuer, revision, updatedAt/updatedBy. Conflictos por revisión; reintento del mismo valor es idempotente.
- `dispatch_guide_settings/transport`: últimos datos confirmados de transporte. Sin historial de vehículos ni geolocalización.

Transacción: comprueba replay y referencia opcional del destinatario, lee contador, genera PDF y crea guía/PDF/evento/contador/último transporte conjuntamente. Los reintentos usan el mismo commandId UUID y rechazan contenido distinto. Estado y eventos también se actualizan en transacción con revisión e idempotencia. Sin endpoints de borrado o edición del snapshot.

Estados: emitido → en_transito/entregado/anulado; en_transito → entregado/anulado. Entregado y anulado son terminales. No afectan el estado de una venta.

Los PDFs originales se devuelven por sus bytes guardados, aunque cambie el emisor o estado. La reimpresión de anulados se renderiza con la marca ANULADO; el original permanece conservado privadamente. El renderizador versión 1 debe mantenerse para esas reimpresiones.

## Acceso y privacidad

Todas las APIs, incluyendo descargas y autocompletado, verifican la autenticación administrativa existente, revocación, usuario vigente, MFA cuando aplica y correo verificado. Las descargas tienen no-store, noindex y no-referrer. No hay datos personales en nombres de archivo, identificadores o logs del servicio. PDF se abre con blob local autenticado, que se revoca al reemplazarlo o cerrar la sesión.

Las reglas excluyen las tres raíces nuevas del permiso genérico administrativo: ni siquiera un cliente SDK autenticado como administrador puede escribir un contador o documento directamente. El SDK Admin opera exclusivamente a través de los servicios controlados. Las demás reglas permanecen iguales. El cambio de reglas está **solo probado en emuladores; no desplegado**. Antes de una futura publicación se necesita autorización específica para instalar estas reglas junto con el módulo.

## Paginación, límites y datos

Historial ordenado por fecha de salida e ID; cursor estable de fecha+ID. Lee hasta 100 documentos por página y filtra número, cliente, localidad, R y estado dentro de cada página. Continuar páginas completa la búsqueda; una página sin coincidencias no significa fin del historial. Fechas se filtran en Firestore; no se requiere índice compuesto adicional. Las inserciones posteriores se ven al actualizar.

Autocompletado: páginas de 100 de cada colección mediante readAdminRequestPage; proyección mínima de contacto, sin anexos, contratos ni datos financieros. Búsqueda sobre páginas cargadas, con opción de continuar. Coincidencias nunca se unen automáticamente.

Hasta 50 ítems; cantidades enteras 1–9999. Textos acotados. Helvetica existente soporta alfabeto latino: caracteres no representables se rechazan para evitar PDFs corruptos. Fecha R no posterior a la salida. CUIT del emisor validado por formato y dígito; esa validación no acredita identidad o inscripción. Los PDFs tienen límite de 850 KB por copia almacenada; la emisión falla atómicamente si se excede. No hay adjunto del R original en esta versión.

## Pruebas reproducibles

Node y dependencias existentes (`tsx` ya instalado). Auth 9099, Firestore 8080, Storage 9199, proyecto `demo-cuenta-hogar`; reglas de este checkout cargadas en el emulador. Usuario administrativo sintético con el identificador configurado; no se usan credenciales ni registros productivos. OpenAI desactivado.

Variables servidor/tests: GCLOUD_PROJECT y NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-cuenta-hogar; FIRESTORE_EMULATOR_HOST=127.0.0.1:8080; FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099; FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199. Para navegador: NEXT_PUBLIC_E2E_TEST_MODE=1, NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 y configuración web demo; Next en localhost:3300. No cargar .env de producción.

- `npx tsc --noEmit --incremental false`.
- ESLint de los archivos TypeScript nuevos y navigation.ts.
- `npx tsx scripts/testDispatchGuides.ts`: validaciones, duplicación, estados, PDFs y comparación exacta de renderizadores de ventas/stock contra la base 0b6c541.
- `npx tsx scripts/testDispatchGuidesEmulator.ts`: concurrencia, idempotencia, validación, permisos, archivos inmutables, auditoría, filtros paginados, reglas de acceso directo y sentinelas de datos existentes intactas.
- `npx tsx scripts/testDispatchGuidesBrowser.ts`: usuarios sintéticos; formulario, ambas fuentes de clientes, confirmación invalidada al editar, emisión, copias PDF, estado, recarga, búsqueda, duplicación y cierre de sesión; escritorio 1280 y móvil 390/320.
- `npx tsx scripts/testFirestoreRules3B6A.ts`: 36 comprobaciones existentes. Ejecutar suites de Auth en serie: esta suite renueva la contraseña del administrador sintético, revocando tokens anteriores.
- `npx tsx scripts/testProductionV9Policy.ts`: política documental vigente.
- PDF: evidencia sintética en `/private/tmp/dispatch-guide-evidence`; 1 página original, 2 original+duplicado, caso extremo 16 páginas (50 ítems extensos x 2), anulado. Extraer con pypdf y revisar renderizados de todos los folios.
- Build normal con red bloqueada, sin credenciales Admin ni conexión a producción.

La suite heredada `testProductionAdapterEmulator.ts` se detiene en `DOCUMENT_EDITION_ORIGIN_INVALID`: su paquete sintético anterior no coincide con el vínculo de edición V9 de su fixture actual. El mismo fallo se reprodujo en una copia limpia de 0b6c541, sin los cambios de este módulo. No se modifica esa suite, la política documental ni los remitos para omitir el control. Registrar por separado este bloqueo; no presentarlo como PASS.

## Resultado verificado de esta entrega

- TypeScript: PASS; ESLint: PASS sin advertencias; diff: sin errores de espacios.
- Build normal Next 16.2.1 y verificación del artefacto: PASS (red bloqueada).
- Suite pura de guías: PASS. Suite Auth/Firestore Emulator: PASS. Suite navegador: PASS.
- Regresión de reglas existente: 36/36 PASS. Política documental V9: PASS.
- PDF A4: textos y todos los ítems verificados por extracción; revisados visualmente los 16 folios del caso extremo y el formulario móvil.
- Suite antigua de adaptador documental: BLOQUEADA por el error de edición explicado arriba, reproducido también en el commit base limpio. No equivale a una regresión completa de emisión contractual aprobada.
- Ningún despliegue, cambio de main, llamada OpenAI, mensaje ni escritura productiva. Solo se editaron los dos archivos existentes autorizados y se agregaron los doce nuevos previstos.
