# Solicitud directa y constancia de traslado

## Uso

1. Administración → Solicitudes → **Solicitud directa**.
2. Elegir una referencia activa del catálogo y uno de sus planes habilitados; ingresar nombre y WhatsApp del destinatario (localidad opcional).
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
