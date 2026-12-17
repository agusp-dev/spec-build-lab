## Purpose

Evitar que lleguen a preparación pedidos con cantidades que el equipo no puede despachar y permitir que el usuario las corrija antes de enviar.

## ADDED Requirements

### Requirement: Cantidad al crear pedidos

La API SHALL aceptar únicamente valores numéricos enteros entre 1 y 99 inclusive para el campo obligatorio `quantity`.

#### Scenario: Aceptar ambos límites

- **GIVEN** el producto A está disponible y el resto del pedido es válido
- **WHEN** se envía un pedido con `quantity: 1` y otro con `quantity: 99` a `POST /orders`
- **THEN** cada solicitud devuelve 201 y guarda un pedido con la cantidad enviada

#### Scenario: Rechazar una cantidad inválida

- **GIVEN** un pedido válido salvo por la cantidad
- **WHEN** se llama a `POST /orders` sin `quantity` o con `0`, `100`, `1.5` o la cadena `"2"`
- **THEN** cada solicitud devuelve 422 con el código `INVALID_QUANTITY` y no guarda ningún pedido

### Requirement: Corrección en el formulario

El formulario SHALL impedir el envío de cantidades inválidas y conservar el producto elegido durante la corrección.

#### Scenario: Corregir sin volver a elegir el producto

- **GIVEN** el producto A está seleccionado
- **WHEN** se intenta guardar con cantidad 0
- **THEN** se muestra "Ingresá un entero de 1 a 99" junto al campo y no se envía el pedido
- **WHEN** se reemplaza el 0 por 2 y se vuelve a guardar
- **THEN** se envía un único pedido del producto A con `quantity: 2`
