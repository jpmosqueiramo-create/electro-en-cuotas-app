# Respaldo fiscal del precio de contado

El precio comercial de contado reúne el adelanto al proveedor y los importes brutos de gestión y de recepción, depósito y entrega. Los servicios ya incluyen IVA. La asistencia logística técnica exclusiva de las cuotas queda fuera de ese precio. El importe que se muestra bajo la leyenda «PRECIO SIN IMPUESTOS NACIONALES» requiere determinar los impuestos indirectos nacionales de la operación completa.

## Revisión con comprobante individual

La revisión privada vincula la referencia y sus parámetros económicos con el dictamen fiscal y el comprobante del proveedor. Consigna en centavos los impuestos indirectos incluidos en el capital y los demás impuestos nacionales incluidos en los servicios, aparte del IVA que el motor separa por servicio. El precio sin impuestos resulta de restar esos componentes al contado. La condición de genuino reintegro requiere que el asesor confirme quién compra, quién figura en el comprobante y cómo se documentan el adelanto, la rendición y el reintegro.

## Revisión común para productos con tratamiento homogéneo

Cuando el asesor acredita que el precio del proveedor incluye exclusivamente IVA a una misma alícuota y que los servicios de contado contienen únicamente el IVA ya discriminado por el motor, puede documentarse una revisión común privada. Debe respaldar también el redondeo a centavos utilizado. Se conserva separada de los productos y se referencia mediante `fiscalProfileRevision`. El vínculo se comprueba contra el proveedor, la lista expresa de identificadores cubiertos y todo el período de la oferta. La categoría logística únicamente determina las tarifas.

La ruta privada es `configuracion_general/catalogo_perfiles_fiscales/revisiones/{revision}`. Cada cambio de tratamiento requiere un nuevo identificador y una nueva revisión editorial de las ofertas afectadas. Estos son los campos del documento.

| Campo | Dato acreditado |
|---|---|
| revision | Identificador de esa revisión |
| method | SUPPLIER_INCLUDED_VAT_ONLY_V1 |
| approvedBy, fiscalReference | Responsable de la aprobación y referencia al dictamen |
| supplierInvoiceReference | Referencia a los comprobantes que respaldan el tratamiento para los productos incluidos |
| supplier, productIds | Identificación del proveedor en el catálogo y lista explícita de referencias |
| from, until | Fechas inclusivas de vigencia en formato AAAA-MM-DD |
| supplierVatBps | Alícuota incluida en el precio del proveedor, en puntos básicos |
| noOtherNationalIndirectTaxes | Confirmación expresa de que el método cubre todos los impuestos indirectos nacionales aplicables |

El sistema extrae el IVA incluido en el componente del proveedor con la alícuota acreditada y suma el neto de cada servicio propio. Si el respaldo vence, falta o declara otros impuestos, ese perfil deja de producir un valor publicable. Los casos con tasas mixtas, impuestos internos u otros tratamientos se documentan individualmente. Antes de editar o retirar una revisión vigente, identificar las proyecciones públicas que la usaron y reemplazarlas mediante el circuito editorial.

La regla para exhibir un precio financiado exige el contado, la cantidad y el importe de las cuotas y el CFTEA. El inciso d) exceptúa esa exhibición de la obligación del inciso c). Una oferta de contado independiente sigue su revisión fiscal. La vigencia, el territorio, el oferente, el stock y las condiciones comerciales acompañan la decisión editorial. [Resolución 4/2025, art. 2](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-4-2025-408455/texto) · [Resolución 446/2025, arts. 1 y 2](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-446-2025-419693/actualizacion)

## Preparación editorial y activación

Para tomar un corte, crear un directorio privado con permisos 0700 fuera del repositorio. Pasar su ruta a `node scripts/readCatalogPreparationP52.cjs "$dir" --catalog-only` y luego ejecutar `node --import tsx scripts/processCatalogPreparationP52.ts "$dir/corte.json"`. Se producen las conciliaciones, las diferencias frente a la exhibición y un lote candidato vinculado a cada ficha y revisión por huella. Los archivos preparados para este cierre se conservan localmente en `privado/catalogo-editorial/`. Los valores económicos proceden del catálogo y de la revisión general de tarifas.

El lote candidato carece de efecto público. Documentar la aprobación del calendario, la disponibilidad efectiva del contado, el territorio, vigencia y stock. Para presentar la excepción de la financiación, consignar el dictamen en `financedTaxReference` y confirmar `financedTaxException`. Para ofrecer el contado por separado, registrar el respaldo individual o la revisión fiscal común aplicable, la aprobación del mandato de contado y la habilitación comercial. Si el alcance de una decisión varía por producto, acotar las referencias y los plazos dentro del lote.

Tras autorización específica, identificar al aprobador, cambiar el ámbito del lote a `APPROVED_CATALOG_OFFER` e instalarlo mediante acceso administrativo en `catalogo_tarifas_particulares/_publicacion/publicationReview/lote`. Es un documento de revisión editorial. Una revisión individual existente tiene prioridad. Habilitar en el servidor `CATALOG_OFFER_PUBLICATION=APPROVED_V1`, manteniendo `NEXT_PUBLIC_CATALOG_RELEASE_MODE=preserve-published`. Antes de publicar por el circuito editorial, cotejar por ficha la vista previa, la huella y los plazos. El circuito reemplaza únicamente la proyección pública revisada. Un cambio de fuente invalida la aprobación y requiere nueva revisión. Registrar el resultado de cada publicación, verificar la API y la ficha pública, y conservar el corte previo.

Para el lavarropas Kanji KJH-WMCVSL6K, verificar en la vista previa que desaparece la cuota histórica de doce pagos y que la ficha pasa a consulta, o muestra contado si ya está respaldado y autorizado. Ante una divergencia, conservar la ficha y revisar la causa antes de publicar. Para suspender futuras publicaciones, deshabilitar el interruptor del servidor. Una proyección ya publicada requiere una corrección editorial explícita.

## Renovación de una oferta pública

La proyección en `catalogo_publico/{id}` admite `nextOffer`, un objeto opcional con la misma estructura que `offer`. Cada objeto conserva sus propios importes en centavos, cronograma, condiciones y fechas inclusivas. El titular de la próxima oferta debe confirmar esas condiciones antes de programarla. `preparePublicOfferRenewal` prepara el objeto y comprueba que la nueva vigencia comience al día siguiente del cierre de la anterior.

El catálogo, la ficha individual y la selección de cuotas usan la ventana vigente según la fecha de Buenos Aires. Para una oferta programada, recalculan el CFTEA con el contado, los pagos y el cronograma de esa ventana. La API pública devuelve únicamente la ventana vigente. Las proyecciones anteriores siguen siendo compatibles sin migración. Una publicación manual que reemplaza la proyección reemplaza también su programación. El retiro de un plazo afecta ambas ventanas.

En el panel, abrir la vista previa de una ficha con oferta financiada vigente y elegir **Programar próxima vigencia**. El inicio corresponde al día siguiente. El formulario pide la fecha de finalización y conserva las condiciones de la oferta. Si cambian las condiciones comerciales, deben prepararse y revisarse antes de programar esa versión.
