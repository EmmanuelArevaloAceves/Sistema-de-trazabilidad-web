# AY COMPRO — Sistema POS, fábrica y móvil

Versión preparada para primera prueba web.

## Objetivo

Centralizar la operación de Ay Compro en una sola plataforma: ventas, pedidos, inventario, fábrica, usuarios, permisos, scanner, galería y preparación para Shopify.

## Módulos principales

- **Login**: acceso con usuario/correo, contraseña, token de sesión, recuperar contraseña y validación por página.
- **Home**: acceso principal a POS, fábrica, teléfono y administrador de usuarios.
- **POS**: punto de venta, pedidos, clientes, choferes, cuentas, facturación, movimientos, productos, QR, importación y acciones masivas.
- **Productos**: catálogo, variaciones, stock, precio, galería, imágenes masivas y edición por producto.
- **Fábrica**: pedidos de producción, procesos, terminados, inventario, colores, hilos, EVA y gorras.
- **Teléfono**: dashboard móvil, POS móvil, fábrica móvil, scanner y galería.
- **Usuarios**: alta, edición, permisos, sesión activa y correos internos.
- **Shopify preparado**: programación de sincronización e importación futura de pedidos.

## Flujo de acceso

1. Abrir `frontend/index.html`.
2. Iniciar sesión.
3. El sistema valida token en cada página protegida.
4. Si el usuario solo tiene permiso **Bordado**, entra directo a `phone-factory.html` con vista limitada.

## Instalación local

```bash
cd backend
npm install
npm run dev
```

Después abre el frontend con Live Server o un servidor estático.

## Variables de entorno

Copia `backend/.env.example` a `backend/.env` y ajusta:

```env
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=control_gorras
MASTER_KEY=...
```

## Base de datos

El backend crea o ajusta varias tablas al iniciar. También se incluyen migraciones manuales en `docs/`.

Archivos relevantes:

- `factory_pos.sql`
- `docs/migracion_v129_login_auth.sql`
- `docs/migracion_v133_shopify_images.sql`
- `docs/ENDPOINTS.md`
- `docs/FUNCIONES.md`

## Endpoints

Consulta el mapa completo en `docs/ENDPOINTS.md`.

Áreas principales:

- `/api/auth`
- `/api/products`
- `/api/orders`
- `/api/factory`
- `/api/users`
- `/api/catalogs`
- `/api/dashboard`
- `/api/shopify`

## Preparación para producción

Antes de subir a producción:

- Configurar `.env` real.
- Usar HTTPS.
- Cambiar `MASTER_KEY`.
- Configurar SMTP real para recuperación de contraseña.
- Conectar credenciales Shopify cuando se active la integración final.
- Servir frontend desde dominio propio.
- Probar login, permisos, scanner, pedidos, imágenes y sincronización programada.

## Notas de seguridad

- `index.html` es login.
- `home.html` es el Home protegido.
- Las páginas protegidas cargan `auth-guard.js`.
- El token se guarda del lado del navegador y se valida contra `/api/auth/validate`.
- La recuperación de contraseña usa token temporal de máximo 1 hora.

## Prueba rápida

1. Iniciar backend.
2. Abrir login.
3. Entrar con usuario activo.
4. Revisar Home.
5. Crear o editar producto.
6. Agregar pedido POS.
7. Cambiar estado de pedido.
8. Crear pedido de fábrica.
9. Terminar pedido de fábrica.
10. Revisar móvil y permisos de Bordado.

## Última revisión

- Sintaxis JS backend validada con `node --check`.
- Sintaxis JS frontend validada con `node --check`.
- Endpoints documentados desde archivos de rutas.
- Textos largos visibles reducidos para una interfaz más limpia.
