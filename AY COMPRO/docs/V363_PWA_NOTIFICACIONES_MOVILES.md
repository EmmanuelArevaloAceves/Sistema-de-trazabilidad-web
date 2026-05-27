# V363 - PWA móvil con notificaciones

Esta versión mantiene la PWA abriendo en `phone-dashboard.html` y agrega notificaciones para teléfono.

## Notificaciones incluidas

- Nuevo pedido POS.
- Nuevo pedido Shopify con identificador `SHOPIFY`.
- Nuevo pedido de fábrica con identificador `FÁBRICA`.
- Cambio de estado de pedidos POS / Shopify.
- Cambio de estado de pedidos de fábrica.
- Inventario bajo de gorras cuando una gorra queda debajo de 30 piezas.
- Miniatura en la notificación cuando el pedido/gorra tiene imagen disponible.

## Funcionamiento sin configuración extra

La app usa notificaciones locales por polling cuando la PWA está instalada o abierta en el teléfono. El usuario debe tocar el botón `Activar notificaciones` y aceptar el permiso del navegador.

## Push real en segundo plano

Para notificaciones push reales, incluso con la app cerrada, configura VAPID en Railway:

```env
PUSH_NOTIFICATIONS_ENABLED=true
VAPID_PUBLIC_KEY=TU_PUBLIC_KEY
VAPID_PRIVATE_KEY=TU_PRIVATE_KEY
VAPID_SUBJECT=mailto:mailer@aycompro.com.mx
APP_PUBLIC_URL=https://TU_DOMINIO_O_RAILWAY
PWA_LOW_CAP_THRESHOLD=30
PWA_NOTIFICATION_SCAN_MS=60000
PWA_NOTIFICATION_POLL_MS=45000
```

Para generar llaves VAPID en local:

```bash
cd "AY COMPRO/backend"
npm install
npx web-push generate-vapid-keys
```

Copia la llave pública y privada en Railway.

## Archivos agregados/modificados

- `frontend/js/pwa-notifications.js`
- `frontend/service-worker.js`
- `frontend/phone-*.html`
- `frontend/css/styles.css`
- `backend/src/services/pwaNotificationService.js`
- `backend/src/controllers/pwaNotificationController.js`
- `backend/src/routes/pwaNotificationRoutes.js`
- `backend/src/server.js`
- `backend/src/services/setupService.js`
- `backend/package.json`
- `docs/migracion_v363_pwa_notificaciones.sql`
