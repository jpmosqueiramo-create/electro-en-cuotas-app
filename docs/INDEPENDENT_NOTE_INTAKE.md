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

No se deduplican personas por DNI: distintas solicitudes pueden corresponder a la misma persona. Revisar antes de generar un pagaré nuevo. No hay recordatorios, notificaciones, envío automático, firma electrónica, creación de solicitud comercial, contrato ni cambio de pagos.

## Verificación y publicación
Pruebas aisladas en demo-cuenta-hogar con Auth 9099, Firestore 38080 y Storage 9199, sin importar datos. Configuración temporal de emuladores fuera del repositorio. Chrome aislado y Next dev 3000; tráfico al emulador preexistente 8080 y Firebase externo bloqueado. No se modifica la configuración actual del navegador/Firestore para la bandeja ajena a este módulo.

Suites nuevas: `testIndependentNoteIntakeEmulator.ts` y `testIndependentNoteIntakeBrowser.ts`. Regresiones del pagaré independiente, historial y modelos de contingencia; TypeScript, ESLint y build. La publicación requiere autorización separada del commit y de firestore.rules; no desplegar automáticamente.

## Ejecución de suites
Cada suite nueva requiere emuladores limpios y separados, sin importar datos, con reglas locales del commit bajo revisión. No ejecutarlas sobre un emulador compartido con datos que se deban conservar. Usar los hosts indicados arriba y `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-cuenta-hogar.appspot.com`; `FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199` y `STORAGE_EMULATOR_HOST=http://127.0.0.1:9199`. Mantener `CATALOG_AGENT_PROVIDER=simulated` y `ADMIN_ASSISTANT_PROVIDER=disabled`, sin credenciales administrativas productivas. Configurar `NEXT_PUBLIC_ADMIN_EMAIL=note-intake@example.test` exclusivamente en el proceso de prueba; la suite crea ese usuario en Auth Emulator. El navegador requiere localhost:3000 y puertos CDP 19228/19229 libres.

Con los emuladores preparados, comandos de prueba: `node node_modules/tsx/dist/cli.mjs scripts/testIndependentNoteIntakeEmulator.ts` y, en otra instancia limpia, `node node_modules/tsx/dist/cli.mjs scripts/testIndependentNoteIntakeBrowser.ts`. TypeScript: `node node_modules/typescript/bin/tsc --noEmit`; ESLint sobre los archivos nuevos/modificados. El build se ejecutó mediante el harness local sin red externa, sin ADC ni claves privadas, conservando las guardas originales.

## Resultado de esta entrega
PASS: suites nuevas de API/Auth/Firestore/Storage y navegador anónimo/administrativo; regresiones `testIndependentPromissoryNoteEmulator.ts`, `testContractContingencyEmulator.ts`, `testIndependentNoteHistoryEmulator.ts`, `testIndependentPromissoryNoteBrowser.ts`; validación pura `testIndependentPromissoryNote.ts`; TypeScript, ESLint y build. El manifiesto de 39 archivos congelados del renderer permaneció intacto; el artefacto final pasó 8342 inspecciones. Revisión visual a 1280 y 390 px, sin desbordamiento horizontal. El navegador verifica también reabrir un enlace revocado cambiando solamente su fragmento en la misma pestaña.

Las pruebas generaron únicamente datos y documentos ficticios en emuladores nuevos. El emulador preexistente de puerto 8080 no se modificó; sus conexiones se bloquearon en el navegador de prueba. Los mensajes de conexión de la bandeja ajena al módulo reflejan ese aislamiento, no un fallo del circuito probado. Storage Emulator emitió una advertencia de obsolescencia de Java, pero sus pruebas de reglas y almacenamiento completaron correctamente. No se desplegó código ni reglas, no se enviaron mensajes ni se utilizaron datos productivos.
