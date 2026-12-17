# Seguimiento compartido de ventas anteriores

Base: `main` remoto `076c31d969826732593eeb60a520b49ad6cca143`.
Base de la ampliación sin cuenta: `a5701980a752543b354308b0bc182d784a8a5e18`.
Rama: `feature/historical-sales-guest-links`.
La ampliación sin cuenta es local; no desplegada. La modalidad con cuenta ya existe en la versión base.

## Uso

1. Abrir Administración → Ventas anteriores y elegir un vendedor afiliado.
2. Aplicar los filtros existentes. Esperar que terminen de cargar las páginas.
3. Elegir **Con cuenta · 30 días** (predeterminado) o **Sin iniciar sesión · 7 días**. La segunda opción requiere aceptar expresamente que cualquier poseedor del enlace puede consultar y comentar. Pulsar **Generar enlace de seguimiento** y **Copiar enlace**. La aplicación no envía mensajes.
4. El destinatario abre el enlace. En la modalidad con cuenta ingresa con su cuenta de vendedor afiliado; en la modalidad sin cuenta accede directamente.
5. Abre una venta, consulta fecha, estado, saldo y último pago efectivo registrado y guarda su comentario.
6. Administración ve el comentario más reciente en la lista filtrada; al abrir la venta puede consultar el historial y actualizarlo.
7. En **Enlaces creados para este vendedor afiliado** puede recuperar o revocar enlaces anteriores.

Para la modalidad con cuenta, el vendedor debe estar activo y tener `authUid` vinculado a su cuenta. Su correo debe estar verificado. Si no tiene acceso, se utiliza la invitación administrativa existente; esta función no crea cuentas.

El enlace conserva una selección ordenada de hasta 500 ventas visibles, no un filtro dinámico. Cambiar los filtros en Administración no modifica enlaces anteriores. Los nuevos pagos y estados se consultan actualizados. No se incorporan ventas nuevas automáticamente. Los enlaces con cuenta duran 30 días y pueden revocarse antes. No funcionan para otra cuenta, aunque alguien le reenvíe la URL. Los enlaces sin cuenta duran exactamente 7 días y cualquier poseedor de la clave puede acceder; no acreditan la identidad de quien comenta. Una venta eliminada o asignada a otro vendedor queda inaccesible desde el enlace anterior.

## Archivos

Modificados:
- `src/components/admin/HistoricalSalesWorkspace.tsx`: controles de compartir para el vendedor filtrado, último comentario e historial en el detalle. Conserva filtros, pagos, promesas y comisiones.
- `src/components/FloatingWhatsApp.tsx`: oculta exclusivamente el botón flotante público en la nueva pantalla privada, como en los otros portales.

Nuevos:
- `src/lib/historicalSalesSharing.ts`: contratos de presentación y límite de selección.
- `src/lib/historicalSalesSharingServer.ts`: selección autorizada, enlaces, revocación, lectura privada y comentarios transaccionales.
- `src/app/api/admin/ventas-anteriores/seguimiento/route.ts`: API administrativa autenticada.
- `src/app/api/afiliado/ventas-anteriores/route.ts`: API de lectura y comentarios del vendedor.
- `src/app/seguimiento-ventas/[shareId]/page.tsx`: pantalla privada sin indexación.
- `src/components/HistoricalSalesFollowUp.tsx`: acceso con cuenta existente, lista, detalle y comentarios.
- `src/components/admin/HistoricalSalesShare.tsx`: controles de enlace e historial administrativo.
- `scripts/testHistoricalSalesSharingEmulator.ts`: suite de datos y seguridad.
- `scripts/testHistoricalSalesSharingBrowser.ts`: circuito real de navegador con emuladores.
- Este documento.

## Datos y compatibilidad

Colección nueva `ventas_anteriores_seguimientos_v1/{uuid}`:
- `schemaVersion: 1`, `id`, `vendorId`, `vendorName`, `affiliateUid`, `saleIds: string[]`.
- `createdAt`, `expiresAt`, `createdBy`, `revokedAt`, `revokedBy`, `digest`.
- Fechas ISO UTC. UUID aleatorio, sin nombres, teléfonos o DNI en URL.
- `digest` vincula reintentos a actor, vendedor y selección. La cuenta destinataria queda fijada al crear el enlace.

Subcolección nueva `ventas_anteriores_v1/{saleId}/affiliate_comments/{commandUuid}`:
- `id`, `text` (1–2000 caracteres), `authorName`, `actorUid`, `vendorId`, `shareId`, `createdAt`.
- Historial append-only mediante API. Un reintento con el mismo UUID y contenido no duplica la nota. Mismo UUID con otro contenido se rechaza.

Campo opcional nuevo en la venta: `affiliateFollowUp: { count, latest }`. Permite mostrar el último comentario en el listado administrativo sin una consulta extra por venta. Se actualiza en la misma transacción que crea la nota. Las ventas anteriores sin este campo siguen siendo válidas; no requieren migración. El mecanismo administrativo existente conserva este campo al actualizar la venta.

No se modifican `revision`, cuotas, fechas de pago, saldos, `followUpComment` administrativo ni promesas al comentar. El historial se pagina de a 25 notas; las ventas compartidas de a 25. La eliminación administrativa existente conserva sus subcolecciones pero impide su consulta al desaparecer la venta raíz.

Las reglas existentes ya deniegan estas colecciones y subcolecciones a clientes/vendedores. Se reutilizan sin modificarlas: las consultas y escrituras del vendedor se realizan únicamente a través del servidor autorizado. Administradores conservan el acceso que las reglas ya les otorgaban. No se crean índices nuevos: las consultas usan igualdad con orden por ID o un campo ordenado con desempate por ID.

## Seguridad

- Reutiliza `verifyAdminAuth`, `portalIdentity` y `activePortalAffiliate`: token vigente/no revocado, cuenta habilitada, correo verificado, vendedor activo y asignación por UID.
- Cada consulta/comentario vuelve a comprobar enlace, identidad y asignación actual. El cliente no decide el autor ni su permiso.
- Creación valida en transacción que todas las ventas pertenecen al vendedor. Comentario y resumen son atómicos; las operaciones administrativas concurrentes vuelven a leer el documento mediante su transacción existente.
- Sólo se exponen nombre del cliente, producto, fecha de venta, estado, saldo, moneda, último pago y comentarios de vendedores. No se entrega DNI, teléfono, observaciones administrativas, comisiones, costos o datos de otros expedientes.
- Los comentarios son texto, no HTML ni evidencia de pago; no ejecutan acciones financieras.
- APIs con `private, no-store`, `no-referrer`, `nosniff` y `noindex`; mutaciones requieren Origin coincidente y token Bearer.
- No guarda notas/datos de clientes en almacenamiento local del navegador. La sesión usa la autenticación Firebase existente. No registra contenido ni credenciales en logs propios.
- Analytics público usa una lista de páginas permitidas que excluye esta nueva ruta.

## Validación realizada

- TypeScript y ESLint de archivos afectados: PASS.
- Regresión `testHistoricalSalesEmulator.ts`: PASS (pagos, correcciones, comisiones, asignación, fechas, idempotencia, concurrencia y permisos).
- `testHistoricalSalesSharingEmulator.ts`: PASS (selección, aislamiento entre vendedores, proyección privada, paginación, reintentos/concurrencia, pago simultáneo sin perder comentarios, autenticación, tokens vencidos/revocados, cuentas deshabilitadas, accesos directos denegados por Rules, reasignación, eliminación, expiración y revocación).
- `testHistoricalSalesSharingBrowser.ts`: PASS en Chrome local a 1280, 390 y 320 px. Incluye filtro, generación, inicio de sesión en el enlace, consulta de último pago, comentario, respuesta perdida tras guardar, reintento sin duplicar, recarga, visualización en Administración y revocación. Cero llamadas a Firebase externo y cero cambios financieros.
- `npm run build`: PASS, con configuración web pública existente leída sin imprimir valores, sin credenciales Admin, sin alterar NODE_ENV ni validaciones y con red externa bloqueada por sandbox de macOS. Verificación de renderer y artefacto: PASS. Los artefactos locales no se despliegan.

La primera ejecución de la regresión se bloqueó por la ausencia de `FIREBASE_STORAGE_EMULATOR_HOST`, exigida por el runtime de pruebas existente. Se completó el entorno con Storage Emulator y se repitió desde fixtures sintéticos limpios; pasó sin cambiar guardas ni pruebas anteriores.

## Reproducir en un entorno local dedicado

Instalar con `npm ci` (lock existente). Iniciar Auth 9099, Firestore 8080 y Storage 9199 en `demo-cuenta-hogar`. No usar una instancia con otros datos: la regresión anterior requiere una base inicialmente vacía. No suministrar credenciales de producción.

Variables del proceso de pruebas:

```sh
export GCLOUD_PROJECT=demo-cuenta-hogar
export NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-cuenta-hogar
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199
export NEXT_PUBLIC_ADMIN_EMAIL=admin-followup@example.invalid
export NEXT_PUBLIC_E2E_TEST_MODE=1
export NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
export NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
export NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-cuenta-hogar.firebaseapp.com
export NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-cuenta-hogar.appspot.com
export CATALOG_AGENT_PROVIDER=simulated
export ADMIN_ASSISTANT_PROVIDER=disabled
```

```sh
npx tsx scripts/testHistoricalSalesEmulator.ts
npx tsx scripts/testHistoricalSalesSharingEmulator.ts
npx next dev --hostname localhost --port 3300
# En otra terminal con el mismo entorno:
npx tsx scripts/testHistoricalSalesSharingBrowser.ts
```

La suite de navegador utiliza Chrome local aislado, puerto CDP 19327, usuarios sintéticos y captura pantallas en `/tmp/cuenta-hogar-catalogo-c3`. No envía mensajes ni realiza llamadas a OpenAI. No correr el build con la configuración demo: las guardas productivas deben rechazarla.

## Pendiente antes de publicación

Revisar el diff y aprobar un SHA exacto. Antes de cualquier despliegue comprobar que incluya todas las versiones que reciben tráfico; `main` no prueba por sí sola cuál es la versión activa. No se consultó ni modificó producción para estas pruebas. Confirmar que los vendedores destinatarios tengan su cuenta vinculada y verificada utilizando el circuito administrativo existente. No se asignaron ventas ni se crearon cuentas reales.


## Ampliación: enlace sin iniciar sesión (2026-12-16)

### Acceso y revocación

- Mantiene la opción con cuenta y la autenticación administrativa sin cambios. El vendedor debe estar activo; para acceso sin cuenta no necesita `authUid` ni se crea un usuario de Firebase.
- La clave tiene 256 bits aleatorios generados con Web Crypto. Viaja en el fragmento `#access=…`, nunca en el path o query de la petición. El UUID público no contiene datos personales.
- Al abrir, el navegador intercambia la clave por una cookie HttpOnly, SameSite Strict, Secure en producción, restringida a la API de ese enlace. Luego elimina el fragmento de la barra. La cookie vence como máximo al vencer el enlace; cada petición vuelve a validar revocación y vencimiento.
- Firestore guarda únicamente SHA-256 vinculado al ID del enlace; la API administrativa no devuelve la clave ni el hash. No se guardan claves en localStorage, sessionStorage o logs propios.
- Copiar el enlace está disponible al generarlo. Si se pierde, **Renovar enlace sin cuenta** crea una clave nueva y revoca la anterior en una sola transacción. Reintentar la misma renovación no crea duplicados. Revocar también bloquea sesiones abiertas en la siguiente consulta/comentario.
- Una captura o copia de información ya vista no se puede retirar. Reenviar el enlace concede acceso: para comprobar identidad se debe utilizar la opción con cuenta.

### Compatibilidad y datos

Campos opcionales en `ventas_anteriores_seguimientos_v1/{uuid}`: `accessMode: 'LINK'`, `tokenHash: string`, `affiliateUid: null`; renovación agrega `replacedBy` al enlace anterior. La ausencia de `accessMode` significa `ACCOUNT`, nunca acceso sin cuenta. No hay migración de enlaces existentes.

Los comentarios nuevos agregan `authorKind: 'ACCOUNT' | 'LINK'`; en modo LINK `actorUid` es null. Tanto el historial como el resumen administrativo muestran **Desde el enlace de [vendedor afiliado] — identidad no verificada**. Comentarios antiguos sin `authorKind` conservan su presentación anterior.

Subcolección privada `guest_limits/current` bajo cada enlace: ventana UTC por minuto y contadores de lectura/comentarios, actualizados transaccionalmente. Máximos compartidos por enlace: **120 consultas y 10 comentarios nuevos por minuto**. Las operaciones concurrentes comparten el límite, incluso entre instancias. Un reintento de comentario ya guardado no consume otra unidad. Al exceder, HTTP 429 / Retry-After 60. No sustituye protección perimetral contra ataques masivos de tráfico inválido.

No se modifican Firestore Rules, cuentas, motores comerciales, comisiones, pagos, cotizador ni menú. El acceso directo desde clientes a datos privados continúa denegado. Sólo la API con clave válida devuelve la proyección limitada. Texto libre puede contener lo que escriba su autor: no debe ingresarse documentación o información sensible en comentarios.

### Archivos de esta ampliación

Existentes modificados:
- `src/lib/historicalSalesSharing.ts`
- `src/lib/historicalSalesSharingServer.ts`
- `src/app/api/admin/ventas-anteriores/seguimiento/route.ts`
- `src/components/admin/HistoricalSalesShare.tsx`
- `src/components/admin/HistoricalSalesWorkspace.tsx`
- `src/components/HistoricalSalesFollowUp.tsx`
- `src/app/seguimiento-ventas/[shareId]/page.tsx`
- Este documento.

Nuevos:
- `src/lib/historicalSalesGuestServer.ts`
- `src/app/api/seguimiento-ventas/[shareId]/route.ts`
- `scripts/testHistoricalSalesGuestEmulator.ts`
- `scripts/testHistoricalSalesGuestBrowser.ts`

Ejecutar las nuevas suites con el mismo entorno demo documentado arriba, después de la regresión de ventas anteriores (que requiere base inicialmente vacía):

```sh
npx tsx scripts/testHistoricalSalesGuestEmulator.ts
# Con Next dev en localhost:3300:
npx tsx scripts/testHistoricalSalesGuestBrowser.ts
```

No implica autorización de despliegue. La publicación requiere revisar y aprobar un SHA exacto independiente.

### Resultado de la validación de esta ampliación

- `npx tsc --noEmit --incremental false`: PASS.
- ESLint de los archivos TypeScript/TSX afectados y suites nuevas: PASS.
- `testHistoricalSalesEmulator.ts`: PASS.
- `testHistoricalSalesSharingEmulator.ts`: PASS.
- `testHistoricalSalesGuestEmulator.ts`: PASS, incluidos límites persistentes concurrentes, rotación atómica, aislamiento, caducidad y revocación.
- `testHistoricalSalesSharingBrowser.ts`: PASS; conserva el circuito con cuenta.
- `testHistoricalSalesGuestBrowser.ts`: PASS, escritorio 1280 px y móvil 390/320 px: aceptación explícita, vendedor sin usuario, acceso sin login, cookie HttpOnly, eliminación del fragmento, recarga, comentario, respuesta perdida/reintento sin duplicar, identificación no verificada visible para administración y revocación. Sin conexiones a Firebase externo ni modificaciones financieras.
- `npm run build`: PASS con red externa bloqueada, sin credenciales Admin ni cambios de NODE_ENV/guardas. Artefacto verificado (7913 inspecciones).

La primera prueba de navegador sin cuenta intentaba simular recarga navegando al mismo path con otro fragmento: el navegador conserva la página en ese caso. Se corrigió la prueba para utilizar `Page.reload`, se repitió y pasó. No se cambió el comportamiento de la aplicación para forzar el resultado.


## Notificaciones de comentarios (2026-12-16)

Cada comentario nuevo, desde cuenta o enlace sin sesión, crea una alerta administrativa en la colección existente `alertas_admin`, en la misma transacción que el comentario y el resumen de la venta. ID determinístico SHA-256 de venta y comando, con prefijo `historical_comment_`. Reintentos/concurrencia no duplican alertas ni restauran `leida: false` después de marcarla leída. Si falla el alta de la alerta, se revierte toda la transacción.

Campos: `schemaVersion: HISTORICAL_COMMENT_ALERT_V1`, `tipo: COMENTARIO_VENTA_ANTERIOR`, `mensaje` (vendedor, cliente y hasta 400 caracteres del comentario), `fechaCreacion` Timestamp de servidor, `leida: false`, `saleId`, `commentId`, `vendorId`, `authorKind`. No incluye claves de acceso, costos, teléfonos ni documentos del cliente. El texto libre se muestra como texto de React. El acceso sin cuenta se identifica expresamente como identidad no verificada.

Reutiliza la campana en vivo del administrador y la bandeja `/admin#alertas`, sin cambiar su diseño. **Ver venta y comentarios** abre el detalle administrativo por ID validado y consulta con la autenticación existente. **Marcar leída** conserva el comportamiento actual, compartido entre administradores. No envía WhatsApp, correo ni notificaciones push del sistema operativo; el aviso permanece pendiente para la próxima sesión si Administración no está conectada.

No modifica reglas Firebase, motores, pagos ni comisiones. No crea alertas retroactivas para comentarios anteriores a esta versión. No requiere migraciones ni índices nuevos.

Archivos afectados: `historicalSalesSharingServer.ts`, `budgetAlertRouting.ts`, `src/app/admin/page.tsx`, `src/app/admin/ventas-anteriores/page.tsx`, `HistoricalSalesWorkspace.tsx`, este documento y la nueva suite `scripts/testHistoricalCommentAlertsEmulator.ts`.

Prueba adicional, con las variables demo anteriores:

```sh
npx tsx scripts/testHistoricalCommentAlertsEmulator.ts
# Next dev en localhost:3300, mismo entorno demo:
COMMENT_ALERTS_BROWSER=1 npx tsx scripts/testHistoricalCommentAlertsEmulator.ts
```

La suite verifica modalidades, concurrencia, reintentos, estado leído, fallo atómico inducido, datos privados excluidos, rechazo de enlace revocado, reglas, navegación validada e invariancia financiera. El modo navegador prueba contador en vivo, detalle, enlace a la venta, marcado leído y escritorio/móvil.


Para la prueba de campana, `NEXT_PUBLIC_ADMIN_EMAIL` del servidor local y del test debe coincidir con el identificador administrativo que ya exige `firestore.rules`. La cuenta se crea únicamente en Auth Emulator con contraseña ficticia: no se utilizan credenciales productivas. El correo sintético alternativo del ejemplo anterior permite probar las API administrativas, pero no satisface la lectura directa de alertas mediante las reglas actuales. No modificar Rules para evitar esta comprobación.


Validación de notificaciones: TypeScript, ESLint y build PASS (red externa bloqueada, sin credenciales Admin). Emuladores: regresiones de ventas, enlaces con cuenta y sin cuenta PASS; nueva suite de alertas PASS. Navegador: contador en vivo, mensaje, apertura directa, marcado leído y reintento sin restaurar pendiente PASS en 1280/390/320 px. Sin cambios financieros ni llamadas a Firebase externo.

Incidencias de la preparación de pruebas: se repitió TypeScript tras terminar la generación de tipos de Next; se ajustó sólo la identidad ficticia local para cumplir las reglas existentes; el navegador usa mensajes únicos y espera la tarjeta de alerta y la confirmación real de Firestore antes de comprobar el reintento. No se relajaron controles ni se modificaron Rules.


## Corrección de origen en App Hosting (2026-12-16)

La revisión de la sesión administrativa real mostró `Origen no permitido.` al intentar generar el enlace desde `https://www.cuentahogar.com.ar`, sin enlace resultante. La comparación estricta de `Origin` con `new URL(req.url).origin` no contempla que un proxy represente la petición con una URL interna. El fallo no se había cubierto con pruebas de localhost, donde ambos valores coinciden.

Se centraliza la validación en `historicalShareOrigin.ts`, aplicada a las tres API de seguimiento: administración, vendedor con cuenta y enlace sin cuenta. Se aceptan exclusivamente los dominios públicos enumerados de Cuenta Hogar (www, dominio raíz y hostname específico del backend App Hosting). No se confía en Host ni X-Forwarded-* para ampliar permisos. Origen ausente, null, HTTP público, subdominios impostores y puertos ajenos se rechazan. En desarrollo se mantiene mismo origen de localhost/127.0.0.1; producción lo rechaza. No se modifica la autenticación ni las reglas.

Nueva prueba `scripts/testHistoricalShareOriginEmulator.ts`: simula URL interna y Origin público con Auth/Firestore Emulator; cubre generación de ambas modalidades, apertura sin cuenta, comentarios con/sin cuenta, revocación, permisos y ataques de origen. El parámetro de modo permite comprobar la política productiva sin modificar NODE_ENV ni conectar producción. La sesión real se inspeccionó sin extraer tokens ni claves de enlaces y sin crear registros productivos.

Validación de la corrección: TypeScript, ESLint, build aislado, test de origen con proxy, suites de enlaces con/sin cuenta y notificaciones: PASS. Navegador local con emuladores, ambas modalidades a 1280/390/320 px: PASS. La validación de generación productiva quedará pendiente de publicar este SHA y repetir el recorrido en la sesión del administrador.

## Búsqueda y orden del vendedor (2026-12-16)

La página de seguimiento, con cuenta o enlace privado, incorpora búsqueda por
nombre del cliente y producto (sin distinguir mayúsculas o acentos), y orden por
último pago, nombre o producto en ambos sentidos. El orden inicial conserva el
del enlace. Las ventas sin pagos quedan al final de ambos órdenes por fecha.
La búsqueda y el orden se conservan al volver del detalle y actualizar; no se
persisten en URLs ni almacenamiento del navegador.

Para no limitar la búsqueda a las primeras 25 ventas, se consultan todas las
páginas del enlace mediante los endpoints existentes, con las mismas verificaciones
de acceso en cada petición. El límite actual sigue siendo 500 ventas (hasta 20
lecturas paginadas). No se muestran resultados parciales si la carga inicial falla.
La presentación continúa de a 25 resultados. Actualizar vuelve a consultar el
conjunto completo y puede alcanzar el límite de lecturas si se repite rápidamente.
No cambian reglas, escrituras, estados financieros, alertas ni el alcance compartido.

Verificación local con demo-cuenta-hogar:
- `testHistoricalSalesFollowUpView.ts`: búsqueda combinada, acentos, seis órdenes,
  fechas ausentes, no mutación, paginación completa y errores/límites.
- `testHistoricalSalesSearchBrowser.ts`: 28 ventas ficticias, resultado fuera de
  la primera página, orden global, conservación al volver/actualizar, búsqueda
  sin resultados, revocación y pantallas de 1280/390/320 px.
- Regresiones: `testHistoricalSalesEmulator.ts`,
  `testHistoricalSalesSharingEmulator.ts`, `testHistoricalSalesGuestEmulator.ts`,
  `testHistoricalSalesGuestBrowser.ts`, `testHistoricalSalesSharingBrowser.ts`,
  `testHistoricalCommentAlertsEmulator.ts`.
- TypeScript y ESLint sobre los archivos modificados.

Las pruebas de navegador no realizaron conexiones externas a Firebase ni escrituras
de Storage. Los comentarios de regresión se guardaron exclusivamente en emuladores.
La publicación requiere autorización del SHA exacto; no se publicó durante esta tarea.
- Build de producción: PASS, con red externa bloqueada mediante sandbox; sin
  conexiones productivas ni despliegue.

## Cuotas pagadas en el enlace (2026-12-17)

La lista y el detalle muestran «Cuotas pagadas: X de Y», tanto con cuenta como
mediante enlace privado. Se agregan `paidInstallmentCount` e `installmentCount`
(números enteros) a la proyección autorizada de la API, calculados con
`historicalSummary`, igual que en Administración. Una cuota parcialmente pagada
no cuenta como completa; las reversiones se reflejan en la siguiente consulta.
No hay campos persistidos nuevos, migraciones, cambios de reglas ni escrituras
adicionales. Los clientes existentes que ignoren los campos siguen siendo compatibles.

Pruebas específicas: `testHistoricalSharedInstallmentsEmulator.ts` valida lista y
detalle en ambas modalidades, cero/una/todas las cuotas, pagos parciales, completar
pagos, reversiones, privacidad y ausencia de escrituras al consultar. La prueba de
navegador `testHistoricalSalesSearchBrowser.ts` comprueba el texto en lista y detalle,
además de búsqueda, orden, revocación y tamaños de escritorio y móvil.

Validación: TypeScript, ESLint, build con red externa bloqueada, suites de cuotas,
seguimiento con cuenta, enlaces privados y filtros: PASS. Navegador aislado con
28 ventas sintéticas en 1280/390/320 px: PASS. Sin pruebas ni comentarios productivos.

## Plan de cuotas de solo consulta (2026-12-17)

El detalle del vendedor incluye `installments`, una proyección explícita del
resumen financiero existente: número, vencimiento, importe, pagado, saldo,
estado, indicador de vencimiento y fecha del último pago activo por cuota.
No expone referencias de pagos, notas administrativas, comisiones ni identidades
internas. No se agrega el plan a la lista general ni se persisten campos nuevos.
No requiere migraciones ni cambios de reglas. Las respuestas conservan los campos
anteriores para compatibilidad.

La pantalla muestra Pagada, Pago parcial o Pendiente, con Vencida cuando corresponde;
las fechas ausentes se identifican sin inventar vencimientos. «Último pago» es la
última fecha registrada por cuota, no un historial completo de abonos parciales.
Los controles de comentarios se conservan; no hay controles para pagar o revertir.
Se reutilizan la autorización de venta y enlace, vencimiento y revocación actuales.
Las API del vendedor siguen aceptando solo comentarios (y apertura del enlace).

Pruebas: paridad del plan con el administrador en ambas modalidades, cuotas
completas/parciales/pendientes, fechas ausentes, reversiones y lecturas sin modificar
ventas. Regresiones de permisos y rechazo de PAY desde el enlace. Navegador con
plan de solo lectura, filtros conservados y tamaños 1280/390/320 px.
Validación local: TypeScript, ESLint, build con red externa bloqueada, suites de
cuotas/compartición/enlaces y navegador: PASS. Sin despliegue ni datos productivos.

## Historial de abonos por cuota (2026-12-17)

El detalle agrega una página de `payments`, `nextPaymentCursor` y `paymentRevision`.
Cada pago expone exclusivamente ID para deduplicación, número de cuota, importe,
fecha de pago, indicador anulado e indicador histórico. Se excluyen referencias,
usuario administrativo, motivo de anulación, comisiones y otros campos internos.
La moneda es la de la venta; se muestran las imputaciones de cada cuota, sin
convertirlas ni sumarlas nuevamente al saldo. Los anulados permanecen identificados
como «no suma al pagado». Un registro histórico puede representar abonos agrupados:
no se inventa un desglose ausente de la fuente.

Se leen 50 registros por página, ordenados por registro e ID para desempate. Las dos
rutas GET existentes aceptan `paymentCursor` y `paymentRevision` únicamente con
`saleId`, sin mezclarlos con el cursor de comentarios. Cada página revalida acceso,
venta, revocación y revisión de la venta dentro de la transacción. Si cambia la
revisión se bloquea continuar el historial viejo; se debe recargar el seguimiento.
Las pantallas indican si faltan pagos por cargar. No se cambian rutas de escritura,
reglas ni schemas persistidos; los campos de respuesta son aditivos.

Pruebas `testHistoricalSharedPaymentsEmulator.ts` (con `HISTORY_BROWSER=1`): 53
registros, paginación 50+3, fechas iguales sin pérdidas/duplicados, ambos accesos,
privacidad por allowlist, importes vigentes conciliados con las cuotas, anulados,
carga histórica, cursores/revisiones inválidos, ventas ajenas y enlace revocado.
PAY y REVERSE rechazados. Navegador escritorio/390/320, fechas/importes, etiquetas
y carga de anteriores. Regresiones del plan, cuenta, enlace y búsqueda conservadas.
Validación: TypeScript, ESLint, build con red externa bloqueada, historial en
emuladores/navegador y regresiones de cuotas/cuenta/enlace/búsqueda: PASS.
No se usaron datos productivos ni se desplegó durante la implementación.

## Conversación compartida con Administración (2026-12-17)

En el detalle administrativo de cada venta, el bloque de comentarios incorpora
«Comentario para compartir con el vendedor» y una acción explícita de publicación.
Se advierte que el texto será visible en el seguimiento de la venta, incluso para
quien tenga un enlace privado sin cuenta. No se copian las notas internas ni el
campo de seguimiento administrativo previo.

Se reutilizan `affiliate_comments` y `affiliateFollowUp`. Compatibilidad aditiva:
`authorKind` admite `ADMIN` además de ACCOUNT/LINK; `shareId` es null para un
comentario administrativo, porque pertenece al hilo de la venta y no a un enlace.
Se guarda actorUid para auditoría interna, autor público «Administración», vendedor
asignado y fecha. La proyección al vendedor omite actorUid y demás campos internos.
Los comentarios anteriores mantienen su autoría y comportamiento. No hay migración
ni cambios en reglas, pagos, revisiones financieras o comisiones. Los vínculos nuevos
válidos para esa venta también permiten consultar el hilo existente.

Solo la ruta administrativa admite ADMIN_COMMENT, con autenticación administrativa
verificada, origen permitido, esquema estricto, revisión vigente y vendedor activo.
La transacción crea el comentario y actualiza su resumen; un mismo commandId y texto
se devuelve sin duplicar, incluso tras perder una respuesta. El mismo ID con otro
texto/autor se rechaza. Las rutas del vendedor no permiten adjudicarse autoría ADMIN.
Las publicaciones administrativas no generan alertas a sí mismas; las respuestas
del vendedor conservan las alertas existentes. El vendedor ve las novedades al
abrir o actualizar el seguimiento (sin mensajería externa ni actualización push).

Prueba `testHistoricalAdminCommentsEmulator.ts` con ADMIN_COMMENT_BROWSER=1:
permisos, administrador deshabilitado, origen, esquema, revisión obsoleta,
concurrencia/reintentos, ambos accesos del vendedor, privacidad de notas internas,
ausencia de cambios financieros, sin autoalerta, respuesta con alerta y revocación.
Navegador: publicar, respuesta perdida y reintento sin duplicados, listado actualizado,
lectura desde enlace sin cuenta, respuesta del vendedor, escritorio/390/320 px.

Incidencia de validación: la suite existente de cuotas de uso falló al esperar un
solo éxito concurrente mientras cruzaba el límite de minuto. Una copia temporal
instrumentada conservando las mismas aserciones confirmó inicio en 58.578 s y fin
en 2.091 s del minuto siguiente; el contador se reinició correctamente. No se
alteró la suite original ni el limitador. La copia diagnóstica fue retirada.
Resultado final: suite original de enlaces repetida sin cambios PASS; TypeScript,
ESLint, build con red externa bloqueada, comentarios administrativos/navegador,
alertas y seguimiento con cuenta PASS. No se publicaron cambios ni comentarios reales.
