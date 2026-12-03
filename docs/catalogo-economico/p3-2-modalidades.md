# P3.2 · Modalidades del mandato

En el caso de categoría C de P3.1, la adquisición es de $580.000 y el factor es 3. La primera de las 12 cuotas se paga el 5 de diciembre de 2026 en la entrega. Los vencimientos posteriores utilizan el día 9. Cada cuota es de $145.000 y el total contractual es de $1.740.000.

| Concepto | V8 | Candidato V9 |
|---|---:|---:|
| Contado real del catálogo | $725.000 | $725.000 |
| Línea documental que incluía todos los servicios | $775.500 como «Precio completo sin financiación» | $775.500 como subtotal del paquete en cuotas antes de intereses |
| Contado comercial identificado en propuesta y Anexo II | Sin línea diferenciada | $725.000 |
| Financiación bruta contractual | $964.500 | $964.500 |
| Base y cargos del cálculo de CFT | $775.500 y $964.500 | $725.000 y $1.015.000 en la simulación V9 |
| TEA implícita del paquete | 726,692589 % | 726,692589 % |
| CFT efectivo anual para estas fechas | 726,692589 % | 938,333927 % simulado |

Gestión ($45.000) y recepción, depósito y entrega ($100.000) se prestan en ambas modalidades. La asistencia ($50.000) y el traslado adicional identificado en la revisión ($500) corresponden solo al plan. Los servicios ascienden a $145.000 al contado y $195.500 en cuotas. El neto de los servicios del plan es $161.570,24 y el IVA incluido es $33.929,76. La financiación bruta contiene $797.107,44 de intereses netos y $167.392,56 de IVA. El capital de adquisición queda separado.

La política técnica CONTADO_COMERCIAL_CARGOS_EXCLUSIVOS_ACT365_V1 utiliza el mismo cálculo de tasa con fechas reales y los mismos pagos del contrato. El valor presente se iguala al contado real. Los cargos son la diferencia entre la suma de pagos y ese contado. El adicional exclusivo integra el costo computable junto con la asistencia y los intereses brutos. Su inclusión no cambia la clasificación de servicios ni el IVA. La TNA mensual equivalente del paquete es 230,956999 %. El escenario administrativo a 30 días utiliza otro calendario y sigue siendo una simulación.

## Evidencia y compatibilidad

El guardado de la propuesta fija la proyección económica bajo su digest. El Anexo II recibe los datos de esa propuesta aceptada. Se ensayó restaurar la tarifa general antes de aceptar, interrumpir Storage luego de asignar número, continuar con el comando original y repetir la descarga. La emisión mantuvo CH-000001. La representación congelada en el anexo coincidió con la proyección de la propuesta. La extracción de texto de ambos PDF confirmó $725.000, $775.500 y 938,333927 %.

El ensayo de compatibilidad emitió documentos con los códigos anteriores de V7 y V8. Las descargas posteriores de cada mandato y pagaré coincidieron por SHA-256 con los originales. La suite de cálculo histórico conservó las políticas anteriores. El candidato V9 tiene identificador y huella propios. La huella V8 se conserva junto con su manifiesto. Las pruebas en Chrome utilizaron la operación de referencia a 1280 y 390 píxeles. Las capturas y los PDF se encuentran en output/catalogo-economico/p32.

## Archivos de esta intervención

- Cálculo y presentación compartida: src/lib/mandateModalities.ts, src/lib/catalogEconomicSimulation.ts y src/components/admin/catalog/CatalogEconomicPanel.tsx.
- Propuesta: src/lib/clientProposal.ts y src/lib/clientProposalPdf.ts.
- Preparación, integridad y selección de versión: src/lib/budgetAcceptanceV2Server.ts, src/lib/contractV2Server.ts, src/lib/contractReadyV2.ts, src/lib/productionV2/catalogEconomicsTestPackage.ts y src/lib/productionV2/simpleIssuance.ts.
- Anexo y huella documental: src/lib/productionV2/loopAnnexFields.ts, src/lib/productionV2/loopPdf.ts y src/lib/productionV2/rendererManifest.json.
- Paquetes: docs/catalogo-economico/paquete-v9-candidato.json y docs/catalogo-economico/manifiesto-v8-candidato.json.
- Pruebas: scripts/testLoopConsolidatedEmulator.ts, scripts/testHistoricalLoopDownload.ts y scripts/testCatalogEconomicBrowser.ts.

La habilitación productiva requiere validación jurídica y contable del texto y de la política, aprobación expresa del paquete y autorización de activación. Las tasas del ensayo corresponden exclusivamente al calendario sintético indicado.
