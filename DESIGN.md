# spec-build-lab — Design

> **En resumen:** spec-build-lab es un harness que se instala en cada proyecto. Hace que Claude Code y Codex trabajen con OpenSpec mediante un ciclo de cambios corto: explorar y planificar, implementar por checkpoints, revisar y archivar. El humano lee poco, pero lo importante: los escenarios, que se convierten en tests. Las reglas duras son pocas y las hace cumplir el código, no los prompts. Los agentes no escriben en git, no migran bases reales, no instalan dependencias y no tocan producción.

Este documento reemplaza a `HARNESS-BRIEF.md`. Cada pieza es una hipótesis: se revisa y se poda después de los primeros cambios reales.

## 1. Principios

1. **La ceremonia escala con el tamaño del cambio.** Un cambio chico sin cambio de comportamiento no pasa por todo el ciclo.
2. **El humano lee poco, pero lo que más impacta.** Los escenarios son los criterios de aceptación y cada uno termina en al menos un test.
3. **Explorar y escribir son pasos separados.** Lo garantiza el flujo, no una frase en un prompt.
4. **Quien implementa nunca se aprueba a sí mismo.** Revisa otra sesión con otro modelo, y los tests tienen que pasar.
5. **Pocas reglas duras, aplicadas por código** (hooks y guard), no por instrucciones.
6. **Cada pieza es una hipótesis.** Lo que no aporta, se saca.

## 2. Ciclo de un cambio

| Paso | Quién | Sesión | Resultado |
|---|---|---|---|
| Analizar | Claude Code | Misma sesión que el plan. Una nueva sólo si la exploración se hizo muy larga | Propuesta y escenarios. Termina con **"análisis aprobado"** |
| Planificar | Claude Code | La misma | `design.md` y `tasks.md` en grupos (checkpoints). Termina con **"plan aprobado"** |
| Implementar + testear | Codex | Nueva | Un grupo por vez. Codex frena al final de cada grupo y el humano dice **"CP N aprobado"**. Commitea cuando quiere |
| Revisar | Claude Code | Nueva | `review.md`. Termina con **"revisión aprobada"**, directo o después de las correcciones |
| Cerrar / archivar | Claude Code | La misma de la revisión | Specs actualizadas, change archivado y una propuesta de descripción del PR. El PR lo crea el humano |

- **Atajo:** si el cambio es chico y no cambia comportamiento, va directo a Codex. Se cierra con los tests en verde y el commit del humano.
- **Los checkpoints no son negociables.**
- **Un solo cambio abierto a la vez.** Mientras uno se implementa, se puede abrir otra sesión de Claude para explorar la próxima idea, sin escribir nada. La propuesta del cambio nuevo se escribe recién cuando el anterior está archivado. Si una sesión ve, al arrancar, que hay un cambio en curso que no es el suyo, sólo explora.

### Checkpoints

Cada grupo de `tasks.md` termina con una línea de checkpoint, que es la aprobación del humano. Al planificar, Claude indica en cada grupo si lleva prueba humana, y el humano lo confirma al aprobar el plan:

```markdown
## 2. Pantalla de turnos   (prueba humana: sí)
- [x] 2.1 ...
- [ ] CHECKPOINT 2 — aprobado por el humano
```

- **Prueba humana sí:** el grupo tiene UI o cambia un flujo que usa el humano. La prueba es obligatoria antes de aprobar.
- **Prueba humana no:** el grupo es interno y lo cubren los tests. La prueba es opcional.

Cada checkpoint tiene tres capas:

1. **Tests automatizados.** Siempre. El agente cubre los escenarios del grupo y ejecuta las pruebas del proyecto. Si alguna falla o no se pudo ejecutar, informa lo pendiente antes de continuar.
2. **Entrega.** Siempre. El agente frena y resume qué hizo, el resultado de los tests, qué escenarios cubren los tests y qué no, y, si corresponde, un "Cómo probarlo" de 3 a 5 pasos.
3. **Prueba funcional.** El humano prueba el flujo o le pide al agente que lo haga según `## Project`. El agente confirma el aislamiento y pide los permisos necesarios. Al terminar, incluso si falla la prueba, limpia los recursos temporales que creó y detiene sólo los procesos que inició. Informa el resultado y cualquier limpieza pendiente.

El humano tiene la última palabra. Cuando dice "CP N aprobado", el agente tilda el checkpoint, anota debajo lo necesario y sigue con el grupo siguiente. Que el agente tilde sólo con aprobación explícita es una regla de `AGENTS.md`, no un bloqueo por código: si lo hiciera sin aprobación, se ve en el diff.

### Aprobaciones del humano

Cada aprobación es una casilla en el archivo que se aprueba. El agente la tilda sólo cuando el humano dice la frase. Hasta entonces, la fase se itera todo lo que haga falta.

| Frase | Casilla | Habilita |
|---|---|---|
| "análisis aprobado" | `- [ ] ANÁLISIS — aprobado por el humano`, al final de `proposal.md` | Escribir el plan |
| "plan aprobado" | `- [ ] PLAN — aprobado por el humano`, al principio de `tasks.md` | Implementar el CP 1 |
| "CP N aprobado" | `- [ ] CHECKPOINT N — aprobado por el humano`, al final de cada grupo | El grupo siguiente; después del último, la revisión |
| "correcciones aprobadas" | `- [ ] CHECKPOINT C — aprobado por el humano`, al final del grupo Correcciones | La verificación de las correcciones |
| "revisión aprobada" | `- [ ] REVISIÓN — aprobada por el humano`, en `review.md` | Archivar y proponer la descripción del PR |

### Estado de un cambio

El estado se deduce de los archivos del cambio, no de un archivo de estado ni de los commits. El humano commitea cuando quiere y puede dejar notas o tildes sin commitear.

| En los archivos | Fase |
|---|---|
| Plan sin grupos, checkpoint inválido o aprobado con tareas pendientes, o revisión aprobada con trabajo pendiente | Estado inconsistente. Revisar las casillas con el humano antes de continuar |
| Faltan la propuesta o los escenarios | Analizando |
| `ANÁLISIS` sin tildar | Análisis para aprobar |
| Falta `tasks.md` | Planificando |
| `PLAN` sin tildar | Plan para aprobar |
| Grupo con tareas sin tildar | Implementando CP N |
| Grupo con todas las tareas tildadas y el checkpoint sin tildar | Esperando aprobación del CP N |
| Todos los checkpoints tildados y sin `review.md` | Listo para revisar |
| `review.md` sin grupo Correcciones en `tasks.md` | Revisado: esperando la decisión del humano |
| Grupo Correcciones con tareas o checkpoint pendientes | Corrigiendo / esperando aprobación de las correcciones |
| Correcciones aprobadas y `REVISIÓN` sin tildar | Correcciones aprobadas: falta verificarlas |
| `REVISIÓN` tildada | Revisión aprobada: archivar y proponer el PR |
| El cambio está en `openspec/changes/archive/` | Cerrado |

Un script del harness, `sbl-status`, lee eso y muestra la fase y el próximo paso. Un hook lo corre al iniciar cada sesión de Claude Code y de Codex. `git status` se muestra sólo como dato.

### Revisión

- Todo cambio con comportamiento se revisa. En cambios triviales el humano puede saltearla.
- `review.md` arranca con el veredicto. Después vienen los problemas numerados, cada uno con severidad, `archivo:línea`, por qué es un problema y cómo reproducirlo. Las severidades son:
  - **alta:** no se mergea.
  - **media:** se corrige en este cambio.
  - **baja:** opcional; va a `backlog.md`.
- Si no hay nada que corregir, el humano dice "revisión aprobada" y se cierra.
- Si hay problemas, el humano dice qué está bien y qué corregir. Lo elegido entra como grupo `## Correcciones` en `tasks.md`, con su `CHECKPOINT C` y su prueba humana. Es un checkpoint más: Codex corrige, corre los tests y frena, y el humano dice "correcciones aprobadas".
- Después, Claude verifica sólo las correcciones (no rehace la revisión) y lo anota al final de `review.md`. Si está bien, el humano dice "revisión aprobada".
- La revisión compara contra la **base**: el hash que el agente anota debajo de PLAN al aprobarse el plan (`git rev-parse HEAD`), más lo que no está commiteado. Así no depende de cuándo commitea el humano.
- Se reportan sólo problemas demostrables con `archivo:línea`. Estilo, arquitectura y mejoras opcionales quedan fuera. Los bajos que no se corrigen van a `backlog.md`, en la raíz del proyecto.
- Al revisor se le pide escepticismo. Se calibra después de los primeros cambios.

## 3. Tests

- Cada escenario tiene al menos un test automatizado, en la capa donde vive la regla.
- El proyecto define en `## Project` de `AGENTS.md` qué pruebas exige y cómo ejecutarlas. Si no especifica el comando, se usa `npm test` sólo en un proyecto npm cuyo script `test` ejecute pruebas. Si no hay un comando aplicable, se consulta al humano.
- Se sigue el mismo criterio para implementar, revisar y verificar correcciones. Las entregas identifican los escenarios cubiertos y cualquier verificación pendiente. Los agentes no borran ni debilitan tests.
- Las pruebas usan entornos locales aislados y datos de prueba. El agente confirma el aislamiento antes de ejecutar y pide aprobación si necesita salir del sandbox.
- El guard analiza los scripts de pruebas de `package.json`, incluidos sus pasos previos y posteriores. Declarar un comando en el proyecto no le concede permisos. El guard reconoce comandos conocidos, pero no analiza el código de todos los ejecutables ni certifica el entorno.

## 4. Bloqueos duros

Cuando un comando se bloquea, el agente le pasa al humano el comando exacto para que lo ejecute él.

| Qué | Regla |
|---|---|
| Git / GitHub | Sólo lectura (`status`, `diff`, `log`, `show`, `blame`, `merge-base`, `ls-remote`…). Nada de `add`, `commit`, `push`, `branch`, `stash`, `restore`, `fetch`, escrituras en `.git/` ni escrituras con `gh`. `npm version` sólo con `--no-git-tag-version`, porque si no commitea y crea el tag. Las ramas, los commits, los tags, los pushes y los PRs son del humano. |
| Bases de datos | El humano gestiona las bases reales. El guard bloquea comandos conocidos como `prisma migrate`, `prisma db`, `prisma studio` y clientes de PostgreSQL. |
| Producción | Se bloquean operaciones de Vercel y scripts de publicación, despliegue o acceso a bases de datos, entre ellos `prod:*`, `release` y `release:*`. |
| `.env*` | Lectura bloqueada. En Claude Code se pregunta, para que el humano pueda permitirla explícitamente; en Codex se bloquea, porque sus hooks no pueden preguntar (verificado). |
| Dependencias | Ningún `npm` / `pnpm` / `yarn install` / `add` / `remove`, ni descargas con `npx`. El agente propone la librería y el comando exacto, y el humano lo ejecuta. |
| `npx` | Sólo `npx --no …`, que nunca descarga. |
| Archivos de control | Los agentes no escriben en `.sbl/`, `.codex/` ni `.claude/settings*.json` (del proyecto o del usuario). Codex no pide reaprobar los hooks cuando cambia el script que llaman, así que si el agente pudiera editar el guard, podría debilitarlo sin aviso. Leerlos y ejecutar `node .sbl/status.mjs` está permitido. |
| Credenciales | Nunca se escriben en archivos. |
| Navegador personal | Ningún agente usa el navegador personal del humano (sus sesiones, cookies o perfil) sin preguntar. Claude Code pregunta cada vez (`ask` en las herramientas de Chrome). Codex CLI no tiene navegador (el integrado es sólo de la app de escritorio y usa un perfil aparte). Si se usa la app, el navegador personal queda apagado y el humano lo habilita para una sesión puntual. |

## 5. Instalación y actualización

- **Repo propio** con un `install.sh`. La primera vez instala; las siguientes actualizan sólo los archivos del harness.
- **OpenSpec va por proyecto**, como `devDependency` con versión exacta. No hay instalación global. `install.sh`:
  1. crea `package.json` si no existe;
  2. corre `npm install`;
  3. la primera vez o cuando faltan skills del perfil core, corre `openspec init --tools claude,codex --scope project` y verifica ambas integraciones;
  4. cuando cambia la versión, corre `openspec update`.
- **Telemetría de OpenSpec apagada.** `install.sh` corre `npx --no openspec config set telemetry.enabled false`, que la apaga para el usuario en esa PC (`~/.config/openspec/config.json`). Eso cubre al humano y a los dos agentes.
- **`CLAUDE.md` con una sola línea, `@AGENTS.md`.** Claude Code lee `AGENTS.md` sólo si no hay un `CLAUDE.md`, y `/init` crea uno. El import deja las dos cosas funcionando.
- **Dónde van las instrucciones.** `AGENTS.md` lleva sólo lo que vale en todas las fases (unas 40 líneas). El detalle de cada fase va en `openspec/config.yaml` (`rules` por artefacto y `operations.apply` / `archive`), que OpenSpec le pasa al agente sólo en esa fase. Si el YAML tiene un error, OpenSpec lo ignora entero con un aviso, así que `install.sh` lo valida.
- **Los agentes usan `npx --no openspec …`.** Las skills de OpenSpec llaman a `openspec` a secas, y eso no funciona en el sandbox de Codex. Una regla en `AGENTS.md` lo corrige y el guard bloquea `npx` sin `--no`.
- **El humano puede escribir `npx openspec`.** Si npm ofrece instalar algo, responde **n**: existe un paquete ajeno llamado `openspec`.

### Fuentes de verdad del proyecto

OpenSpec cubre cómo se comporta el sistema (`openspec/specs/`), pero no para qué existe ni cómo se escribe o se ve. Eso no se deduce del código, así que el harness define tres documentos con nombre fijo, que escribe el humano:

| Documento | Qué responde | Lo leen |
|---|---|---|
| `docs/PRODUCT.md` | Para qué existe el producto, usuarios, reglas de negocio y límites | Análisis y revisión |
| `docs/CONVENTIONS.md` | Stack y cómo se escribe el código | Diseño, implementación y revisión |
| `docs/UI.md` | Sistema visual; se borra si no hay interfaz | Análisis, implementación y revisión, cuando el cambio toca la interfaz |

- Prioridad ante una contradicción: `PRODUCT.md` > specs > `CONVENTIONS.md` y `UI.md` > código.
- El instalador los crea una sola vez, vacíos y con un comentario que explica qué va, y nunca más los toca. El manifest recuerda cuáles creó para no recrear uno borrado.
- Mientras tengan la línea `sbl:sin-completar`, `status.mjs` y el instalador lo avisan, y los agentes preguntan en lugar de suponer.
- Sin `PLATFORM.md` ni `DECISIONS.md`: las specs describen lo vigente y cada cambio archivado guarda su propuesta y su diseño.
- El stack va como sección de `CONVENTIONS.md`, no en un documento aparte: las versiones están en `package.json`, y para qué se usa cada pieza es parte de cómo se escribe el código.
- Las convenciones no describen funcionalidades: si una regla dice qué hace una funcionalidad, es una spec.

### Ediciones locales del harness

- El instalador no bloquea archivos: el humano puede editar cualquiera, también los de control (los agentes no, ver §4).
- `AGENTS.md` tiene un bloque del harness entre los marcadores `<!-- harness:start -->` y `<!-- harness:end -->`, que se reemplaza al actualizar, y una sección `## Project` que nunca se pisa.
- `install.sh` guarda hashes de los archivos del harness en `.sbl/manifest.json`. Si encuentra uno editado localmente (o un archivo propio que ya existía), no lo pisa en silencio: muestra la diferencia y pregunta. Si no se reemplaza, la versión del harness queda al lado como `<archivo>.sbl-new`.
- Se corre desde la raíz del repositorio del proyecto. Si cambia `.codex/hooks.json`, avisa que hay que volver a aprobar los hooks en Codex. También valida `openspec/config.yaml` con el mismo lector de YAML que usa OpenSpec y agrega `node_modules/` a `.gitignore` si falta.
- Las mejoras al harness se hacen en una sesión abierta en este repo. Desde la sesión de un proyecto, el guard no deja escribir en ningún `.sbl/`, `.codex/` ni `.claude/settings*.json`, tampoco en los de este repo: si no, un agente podría debilitar el guard fuente y el instalador lo copiaría a todos los proyectos.

### Versiones del harness

- La versión está en `package.json` y el instalador la anota en `.sbl/manifest.json` de cada proyecto.
- En 0.x, algo nuevo sube la versión menor y sólo correcciones suben el parche; una versión que obliga a hacer algo en los proyectos sube la menor y lleva **Al actualizar** en `CHANGELOG.md`. Desde 1.0.0, Semantic Versioning completo.
- Los cambios se acumulan en "Sin publicar". Al publicar: `npm version X.Y.Z --no-git-tag-version`, la sección `## X.Y.Z — AAAA-MM-DD`, y el humano commitea (`chore: release vX.Y.Z`) y crea el tag `vX.Y.Z`. Se trabaja en `main`, sin rama `develop` ni Action, mientras no haga falta.

## 6. Nombres

- Los nombres de archivos, carpetas, skills y marcadores van en inglés. El contenido va en español.
- En los artefactos de OpenSpec, los encabezados y palabras clave del formato (`## Why`, `## What Changes`, `### Requirement:`, `#### Scenario:`, SHALL/MUST, GIVEN/WHEN/THEN) quedan en inglés: OpenSpec los lee para validar y archivar. Para que no se rompan: la regla está en el `context` de `config.yaml`; el agente corre `openspec validate <cambio> --strict` antes de pedir el análisis y el plan, y antes de archivar; `/sbl-review` también lo corre; y `status.mjs` avisa si faltan `## Why` o `## What Changes`, porque `validate` no lo detecta (verificado en 2.1.1).
- La skill de revisión independiente se llama `sbl-review`. El instalador distribuye la misma fuente desde `skills/` a `.claude/skills/` y `.agents/skills/`.
- `harness/` contiene los archivos que se copian al proyecto con la misma estructura.

## 7. Procedimientos del proyecto

El harness define el ciclo de cambios, las aprobaciones, la cobertura de escenarios, la revisión independiente y los límites de los agentes. Cada producto decide cómo ejecutar sus pruebas, gestionar sus datos y publicar versiones. Así, cambiar de tecnología o de estrategia de publicación afecta sólo a ese producto.

En `## Project` se indican los comandos, los controles obligatorios y cuándo aplicar cada procedimiento o skill local. La sección queda fuera del bloque administrado. Si el proyecto ya documenta un procedimiento, basta con indicar su ubicación y cuándo leerlo. Para una herramienta de consola puede alcanzar con el comando de pruebas y una muestra de entrada.

Al actualizar desde 0.2.x, el instalador identifica las skills operativas administradas por el manifest anterior, comunica qué archivos se conservan y deja de gestionarlos. Cada copia conserva sus personalizaciones y su versión, incluidos los scripts auxiliares. El instalador no agrega disparadores en nombre del producto ni recrea archivos retirados. Ver la [guía de actualización](README.md#upgrading-from-02x).

## 8. Fuera del ciclo (más adelante)

- Calibrar al revisor.

## 9. Verificaciones (2026-11-28)

Probado con Codex CLI 0.169 y Claude Code 2.1.332 en una carpeta descartable, más la documentación oficial.

**Codex**
- **Proyecto confiable.** `.codex/hooks.json` y `.codex/config.toml` del proyecto se cargan sólo si el proyecto está marcado como confiable. Si no lo está, los hooks no corren y los comandos se ejecutan sin el guard, sin ningún aviso al modelo.
- **Revisión de hooks.** Aunque el proyecto sea confiable, cada hook tiene que aprobarse con `/hooks`. La aprobación queda atada a la definición del hook en `hooks.json` (el comando), no al contenido del script que llama: al actualizar `guard.mjs` o `status.mjs`, los hooks siguieron aprobados (verificado en la prueba en vivo). Un hook sin aprobar no corre y no avisa.
  - Por eso el guard no deja que los agentes escriban en los archivos de control (ver la tabla de reglas).
- **Salida de `SessionStart`.** Tiene que ser JSON válido (`hookSpecificOutput.additionalContext`). Con texto suelto que empieza con `[`, Codex muestra "hook returned invalid session start JSON output" y descarta el mensaje (verificado). Claude Code acepta el mismo formato.
  - El instalador y el estado revisan las definiciones locales de los hooks. El mensaje de inicio sólo confirma la ejecución de `status.mjs`. Si falta o hay una advertencia para el agente en uso, corresponde frenar y revisar SessionStart y PreToolUse en `/hooks`. La aprobación efectiva se comprueba en el agente.
- **`deny` funciona.** El `PreToolUse` con `permissionDecision: "deny"` bloquea el comando, y el agente ve el motivo. Lo que recibe el hook es `tool_name: "Bash"` y `tool_input.command` como texto.
- **`ask` no funciona.** El comando corre igual, sin preguntar. En Codex sólo se puede bloquear.
- **El inicio de sesión inyecta contexto.** Lo que el hook `SessionStart` imprime le llega al agente.
- **El sandbox es una segunda capa.** Dentro del sandbox, `.git` es de sólo lectura (fallan `add`, `commit`, `branch` y escribir en `.git`), y la red y `localhost` están bloqueados. Pero un comando que el humano aprueba para salir del sandbox no tiene esas restricciones, así que el guard sigue siendo necesario.
- **El revisor de aprobaciones** es el humano por defecto (`approvals_reviewer = "user"`). Existe un revisor automático (`auto_review`). El `config.toml` del proyecto fija `user` en forma explícita.
- **Navegador:** sólo existe en la app de escritorio, con un perfil separado del Chrome personal. Codex CLI no lo tiene.

**Claude Code**
- **Lee `AGENTS.md` sólo si no hay `CLAUDE.md`.** Por eso va un `CLAUDE.md` con `@AGENTS.md`.
- **`PreToolUse` soporta `ask`.** Muestra el motivo al humano y le pregunta. Se usa para `.env*`.
- **Claude in Chrome usa la sesión real del navegador del humano.** Va una regla `ask` sobre `mcp__claude-in-chrome` en `.claude/settings.json`. Las reglas `ask` y `deny` del proyecto rigen aunque no se haya aceptado la confianza del proyecto.

**OpenSpec 2.1.1**
- **Telemetría.** Se apaga con `OPENSPEC_TELEMETRY=0`, con `DO_NOT_TRACK=1` o con `openspec config set telemetry.enabled false` (config del usuario). En CI se apaga sola. La misma opción apaga el chequeo de versión.

**Queda para la prueba en vivo** (requiere la terminal interactiva de Codex): la pantalla de aprobación al salir del sandbox y el resto del ciclo.
