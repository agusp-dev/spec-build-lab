## Context

La web y la API comparten un módulo de validación. También hay clientes que llaman directamente a la API.

## Goals / Non-Goals

Aplicar la misma regla a todos los pedidos nuevos. La edición de pedidos y el control de stock quedan fuera del cambio.

## Decisions

- Validar el número entero y sus límites en el módulo compartido. La API verifica el dato antes de guardar, incluso para solicitudes que omiten el formulario.
- Convertir el texto del campo a número sólo en la web. La API rechaza cadenas para que un cliente detecte errores de tipo.
- Mostrar el error junto al campo y conservar la selección para que el usuario pueda corregir el pedido en el mismo formulario.

## Risks / Trade-offs

Los clientes que envían cantidades como texto recibirán 422. El responsable del producto debe comunicarles el formato antes de activar la regla.
