# Documentación existente en ventas anteriores

## Uso

Abrir una venta guardada → Documentación del cliente → Buscar documentación existente.
Se requiere el DNI de 7 u 8 dígitos guardado en la venta (admite puntos y espacios). Si falta, usar Completar datos del cliente. Se muestran solicitudes con DNI exacto, nombre y origen para revisión humana. No se vincula por nombre ni teléfono y no se fusionan fichas. Si existen más páginas se ofrece Seguir buscando documentos.

Imágenes: vista privada en el detalle. PDF: abrir en otra pestaña o descargar mediante un blob local, sin URL pública de Storage. Cerrar el documento o el detalle revoca el blob. La consulta es solo para Administración, con correo verificado. No aparece en el seguimiento del vendedor.

## Fuentes y seguridad

- independent_note_intakes SUBMITTED: DNI_FRONT, DNI_BACK y ADDRESS_PROOF con estado COMMITTED. Reutiliza downloadNoteIntake y su comprobación de integridad. Un enlace público vencido no elimina documentación ya enviada; uno revocado queda excluido de esta búsqueda.
- contractClientDataRequests: solicitudes SUBMITTED con personalData recibido. Solo archivos cuyo ID determinístico corresponde a la carga de ese enlace unificado. Antes de aplicar, se leen sus metadatos privados en submissions/{id}/intake/documents. Después de aplicar, se exige lastClientSubmissionId e identidad del borrador coincidentes y se reutiliza downloadBudgetDocument sobre documentación canónica. No expone otros adjuntos acumulados en el presupuesto.
- Se revalidan DNI, versión de venta y revisión de origen antes de entregar el archivo. Presupuestos, contratos y solicitudes de origen no activos quedan bloqueados.
- Lista y descarga usan POST autenticado, respuestas privadas no-store, tipos acotados y paths canónicos validados. No acepta URLs externas ni rutas Storage del navegador. Comprueba tamaño, SHA-256 y firma MIME. Las imágenes locales omiten el optimizador remoto.
- No escribe, no marca documentación como revisada/aprobada, no copia archivos y no modifica venta, cuotas o pagos. Sin nuevas colecciones, campos, índices, reglas ni dependencias.

Límites: no interpreta URLs históricas arbitrarias ni vincula archivos manuales/otros enlaces sin procedencia demostrable. La búsqueda recorre hasta 25 solicitudes por fuente por petición y puede requerir continuar. El DNI debe ser correcto; el administrador debe revisar el nombre de la ficha y el contenido. No es una validación documental automática.

## Validación 2026-12-26

- Nueva suite scripts/testHistoricalClientDocumentsEmulator.ts: PASS con demo-cuenta-hogar, Auth 9099, Firestore 38080 y Storage 9199.
- Dos fuentes, tres documentos, entrega exacta PNG/PDF, acceso administrativo y rechazo de usuario ajeno/no autenticado, homónimo con otro DNI, DNI ausente, revisión obsoleta, tipo no permitido, ruta manipulada, revocación, vencimiento público e integridad alterada.
- Documentación antes/después de aplicación al contrato y rechazo de identidad de borrador distinta.
- Registros y updateTime de venta, documentos de pagos e intake comparados: las consultas no escriben. No crea ventas extra, movimientos ni revisiones.
- Chrome aislado: fuentes visibles, imagen privada cargada, enlace blob de PDF con noopener, cierre de vista y escritorio/móvil sin desbordamiento. El visor PDF nativo no se prueba internamente; se verifican los bytes entregados y el enlace de apertura/descarga.
- TypeScript y ESLint: PASS sin errores ni advertencias. npm run build: PASS en sandbox con red denegada y sin credenciales administrativas. Regresión scripts/testHistoricalSavedClientEmulator.ts: PASS, incluyendo creación, búsqueda y edición de datos, cancelación, reapertura y conservación financiera.

La suite requiere reglas actuales, Firebase CLI y Java, tsx instalado, Chrome/CDP y localhost:3000 disponible; usa la cuenta administrativa sintética configurada para el emulador. No ejecutar contra servicios reales. No se desplegó.
