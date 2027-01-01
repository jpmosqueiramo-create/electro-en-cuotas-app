# Zonas de entrega para consultas de productos

La cobertura comienza vacía. En Administración → Zonas de entrega, cargá la localidad y el CP de cuatro dígitos. La fila aparece pausada. Activá cada localidad en la que quieras recibir consultas. Podés usar el mismo CP para varias localidades. El botón Actualizar vuelve a leer los datos guardados.

## Buscar el CP en el panel

En **Agregar localidad**, elegí una provincia y escribí al menos tres caracteres de la localidad. Revisá el partido y tocá **Usar CP** en el resultado correcto. Podés corregir el nombre o el código antes de guardar. El alta sigue siendo manual y en pausa. La provincia y el partido solo sirven para la búsqueda. No se guardan en la cobertura.

El código de cuatro dígitos es orientativo. Puede variar dentro de una ciudad. Para la Ciudad Autónoma de Buenos Aires o ante dudas, usá [Consultar por domicilio en Correo Argentino](https://www.correoargentino.com.ar/formularios/cpa). Al pegar un CPA completo en Código postal, el campo toma los cuatro números centrales. La carga manual sigue disponible aunque falle el servicio.

La ruta de lectura `GET /api/admin/zonas-entrega/buscar` verifica los permisos con `verifyAdminAuth` y usa el selector público de localidades del formulario del Correo. Solo envía la provincia al Correo. Cada instancia conserva en memoria por una hora los nombres, partidos y códigos de las provincias consultadas. Devuelve hasta diez coincidencias al panel. Si cambia el formato del buscador o no responde, permite reintentar. No importa ni activa registros en Firestore.

## Barrios de referencia de Capital Federal

En **Localidades** podés buscar por CP, localidad o barrio, incluso sin tildes. En Capital Federal el panel muestra los barrios estimados junto al CP. En celular aparecen debajo del código. **Activar habilita el par localidad y CP completo**. Filtrar por barrio solo acota la tabla.

Las referencias de los 193 CP están en `src/app/admin/zonas-entrega/barriosCaba.ts`. Provienen del cruce de [tramos postales históricos](https://github.com/OpenDataCordoba/codigo-postal-argentino) con el [callejero](https://data.buenosaires.gob.ar/dataset/calles/resource/juqdkmgo-301-resource) y los [barrios de la Ciudad](https://data.buenosaires.gob.ar/en/dataset/barrios/resource/1c3d185b-fdc9-474b-b41b-9bd960a3806e). La lista es orientativa y puede omitir calles. Los 13 CP con tramos sin ubicar llevan la marca «Datos parciales». Para confirmar un domicilio usá el buscador de CPA del Correo.

Solo se muestran referencias para filas guardadas como Capital Federal, CABA o Ciudad (Autónoma) de Buenos Aires. Un CP nuevo sin referencia muestra «Sin datos para este CP». Las referencias no se guardan en Firestore ni se envían al cambiar el estado o consultar un producto.

## Cómo funciona

- Las consultas de pago al contado y de precio en `/productos` y en la ficha llevan a `/solicitar` con la referencia del producto. El cliente puede navegar, comparar y compartir fichas sin verificar un destino.
- La solicitud y los formularios rápidos de compra verifican el CP antes de pedir datos de contacto. Los accesos directos de compra por WhatsApp realizan la misma comprobación antes de abrir la conversación. Los contactos generales, la solicitud de incorporación de una localidad y Envíos Low Cost mantienen sus circuitos.
- El selector permite corregir el CP y reintentar una verificación. Si la localidad se pausa antes del envío final, el formulario vuelve a pedir destino conservando los datos y la referencia.
- Para «Pedir link por WhatsApp», el servidor comprueba que la publicación, el nombre, la cuota de Visa y el CFTEA sigan vigentes. Genera el mensaje de Getnet con los precios publicados y agrega la localidad y el CP. No se ofrecen planes de otros canales.
- La búsqueda en la API pública de zonas sólo devuelve nombres activos para el CP consultado. Al continuar, el servidor vuelve a leer el documento exacto. La solicitud verifica la zona dentro de la misma transacción que registra el pedido. Un reintento con el mismo identificador tampoco autoriza abrir WhatsApp si la zona se pausó.

## Datos y compatibilidad

| Dato | Tipo y uso |
| --- | --- |
| `zonas_entrega/{id}` | Nueva colección. Un documento por par. El ID combina el CP, un guion bajo y SHA-256 del nombre normalizado en minúsculas sin espacios. |
| `localidad` | Texto de hasta 150 caracteres en NFC. Conserva acentos y mayúsculas para mostrar. Recorta extremos y reduce espacios consecutivos. |
| `codigoPostal` | Texto de cuatro dígitos ASCII. Conserva los ceros a la izquierda. |
| `activa` | Booleano. El alta siempre guarda `false`. La acción de estado indica el valor final. |
| `solicitudes_cuenta` | Reutiliza `localidad` y `codigoPostal` como texto. Se exigen en las consultas públicas `consulta_v2`, `contacto_rapido` y en aperturas públicas con referencia de catálogo. Los datos de solicitudes anteriores se conservan sin migración. |

Los handlers administrativos de `/api/admin/zonas-entrega` usan la autenticación del panel con `verifyAdminAuth`. Las lecturas públicas pasan por `/api/public/zonas-entrega` sin caché. La colección se rige por las reglas predeterminadas de acceso administrativo. La consulta por CP usa un índice simple. No se modifican Firestore Rules, configuración de Firebase, motores financieros ni la cobertura de otros servicios. La carga inicial es manual.

## Prueba local

Usá una carpeta de trabajo sin credenciales productivas y el mismo entorno de demo en cada terminal.

```sh
export GCLOUD_PROJECT=demo-cuenta-hogar NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-cuenta-hogar
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export NEXT_PUBLIC_E2E_TEST_MODE=1 NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export NEXT_PUBLIC_ADMIN_EMAIL=admin-zonas@example.test
```

1. Si los emuladores no están iniciados, ejecutá `npx firebase emulators:start --only auth,firestore --project demo-cuenta-hogar`.
2. En otra terminal iniciá `npm run dev -- --hostname 127.0.0.1 --port 3000`.
3. Para una prueba automática usá `npx tsx scripts/testDeliveryZonesEmulator.ts` y luego `npx tsx scripts/testDeliveryZonesBrowser.ts`. Usan una identidad ficticia temporal que debe estar libre en Auth. La segunda suite requiere Chrome, verifica la interfaz móvil e intercepta los enlaces a WhatsApp. Si el catálogo está oculto, simula su visibilidad únicamente en esa pestaña de prueba.
4. Para probar manualmente creá la cuenta de prueba con el correo indicado en la interfaz del emulador de Auth. Entrá en `/login` y abrí `/admin/zonas-entrega`. Creá dos localidades ficticias con el mismo CP y activá una. Recargá y comprobá el estado.
5. Si el catálogo local está oculto, podés usar **Mostrar catálogo público** en `/admin/productos` del emulador. En `/productos` elegí una referencia de prueba y tocá «Consultar pago al contado», «Consultar precio» o «Pedir link por WhatsApp». Con una zona activa se selecciona automáticamente. Activá la segunda y volvé a ingresar el CP para elegir entre ambas. En otra pestaña pausá la elegida antes de continuar y comprobá que se bloquea. También podés probar el formulario sin referencia en `/solicitar`. Evitá enviar mensajes reales desde WhatsApp.
