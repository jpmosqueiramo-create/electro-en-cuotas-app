# Activación del mandato financiado V9

La preparación corresponde a la edición `V9-cb6a203ac641`, paquete `loop-consolidated-v9-modalidades`, SHA-256 `be18ec760b14864306a1c75258f651230303c906b22797cdafbef0ccc512d123` y manifiesto `91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224`.

## Servicio y permisos

Tras autorización, promover al repositorio regional privado `ch-documentos-prod` del proyecto `negocio-facil-page` la imagen exacta identificada en `services/document-renderer/production.service.yaml`. El digest SHA-256 fijado corresponde al despliegue de staging. Verificarlo en destino antes de crear la revisión. Crear la identidad de ejecución `ch-doc-runtime` sin permisos de acceso a datos de clientes. Aplicar la plantilla en `us-central1`. Comprobar la URL determinística incluida en el archivo, el control IAM de invocación y la ausencia de permisos públicos o heredados para invocar. Conceder `roles/run.invoker` únicamente sobre el servicio a la identidad del backend que figura en la plantilla. La aplicación usa el servidor de metadatos y el conversor comprueba firma, audiencia, sujeto y correo. La entrada HTTPS accesible a App Hosting está protegida por IAM. Si se exige además aislamiento de red, hace falta validar la conectividad privada antes de cambiar el ingreso.

La consulta de solo lectura identificó el backend productivo `cuenta-hogar` en `us-central1` con la cuenta y el identificador IAM consignados en la plantilla. Reconfirmarlos si la infraestructura cambia. La configuración limita el conversor a 1 vCPU, 512 MiB, una petición concurrente, mínimo cero, máximo una instancia por revisión y 80 segundos por petición. En una eventual actualización del servicio, conservar una sola revisión sirviendo tráfico y limitar también el máximo del servicio a una instancia para evitar doble capacidad durante una transición.

## App Hosting

Preparar las siguientes variables de servidor con disponibilidad `RUNTIME`. La audiencia queda fijada en el código al servicio del proyecto productivo.

| Variable | Valor |
| --- | --- |
| GCLOUD_PROJECT | negocio-facil-page |
| DOCUMENT_SERVICE_AUDIENCE | https://ch-documentos-prod-299069933840.us-central1.run.app |
| DOCUMENT_NEW_FINANCED_EDITION | V9-cb6a203ac641 |

Las dos primeras preparan el transporte. La tercera selecciona V9 en nuevas aceptaciones. Mantenerla ausente hasta completar la verificación del entorno y autorizar el cambio. En la configuración del backend usar las entradas de `overrideEnv` con disponibilidad `RUNTIME`, conservando las demás entradas. Como alternativa, en la consola elegir Settings → Environment → Just save para cada variable estándar. La consola las expone al build y al runtime. El despliegue se ejecuta después, mediante el comando del repositorio y el SHA aprobado. [Configuración oficial de App Hosting](https://firebase.google.com/docs/app-hosting/configure) Las identidades, administradores de emisión, controles de habilitación de operaciones y secuencias vigentes conservan su configuración. La activación no requiere migración ni instalación de reglas de Firestore.

Antes del corte, comprobar desde la identidad efectiva del backend una petición sintética en frío, rechazo anónimo, digest de petición y de PDF, y una propuesta, mandato con anexos y pagaré con contenido sintético. El ensayo de transporte debe omitir escrituras en presupuestos, numeración y contratos reales. Al finalizar, verificar SHA y tráfico del backend, estado de la revisión de Cloud Run y primera selección financiada autorizada. Una respuesta 429 o un timeout exige reintentar mediante el comando de recuperación existente y la misma identidad de operación.

## Transición y recuperación

Cada nueva aceptación financiada conserva atómicamente su edición y la huella de la aceptación. Sólo una opción de cuotas puede continuar a propuesta y emisión V9. Se comprueban el PDF aceptado, el origen económico congelado y la identidad del paquete antes de emitir. Al cerrar la selección para nuevas aceptaciones, mantener el transporte para las ya vinculadas. La consulta de documentos emitidos usa el manifiesto y las generaciones originales de Storage.

Los dos presupuestos aceptados antes del corte mantienen su borrador y condiciones. Administración debe cotejar en cada expediente la propuesta y aceptación originales, su identificación, términos y versión documental. Si hay constancia suficiente, utilizar el circuito histórico correspondiente a esa versión y conservar la constancia en el expediente. Ante documentos faltantes o divergencias, detener esa formalización y consultar al responsable jurídico antes de pedir una nueva conformidad. El corte no completa ni modifica estos dos expedientes.

Para revertir la selección, retirar `DOCUMENT_NEW_FINANCED_EDITION` en un rollout autorizado del código compatible y conservar servicio, audiencia, paquetes instalados, snapshots, Storage y secuencias. Verificar recuperación de emisiones iniciadas y descarga histórica. Si el incidente afecta a la integridad del conversor, suspender las emisiones afectadas hasta restituir el digest aprobado. Evitar una reversión a código que desconozca expedientes V9 ya aceptados.

## Costos estimados

En Iowa con facturación por solicitud, 1 hora activa a 1 vCPU y 0,5 GiB cuesta aproximadamente USD 0,091 antes de franquicias. Ejemplo mensual de 1.000 operaciones, cinco conversiones por operación (propuesta, comprobación de mandato y pagaré en congelamiento, emisión de los dos documentos), cinco segundos facturados por conversión y 5.000 solicitudes: unos USD 0,63 de cómputo y solicitudes. Los arranques, reintentos, períodos activos efectivos, red, logs y almacenamiento pueden variar. Artifact Registry cuesta alrededor de USD 0,10 por GiB-mes por encima de la franquicia compartida de 0,5 GiB. La estimación es incremental y excluye la aplicación existente. [Cloud Run](https://cloud.google.com/run/pricing) · [Artifact Registry](https://cloud.google.com/artifact-registry/pricing)
