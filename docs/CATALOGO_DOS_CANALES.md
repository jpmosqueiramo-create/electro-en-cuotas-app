# Catálogo público y cuotas a sola firma

## Carga y publicación

En Administración → Productos, editá la ficha y guardá el costo proveedor en pesos. En la sección de precios ingresá el importe final de un pago, la transferencia, los importes sin impuestos nacionales, el importe de **cada cuota** de Visa y el CFTEA informado para ese plan. Si los dos precios de un pago coinciden, se usa el mismo neto. Confirmá con el responsable fiscal tanto los netos como cualquier diferencia entre medios de pago.

El grupo de precios puede quedar vacío para guardar una ficha interna. La web mantiene la publicación anterior hasta revisar la vista previa y confirmar. Para retirar un precio ya publicado, despublicá la ficha. Una referencia despublicada deja de aparecer también en el portal del vendedor afiliado. Las fichas antiguas publicadas sin precios válidos ofrecen una consulta y nunca reutilizan los planes privados.

La importación acepta Excel, CSV o texto tabulado, hasta 100 productos. Usá el ID para actualizar, el SKU para identificar altas y completá el costo. Las seis columnas nuevas son `un_pago`, `transferencia`, `sin_impuestos`, `transferencia_sin_impuestos`, `cuota_visa` y `cftea_visa`. Usá pesos sin separador de miles y el porcentaje como número, por ejemplo 28,30 para 28,30 %. Una fila con el grupo vacío conserva los precios existentes. Revisá los cambios antes de guardar. La opción de actualizar publicaciones existentes requiere confirmación y no publica altas nuevas.

## Getnet por WhatsApp

El botón abre un mensaje editable con el producto, la ficha, las tres cuotas y el total. El cliente lo envía si desea continuar. Confirmá disponibilidad, entrega, importe y condiciones de Visa. Generá un enlace para esa compra en Getnet y compartilo con el cliente. Verificá la operación en Getnet antes de darla por paga. Nunca pidas datos de tarjeta por chat. La web no crea enlaces de cobro, recibe tarjetas ni registra pagos automáticos.

## Datos y compatibilidad

- En `productos/{id}`, `storePrices` es un mapa opcional. Los campos `single`, `transfer`, `net`, `transferNet` y `visaPayment` son enteros positivos en centavos de ARS. `visaCfteaBps` es un entero no negativo en centésimas de punto porcentual. Solo se admite cero explícito si el total de Visa no supera el contado. No se infieren tasas ni alícuotas.
- En `catalogo_publico/{id}` se guarda la ficha aprobada con `schemaVersion: 1`, identificación pública, imágenes, descripción, tipo y destacados si corresponden, `storePrices` validado y `planesPublicados` vacío. Las APIs públicas, la página de detalle y el cliente filtran datos heredados. La publicación reemplaza la proyección de ese ID en una transacción con control de la vista previa. No cambia la colección privada.
- El portal autenticado lee solo referencias publicadas. El servidor valida correo y estado del vendedor afiliado. Lee el costo y los factores en forma privada y devuelve solo la descripción pública y las cuotas de los plazos activos de 2 a 18. A 12 aplica factor 3. En los demás plazos exige el factor guardado. Usa el redondeo de catálogo existente, conserva miles exactos y en los demás casos sube a la próxima terminación 90. Guardar costo, factores o plazos cambia las cuotas del portal al actualizarlo. El portal no proporciona precios de contado, transferencia ni Visa. La web pública sigue siendo accesible para cualquier visitante.
- Los presupuestos, contratos, comisiones y cálculos históricos mantienen sus reglas y snapshots. No se utilizan tasas ni costos financieros para calcular las cuotas a sola firma de este catálogo. El CFTEA comercial de Visa se informa por separado.

## Implementación y reversión

Sin migración automática. Antes de publicar en producción, validar la planilla real, el WhatsApp de destino y la modalidad de tres cuotas habilitada en Getnet. Respaldar las dos colecciones antes de reemplazar proyecciones antiguas. Conservar la versión de aplicación y los datos correspondientes para la reversión. Si se vuelve al sistema anterior después de republicar, restaurar también las proyecciones y los valores privados afectados desde el respaldo, previo ensayo en emuladores. Autorizar por separado cualquier despliegue o escritura productiva.

Las pruebas de esta versión son `scripts/testCatalogChannels.ts` y `scripts/testCatalogChannelsEmulator.ts`. La segunda requiere exclusivamente el proyecto demo local, los emuladores de Auth y Firestore y una dirección administrativa de prueba del dominio example.test.

Referencias para la revisión comercial y fiscal en Argentina

- [Exhibición de precios, Resolución 4/2025, artículo 2](https://www.argentina.gob.ar/normativa/nacional/resolucion-4-2025-408455/texto)
- [Ley 25.065, artículo 37](https://www.argentina.gob.ar/normativa/nacional/ley-25065-55556/actualizacion)
- [Cobrar con link de pago en Getnet](https://www.getnet.net/ar/ayuda/getnet-portal/cobrar-con-link-de-pago)
