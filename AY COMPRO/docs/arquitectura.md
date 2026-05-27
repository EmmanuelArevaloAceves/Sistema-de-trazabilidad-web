# Arquitectura propuesta

## Stack
- Frontend: HTML, CSS, JavaScript puro
- Backend: Node.js + Express
- Base de datos: MySQL
- Archivos: uploads locales
- QR: generado por backend con librería `qrcode`

## Módulos incluidos
- Catálogos
- Productos y variaciones
- POS / pedidos
- Acciones masivas
- Lector SKU/QR
- Gestión de estados de pedido

## Reglas implementadas
- SKU: iniciales del nombre + color + tag talla + talla
- QR: SKU + cantidad
- Pedidos PENDIENTE descuentan stock
- DEVUELTO y CANCELADO regresan stock
- EN_CAMINO exige comprobante
- Clave maestra permite forzar pedido sin bloquear por stock insuficiente

## Alcance real de esta entrega
Esta entrega es una base funcional y expandible, no un ERP terminado al 100%.
Quedó preparada para que después se separen microservicios reales por dominio:
- inventory-service
- order-service
- catalog-service
- integrations-service

En esta versión corre como backend modular único para que la puedas probar localmente más rápido.