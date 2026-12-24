# Solicitud de datos para pagaré independiente

## Circuito
En Documentación, abrir **Ver solicitudes de datos** → **Crear enlace privado para el cliente** → copiar y compartir manualmente. El formulario se titula exactamente **Completar solicitud para mandato de compra**. No se envían mensajes automáticamente.

El cliente, sin cuenta, completa nombre, DNI, domicilio, localidad, provincia, teléfono/WhatsApp y correo opcional. Carga DNI frente, DNI dorso y servicio/comprobante de domicilio. Confirma el envío para revisión administrativa. No hay importe, vencimiento, aceptación de pagaré, firma ni creación de contrato en este formulario.

Administración actualiza el listado, revisa datos y descarga documentos. **Usar datos revisados en un pagaré nuevo** requiere confirmar que se reemplazará el formulario sin guardar. Solo precarga nombre, DNI y domicilio completo; deja importe y vencimiento vacíos. Se reutiliza el formulario y guardado del pagaré independiente publicado. No modifica copias anteriores ni crea expedientes. La procedencia recibida se conserva en esta solicitud; no se añade una vinculación contractual al pagaré.

## Persistencia y privacidad
- Colección nueva `independent_note_intakes`; ID UUID v4 opaco. Documento: schemaVersion=1, createdAt/expiresAt ISO, createdBy UID, tokenHash SHA-256, status ACTIVE/SUBMITTED/REVOKED, personal inicialmente null; después snapshot validado, submittedAt, submissionHash y consentVersion=DATA_DOCUMENT_REVIEW_V1. Revocación: revokedAt/revokedBy. rateStart/rateCount limitan solicitudes válidas a 40/minuto por enlace.
- Subcolección `documents`: un slot por DNI_FRONT/DNI_BACK/ADDRESS_PROOF; state RESERVED/COMMITTED, sha256, mime, size, path, reservedAt, uploadedAt. Sin nombres originales de archivos ni datos personales en rutas.
- Storage privado bajo `independent-note-intakes/{id}/{tipo}`. Hasta tres archivos de 10 MiB por solicitud. Reutiliza configuración explícita del bucket y validación de firma MIME. Sin URL pública, token de descarga Firebase ni URL firmada. El prefijo no tiene permisos en las reglas Storage actuales: no se modifican esas reglas ni otros prefijos.
- Se excluye la nueva colección del permiso Firestore genérico, incluyendo subcolecciones. Solo API Admin SDK con autorización administrativa para crear/listar/revisar/revocar/descargar.
- Enlace de siete días, secreto aleatorio de 32 bytes generado por Web Crypto en el administrador, guardado solo como hash en servidor. Secreto en fragmento URL: el cliente lo retira de la barra y lo usa exclusivamente en cabecera. No aparece en logs de ruta, referer ni metadatos de la página. No se guarda en localStorage/sessionStorage.
- El acceso público devuelve solo estado, vencimiento y tipos recibidos: nunca datos personales guardados, contenido, rutas Storage ni información financiera. POST con control de Origin; no es una prueba de identidad del cliente. Quien reciba el enlace puede completar la solicitud y debe tratarse como portador no verificado.
- Descargar archivos exige autenticación administrativa vigente; descarga attachment, no-store, nosniff, CSP sandbox. No hay vista previa incrustada ni OCR. La validación de formato no sustituye un escaneo antivirus; revisar documentos descargados con herramientas seguras.

## Reintentos, límites y recuperación
Crear enlace usa ID/token estables en memoria hasta confirmación. Si se cierra la pestaña antes de recibir respuesta, el listado conserva la solicitud pero no permite recuperar el secreto: revocar y generar otro enlace. El link visible se pierde al recargar, por diseño.

Cada archivo reserva su slot en Firestore antes de Storage; creación condicional del objeto y hash permiten reintentar los mismos bytes, incluso si se perdió la respuesta. Una carga confirmada no se reemplaza. Para corregir archivos o datos enviados, revocar y crear otro enlace. Confirmar datos exige los tres slots COMMITTED; repeticiones idénticas son idempotentes. Cambios posteriores son rechazados. Se revalida expiración/revocación al finalizar cargas.

Si el enlace se revoca o vence durante una carga, puede quedar un objeto privado y un slot RESERVED, sin descarga por API. No se borran automáticamente datos por un error ni se eliminan objetos concurrentes. La reconciliación/retención y eventual eliminación administrativa son tareas futuras, con autorización explícita; esta entrega no incluye un recolector de archivos huérfanos ni un botón de eliminación.

No se deduplican personas por DNI: distintas solicitudes pueden corresponder a la misma persona. Revisar antes de generar un pagaré nuevo. No hay recordatorios, envío automático de mensajes, firma electrónica, creación de solicitud comercial, contrato ni cambio de pagos.

## Verificación y publicación
Pruebas aisladas en demo-cuenta-hogar con Auth 9099, Firestore 38080 y Storage 9199, sin importar datos. Configuración temporal de emuladores fuera del repositorio. Chrome aislado y Next dev 3000; tráfico al emulador preexistente 8080 y Firebase externo bloqueado. No se modifica la configuración actual del navegador/Firestore para la bandeja ajena a este módulo.

Suites nuevas: `testIndependentNoteIntakeEmulator.ts` y `testIndependentNoteIntakeBrowser.ts`. Regresiones del pagaré independiente, historial y modelos de contingencia; TypeScript, ESLint y build. La publicación requiere autorización separada del commit y de firestore.rules; no desplegar automáticamente.

## Ejecución de suites
Cada suite nueva requiere emuladores limpios y separados, sin importar datos, con reglas locales del commit bajo revisión. No ejecutarlas sobre un emulador compartido con datos que se deban conservar. Usar los hosts indicados arriba y `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-cuenta-hogar.appspot.com`; `FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199` y `STORAGE_EMULATOR_HOST=http://127.0.0.1:9199`. Mantener `CATALOG_AGENT_PROVIDER=simulated` y `ADMIN_ASSISTANT_PROVIDER=disabled`, sin credenciales administrativas productivas. Configurar `NEXT_PUBLIC_ADMIN_EMAIL=note-intake@example.test` exclusivamente en el proceso de prueba; la suite crea ese usuario en Auth Emulator. El navegador requiere localhost:3000 y puertos CDP 19228/19229 libres.

Con los emuladores preparados, comandos de prueba: `node node_modules/tsx/dist/cli.mjs scripts/testIndependentNoteIntakeEmulator.ts` y, en otra instancia limpia, `node node_modules/tsx/dist/cli.mjs scripts/testIndependentNoteIntakeBrowser.ts`. TypeScript: `node node_modules/typescript/bin/tsc --noEmit`; ESLint sobre los archivos nuevos/modificados. El build se ejecutó mediante el harness local sin red externa, sin ADC ni claves privadas, conservando las guardas originales.

## Resultado de esta entrega
PASS: suites nuevas de API/Auth/Firestore/Storage y navegador anónimo/administrativo; regresiones `testIndependentPromissoryNoteEmulator.ts`, `testContractContingencyEmulator.ts`, `testIndependentNoteHistoryEmulator.ts`, `testIndependentPromissoryNoteBrowser.ts`; validación pura `testIndependentPromissoryNote.ts`; TypeScript, ESLint y build. El manifiesto de 39 archivos congelados del renderer permaneció intacto; el artefacto final pasó 8342 inspecciones. Revisión visual a 1280 y 390 px, sin desbordamiento horizontal. El navegador verifica también reabrir un enlace revocado cambiando solamente su fragmento en la misma pestaña.

Las pruebas generaron únicamente datos y documentos ficticios en emuladores nuevos. El emulador preexistente de puerto 8080 no se modificó; sus conexiones se bloquearon en el navegador de prueba. Los mensajes de conexión de la bandeja ajena al módulo reflejan ese aislamiento, no un fallo del circuito probado. Storage Emulator emitió una advertencia de obsolescencia de Java, pero sus pruebas de reglas y almacenamiento completaron correctamente. No se desplegó código ni reglas, no se enviaron mensajes ni se utilizaron datos productivos.

## Notificación administrativa al recibir el envío
Los nuevos envíos completos crean una alerta en la colección existente `alertas_admin`, en la misma transacción que cambia la solicitud a SUBMITTED. La campana y el panel de alertas actuales la reciben en tiempo real. No se crea un segundo sistema de notificaciones ni se cambian menús, reglas, índices o permisos.

ID determinístico: `independent_note_intake_{UUID}`. Campos: schemaVersion=INDEPENDENT_NOTE_INTAKE_ALERT_V1, tipo=DOCUMENTACION_PAGARE_RECIBIDA, intakeId opaco, mensaje con nombre y descripción del envío, fechaCreacion como server timestamp y leida=false. No incluye DNI, teléfono, email, domicilio, rutas de archivos ni secreto del enlace. El contador usa la consulta existente de alertas no leídas.

Solo se notifica al confirmar los datos con los tres documentos COMMITTED. Crear el enlace o cargar archivos parcialmente no notifica. Envíos inválidos, vencidos o revocados tampoco. Reintentos y concurrencia no duplican el aviso ni revierten su marca de leído. Si hay un conflicto al crear la alerta, la recepción completa también se revierte: no se confirma silenciosamente una solicitud sin aviso. Las solicitudes ya enviadas antes de esta mejora no generan avisos retroactivos.

La acción **Revisar datos y documentación** abre `/admin/documentacion?noteIntake={UUID}#solicitudes-datos` y consulta directamente la solicitud mediante la API administrativa. No depende de que esté en la primera página del listado. Se valida esquema e ID antes de construir el destino; no se transportan datos personales ni secretos por URL. Abrir la alerta no marca automáticamente su lectura ni genera un pagaré. Se conserva **Marcar leída** del panel.

Prueba nueva: `scripts/testIndependentNoteAlertsEmulator.ts`, con Auth, Firestore y Storage emulados y datos ficticios. Cubre transacción completa, concurrencia, respuesta perdida/reintento, aviso leído, rollback, datos privados excluidos, permisos y destinos inválidos. La parte navegador comprueba contador en vivo, tarjeta, acceso al detalle correcto, lectura y móviles/escritorio. `scripts/testIndependentNoteIntakeBrowser.ts` también comprueba una sola alerta después del envío real por la API pública y un reintento simulado.

Para verificar el contador sin modificar `firebase.ts` ni tocar el emulador preexistente 8080, el helper de prueba `redirectFirestoreForBrowser.ts` intercepta exclusivamente las peticiones Firestore demo a 8080 mediante Chrome DevTools y las dirige al emulador nuevo 38080. Se instala antes de navegar; ante un destino inesperado bloquea la petición. El navegador y la API utilizan la misma base demo. La identidad de administrador requerida por las reglas se crea exclusivamente en Auth Emulator; no se accede a ninguna cuenta real. Este helper no forma parte de la aplicación ni se ejecuta en producción.

Validación de notificaciones: PASS en la suite nueva (servidor y navegador), regresión del envío completo desde el enlace público con reintento, regresión de alertas de comentarios de vendedores afiliados y 84/84 verificaciones de enrutamiento de alertas/presupuestos. TypeScript, ESLint y build completo pasaron; manifiesto de 39 archivos y 8342 inspecciones del artefacto sin cambios en modelos legales. Solo emuladores y datos sintéticos; ningún despliegue ni cambio de reglas.

## Avisos anteriores y vendedores afiliados

- Documentación ofrece «Recuperar avisos pendientes anteriores». Procesa lotes de
  50 solicitudes ordenadas por ID, con continuación explícita. Solo considera
  `SUBMITTED`, datos personales válidos y los tres documentos `COMMITTED`.
  La fecha de vencimiento del enlace no descarta documentación ya recibida.
- Cada aviso utiliza el mismo ID determinístico que la recepción original.
  La transacción vuelve a leer estado, revisión, documentos y aviso. No reemplaza
  avisos existentes ni modifica `leida`; los reintentos y la ejecución concurrente
  no duplican. Un fallo parcial puede reintentarse desde el mismo lote.
- Campos opcionales nuevos en `independent_note_intakes`: `reviewedAt` (ISO),
  `reviewedBy` (UID). Se registran exclusivamente con «Marcar documentación
  revisada», por Administración. Abrir un archivo, leer un aviso o preparar un
  pagaré no constituye esa confirmación. No se modifica ningún contrato o pagaré.
- Limitación histórica: antes de esta versión no se guardaba constancia de revisión.
  No puede inferirse de un nombre/DNI ni de un pagaré independiente. Administración
  debe marcar las ya revisadas antes de recuperar los avisos. La recuperación no
  se ejecuta al abrir una pantalla ni automáticamente durante el despliegue.
- Nueva pestaña `/afiliado/solicitudes-datos`: cuenta activa y correo verificado,
  validados con Firebase Auth y el perfil `vendedores` en cada solicitud. La
  creación revalida el perfil dentro de la transacción; la atribución nunca se
  recibe del navegador. Campos nuevos: `origin` (`ADMIN`/`AFFILIATE`),
  `affiliateUid` y `affiliateId` en las solicitudes creadas por vendedores.
  Las anteriores sin esos campos continúan disponibles solo para Administración.
- `/api/afiliado/solicitudes-datos` permite únicamente `CREATE` y `LIST` de sus
  propias solicitudes. Proyección: referencia, fechas, nombre del cliente y estado.
  No devuelve DNI, teléfono, correo, domicilio, documentos ni secreto guardado.
  No permite revisar, emitir pagarés, recuperar avisos ni descargar documentación.
- Enlace de 7 días con el mismo formulario público y cargas privadas existentes.
  Solo se muestra completo durante la sesión de creación; no se persiste el secreto
  en almacenamiento del navegador. Reintento con el mismo ID/token; la revocación
  permanece en Administración. El vendedor copia el enlace para enviarlo por su
  cuenta; no se incorpora mensajería automática.
- Se usan índices de un solo campo existentes; no cambian reglas ni colecciones.
  No se asocia automáticamente el cliente a una operación comercial ni se alteran
  comisiones.
- Pruebas: `testAffiliateNoteIntakesEmulator.ts`,
  `testAffiliateNoteIntakesBrowser.ts`, regresión de recepción y alertas originales.
  Ejecutar con proyecto demo y Auth/Firestore/Storage Emulator, nunca producción.

### Validación local del 24/12/2026

- `npx tsc --noEmit`: PASS.
- ESLint de los archivos TypeScript/TSX afectados: PASS.
- `testAffiliateNoteIntakesEmulator.ts`: PASS (autenticación, aislamiento,
  concurrencia, reintentos, privacidad, recuperación paginada y revisión).
- `testAffiliateNoteIntakesBrowser.ts`: PASS, escritorio 1280 y móvil 390;
  pestaña, enlace, respuesta perdida, formulario público y revisión administrativa.
- `testIndependentNoteAlertsEmulator.ts`: PASS, incluida campana en tiempo real.
- `testIndependentNoteIntakeEmulator.ts`: PASS. La primera ejecución utilizó
  incorrectamente el mismo correo sintético para las dos identidades que esta
  suite distingue; se corrigió solo el entorno temporal y pasó sin alterar tests.
- `npm run build`: PASS dentro del sandbox sin red, usando la configuración web
  pública ya disponible y sin credenciales administrativas. Se verificó el bloqueo
  de conexiones locales y externas; manifiesto y artefacto también pasaron.
- Auth 9099, Firestore 38080 y Storage 9199, `demo-cuenta-hogar`. El navegador
  redirige únicamente las solicitudes demo de 8080 a 38080 con el helper CDP de
  pruebas existente. No se toca el emulador anterior ni servicios productivos.
- Sin despliegue, cambios de reglas, recuperación productiva ni mensajes reales.
