# V378 - Push real forzado desde backend

Esta versión elimina la dependencia del polling del frontend para los eventos críticos.

## Qué cambia

- Cuando se crea un pedido POS, el backend dispara push real inmediatamente.
- Cuando cambia el estado de un pedido POS, el backend dispara push real inmediatamente.
- Cuando se crea un pedido de fábrica, el backend dispara push real inmediatamente.
- Cuando se termina un pedido de fábrica, el backend dispara push real de cambio de estado.
- Si el push no se entrega porque no hay VAPID, no hay suscripciones o el endpoint falló, el evento queda pendiente y Railway lo reintenta con el scanner programado.
- Se agrega tabla `pwa_notification_attempt_log` para ver intentos reales, errores y entregas.

## Importante

Una PWA no puede mantener un proceso permanente en segundo plano como una app nativa. El envío real debe salir desde Railway/backend usando Web Push.

## Diagnóstico

Abrir con sesión iniciada:

```
/api/pwa-notifications/diagnostics
```

Debe mostrar:

```json
{
  "push_enabled_env": true,
  "web_push_ready": true,
  "subscriptions_active": 1
}
```

Si `subscriptions_active` es 0, entra desde el teléfono y presiona **Activar notificaciones**.

Si `web_push_ready` es false, faltan variables VAPID en Railway o están mal cargadas.
