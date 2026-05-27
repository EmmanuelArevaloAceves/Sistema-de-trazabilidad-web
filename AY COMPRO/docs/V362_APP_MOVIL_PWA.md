# V362 - App móvil PWA Ay Compro

Esta versión agrega instalación móvil tipo PWA sin cambiar backend ni la estructura principal del proyecto.

## Archivos agregados

- `frontend/manifest.webmanifest`
- `frontend/service-worker.js`
- `frontend/js/pwa-register.js`
- íconos `frontend/assets/app-icon-*.png`
- `frontend/assets/favicon.png`

## Pantalla inicial de la app

La app abre en:

`/phone-dashboard.html?source=pwa`

## Android

1. Abrir el sistema en Chrome.
2. Entrar a la vista móvil o login.
3. Chrome mostrará el botón de instalar, o desde menú ⋮ elegir **Agregar a pantalla principal / Instalar app**.

## iPhone

1. Abrir el sistema en Safari.
2. Tocar compartir.
3. Elegir **Agregar a pantalla de inicio**.

## Siguiente fase APK

La PWA queda lista para envolverla con Capacitor y generar APK/AAB de Android.
