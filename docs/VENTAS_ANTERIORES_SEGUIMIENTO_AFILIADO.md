# Seguimiento compartido de ventas anteriores

Base: `main` remoto `076c31d969826732593eeb60a520b49ad6cca143`.
Rama: `feature/historical-sales-affiliate-followup`.
Implementación local; no desplegada.

## Uso

1. Abrir Administración → Ventas anteriores y elegir un vendedor afiliado.
2. Aplicar los filtros existentes. Esperar que terminen de cargar las páginas.
3. Pulsar **Generar enlace de seguimiento** y **Copiar enlace**. La aplicación no envía mensajes.
4. El destinatario abre el enlace e ingresa con su cuenta existente de vendedor afiliado.
5. Abre una venta, consulta fecha, estado, saldo y último pago efectivo registrado y guarda su comentario.
6. Administración ve el comentario más reciente en la lista filtrada; al abrir la venta puede consultar el historial y actualizarlo.
7. En **Enlaces creados para este vendedor afiliado** puede recuperar o revocar enlaces anteriores.

El vendedor debe estar activo y tener `authUid` vinculado a su cuenta. Su correo debe estar verificado. Si no tiene acceso, se utiliza la invitación administrativa existente; esta función no crea cuentas.

El enlace conserva una selección ordenada de hasta 500 ventas visibles, no un filtro dinámico. Cambiar los filtros en Administración no modifica enlaces anteriores. Los nuevos pagos y estados se consultan actualizados. No se incorporan ventas nuevas automáticamente. Los enlaces duran 30 días y pueden revocarse antes. No funcionan para otra cuenta, aunque alguien le reenvíe la URL. Una venta eliminada o asignada a otro vendedor queda inaccesible desde el enlace anterior.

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
