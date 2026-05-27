# V377 - Push real en segundo plano

Esta versión separa claramente dos modos:

1. **Push real**: llega aunque la PWA esté cerrada.
2. **Modo local/polling**: solo avisa cuando la app está abierta.

Si antes solo notificaba con la app abierta, normalmente era porque Railway no tenía VAPID activo o el teléfono no quedó suscrito en `pwa_push_subscriptions`.

## Variables obligatorias en Railway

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

## Generar llaves VAPID

En local:

```bash
cd "AY COMPRO/backend"
npm install
npx web-push generate-vapid-keys
```

Sube la pública a `VAPID_PUBLIC_KEY` y la privada a `VAPID_PRIVATE_KEY`.

## Validar

Con sesión iniciada, abre:

```text
/api/pwa-notifications/diagnostics
```

Debe decir:

```json
"push_enabled_env": true,
"web_push_ready": true,
"subscriptions_active": 1
```

Después presiona **Activar notificaciones** desde el teléfono. Debe llegar una notificación de prueba push real.

## Endpoint de prueba

```text
POST /api/pwa-notifications/test
```

Si `sent` es mayor a 0, el push real ya sale desde Railway.
