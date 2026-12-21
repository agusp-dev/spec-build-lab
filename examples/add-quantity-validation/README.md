# Validar la cantidad de un pedido

> «Hoy se pueden guardar pedidos con cero unidades. Quiero aceptar sólo cantidades enteras de 1 a 99 y que el usuario pueda corregirlas sin volver a elegir el producto».

Este ejemplo ficticio muestra los archivos de un cambio justo antes de archivarlo. El hash, las aprobaciones y las pruebas de la aplicación son ilustrativos. Podés recorrerlo sin instalar nada.

Es el primer cambio del proyecto. Con el prefijo `001-` que sugiere `node .sbl/status.mjs`, el cambio y su rama se llaman `001-add-quantity-validation`.

1. **Análisis.** Claude Code escribe la [propuesta](proposal.md) y los [escenarios](specs/quantity-validation/spec.md). El desarrollador revisa los límites y dice «análisis aprobado».
2. **Plan.** El [diseño](design.md) explica por qué la API también valida la cantidad. Con «plan aprobado» se registra la base en [tasks.md](tasks.md).
3. **Implementación.** Codex completa la API y sus pruebas. Tras «CP 1 aprobado», implementa el formulario y se detiene para la prueba funcional.
4. **Revisión.** Tras «CP 2 aprobado», una sesión nueva de Claude Code contrasta el cambio con los escenarios. El desarrollador lee la [revisión](review.md) y dice «revisión aprobada». Ya se puede archivar.

## Qué pasa si cerrás la sesión antes de aprobar el formulario

En ese momento las tareas del segundo grupo están completas, su casilla de aprobación sigue vacía y todavía no existe `review.md`. Al retomar, `node .sbl/status.mjs` muestra este fragmento.

```text
Fase: Esperando tu aprobación del CP 2 de 2 — Formulario de pedidos. Todas las tareas tildadas (prueba humana: sí).
Checkpoints aprobados: 1 de 2.
Siguiente: Probalo vos (o pedile al agente la prueba funcional). Si está bien, decile "CP 2 aprobado".
```

Para probarlo en el entorno local del ejemplo, el desarrollador sigue estos pasos.

1. Elegí el producto A e intentá guardar con cantidad 0.
2. Comprobá que aparece «Ingresá un entero de 1 a 99» y que no se envía el pedido.
3. Cambiá la cantidad a 2 y guardá. Verificá que se creó un solo pedido del producto A por dos unidades.
