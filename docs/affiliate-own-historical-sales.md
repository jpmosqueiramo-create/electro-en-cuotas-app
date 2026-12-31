# Ventas anteriores en el perfil del vendedor afiliado

Ruta: `/afiliado/ventas-anteriores`. Se incorpora una cuarta pestaña al portal;
en móvil se distribuyen las cuatro opciones en dos filas. No cambia Administración.

## Acceso y alcance

- Cuenta autenticada, correo verificado, usuario no deshabilitado ni token revocado.
- Exactamente un registro activo de `vendedores` vinculado al UID autenticado.
- Se consultan solamente las ventas de la colección histórica existente cuyo
  `vendorId` coincide con ese registro. No se asocian por nombre o correo.
- No se necesita generar un enlace. Una venta sin asignación no aparece: debe
  asignarse correctamente mediante los mecanismos administrativos existentes.
- No se alteran los enlaces ACCOUNT/LINK ni su vencimiento y revocación. El acceso
  por cuenta depende de la asignación y actividad actuales; revocar un enlace no
  elimina el acceso por cuenta a las ventas propias. Desactivar la cuenta/perfil
  o reasignar la venta bloquea nuevas consultas y comentarios.

## Reutilización y privacidad

El detalle reutiliza las proyecciones, cálculos de saldos, cuotas, historial de
pagos y comentarios de `historicalSalesSharingServer.ts` y la interfaz existente
`HistoricalSalesFollowUp.tsx`. Los pagos anulados se muestran identificados y no
se suman al total pagado. No se incluye documentación personal, teléfono, notas
internas ni referencias privadas de pago. No hay comandos para registrar/anular
pagos, cambiar planes, modificar comisiones ni aceptar contratos.

La nueva API `/api/afiliado/ventas-anteriores/propias` resuelve la identidad en el
servidor en cada petición. GET lista o devuelve detalle; POST acepta exclusivamente
`saleId`, `commandId` y `text`. No acepta `vendorId`, `shareId`, identidad del autor,
ni acciones financieras. POST exige origen permitido y confirmación autenticada.
Autorización de venta y escritura del comentario se comprueban en una transacción.

El comentario, su resumen y la alerta administrativa utilizan el circuito
existente y se guardan atómicamente. La identidad y el texto se verifican al
reintentar el mismo `commandId`. Los comentarios de cuenta directa tienen
`authorKind: ACCOUNT` y `shareId: null` (campo ya nullable para comentarios de
Administración); no requieren nuevas colecciones, migración ni reglas.
Los enlaces existentes y Administración leen el mismo historial compartido.

## Paginación y comportamiento

Se cargan 25 ventas por página mediante cursor de ID y filtro de vendedor aplicado
en Firestore. «Cargar más ventas anteriores» amplía el listado sin límite artificial
de 500 ventas. Búsqueda y ordenamiento actúan sobre las ventas cargadas; se informa
cuando quedan páginas por cargar. «Actualizar seguimiento» vuelve a consultar y
reinicia la paginación. El detalle conserva la paginación de 50 pagos y 25 comentarios.
Una revisión de pagos obsoleta requiere actualizar, como en el seguimiento existente.
Ante denegación se retira el detalle/listado del portal; cambiar de usuario reinicia
el componente y evita reutilizar el estado del anterior.

## Prueba local

Usar `demo-cuenta-hogar`, Auth Emulator 9099 y Firestore Emulator 8080,
`NEXT_PUBLIC_E2E_TEST_MODE=1` y los hosts de emuladores establecidos en AGENTS.md.
No proporcionar credenciales administrativas productivas. Ejecutar con el runner
TypeScript instalado:

- `scripts/testAffiliateOwnHistoricalSalesEmulator.ts`: identidad, pertenencia,
  25+2 ventas, privacidad, pagos de solo lectura, exclusión de anulados, comentarios
  compartidos/alertas, doble envío, reintentos, ausencia de enlaces nuevos,
  reasignación, desactivación, perfil ambiguo y token revocado.
- Con Next dev en localhost:3000 y `OWN_HISTORY_BROWSER=1`, la misma suite recorre
  la nueva pestaña, búsqueda, páginas, detalle, comentario con respuesta perdida,
  denegación posterior, 1280/390/320 px y bloqueo de tráfico Firebase externo.
- Regresiones: seguimiento con cuenta/enlace, origen, cuotas, pagos, comentarios
  administrativos y alertas; catálogo y solicitud directa del vendedor afiliado.

Los datos financieros sintéticos de las pruebas se preparan antes del recorrido.
Se comparan los documentos financieros y pagos antes/después: solo cambia el
resumen de comentarios. No se ejecutan pruebas con datos productivos ni despliegues.

## Resultados verificados (19-12-2026)

- PASS TypeScript (`npx tsc --noEmit`) y ESLint de los seis archivos TS/TSX.
- PASS build normal con red externa bloqueada y sin credenciales administrativas;
  incluye verificación del artefacto de despliegue.
- PASS suite nueva de emuladores y navegador en 1280/390/320 px, con comentarios
  visibles también en ambos enlaces existentes (ACCOUNT y LINK), actualización,
  token revocado y lectura directa de Firestore denegada.
- PASS diez regresiones: `testHistoricalSalesSharingEmulator`,
  `testHistoricalSalesGuestEmulator`, `testHistoricalShareOriginEmulator`,
  `testHistoricalSharedInstallmentsEmulator`, `testHistoricalSharedPaymentsEmulator`,
  `testHistoricalCommentAlertsEmulator`, `testHistoricalAdminCommentsEmulator`,
  `testHistoricalSalesFollowUpView`, `testAffiliateDirectRequestsEmulator` y
  `testAffiliateCatalogSharingEmulator`.
- PASS `testHistoricalSalesSearchBrowser`: 28 ventas, búsqueda/orden, detalle,
  actualización, revocación y escritorio/móvil.
- Límite pendiente: `testHistoricalSalesGuestBrowser` terminó con `TIMEOUT vendor
  filter` en la selección administrativa, antes de abrir el enlace. Se reprodujo
  incluso con una copia temporal que esperaba la primera carga. La inspección
  mostraba 100 ventas y el botón de cargar más; no se determinó la causa completa.
  No se modificaron ese test ni el filtro administrativo para forzar su resultado.
  El circuito compartido fue verificado independientemente mediante la suite nueva
  y la prueba de búsqueda. Esta regresión concreta no se declara aprobada.

No se publicaron cambios ni se modificó main. Los logs de emuladores no se incluyen
como código de la entrega. No se modificaron Firestore Rules, motores financieros,
pagos reales ni pantallas de Administración.
