# Autocompletar clientes en Ventas anteriores

Ruta: Administración → Ventas anteriores → Cargar venta anterior → Buscar cliente existente.
Se busca por nombre, DNI o teléfono (mínimo tres caracteres), se elige una ficha y se confirma el reemplazo de nombre, DNI, teléfono y localidad. Los campos continúan editables. Los datos faltantes quedan vacíos: no se deducen ni se mezclan fichas. Producto, fecha, cuotas y vendedor no cambian.

Fuentes verificadas: solicitudes, solicitudes_cuenta, ventas_anteriores_v1, independent_note_intakes (SUBMITTED), independent_promissory_notes y contractClientDataRequests con solicitud SUBMITTED y personalData recibido. Se excluyen solicitudes, presupuestos y contratos con estado administrativo no activo. Se conserva colección e ID para distinguir resultados; no se escriben estos datos en los registros de origen.

La API reutiliza verifyAdminAuth, proyecta únicamente cuatro campos y referencias internas, utiliza POST y no-store, y vuelve a consultar la ficha al seleccionarla. Una revisión distinta obliga a buscar nuevamente. No se devuelven documentos, ingresos, importes ni datos de pagos. Sin nuevas colecciones, índices, reglas o dependencias.

Búsqueda paginada: revisa hasta 25 registros por fuente por petición. Mientras existan páginas pendientes muestra “Seguir buscando coincidencias”. No representa una búsqueda completa hasta agotar páginas. En grandes volúmenes puede requerir varias consultas; un índice de búsqueda sería una mejora posterior independiente.

## Validación local — 2026-12-26

- npx tsc --noEmit: PASS.
- npx eslint sobre los seis archivos TS/TSX afectados: PASS.
- npm run build: PASS, ejecutado con sandbox de red denegada y sin credenciales administrativas. La configuración web pública se usa solo para compilar, no para acceder a Firebase.
- scripts/testHistoricalSales.ts: PASS.
- scripts/testHistoricalClientLookupEmulator.ts: PASS en demo-cuenta-hogar, Auth 9099, Firestore 38080 y Storage 9199. Datos sintéticos. Se verificaron seis fuentes, homónimos, permisos, proyección privada, revisión obsoleta, revocación y paginación.
- Navegador Chrome aislado: PASS en 1280 y 390 píxeles. Cancelación, selección, edición manual, datos faltantes, conservación de producto/fecha/cuota y ausencia de ventas guardadas. El helper existente redirige el Firestore del navegador al 38080; se bloqueó tráfico Firebase externo y OpenAI.
- Regresión scripts/testHistoricalSalesEmulator.ts: parcial. Se ejecutó con redirección temporal de su fetch REST de 8080 a 38080, sin modificar la suite. La sección de comisiones se detuvo con TEST_RUNTIME_LOCAL_ONLY: su runtime exige 8080. No se relajó la guarda ni se detuvo el emulador ajeno. No se considera PASS completo.

Para repetir la nueva suite se requiere el runner TypeScript ya disponible (tsx), Java y Firebase CLI, emuladores nuevos con demo-cuenta-hogar, las reglas actuales, NEXT_PUBLIC_ADMIN_EMAIL autorizado por las reglas del emulador y localhost:3000 disponible. La suite crea su propia cuenta y datos ficticios; no debe ejecutarse contra servicios reales. El navegador requiere Chrome local y el helper CDP existente.

No se modificaron pagos o datos productivos. No se desplegó.
