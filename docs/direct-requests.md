# Solicitud directa y constancia de traslado

## Uso

1. Administración → Solicitudes → **Solicitud directa**.
2. Elegir una referencia del catálogo compatible con V2 y uno de sus planes habilitados; ingresar nombre y WhatsApp del destinatario (localidad opcional).
3. Revisar importes y confirmar expresamente la creación. Copiar el enlace y enviarlo personalmente.
4. El cliente abre el enlace privado de siete días, revisa producto y plan, acepta las condiciones y el mandato inicial existente y completa el formulario personal/laboral. Conserva la carga de documentación existente.
5. En el detalle de Solicitudes se ven los datos recibidos. Revisar la respuesta y registrar explícitamente la aceptación con el componente V2 existente. Continuar con aprobación, aplicación de datos y contrato en la ficha habitual.
6. Después de la conformidad contractual, usar **Autorización de traslado** para preparar el mensaje existente. Cuando el cliente confirme, **Descargar constancia para imprimir** entrega un PDF A4 con logo, identidad, producto, destino, texto, fecha y referencia.

El flujo evita enviar un presupuesto separado; no elimina el origen económico V2. Internamente guarda y emite una versión real y validada, visible en el historial habitual. No reserva número de PDF de presupuesto durante la creación directa, no registra una aceptación automática, no genera pagos ni cambia stock. La constancia de traslado reproduce evidencia registrada: no reemplaza remitos ni acredita por sí sola identidad verificada del portador del enlace.

## Reutilización y datos

- `buildBudgetOptionV2`, `persistReviewedBudget` y `persistBudgetV2`: mismos cálculos, controles económicos, guardado/emisión, versiones y comandos idempotentes.
- `createQuoteDataRequest` y `publicContractData`: misma vigencia, token hash, limitación de solicitudes, formulario, consentimientos, recepción y alertas. La extensión es opcional para solicitudes directas; los demás consumidores conservan su contrato.
- `BudgetAcceptanceDocumentation`, `contractCommand`, documentación y conformidad existentes: aceptación y revisión explícitas, sin cambiar guardas de contrato ni documentos legales.
- `transportAuthorization`: el nuevo comando administrativo de lectura `receipt` verifica conformidad y estado actuales dentro de una transacción; no escribe. PDF usa jsPDF y el logo compartido existentes.

Persistencia adicional bajo `presupuestos_v2/{id}/contracts/v1/directRequest/intent`: schema `DIRECT_REQUEST_V1`, firma del intento, actor, requestId, plan, snapshot inicial V2 y fecha. Es una intención de recuperación privada; las reglas actuales ya niegan el acceso cliente a `contracts`. No hay nueva colección pública, índices ni cambios de reglas.

Los registros de enlace existentes pueden incluir `directConditions` (`version`, `optionId`, `plan`, `amount`). La recepción conserva esos campos más `accepted` y `acceptedAt` dentro de la submission, unidos al mandato, destinatario y versión existentes. Los enlaces regenerados por el circuito de compartir también preservan esas condiciones. Los registros anteriores siguen funcionando sin este campo. No requiere migración.

El origen se crea con el mecanismo manual V2 ya existente en `solicitudes_cuenta/budget_manual_{id}`; su esquema y campo técnico de origen no cambian. La identificación de solicitud directa reside en la intención privada. Se mantienen colección e ID al abrir el expediente.

## Privacidad y fallos

- API administrativa con `verifyAdminAuth`, incluyendo revocación de token y usuario deshabilitado.
- Costos, proveedor interno y factores nunca se incluyen en la respuesta pública. Solo se muestran producto y cuota del snapshot.
- Secreto aleatorio de 32 bytes en fragmento; servidor almacena hash. El formulario existente retira el fragmento y permite continuar en la sesión. No se agregan logs sensibles.
- Comandos de guardado/emisión estables por UUID; un reintento o concurrencia no crea otro origen ni versión. El usuario debe conservar el mismo intento si se pierde la respuesta.
- Si falla la validación de emisión después de guardar, queda un origen y borrador recuperables; no se comparte un enlace ni se finge éxito. La interfaz permite reintentar o abrir ese origen. Tras cerrar la pestaña se recupera desde Solicitudes/Presupuestos; no iniciar una nueva solicitud para resolver ese caso.
- Renovar enlace invalida el anterior; revocar bloquea lectura, envío y documentos por ese enlace. Los datos ya recibidos se conservan para auditoría. Un enlace a una versión aceptada no puede renovarse como solicitud inicial.
- PDF de traslado solo para admin; bloqueado antes de autorización y ante cambios que invaliden conformidad/destino. Respuesta privada/no-store, sin escrituras ni datos económicos internos.

## Alcance inicial

Una referencia y una unidad por solicitud, con un plan ofrecido; la interfaz lo explicita. No se multiplican importes ni se agrega un motor para lotes. La cantidad final sigue bajo revisión contractual; cantidades mayores requieren revisar ese alcance antes de habilitarlo. Datos laborales y documentos mantienen sus exigencias actuales. Los clientes no reciben crédito/aprobación automática. Mensajes y despliegues requieren acción autorizada por separado.

## Validación reproducible

Node compatible con Next 16 y dependencias del lock existente. Suites TypeScript con `node node_modules/tsx/dist/cli.mjs`; no instalar otro runner.

Variables del proceso de prueba: `GCLOUD_PROJECT=demo-cuenta-hogar`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-cuenta-hogar`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, `FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199`. Cliente dev con `NEXT_PUBLIC_E2E_TEST_MODE=1` y host Auth local. OpenAI desactivado. Emuladores deben iniciarse con configuración que incluya Storage; no usar el bucket productivo.

Navegador: Next dev en **localhost:3000**, admitido por la guarda de origen existente. El primer intento en 3300 fue rechazado por esa guarda; se corrigió el puerto de la prueba, sin relajar la protección.

Pruebas:
- `scripts/testDirectRequestsEmulator.ts`: admin, token ausente/inválido, usuario ajeno, confirmación, condiciones cambiadas, creación concurrente, respuesta perdida, no duplicados/numeración, allowlist público, consentimiento, recepción idempotente, aceptación/aplicación V2, renovación/revocación/vencimiento, PDF autorizado, rechazo de evidencia obsoleta y lecturas sin cambios contractuales.
- `scripts/testDirectRequestsBrowser.ts`: acceso desde Solicitudes, selección, cambio que invalida confirmación, creación, formulario anónimo, recepción y revisión admin, renovación/revocación; escritorio 1280 y móvil 390; sin tráfico Firebase externo.
- Regresiones: `testQuoteReplyEmulator.ts`, `testBudgetV2Emulator.ts`, `testBudgetAcceptanceV2Emulator.ts`.
- `npx tsc --noEmit`, ESLint de los archivos modificados/nuevos y `npm run build`.
- PDF sintético renderizado e inspeccionado: A4, una página, campos legibles y sin costos internos.

No se modifican remitos de ventas, Guías X, motores financieros, menú global ni reglas Firestore. No se hacen despliegues ni pruebas con datos productivos.

### Resultado de esta entrega — 19/12/2026

PASS: TypeScript, ESLint, build Next normal, dos suites nuevas (emulador y navegador) y las tres regresiones indicadas. Build con configuración web pública existente, sin credenciales administrativas y red externa bloqueada mediante sandbox; no se conectó Firebase productivo. La inspección del artefacto verificó 8089 archivos. El rechazo inicial del formulario en puerto 3300 se resolvió ejecutando Next dev en 3000.

No se ejecutó el conjunto completo histórico de pruebas. Sigue fuera de esta entrega el bloqueo previo de fixtures de `testProductionAdapterEmulator.ts` (`DOCUMENT_EDITION_ORIGIN_INVALID`) documentado en Guías X; no se alteró esa guarda para habilitar esta funcionalidad.


## Solicitud directa para vendedores afiliados — 19/12/2026

El portal **Catálogo para mis clientes** permite elegir un producto y plan publicado,
revisar nombre/WhatsApp/localidad y confirmar **Crear enlace para el cliente**.
El envío es manual. La sección **Mis solicitudes directas** muestra hasta las últimas
50 solicitudes propias y permite preparar otro enlace o revocar el actual. No
muestra respuestas personales/laborales, documentación, costos ni presupuestos internos.
Administración recibe el mismo expediente y ve el correo del vendedor de origen.
La revisión, aceptación, contrato y autorización de traslado conservan sus controles.

El selector administrativo reutiliza todas las referencias compatibles con V2: el
importador masivo conserva `activo:false` en referencias privadas válidas. No se
modifica ese dato ni se publica un producto para hacerlo seleccionable. Para el
vendedor se requiere además la proyección `catalogo_publico` vigente y un plan cuyo
importe coincida exactamente con el calculado por V2. Si hay discrepancia se bloquea
la solicitud; no se sustituye una oferta por un precio nuevo. La descripción y las
imágenes compartidas se toman de la proyección pública, nunca del texto privado.

### Acceso y esquema adicional

- Nueva API `/api/afiliado/solicitudes/directa`: token válido y no revocado, usuario
  no deshabilitado, correo verificado y un único perfil `vendedores` activo ligado
  a su UID. No basta conocer un enlace público de seguimiento.
- Actor y pertenencia se determinan en servidor; campos de propietario enviados por
  el navegador son rechazados. Consultas, revocaciones y renovaciones exigen propiedad.
- Cada transacción de creación, guardado, emisión y enlace relee perfil, publicación
  y huella aprobada; los servicios V2 permanecen como única fuente económica.
- La intención privada agrega `affiliateOwner: {id, uid, email}` y
  `previewFingerprint: string` solamente para el nuevo circuito afiliado.
- El origen existente `solicitudes_cuenta/budget_manual_{id}` incorpora
  `afiliadoAuthUid`, `afiliadoId`, `afiliadoEmail` y `originDirectRequestId` (strings).
  Los portales existentes interpretan esos campos de atribución. No asigna comisiones.
- Índice privado `vendedores/{id}/directRequests/{budgetId}`:
  `schemaVersion: AFFILIATE_DIRECT_REQUEST_INDEX_V1`, `uid`, `budgetId`, `clientName`,
  `productName`, `plan` (number) y `createdAt` (ISO). Consulta acotada por fecha;
  no requiere índice compuesto ni migración. Las reglas actuales niegan acceso
  directo del vendedor al índice y a los presupuestos; solamente accede mediante API.
- El resto de las solicitudes no incorpora estos campos ni cambia su comportamiento.
  No se modifican reglas Firestore, asignaciones de comisiones ni contratos legales.

### Fallos y alcance

Los reintentos de una misma creación conservan UUID, requestId, huella y secreto;
no duplican expediente, presupuesto o versión. Un enlace revocado o vencido no se
presenta como válido al reintentar. Renovar requiere que las condiciones sigan
vigentes; revocar permanece posible aunque el producto ya no esté publicado.

La creación reutiliza varias transacciones V2. Una interrupción entre guardar y
emitir puede dejar un borrador pendiente. Se debe reintentar el mismo intento;
si se cerró la pestaña y no aparece un enlace recuperable, Administración debe
revisar ese borrador, sin generar otro expediente para reemplazarlo. No se agrega
un procesador de recuperación automática ni paginación de solicitudes anteriores a 50.
Una referencia, una unidad y un plan por solicitud siguen siendo el alcance actual.

### Pruebas de esta extensión

- `testAffiliateDirectRequestsEmulator.ts`: correo verificado/perfil activo,
  identidades ajenas, token revocado, acceso directo a Firestore denegado,
  publicación y paridad, huella/confirmación, doble creación, respuesta perdida,
  pertenencia, historial propio, revocación, vencimiento, privacidad y ausencia
  de aceptación/contrato automático.
- `testAffiliateDirectRequestsBrowser.ts`: selección publicada, revisión y edición,
  enlace/copiar sin enviar, aislamiento de otro vendedor, formulario del cliente,
  revisión administrativa con origen, 1280/390/320 px y cero tráfico Firebase externo.
- `testDirectRequestsBrowser.ts` y `testDirectRequestsEmulator.ts` usan ahora una
  referencia privada `activo:false`, reproduciendo el problema del selector.
- Regresiones V2, recepción de datos y catálogo compartido; TypeScript, ESLint y build.

Resultado verificado de la extensión: PASS en las dos suites nuevas, las dos
suites de solicitud directa existentes, las tres regresiones V2/recepción y
`testAffiliateCatalogSharingEmulator.ts`. PASS TypeScript y ESLint. Build normal
PASS con red externa bloqueada y sin credenciales administrativas; inspección de
8109 archivos del artefacto. Navegador local con datos sintéticos exclusivamente.
No hubo despliegue ni mensajes reales. `main` local/remoto permaneció en
`076c31d969826732593eeb60a520b49ad6cca143`.

## Optimización de solicitud directa (19-12-2026)

Se agrupan la validación inicial, la vista previa y la creación del intento en
una transacción. Las lecturas conocidas se agrupan y los documentos completos
se reutilizan únicamente dentro de cada intento transaccional. Las consultas y
lecturas con máscara no se cachean; cada reintento tiene una caché nueva y se
mantiene la prohibición de leer después de escribir.

SAVE reutiliza `persistBudgetV2` sin la consulta posterior de advertencias que
este circuito no consumía. ISSUE conserva `persistReviewedBudget`, incluida su
validación económica obligatoria. Cada escritura posterior vuelve a comprobar
permisos, publicación y huella. No cambian precios, contratos HTTP, esquema de
atribución, reglas ni pantallas.

Medición reproducible: `scripts/testDirectRequestPerformanceEmulator.ts` compara
el servicio del SHA `0726df27d4637579cbd10cc042a7d1ac1f602190` con el actual,
con datos sintéticos, una ronda de calentamiento y cinco muestras por variante.

| Medida | Antes | Después |
| --- | ---: | ---: |
| Transacciones por creación de vendedor afiliado | 8 | 5 |
| Llamadas de lectura dentro de transacciones | 54 | 35 |
| Mediana en emulador local | 162 ms | 101 ms |
| Mediana con demora artificial de 80 ms por lectura | 4145 ms | 2156 ms |

Reducción observada: 38% local y 48% con demora artificial. Se mide el servicio,
no la autenticación HTTP ni las lecturas exteriores a las transacciones. Estos
resultados no predicen el tiempo productivo ni demuestran que los 43 segundos
observados previamente se hayan reducido en producción. La separación regional
entre aplicación y Firestore continúa siendo una limitación de infraestructura.

`testDirectRequestOptimizationEmulator.ts` verifica revocación y despublicación
antes de cada escritura, elegibilidad económica, respuesta perdida después de
cada uno de los cinco commits, reintentos Firestore con datos renovados, máscaras,
lecturas después de escritura e idempotencia. Se ejecutan además las regresiones
de solicitud directa (administrador/vendedor), recepción, persistencia y aceptación
V2, catálogo compartido y los dos recorridos de navegador con emuladores.

Validación de esta optimización: PASS en las siete suites de emulador (seguridad
nueva, solicitud directa administrador/vendedor, recepción, persistencia V2,
aceptación V2 y catálogo compartido), benchmark y ambos recorridos de navegador.
PASS `npx tsc --noEmit`, ESLint de los cuatro archivos TypeScript afectados y
`npm run build` con red externa bloqueada, sin credenciales administrativas.
No se crearon solicitudes productivas, modificaron pagos ni realizaron despliegues.
