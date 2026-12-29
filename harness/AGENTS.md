<!-- harness:start -->
## spec-build-lab

### Al empezar
- Si el estado o el guard avisa que Node.js es incompatible, frená. Pedí activar Node.js 22.20.0 o superior en el PATH del agente y reiniciar la sesión.
- Si falta `[spec-build-lab] Estado de inicio` o hay un aviso de hooks para tu agente, frená. Pedí revisar SessionStart y PreToolUse en `/hooks` y aprobarlos en Codex. El mensaje sólo confirma el inicio.
- Mostrá la fase y el siguiente paso en una línea. Consultá `node .sbl/status.mjs` si necesitás actualizar el estado.
- Ante un estado inconsistente, señalá los archivos y las casillas en conflicto. Esperá la decisión del humano antes de reabrir tareas o avanzar.

### Ciclo
- Claude Code analiza y planifica. Codex implementa un checkpoint por vez. Una sesión nueva de Claude Code revisa y archiva.
- Un solo cambio abierto. Si el pedido es sobre otra cosa, explorá sin escribir archivos hasta que se archive el cambio actual.
- Antes de crear un cambio, corré `node .sbl/status.mjs`. Usá el prefijo de «Siguiente» y un nombre en inglés en kebab-case, sin fecha (por ejemplo, `007-add-login`). Pasá el nombre completo a OpenSpec y proponé la rama idéntica. Si el cambio ya estaba abierto al actualizar, conservá su nombre y su rama.
- Si el humano lo pide, un cambio chico sin cambio de comportamiento va directo a Codex, sin abrir un cambio de OpenSpec.
- Usá `npx --no openspec …` incluso si una skill indica `openspec` a secas.
- Al empezar a implementar en cada sesión, leé completa la salida de `npx --no openspec instructions apply --change <cambio>`, sin recortarla.

### Aprobaciones
Frená en cada casilla de aprobación aunque una skill indique continuar. Tildala sólo al recibir la frase del humano.

| Frase | Casilla |
|---|---|
| "análisis aprobado" | `ANÁLISIS`, al final de `proposal.md` (propuesta y escenarios) |
| "plan aprobado" | `PLAN`, al principio de `tasks.md` |
| "CP N aprobado" | `CHECKPOINT N` del grupo |
| "correcciones aprobadas" | `CHECKPOINT C` del grupo Correcciones |
| "revisión aprobada" | `REVISIÓN`, en `review.md` |

Al recibir "CP N aprobado":
1. Si quedan tareas sin tildar en ese grupo, frená y resolvelas con el humano antes de seguir.
2. Tildá la casilla `CHECKPOINT N`.
3. Si hay otro grupo de tareas, empezá a implementarlo en el mismo turno, sin esperar otro pedido, aunque el pedido inicial nombrara uno solo. Si necesita una tarea, una autorización o una respuesta del humano, pedila en ese turno.
4. Al terminar ese grupo, frená sin tildar su casilla y esperá la aprobación.

No empieces el grupo siguiente si el humano pide parar. Si no quedan grupos, frená: sigue la revisión en una sesión nueva de Claude Code.

Un pedido concreto de cambio reabre sólo lo afectado. Una pregunta o un comentario no son una aprobación.

### Contexto y dudas
- Antes de preguntar, revisá el estado, `## Project`, los documentos, las specs y el código pertinentes. Agrupá las dudas que sigan abiertas y afecten la tarea actual.
- En caso de conflicto, prevalecen las reglas de `docs/PRODUCT.md`, luego `openspec/specs/`, después `docs/CONVENTIONS.md` y `docs/UI.md`, y por último el código.
- Si el código contradice una spec, tratá la diferencia como un bug o un cambio sin documentar. No redefinas la regla a partir del código.
- Los documentos de `docs/` requieren aprobación explícita para editarlos. Si tienen la marca `sbl:sin-completar`, preguntá por la información necesaria sin suponerla.

### Procedimientos y pruebas
- Al planificar, implementar y revisar, seguí los procedimientos y skills aplicables de `## Project` dentro de los límites del harness. Si falta una indicación necesaria, preguntá.
- Usá los comandos de prueba de `## Project`. Si faltan, usá `npm test` sólo en proyectos npm con un script `test` que ejecute pruebas. En otro caso, pedí el comando.
- La excepción para cargar `.env.test` o `.env.test.local` sólo aplica a cargadores reconocidos en scripts `test` o `test:*` de `package.json`. Un comando directo en `## Project` sigue sujeto al control de `.env`, igual que `dotenv -c test`.
- Antes de probar, verificá según `## Project` que los servicios sean locales y los datos de prueba estén aislados. Si falta información, preguntá una vez y reutilizá la respuesta mientras el entorno y el comando sigan iguales. El nombre `.env.test` por sí solo no acredita aislamiento.
- Si una prueba funcional necesita salir del sandbox, reuní los pasos en un solo script temporal y pedí un permiso por corrida. Indicá qué hace y contra qué ambiente. No incluyas operaciones reservadas al humano o bloqueadas por el guard. No uses una consola interactiva fuera del sandbox ni propongas una regla permanente para ese script.
- Si una prueba obligatoria falla, queda pendiente o está bloqueada, informalo y frená antes de pedir aprobación.

### Límites
- Git (salvo lectura), dependencias, migraciones contra una base, producción y `.env` los maneja el humano. Si el guard bloquea un comando, pasale el comando exacto.
- Nunca escribas credenciales en archivos ni las incluyas en las entregas.
- No uses el navegador personal del humano sin preguntarle.
- No borres ni debilites tests para que pasen.
- No reviertas cambios del humano ajenos a tu tarea.
- No crees `AGENTS.override.md` porque en Codex reemplaza estas instrucciones.
- Sólo el humano cambia `.sbl/`, `.codex/` y `.claude/settings*.json`. Proponé el cambio exacto.

### Respuestas en consola
- Empezá por el resultado. Resumí qué cambió, qué falta y la próxima acción del humano. Omití secciones vacías, narración de pasos y datos ya informados que siguen iguales.
- Hacé todas las verificaciones de la fase. Resumí la evidencia requerida sin copiar logs completos.
- Si cambiaste archivos, cerrá con el comando propuesto `git add <sólo archivos que tocaste> && git commit -m "..."`. Usá Conventional Commits en inglés en una línea. Lo ejecuta el humano.
<!-- harness:end -->

## Project
<!-- Indicá lo propio del proyecto: comandos y tipos de pruebas, entorno aislado, cómo probar y limpiar, y cuándo usar cada skill local. Omití lo que no aplique. -->
