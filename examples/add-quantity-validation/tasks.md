- [x] PLAN — aprobado por el humano

Base: 7db42ac89f4ff1a64df4cf0fed3370ea0bf591dd

## 1. API de pedidos (prueba humana: no)

- [x] 1.1 Validar la cantidad con el módulo compartido antes de guardar.
- [x] 1.2 Probar ambos límites y verificar que cada rechazo devuelve 422 sin guardar pedidos.
- [x] CHECKPOINT 1 — aprobado por el humano

## 2. Formulario de pedidos (prueba humana: sí)

- [x] 2.1 Mostrar el error junto al campo y permitir corregirlo sin perder la selección.
- [x] 2.2 Probar que pasar de 0 a 2 genera un único envío del producto elegido.
- [x] CHECKPOINT 2 — aprobado por el humano

Prueba local completada con el producto A. El pedido se envió una sola vez al corregir la cantidad.
