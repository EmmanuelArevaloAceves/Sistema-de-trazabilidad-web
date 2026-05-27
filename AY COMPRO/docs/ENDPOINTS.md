# Mapa de endpoints

Base local por defecto: `http://localhost:3000`. Todas las rutas bajo `/api` usan token, excepto `/api/auth/*` y `/api/health`.

## authRoutes.js

- `POST /api/auth/login`

- `POST /api/auth/request-reset`

- `POST /api/auth/reset-password`

- `POST /api/auth/validate`



## catalogRoutes.js

- `GET /api/catalogs`

- `POST /api/catalogs`

- `DELETE /api/catalogs/:id`

- `PATCH /api/catalogs/:id`

- `GET /api/catalogs/category-sizes`

- `POST /api/catalogs/category-sizes`

- `DELETE /api/catalogs/category-sizes/:id`



## dashboardRoutes.js

- `GET /api/dashboard/analytics`



## factoryRoutes.js

- `POST /api/factory/caps`

- `PUT /api/factory/caps/:id`

- `GET /api/factory/catalogs`

- `POST /api/factory/colors`

- `PUT /api/factory/colors/:id`

- `GET /api/factory/dashboard`

- `GET /api/factory/design-info`

- `POST /api/factory/evas`

- `PUT /api/factory/evas/:id`

- `GET /api/factory/inventory`

- `POST /api/factory/inventory/move`

- `GET /api/factory/inventory/processes`

- `POST /api/factory/inventory/processes/save`

- `GET /api/factory/metrics/advanced`

- `GET /api/factory/orders`

- `POST /api/factory/orders`

- `PATCH /api/factory/orders/:id`

- `POST /api/factory/orders/:id/finish`

- `POST /api/factory/orders/:id/reenviar`

- `POST /api/factory/orders/:id/reopen`

- `POST /api/factory/orders/:id/resend`

- `GET /api/factory/orders/lists`

- `POST /api/factory/pos-scan-trigger`

- `POST /api/factory/production/move`

- `GET /api/factory/products/search`

- `GET /api/factory/search`

- `POST /api/factory/seed-demo`

- `POST /api/factory/threads`



## movementRoutes.js

- `GET /api/movements`



## orderRoutes.js

- `GET /api/orders`

- `POST /api/orders`

- `PATCH /api/orders/:id/status`

- `POST /api/orders/scan-sku`



## productRoutes.js

- `GET /api/products`

- `POST /api/products`

- `GET /api/products/:id`

- `PATCH /api/products/:id`

- `POST /api/products/:id/images`

- `DELETE /api/products/:id/images/:imageId`

- `POST /api/products/:id/variations`

- `PATCH /api/products/:id/variations/:variationId`

- `POST /api/products/bulk-clear-stock`

- `POST /api/products/bulk-images`

- `POST /api/products/bulk-price`

- `POST /api/products/bulk-stock`

- `POST /api/products/import-excel`

- `GET /api/products/search/all`

- `GET /api/products/summary`



## shopifyRoutes.js

- `POST /api/shopify/orders/import-preview`

- `GET /api/shopify/runs`

- `GET /api/shopify/schedules`

- `POST /api/shopify/schedules`

- `POST /api/shopify/sync/run-now`



## systemRoutes.js

- `GET /api/health`

- `POST /api/verify-master-key`



## userRoutes.js

- `GET /api/users`

- `POST /api/users`

- `PATCH /api/users/:id`

- `POST /api/users/:id/email`

- `POST /api/users/:id/permissions`

- `PUT /api/users/:id/permissions`


