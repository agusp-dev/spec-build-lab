# Diseño de Spec Build Lab

El objetivo es poder pasar de una idea a un cambio probado, interrumpir el trabajo y retomarlo con otro agente. El desarrollador decide qué comportamiento acepta y cuándo avanzar. Cada proyecto conserva sus herramientas y procedimientos.

## 1. Qué se instala en el proyecto

| Componente | Responsabilidad |
|---|---|
| [AGENTS.md](harness/AGENTS.md) | Reglas comunes, aprobaciones y contexto local. Claude Code lo importa desde `CLAUDE.md`. |
| [openspec/config.yaml](harness/openspec/config.yaml) | Instrucciones específicas del artefacto o la operación en curso. |
| [status.mjs](harness/.sbl/status.mjs) | Calcula la fase y el siguiente paso al iniciar una sesión o ejecutar `node .sbl/status.mjs`. |
| [guard.mjs](harness/.sbl/guard.mjs) | Examina operaciones antes de que se ejecuten mediante el hook `PreToolUse`. |
| [sbl-review](skills/sbl-review/SKILL.md) | Guía la revisión independiente y la verificación de correcciones. |

El contexto común se mantiene corto. Antes de preguntar, el agente consulta los archivos relevantes y reúne las dudas que afectan la tarea actual. La consola muestra el resultado y la próxima decisión. Los detalles quedan en los archivos del cambio.

### Decisiones que se mantienen

- **Agilidad.** El atajo evita abrir una propuesta para una edición menor sin cambios de comportamiento. Para cambiar comportamiento se conserva el ciclo completo, con un cambio abierto y un checkpoint por vez.
- **Control humano.** Quien implementa entrega pruebas. Una sesión independiente revisa y el desarrollador aprueba. Los commits y las publicaciones siguen a su cargo.
- **Portabilidad.** El producto decide qué herramientas, pruebas y procedimientos operativos necesita. El harness se verifica con `npm test` localmente y se mantiene sin CI.
- **Protección de los hooks.** Codex registra la confianza en la definición del hook. Cambiar el script que invoca puede conservar esa confianza. Por eso el guard protege `.sbl/` y las mejoras se hacen desde este repositorio antes de distribuirlas con el instalador.
- **Decisiones explícitas.** En Codex, `ask` en `PreToolUse` puede dejar continuar la operación. Cuando hace falta permiso, el guard responde `deny`. Cada hook comprueba el Node de su propio proceso porque el PATH puede cambiar tras instalar.
- **OpenSpec local.** El ejecutable proviene de `@fission-ai/openspec`. Se usa `npx --no openspec` para evitar descargar el paquete homónimo `openspec`. El instalador valida el YAML porque un error de sintaxis puede dejar al agente sin las reglas de toda la fase.

## 2. Cómo se retoma un cambio

El estado sale de `openspec/changes/<cambio>/`, incluidas las ediciones sin commitear. Esto permite cambiar de sesión y decidir por separado cuándo hacer un commit. El nombre de la rama debe coincidir con el del cambio. Git aporta contexto, pero la fase se calcula leyendo los archivos.

| Etapa | Quién trabaja | Evidencia y decisión del desarrollador |
|---|---|---|
| Análisis | Claude Code | El desarrollador revisa la propuesta y los escenarios. «análisis aprobado» habilita el plan. |
| Plan | Claude Code | El desarrollador revisa `design.md` y los grupos de `tasks.md`. «plan aprobado» registra la base de revisión y habilita el primer grupo. |
| Implementación | Codex | Prueba un grupo por vez. «CP N aprobado» habilita el siguiente grupo o la revisión. |
| Revisión | Claude Code en una sesión nueva | Contrasta código, pruebas y escenarios en `review.md`. El desarrollador elige qué corregir o dice «revisión aprobada». |
| Cierre | Claude Code | Archiva el cambio, actualiza `openspec/specs/` y propone la descripción del PR. El desarrollador crea el PR. |

Sólo puede haber un cambio abierto. Mientras tanto se puede explorar otra idea sin escribir archivos. Para una edición chica sin cambios de comportamiento, el desarrollador puede pedir el atajo directo a Codex. Se cierra con las pruebas en verde y el commit del desarrollador.

### Nombres y orden de cierre

Antes de abrir un cambio, consultá `node .sbl/status.mjs`. Si «Siguiente» indica `/openspec-propose 007-<nombre>`, un nombre posible es `007-add-login`. La rama se llama `007-add-login` y OpenSpec agrega la fecha al archivar, por ejemplo `2026-12-20-007-add-login`. Evitá nombres que empiecen con `AAAA-MM-DD-` porque OpenSpec conserva esa fecha. El aviso de numeración de un cambio abierto no altera su fase ni la comparación de la rama con la carpeta real.

El estado calcula dos cosas a partir de los directorios de `openspec/changes/archive/` con formato `AAAA-MM-DD-<cambio>`.

- **Próximo número.** Es el mayor prefijo numérico de todo el archivo más uno. Empieza en `001` si no hay ninguno. Se usan tres dígitos como mínimo y después de `999` sigue `1000`. Los nombres previos que ya siguen esa convención cuentan como numerados.
- **Último cierre.** Se compara primero el día y, dentro del día, el número como entero. En la transición se asume que los cambios sin número se archivaron antes que los numerados del mismo día. Si persiste un empate, por ejemplo entre dos cambios históricos, el estado lista los candidatos con «orden desconocido».

Con un solo cambio abierto, el número asignado al crearlo conserva el orden de cierre. El nombre viaja con la carpeta y se puede leer antes del commit y después de un clone. Un commit puede reunir varios cierres y las fechas de modificación cambian al hacer un checkout. Ninguna de esas fuentes permite reconstruir de forma fiable los empates históricos.

### Tareas y aprobaciones

Cada aprobación ocupa una casilla distinta de las tareas. En el [ejemplo de pedidos](examples/add-quantity-validation/README.md), completar el formulario deja el segundo grupo a la espera de una prueba funcional y de «CP 2 aprobado». La siguiente sesión puede distinguir esa espera de una tarea pendiente.

Las aprobaciones dependen de instrucciones y archivos editables. Si un grupo aprobado tiene tareas pendientes, el estado señala el conflicto y el agente espera que el desarrollador indique qué reabrir. Las casillas por sí solas no acreditan quién dio la aprobación.

### Revisión y correcciones

Al aprobar el plan se guarda el resultado de `git rev-parse HEAD` debajo de `PLAN`. La revisión usa `git diff <base>` y suma los archivos nuevos sin seguimiento de `git status --porcelain`. Así incluye el trabajo posterior a la base, incluso cuando hay varios commits o cambios locales.

El revisor documenta problemas demostrables con ubicación, impacto y reproducción. Los altos impiden integrar el cambio, los medios se resuelven en el cambio y los bajos que se postergan pasan a `backlog.md`.

Los problemas elegidos forman el grupo final `Correcciones`. Codex lo implementa y prueba. Tras «correcciones aprobadas», Claude Code verifica sólo esas correcciones y registra el resultado en `review.md`. El archivo requiere «revisión aprobada», salvo que el desarrollador haya decidido omitir la revisión de un cambio trivial.

## 3. Qué se verifica

- **Escenarios.** Cada escenario describe entradas y resultados concretos y tiene al menos un test automatizado. El proyecto define tipos de prueba, comandos y controles en `## Project`. Si faltan comandos, se usa `npm test` sólo en un proyecto npm cuyo script ejecute pruebas. En los demás casos se consulta.
- **Checkpoints.** La entrega resume comandos, resultados y cobertura por escenario. Si una prueba obligatoria falla o queda pendiente, el agente se detiene antes de pedir aprobación.
- **Prueba funcional.** Es obligatoria para la interfaz o un flujo de usuario y opcional para trabajo interno cubierto por tests. El plan lo indica en cada grupo. Para probar, el desarrollador recibe de tres a cinco pasos o delega la ejecución. El agente usa un entorno local aislado, datos de prueba y limpia sus recursos incluso si falla. Si necesita salir del sandbox, reúne los pasos en un solo script temporal y pide un permiso por corrida, con una explicación de qué hace y contra qué ambiente. El guard no revisa el contenido del script ni lo que se envía a una consola ya abierta.
- **OpenSpec.** Se ejecuta `npx --no openspec validate <cambio> --strict` antes de pedir aprobación del análisis y del plan, durante la revisión y antes de archivar. El contenido se escribe en español y se conservan los encabezados y palabras clave en inglés. En capacidades nuevas, OpenSpec copia `## Purpose` a la spec al archivar.

## 4. Límites de los agentes

El hook `SessionStart` entrega el estado. Su mensaje confirma únicamente que se ejecutó el script de inicio. El instalador y el estado revisan las definiciones locales de los hooks. La confianza y las aprobaciones efectivas se verifican en cada agente con `/hooks`.

El guard de `PreToolUse` reduce errores accidentales al reconocer operaciones conocidas.

| Recurso | Tratamiento |
|---|---|
| Git y GitHub | Sólo lectura. Ramas, commits, tags, pushes y PRs quedan en manos del desarrollador. |
| Datos y producción | Reconoce operaciones de Prisma, clientes de PostgreSQL, Vercel y nombres de scripts de migración, despliegue o publicación. Otras herramientas pueden quedar fuera. |
| Dependencias | Bloquea instalaciones y cambios de paquetes. Para ejecutar herramientas locales se usa `npx --no`. |
| Archivos de control | Protege `.git/`, `.sbl/`, `.codex/` y `.claude/settings*.json` contra escritura. |
| Archivos `.env*` | Ante un acceso directo detectado, Claude Code pide permiso y Codex lo bloquea. Se exceptúan plantillas y las cargas de pruebas indicadas abajo. |

El guard inspecciona también scripts npm, incluidos los de pruebas y sus pasos previos y posteriores. No interpreta todo el código que esos comandos ejecutan ni garantiza el aislamiento. Declarar un comando en `## Project` no le otorga permisos. Ante un bloqueo, el agente entrega el comando exacto al desarrollador.

En scripts `test` y `test:*` de `package.json`, el guard permite cargar `.env.test` y `.env.test.local` del paquete con el runner de Node o mediante `dotenv` y `env-cmd` con runners reconocidos. Por ejemplo, `node --env-file=.env.test --test` y `dotenv -e .env.test -- vitest run`. La excepción se limita al argumento del cargador dentro del script. Ejecutar el mismo comando directamente requiere el control habitual de `.env`. La cascada de `dotenv -c test` también lo requiere porque carga `.env` y `.env.local`. El proyecto debe verificar que servicios y datos estén aislados.

La inspección de workspaces incluye `npm run` y `npm exec`. La cobertura de pnpm y Yarn es parcial, especialmente para `exec`, filtros y selección de workspaces. Revisá esos comandos antes de delegarlos.

Cuando un ejecutor agrupa varias tareas, el guard revisa cada una con las mismas reglas. Si alguna requiere bloqueo, se bloquea el conjunto aunque otra sólo requiera permiso.

| Ejecutor | Qué inspecciona el guard |
|---|---|
| `concurrently` y `conc` | Cada comando, incluido `--teardown`. Los atajos `npm:`, `pnpm:`, `yarn:` y `bun:` se revisan como scripts. Un `*` puede abarcar varios niveles, por ejemplo `npm:check:*` incluye `check:api:unit`. |
| `npm-run-all`, `run-p` y `run-s` | Nombres y patrones de scripts del paquete. `check:*` selecciona un nivel y `check:**` también alcanza los anidados. |
| `nodemon` | El comando explícito de `--exec` o `-x`, sus argumentos y el directorio que indique `--cwd`. |

En `concurrently`, lo que sigue a `--` contiene más comandos salvo que se use `-P` o `--passthrough-arguments`. En ese caso se admiten sustituciones simples de argumentos completos. Si faltan datos para resolverlas, hay filtros de exclusión o el guard desconoce una opción de agrupación, bloquea la acción. Para acotar ciclos y expansiones, revisa hasta seis scripts encadenados y hasta 512 tareas y coincidencias por acción.

La inspección se limita a comandos explícitos. Puede omitir ejecutores desconocidos, comandos generados en tiempo de ejecución, opciones heredadas del entorno y configuraciones como `nodemon.json`.

Las instrucciones también prohíben escribir credenciales, debilitar tests, revertir cambios ajenos y usar el navegador personal sin permiso.

## 5. Qué pertenece al proyecto

Una mejora del guard pertenece al harness cuando aplica una regla existente, se reproduce sin datos del proyecto y permite distinguir comandos de datos mediante una sintaxis explícita. Debe incluir pruebas tanto de operaciones protegidas como de usos inocuos. El proyecto decide quién inicia los servicios, con qué credenciales y contra qué ambiente.

En `## Project` de `AGENTS.md` se indican comandos, entorno de pruebas, limpieza y cuándo consultar procedimientos o skills locales. Si existe una guía, basta con enlazarla e indicar cuándo aplica. Las migraciones y el pasaje a producción se mantienen en cada proyecto.

| Fuente, en orden de prioridad | Qué define |
|---|---|
| `docs/PRODUCT.md` | Usuarios, reglas de negocio y límites del producto. |
| `openspec/specs/` | Comportamiento vigente. El historial de decisiones queda en `openspec/changes/archive/`. |
| `docs/CONVENTIONS.md` y `docs/UI.md` | Tecnología, convenciones y sistema visual cuando hay interfaz. |
| Código | Implementación actual. Una discrepancia con la spec requiere investigación. |

El desarrollador completa los documentos de `docs/` y autoriza sus cambios. La marca `sbl:sin-completar` indica que el agente debe consultar los datos necesarios. Los proyectos sin interfaz pueden eliminar `docs/UI.md`.

## 6. Instalación y actualizaciones

El [instalador](install.mjs) trabaja en la raíz Git del proyecto. Fija la versión local de OpenSpec, desactiva su telemetría para el usuario, inicializa o repara las integraciones de ambos agentes y valida el YAML. Distribuye los archivos de `harness/` y copia la skill de revisión en `.claude/skills/` y `.agents/skills/`.

La versión de `package.json` y los hashes de los archivos administrados quedan en `.sbl/manifest.json`. Al volver a ejecutar el instalador se conserva el texto fuera del bloque administrado de `AGENTS.md`, incluido `## Project`. Los documentos iniciales se crean una sola vez. Si hay ediciones locales en archivos administrados, el instalador muestra las diferencias y deja una copia `.sbl-new` cuando se conserva la versión local.

El [historial de versiones](CHANGELOG.md) indica si hay pasos manuales. Para proyectos que conservan las skills operativas anteriores, ver la [actualización desde 0.2.x](README.md#upgrading-from-02x).
