# P4 · Exhibición comercial del mandato

## Inventario del 1 de diciembre de 2026

El GET de https://www.cuentahogar.com.ar/api/catalogo devolvió 143 referencias y 282 planes. La proyección pública contenía referencia, nombre, descripción, imágenes, estado, versión y planes con cantidad e importe estimado de cuota. Ninguna fila permitía acreditar por sí sola el contado real, total contractual, calendario, CFTEA aprobado, vigencia o respaldo fiscal. La disponibilidad de información adicional en registros privados de producción queda sin verificar. El CSV incluye una fila de evaluación de contado por referencia y una por cada plan. Las cantidades de cuotas existentes se preservan como evidencia de inventario. El importe público sugerido en la transición se omite hasta completar la revisión.

## Flujo de la rama de prueba

El panel calcula con los mismos motores de P3. La vista previa editorial y la publicación releen en transacción el producto, la configuración general, la cabecera particular, el respaldo de publicación y la proyección existente. El documento privado de prueba se ubica en `catalogo_tarifas_particulares/{id}/publicationReview/current`, sin acceso directo de clientes. Su vínculo con los datos revisados se establece mediante una huella de producto, factores, categoría y revisiones. El servidor recalcula los valores y verifica vigencia y autorizaciones por modalidad. El navegador solo puede solicitar publicar la huella vista previamente.

La proyección agrega `offer` a la colección pública existente. Contiene importes en centavos, tasa en porcentaje anual, calendario, alcance, vigencia, disponibilidad y adicionales comerciales. Los datos internos de cálculo y revisión quedan fuera de la lista permitida. La API y el cliente vuelven a proyectar los campos públicos. La oferta publicada conserva las condiciones revisadas durante su vigencia. Una nueva publicación requiere nueva revisión cuando cambian las bases. Al vencer, la siguiente lectura muestra el producto para consulta. El emulador protege el acceso público directo a Firestore. El cambio de Rules requiere un despliegue independiente expresamente autorizado.

La revisión habilita por separado la modalidad de contado y cada plazo. La ausencia de evidencia fiscal impide mostrar el contado como oferta pagadera contra entrega. El plan requiere contado de referencia, cuotas, total, CFTEA, calendario y revisión jurídica. La ficha financiada muestra el contado de referencia y omite la leyenda fiscal del inciso c). En el ensayo solo se admiten respaldos marcados para emulador. El servidor impide crear una nueva publicación económica sin el circuito de revisión. Las fichas transitorias conservan el enlace de consulta a través del formulario habitual.

## Decisiones para revisión jurídica y contable

| Escenario publicitario | Calendario y uso |
|---|---|
| Representativo de Administración | Primer pago a los 30 días y luego cada 30 días. Misma base comercial de contado y año de 365 días. Permite comparar productos internamente. |
| Oferta con calendario explícito | Entrega en una fecha ofrecida, primera cuota en esa entrega y restantes vencimientos del cronograma visible. Calcular con los importes redondeados, registrar todas las fechas, territorio y vigencia. Si cambian fechas o condiciones, revisar una nueva oferta. |

En el ensayo C a 12 cuotas, el contado fue $725.000, el importe mensual $145.000 y el total $1.740.000. Con entrega el 8 de diciembre de 2026 y vencimientos posteriores el día 9, el CFTEA contractual simulado mostrado fue 996,97 %. El escenario interno a 30 días del mismo flujo fue aproximadamente 571,43 %. Jurídica debe validar cuál es el calendario que efectivamente se puede ofrecer y reservar, su relación con las fechas elegibles por el cliente y la vigencia máxima de la publicidad. La aprobación del escenario interno para comparación comercial no autoriza anunciar su resultado.

**Propuesta fiscal.** Para contado, conservar el capital adelantado según comprobante del proveedor. Identificar en ese comprobante los impuestos nacionales indirectos efectivamente incluidos que el criterio fiscal aprobado permita detraer. Sumar el neto de cada servicio LOOP aplicable a contado, discriminando IVA incluido con el motor vigente. Deducir otros impuestos nacionales indirectos incluidos en esos servicios solo si cuentan con respaldo y son distintos del IVA ya separado. Requerir constancia también si la deducción adicional es cero. No agregar IVA al reintegro ni al importe bruto. La ficha presenta el neto respaldado en caracteres menores junto al precio final. En la prueba, los $10.000 atribuibles al comprobante proveedor son ficticios. Contabilidad debe definir el alcance del comprobante de terceros en el mandato y conciliar cada tributo antes de habilitar el cálculo real.

La Resolución 4/2025, art. 2 b–d, regula precio final, importe sin impuestos y exhibición de financiación. El inciso d contempla la excepción a la leyenda fiscal del inciso c para la exhibición financiada. [Texto oficial](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-4-2025-408455/texto)

La Resolución 446/2025, arts. 1 y 2, exige acceso a la vigencia territorial y temporal, identificación, condiciones y eventuales limitaciones de stock. En medios digitales requiere acceso legible y financiación clara. La ficha muestra el período, territorio, disponibilidad y enlace a términos. Los términos identifican a LOOP Gestión Integral S.R.L., CUIT 30-71962686-2 y domicilio Caracas 1101, CABA. Para producción, Jurídica debe confirmar la vigencia de los datos, la adecuación del tamaño de las leyendas en los soportes concretos y el cumplimiento de los restantes requisitos de publicidad aplicables. [Texto vigente](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-446-2025-419693/actualizacion)

La FAQ de compra excluía la garantía de usados en general. El texto de la rama remite a la garantía legal aplicable y distingue el servicio logístico. Se verificaron los enlaces a términos, privacidad y arrepentimiento por HTTP. El art. 11 de la Ley 24.240 contempla tres meses de garantía para los bienes muebles usados alcanzados. [Ley 24.240](https://www.argentina.gob.ar/normativa/nacional/ley-24240-638/actualizacion)

## Evidencias, riesgos y habilitación

Se probaron categorías A–D, contado exclusivo, solo cuotas, ambas modalidades y referencia incompleta. La operación C ensayó ajuste expreso de gestión, adicional exclusivo de cuotas, dos planes, restauración y necesidad de nueva revisión. Se ejercitaron vencimiento, rechazo de publicación incompleta, ausencia de importes en la consulta transitoria, rechazo de lectura directa de Firestore, lista permitida en API, escritorio, móvil y ficha ampliada. Se repitieron la simulación económica, privacidad C4 y emisión/recuperación documental V9 con la huella previa. Las capturas y el inventario se encuentran en output/catalogo-economico/p4.

Para habilitar producción se necesitan aprobación escrita de la metodología publicitaria y fiscal, comprobantes proveedor por referencia, revisión de servicios y stock, alcance y vigencias, y un circuito operativo de revisión con responsables y renovación. La prueba usa evidencias sintéticas sembradas en el emulador. No constituye un sistema productivo de carga o aprobación de dictámenes. Evaluar los consumidores externos que hoy lean Firestore directamente. Publicar una versión futura y las Rules solo con autorizaciones explícitas independientes, manteniendo acceso a ofertas vigentes y expedientes históricos. Verificar el estado del inventario justo antes de decidir sobre las ofertas existentes.

La reversión del ensayo consiste en descartar el despliegue candidato y detener los emuladores. En un release futuro, coordinar la versión del lector, el escritor y las reglas como una unidad. Conservar una copia de las proyecciones aprobadas y de sus vigencias. El lector anterior puede omitir las referencias de contado exclusivo y volver a mostrar cuotas legacy incompletas, por lo que un retorno público exige revisar primero esa exhibición. El catálogo real no recibió escrituras en P4.

## Archivos de P4

- Proyección y revisión: src/lib/catalogOfferProjection.ts, src/lib/catalogOfferReviewServer.ts, src/lib/catalogPublicationService.ts, src/lib/publicCatalogContract.ts, src/lib/publicCatalogReader.ts, src/lib/publicCatalogClient.ts, src/lib/publicSolicitudService.ts y firestore.rules.
- HTTP y ficha: src/app/api/catalogo/route.ts, src/app/api/catalogo/[id]/route.ts, src/app/servicio-de-compra/[id]/page.tsx.
- Comunicación y vistas: src/app/layout.tsx, src/components/CatalogOffer.tsx, MandateServices.tsx, HomeTechCatalog.tsx, PublicCatalog.tsx y src/components/admin/catalog/CatalogEconomicPanel.tsx y CatalogReferenceWorkspace.tsx.
- Pruebas: scripts/testCatalogOffersP4.ts, scripts/testPublicCatalog.ts y scripts/runCatalogReferenceBrowser.ts.
