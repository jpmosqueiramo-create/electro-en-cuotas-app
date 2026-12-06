# Aceptación final por enlace

La propuesta de la edición V9 incorpora un enlace privado con vigencia de siete días. La aceptación inicial del mandato y las conformidades históricas conservan sus registros. Las operaciones anteriores pueden seguir con el registro manual.

En el contrato de la versión del presupuesto, `finalReview/current.command` identifica el comando vigente. La subcolección `clientProposals/{command}/finalReview/evidence` conserva la huella SHA-256 del secreto, la vigencia, el contenido documental revisable serializado, su huella y la referencia de propuesta. El secreto viaja en el fragmento del enlace. Preparar otra propuesta con enlace reemplaza la anterior para nuevas respuestas.

La declaración administrativa de envío guarda `sentAt` y `sentBy`. La transacción de aceptación guarda `text`, `acceptedAt` y el canal `WEB_LINK`, actualiza la conformidad y los campos del borrador y crea una constancia en `{sourceCollection}/{solicitudId}/aceptacionesFinales/{id}`. El identificador proviene de la ruta de la propuesta. Los instantes de la evidencia son cadenas ISO UTC generadas en el servidor. Los campos de fecha del editor conservan la representación histórica con precisión de minutos en hora argentina. No se migran registros existentes.
