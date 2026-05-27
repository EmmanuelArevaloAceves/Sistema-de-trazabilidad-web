# V426 — Administración limpia de permisos AY COMPRO

## Principio general

Los permisos se separaron por capas para evitar choques:

1. **Administración**
2. **Operación web**
3. **Operación móvil aislada**
4. **Dinero / estadísticas**
5. **Notificaciones**

El objetivo es que un usuario vea solo lo que necesita y que la gente del negocio no vea dinero si no tiene permiso para verlo.

---

## Capa 1 — Administración

### `users`
Permite administrar usuarios, permisos y correos.

### `developer`
Muestra herramientas de desarrollador. No da acceso operativo por sí solo.

---

## Capa 2 — Operación web

### `dashboard`
Permite ver el dashboard general del POS.

### `pos`
Permite operar POS web, levantar pedidos y cobrar.

### `orders`
Permite ver y mover pedidos.

### `products`
Permite crear y editar productos.

### `customers`
Permite ver y usar clientes.

### `drivers`
Permite ver y usar choferes.

### `billing`
Permite datos fiscales/RFC.

### `movements`
Permite ver movimientos operativos.

### `bordado`
Permite fábrica/bordado web y móvil completo relacionado con fábrica.

### `costura`
Permite la versión teléfono completa.

### `finanzas`
Permite el módulo Finanzas web completo: tarjetas, cuentas, gastos, pagos y simulación.

---

## Capa 3 — Permisos móviles aislados

Estos permisos son para empleados que solo deben operar una parte desde el teléfono.

### `pos_movil`
Entra directo a `phone-pos.html`.

### `fabrica_movil`
Entra directo a `phone-factory.html`.

### `galeria`
Entra directo a `phone-gallery.html`.

### `finanzas_movil`
Entra directo a `phone-finanzas.html?mode=finanzas_movil`.

Esta vista queda limpia: tarjetas, ingresos, egresos y detalles.

---

## Regla de navegación móvil

Si el usuario tiene **solo 1 permiso móvil**, no se muestra menú inferior.

Ejemplo:

```text
galeria
```

Resultado:

```text
Entra directo a Galería y no puede moverse a otras pantallas.
```

Si tiene **2 permisos móviles**, se muestran solo esos 2 abajo.

Ejemplo:

```text
pos_movil
galeria
```

Resultado:

```text
Abajo aparecen POS y Galería.
```

Si tiene **3 permisos móviles**, aparecen esos 3.

Si tiene **4 permisos móviles**, aparecen:

```text
POS
Fábrica
Galería
Finanzas
```

Si además tiene permisos web o acceso completo, vuelve al modo completo normal:

```text
Home
POS
Galería
Finanzas
```

---

## Capa 4 — Dinero y estadísticas

### `finance_statistics`
Permite ver dinero, ventas, deuda, cobrado, saldos y estadísticas monetarias.

Sin este permiso, cuando sea posible, los montos se ocultan o se muestra “oculto por permisos”.

### `finanzas`
También permite ver dinero porque el módulo Finanzas necesita montos.

### `finanzas_movil`
También permite ver dinero de Finanzas móvil porque su función es registrar ingresos/egresos.

---

## Capa 5 — Notificaciones

### `notifications_pos`
Recibe notificaciones de POS, Shopify, pedidos y cambios de estado de ventas.

### `notifications_factory`
Recibe notificaciones de fábrica, producción, merma, metas e inventario.

### `notifications_finance`
Recibe notificaciones financieras o con dinero.

Recomendación: solo dar `notifications_finance` a quien también pueda ver dinero.

---

## Prioridad de redirección después del login

1. Si tiene permisos móviles aislados y no tiene permisos extra:
   - entra directo al primer módulo móvil autorizado.
2. Si tiene acceso completo:
   - entra a `home.html`.
3. Si tiene `bordado` solo:
   - entra a fábrica móvil.
4. Si tiene `orders` solo:
   - entra a pedidos móvil.
5. Si tiene permisos operativos web:
   - entra a `home.html`.
6. Si tiene usuarios/correos:
   - entra a `home-sessions.html`.

---

## Archivos principales modificados

- `frontend/js/permission-rules.js`
- `frontend/js/auth-guard.js`
- `frontend/js/login.js`
- `frontend/js/home-permissions.js`
- `frontend/js/phone-common.js`
- `frontend/js/phone-dashboard.js`
- `frontend/js/phone-finanzas.js`
- `backend/src/services/userService.js`
- `backend/src/services/pwaNotificationService.js`
- `backend/src/routes/financeRoutes.js`

---

## Validación

Se ejecutó `node --check` en todos los archivos `.js` del proyecto.

Resultado:

```text
0 errores de sintaxis
```
