# V364 - Fix bucle login PWA

Corrección enfocada al flujo de inicio de sesión en modo PWA móvil.

## Problema
En modo app instalada, el login podía entrar en bucle:

`index.html -> phone-dashboard.html -> index.html`

Esto pasaba porque `pwa-register.js` redirigía cualquier pantalla de login hacia `phone-dashboard.html`, incluso cuando todavía no existía token de sesión.

## Cambios
- `frontend/js/pwa-register.js`
  - Ya no redirige `index.html` a `phone-dashboard.html` si no hay sesión activa.
  - Solo redirige al dashboard móvil si existe `AY_AUTH_TOKEN`.
  - `reset-password.html` queda fuera de redirecciones automáticas.

- `frontend/js/login.js`
  - Si el usuario inicia sesión desde PWA o desde teléfono, redirige a `phone-dashboard.html?source=pwa` en vez de abrir `home.html`.

- `frontend/service-worker.js`
  - Se subió versión de cache a `aycompro-mobile-v364-login-fix`.
  - Login y recuperación de contraseña no usan fallback/cache de navegación.

- `frontend/manifest.webmanifest`
  - Se actualizó `v=364` para forzar refresco de instalación/cache.

## Después de subir
En Android, si ya estaba instalada la app y sigue cargando raro:
1. Mantén presionado el ícono de la app.
2. Información de la app.
3. Almacenamiento.
4. Borrar datos/cache.
5. Abre de nuevo o reinstala desde Chrome.

