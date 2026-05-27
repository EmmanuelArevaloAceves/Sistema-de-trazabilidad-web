# V375 - Fix notificaciones fábrica

## Problema corregido
Al crear un pedido de fábrica, la notificación podía no llegar porque el sistema dependía del escaneo programado y además marcaba eventos como enviados aunque `sent=0`.

## Cambios
- Al crear un pedido de fábrica se intenta mandar la notificación inmediatamente.
- Si no hay dispositivos suscritos o VAPID no está listo, el evento ya no queda marcado falsamente como enviado.
- Se agregó endpoint de diagnóstico: `/api/pwa-notifications/diagnostics`.
- Se mantiene el scheduler para Shopify, POS, fábrica, cambios de estado e inventario bajo.

## Variables necesarias en Railway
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

## Cómo validar
1. Entra desde la PWA instalada.
2. Activa notificaciones.
3. Revisa diagnóstico en navegador ya logueado:
   `/api/pwa-notifications/diagnostics`
4. Debe salir:
   - `web_push_ready: true`
   - `subscriptions_active` mayor que 0
5. Crea un pedido de fábrica.
6. Debe llegar notificación con título `FÁBRICA · Pedido ...`.
