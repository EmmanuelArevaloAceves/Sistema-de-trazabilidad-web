# V376 - Fix notificaciones POS y cambios de estado

Cambios principales:

- Notificación inmediata al crear pedido POS.
- Notificación inmediata al crear pedido Shopify local/importado cuando entra como pedido POS con status SHOPIFY.
- Notificación inmediata al cambiar estado de un pedido POS.
- El cambio masivo de estados usa el mismo flujo y también notifica.
- Se evita marcar eventos como enviados cuando no se entregaron a ningún dispositivo.
- Se actualiza el estado espejo para evitar duplicados entre notificación inmediata y escaneo automático.

Variables necesarias en Railway:

```env
PUSH_NOTIFICATIONS_ENABLED=true
VAPID_PUBLIC_KEY=TU_PUBLIC_KEY
VAPID_PRIVATE_KEY=TU_PRIVATE_KEY
VAPID_SUBJECT=mailto:mailer@aycompro.com.mx
APP_PUBLIC_URL=https://sistema.aycompro.com.mx
PWA_LOW_CAP_THRESHOLD=30
PWA_NOTIFICATION_SCAN_MS=60000
PWA_NOTIFICATION_POLL_MS=45000
```

Diagnóstico:

```text
/api/pwa-notifications/diagnostics
```

Debe mostrar `web_push_ready: true` y `subscriptions_active` mayor a 0.
