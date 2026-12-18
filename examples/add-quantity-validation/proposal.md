## Why

Hoy se pueden guardar pedidos de cero unidades. El equipo de preparación tiene que consultar al cliente antes de despacharlos.

## What Changes

- Aceptar únicamente cantidades enteras entre 1 y 99, inclusive.
- Rechazar pedidos inválidos en la API y permitir corregir la cantidad en el formulario sin perder el producto elegido.

## Capabilities

### New Capabilities

- `quantity-validation` valida las unidades al crear un pedido.

## Impact

Afecta a `POST /orders` y al formulario de alta. Los pedidos existentes conservan sus cantidades.

- [x] ANÁLISIS — aprobado por el humano
