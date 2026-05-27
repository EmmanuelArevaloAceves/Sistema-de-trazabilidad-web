# V429 — Ajustes de corte Finanzas

## Para qué sirve

Sirve para cuadrar campos como:

- Saldo a pagar
- Pago para no generar intereses
- Saldo al corte

sin alterar el saldo actual/deuda total de la tarjeta.

Esto es especialmente útil en AMEX, porque puede separar:

- saldo a la fecha
- saldo a pagar
- pago inicial para diferir
- cargos diferibles

## Regla recomendada para AMEX

Si el saldo actual ya cuadra con el banco, pero el saldo a pagar no:

- Crear ajuste de corte
- Fecha de corte: fecha real del corte que quieres cuadrar
- Afecta saldo al corte: Sí
- Afecta saldo actual: No

Ejemplo:

- Corte: 10 de mayo de 2026
- Diferencia saldo a pagar: 4509.92

Ajuste:
- payment_account_id: 14
- cycle_cutoff_date: 2026-05-10
- amount: 4509.92
- affects_statement_balance: 1
- affects_current_balance: 0

## Tabla nueva

payment_account_cycle_adjustments

Campos principales:
- payment_account_id
- cycle_cutoff_date
- adjustment_date
- name
- description
- amount
- affects_statement_balance
- affects_current_balance
- adjustment_type

## Endpoints

POST /api/finance/cycle-adjustments
PATCH /api/finance/cycle-adjustments/:id
DELETE /api/finance/cycle-adjustments/:id

## Web

En Finanzas web se agregó:
- Tab Ajustes de corte
- Botón + Ajuste corte dentro de cada tarjeta
- Modal para crear/editar ajuste

## Móvil

En Finanzas móvil se agregó:
- Botón ⚖️ Ajuste en tarjetas de crédito
- Modal para crear ajuste
- Panel de ajustes en detalles
