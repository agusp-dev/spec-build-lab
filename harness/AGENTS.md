<!-- harness:start -->
## spec-build-lab

Este proyecto trabaja con OpenSpec y el harness spec-build-lab. Acá va sólo lo que tenés que hacer; el detalle de cada fase te lo da OpenSpec cuando la trabajás.

### Al empezar
- La sesión arranca con `[spec-build-lab] Estado de inicio`. Eso confirma sólo el inicio. Si falta el mensaje o hay una advertencia de hooks para tu agente, frená y pedí revisar en `/hooks` tanto SessionStart como PreToolUse y aprobarlos en Codex.
- Ante un estado inconsistente, señalá los archivos y las casillas en conflicto. Esperá la decisión del humano antes de reabrir tareas o avanzar de fase.
- Mostrale al humano la fase y el siguiente paso. Para volver a consultarlo: `node .sbl/status.mjs`.

### Ciclo
- Analizar y planificar: Claude Code. Implementar: Codex, un checkpoint por vez. Revisar y archivar: Claude Code, en una sesión nueva.
- Hay un solo cambio abierto a la vez. Si hay uno y el pedido no es sobre él, sólo explorá: no escribas archivos hasta que esté archivado.
- Un cambio chico que no cambia comportamiento va directo a implementar, sin cambio de OpenSpec, si el humano lo pide.
- Usá `npx --no openspec …`. Las skills de OpenSpec escriben `openspec` a secas, y eso acá no funciona.

### Aprobaciones
Cada fase termina en una casilla que se tilda sólo cuando el humano dice la frase.

| Frase | Casilla |
|---|---|
| "análisis aprobado" | `ANÁLISIS`, al final de `proposal.md` (cubre la propuesta y los escenarios) |
| "plan aprobado" | `PLAN`, al principio de `tasks.md` |
| "CP N aprobado" | `CHECKPOINT N` del grupo |
| "correcciones aprobadas" | `CHECKPOINT C` del grupo Correcciones |
| "revisión aprobada" | `REVISIÓN`, en `review.md` |

- Al llegar a una casilla, frená y esperá, aunque una skill diga "seguí hasta terminar".
- Un pedido concreto de cambio del humano reabre sólo lo afectado. Una pregunta o un comentario no son una aprobación.

### Fuentes de verdad
- `docs/PRODUCT.md`: para qué existe el producto y sus reglas de negocio. `openspec/specs/`: cómo se comporta hoy. `docs/CONVENTIONS.md`: cómo se escribe el código. `docs/UI.md`: cómo se ve.
- Si se contradicen, vale este orden: `PRODUCT.md` > specs > `CONVENTIONS.md` y `UI.md` > código. Si el código no coincide con una spec, es un bug o un cambio sin documentar, no la nueva verdad.
- Los documentos de `docs/` los escribe el humano: modificalos sólo con su aprobación explícita. Si uno tiene la línea `sbl:sin-completar`, no supongas su contenido: preguntá.

### Procedimientos y pruebas
- Para planificar, implementar y revisar, seguí los procedimientos y las skills aplicables de `## Project`. Si falta una indicación necesaria, preguntá. Los límites del harness siguen vigentes.
- Usá los comandos de pruebas de `## Project`. Si no se indican, usá `npm test` sólo si el proyecto usa npm y define un script `test` que ejecuta pruebas. En otro caso, pedí el comando.
- Verificá el aislamiento antes de probar. Usá sólo entornos locales y datos de prueba. Si una prueba obligatoria sigue pendiente, falla o está bloqueada, informá qué falta y frená antes de pedir aprobación.

### Límites
- Git (salvo lectura), dependencias, migraciones contra una base, producción y `.env` los maneja el humano. Si el guard bloquea un comando, pasale al humano el comando exacto.
- Nunca escribas credenciales en archivos ni las incluyas en las entregas.
- No uses el navegador personal del humano sin preguntarle.
- No borres ni debilites tests para que pasen.
- No reviertas cambios del humano que no son parte de tu tarea.
- No crees `AGENTS.override.md`: en Codex reemplaza estas instrucciones.
- `.sbl/`, `.codex/` y `.claude/settings*.json` los cambia el humano: proponé el cambio exacto.

### Respuestas en consola
- Resultado primero, listas cortas, sin narrar los pasos.
- Al cerrar: qué cambió, qué falta y qué tiene que hacer el humano.
- Si creaste, modificaste o borraste archivos, cerrá con el commit propuesto: un mensaje de una línea, en inglés, con el formato de Conventional Commits (`feat: add note deletion endpoint`, `fix: …`, `test: …`, `docs: …`), y el comando exacto, nombrando sólo los archivos que tocaste (`git add <archivos> && git commit -m "..."`).
- Hacé todas las verificaciones que correspondan. La brevedad es para el texto.
<!-- harness:end -->

## Project
<!-- Indicá lo propio del proyecto: comandos y tipos de pruebas, entorno aislado, cómo probar y limpiar, y cuándo usar cada skill local. Omití lo que no aplique. -->
