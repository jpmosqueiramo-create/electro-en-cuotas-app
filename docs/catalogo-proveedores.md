# Proveedores del catálogo

La colección privada `catalogSuppliers` contiene una ficha por nombre comercial. El ID es el SHA-256 del nombre en NFC, sin espacios externos, con espacios internos simplificados y en minúsculas. Los campos son `name`, `address` y `taxId` (strings, CUIT de once dígitos) y `revision` (entero para controlar actualizaciones concurrentes). El nombre queda fijo al crear la ficha.

Catálogo conserva el campo histórico `productos.proveedor`. Cargar una ficha con el mismo nombre vincula las referencias existentes y las cargas masivas sin migrar documentos. Contrato y pagaré consulta el nombre del proveedor de la opción aceptada. El CUIT aplicado al contrato se conserva en su propio borrador. La dirección de la ficha corresponde al proveedor.

El directorio se consulta y edita desde la API de administración. Las fichas y sus direcciones no se agregan a la proyección pública del catálogo.
