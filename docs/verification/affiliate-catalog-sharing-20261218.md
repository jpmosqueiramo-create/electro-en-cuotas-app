# Catálogo compartible por vendedores afiliados — 2026-12-18

## Comportamiento

- El portal `/afiliado/catalogo` conserva autenticación, correo verificado y vendedor afiliado activo. Su lectura no depende de `homeVisible`.
- Solo consume la proyección pública de productos publicados; no consulta costos ni documentos privados de productos.
- Cada producto permite abrir su ficha para el cliente, copiar el enlace o preparar WhatsApp. No envía mensajes automáticamente.
- El cliente abre `/servicio-de-compra/{id}` sin iniciar sesión. Ocultar el listado público no despublica las fichas individuales. Despublicar el producto bloquea su ficha.
- Las cuotas usan el mismo contrato de oferta vigente que la ficha pública, conservando centavos. Ofertas vencidas y productos sin planes no muestran cuotas antiguas.
- Los enlaces son públicos y reenviables. No incluyen identidad del vendedor ni atribuyen una comisión; no se modifican reglas de comisiones.

## Verificaciones

- TypeScript: `npx tsc --noEmit --incremental false`.
- ESLint sobre los seis archivos TypeScript afectados.
- `scripts/testPublicCatalog.ts`: contrato público, validaciones y ausencia de campos internos.
- `scripts/testAffiliateCatalogVisibilityEmulator.ts` con modo de compatibilidad `preserve-published`: autenticación, aislamiento, listado oculto y conservación de configuración.
- `scripts/testAffiliateCatalogSharingEmulator.ts` con `AFFILIATE_SHARE_BROWSER=1`: solo vendedor activo verificado, rechazo de cliente/no autenticado/no verificado/deshabilitado, productos publicados, paridad con detalle, ofertas vencidas, copia y alternativa manual, enlace WhatsApp inspeccionado sin abrirlo, cliente anónimo, escritorio 1280 y móvil 390/320 sin desbordamiento.
- Firebase Auth/Firestore/Storage Emulator con `demo-cuenta-hogar`; usuarios y productos sintéticos. No escrituras productivas ni envíos de WhatsApp.
- Build normal de producción con configuración web pública y acceso de red bloqueado; sin credenciales administrativas.

No se modifican reglas de Firestore, motores comerciales, pagos, menú ni configuración productiva. La publicación requiere autorización del SHA exacto.
