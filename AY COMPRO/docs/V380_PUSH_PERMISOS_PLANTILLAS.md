# V380 - Push con permisos y plantillas mejoradas

Cambios principales:

- Los cambios de estado ahora dicen: `Pedido # del cliente Nombre está ahora en estado Estado`.
- Los cambios de estado usan una imagen SVG renderizada con el color del estado, en lugar de usar la foto del primer producto.
- Los pedidos nuevos de fábrica dicen: `Fábrica pedidos` y abajo `El pedido ... de ... fue creado listo para trabajar!`.
- Los pedidos nuevos de fábrica usan la foto del primer apartado si existe.
- Se agregó notificación de meta semanal alcanzada de fábrica.
- Se agregó notificación roja de merma existente cuando se registra MERMA en un pedido de fábrica.
- Se agregó resumen nocturno financiero: vendido hoy y vendido por semana.
- Se agregaron permisos separados:
  - `notifications_pos`
  - `notifications_factory`
  - `notifications_finance`

Reglas de privacidad:

- Las notificaciones de dinero solo se mandan a usuarios con `notifications_finance` o `finance_statistics`.
- Las notificaciones de fábrica solo se mandan a usuarios con `notifications_factory`, `bordado` o `costura`.
- Las notificaciones POS solo se mandan a usuarios con `notifications_pos`, `pos`, `orders` o `dashboard`.

Variables opcionales:

```env
PWA_FINANCE_NIGHT_HOUR=21
```

La meta semanal de fábrica ahora se guarda también en backend en `app_meta.factory_weekly_goal`.
