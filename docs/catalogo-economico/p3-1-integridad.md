# P3.1 · Integridad contractual y transición documental

Rama de trabajo `feature/catalogo-mandato-modalidades`. Base remota de main verificada en `c17251aecf25f9b319e0b405ca4c44f0964f8c5c`. Las pruebas de escritura utilizaron el proyecto demo local con Auth, Firestore y Storage.

## Origen del rechazo

Al ejecutar MARK_READY_TO_FORMALIZE, validateReadySource remitía el borrador al validador histórico validateContractSnapshotSource. Este reconstruye el borrador inicial desde el presupuesto y la aceptación y exige igualdad exacta de claves. El campo developmentPackageId ya existía antes de elegir una tarifa. Después de guardar el editor podía sumarse pricingSource. Fallaba con CONTRACT_DRAFT_SCHEMA_MISMATCH, presentado al administrador como «Origen o contenido contractual inconsistente». El fallo precedía a la generación del PDF.

La aceptación nueva registra en la misma transacción un vínculo de paquete bajo el subárbol privado del contrato, con el hash de la aceptación. La creación de un borrador verifica ese vínculo. Las aceptaciones históricas sin él conservan su circuito. La revisión verifica por separado el origen económico y la estructura histórica exacta. Comprueba producto, categoría, modalidad, identificadores de revisión, importes de tarifa y adicional. El hash adicional de origen forma parte de la evidencia de revisión. El snapshot sella esa evidencia y el borrador, además de validar el digest reconstruible de términos. El catálogo documental aprobado permanece intacto.

El comprobante privado de propuesta incluye origen, revisión, paquete, contado por modalidad y condiciones. La aceptación y el Anexo II contrastan su contenido con el borrador, su proyección y el hash del PDF. El contrato consume las condiciones guardadas. La prueba alteró por separado la revisión e importe de adquisición en copias del comprobante y verificó su rechazo.

## Resultado del circuito

En la operación sintética C se guardaron $45.000 de gestión, $100.000 de recepción, depósito y entrega, $50.000 de asistencia y $500 adicionales aplicables a cuotas. La prueba enfrentó dos guardados con la misma revisión esperada. Solo uno creó la revisión 1. Después de preparar la propuesta y simular el envío, el restablecimiento creó otra revisión. El comprobante y la revisión 1 conservaron su contenido. La aceptación posterior y la emisión utilizaron $195.500 de servicios. El desglose congelado completo coincidió con el preparado, incluidas amortización, tasas, política e IVA. Se descargaron mandato con anexos y pagaré. El reintento mantuvo CH-000001.

El panel se probó a 1280 y 390 píxeles. El ejemplo del navegador tiene un costo proveedor de $399.979. La personalización elevó el contado de $539.979 a $549.979. El restablecimiento recuperó $539.979. La vista previa editorial respondió 200 con una imagen de prueba. El servidor rechazó la publicación incompleta con 409 en el emulador. La API de tarifas respondió 401 sin sesión y 403 a un usuario sin rol. Firestore rechazó con 403 las escrituras directas de administrador y de usuario sobre cabecera, revisiones y comandos.

## Transición V7

Se preparó una operación en el código V7 y se intentó emitir con V8 antes y después de aceptar, y después de interrumpir Storage tras la congelación y asignación de número. El candidato rechazó los tres intentos con V7_REQUIRES_COMPATIBLE_RENDERER. La prueba comparó el borrador antes y después de cada rechazo. El mismo comando original en V7 completó la emisión con el número asignado. Luego el código candidato descargó ambos documentos y comprobó los dos SHA-256 contra los originales V7. La interrupción ensayada ocurrió antes de escribir el primer objeto.

Para una transición futura, completar las emisiones V7 con su versión compatible. Conservar números, comandos, snapshots, archivos y manifiestos. El identificador de paquete se fija en aceptaciones nuevas del entorno de prueba. Para revertir el ensayo, retirar el selector y el código candidato como conjunto y conservar las evidencias ya emitidas. Una reversión que tenga que servir documentos existentes requiere preservar los respectivos catálogos y renders.

## Decisión pendiente sobre el contado

Por cada peso de adquisición, ambos modelos trasladan el mismo capital. En esta operación, el catálogo suma al capital $145.000 para el contado. El PDF de propuesta y el Anexo II muestran bajo «Precio completo sin financiación» el capital más $195.500. La diferencia de $50.500 equivale a la asistencia y al adicional exclusivos del plan. La propuesta aceptada y el anexo concuerdan entre sí. La base contractual también alimenta la política financiera vigente. Administración y sus revisores deben definir cómo identificar en cada documento el contado comercial y la base del plan antes de usar V8 en operaciones reales. Cambiar las cifras o la política financiera excede P3.1.

El inventario de 143 referencias y 282 planes sigue disponible en output/catalogo-economico/inventario-publico-p3.csv. La lista privada distingue las cuotas, total, contado, servicios y estados fiscal y financiero. El bloqueo de publicaciones nuevas en el emulador corresponde a la proyección pública actual, que no permite acreditar los datos aprobados. No se activó una política publicitaria en producción.

## Archivos de P3.1

- Origen y evidencia: src/lib/budgetAcceptanceV2Server.ts, src/lib/contractV2Server.ts y src/lib/contractReadyV2.ts.
- Propuesta y Anexo II: src/lib/clientProposalServer.ts y src/lib/productionV2/loopAnnexFields.ts.
- Publicación y listado: src/lib/catalogPublicationService.ts y src/components/admin/catalog/CatalogCashList.tsx.
- Pruebas: scripts/testLoopConsolidatedEmulator.ts, scripts/testPendingCatalogPackage.ts y scripts/testCatalogEconomicBrowser.ts.
- Evidencia: output/catalogo-economico/p31-*.png. Las pruebas de transición usaron además una copia temporal del código V7.

TypeScript, comprobación del manifiesto, build local y revisión del diff pasaron. ESLint terminó con tres advertencias de imágenes en PublicCatalog.tsx. Las pruebas unitarias de catálogo C2/C3/C4, simulación económica, cálculo fiscal y las 13 comprobaciones de pricing canónico pasaron. El candidato sigue sin aprobación productiva.
