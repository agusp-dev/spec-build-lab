# Novedades

Novedades de cada versión de spec-build-lab, de la más nueva a la más vieja. Las versiones siguen [Semantic Versioning](https://semver.org/lang/es/); mientras empiecen con 0, el harness está en desarrollo inicial y puede cambiar entre versiones.

Cada versión puede tener una sección **Al actualizar** con lo que hay que hacer en los proyectos después de correr el instalador.

## 0.5.1 — 2026-12-28

- Al recibir «CP N aprobado», el agente tilda la casilla y empieza el grupo siguiente en el mismo turno. Si quedan tareas sin tildar, frena antes de registrar la aprobación. Al terminar cada grupo sigue esperando tu aprobación.
- Al empezar a implementar en cada sesión, el agente lee completa la guía de `openspec instructions apply`. Si la recortaba, podía perder reglas de la fase.
- Las pruebas funcionales que necesitan salir del sandbox se reúnen en un solo script temporal, con un permiso por corrida. Así se evita aprobar cada entrada de una consola interactiva.

**Al actualizar**, volvé a ejecutar el instalador cuando no haya un cambio abierto y revisá los conflictos `.sbl-new` si aparecen. Indicá en `## Project` lo propio de tus pruebas funcionales, por ejemplo el navegador y las direcciones permitidas. Si guardaste reglas permanentes para scripts temporales en `~/.codex/rules/default.rules`, borralas.

## 0.5.0 — 2026-12-21

- Los cambios nuevos y sus ramas llevan el mismo número correlativo, por ejemplo `007-add-login`. La línea «Siguiente» de `node .sbl/status.mjs` propone el prefijo. Si el cambio abierto no tiene el número esperado, el estado avisa sin cambiar la fase.
- «Último cerrado» compara la fecha y luego el número, incluso antes del commit. Si varios cierres históricos empatan, la consola y el inicio de sesión muestran los candidatos con «orden desconocido».

**Al actualizar**, volvé a ejecutar el instalador y revisá los conflictos `.sbl-new`. Conservá los nombres de las carpetas archivadas para que las comparaciones entre tags sigan reconociendo los mismos cambios. Si hay un cambio abierto, terminalo con su nombre y rama actuales.

El próximo cambio empieza en `001` si todos los anteriores carecen de número. Si ya hay prefijos como `007-`, se continúa desde el mayor más uno. Para cierres del mismo día, el estado considera que los numerados son posteriores a los que no tienen número. Revisá las herramientas propias que ordenen por nombre o exijan que el cambio empiece con una letra. Ver [nombres y orden de cierre](DESIGN.md#nombres-y-orden-de-cierre).

## 0.4.3 — 2026-12-18

- El guard inspecciona los comandos de `concurrently` y `conc`, las tareas de `npm-run-all`, `run-p` y `run-s`, y el comando explícito de `nodemon --exec` o `-x`. Así detecta operaciones que antes pasaban sin aviso al agrupar varios scripts.
- Se documentaron los [patrones y límites de inspección](DESIGN.md#4-límites-de-los-agentes). Las formas que el guard reconoce pero no puede resolver se bloquean.

**Al actualizar**, volvé a ejecutar el instalador y revisá los conflictos `.sbl-new`. Si un comando agrupado queda bloqueado, revisá qué ejecuta cada tarea antes de delegarla.

## 0.4.2 — 2026-12-17

- El guard revisa los comandos de `cross-env-shell`, `env-cmd --use-shell` y `npm exec --script-shell`. También aplica las restricciones de `.env` a la carga en cascada de `dotenv -c`.
- Se aclaró en `AGENTS.md` cuándo se puede cargar `.env.test` y se agregó una prueba para detectar imports de `globSync` incompatibles con Node 20.

**Al actualizar**, volvé a ejecutar el instalador y revisá los conflictos `.sbl-new` si aparecen.

## 0.4.1 — 2026-12-17

- El guard bloquea las acciones si el agente usa una versión de Node.js inferior a 22.20.0. El estado de inicio avisa cómo corregirla.
- El guard revisa comandos detrás de `cross-env`, `dotenv` y `env-cmd` y resuelve los workspaces de `npm exec`. Los scripts de pruebas pueden cargar `.env.test` y `.env.test.local` en los [casos documentados](DESIGN.md#4-límites-de-los-agentes).
- El estado avisa si ya hay una revisión sin aprobar y quedan checkpoints de implementación pendientes. Se aclararon las instrucciones sobre discrepancias con las specs y aislamiento de pruebas.

**Al actualizar**, volvé a ejecutar el instalador, revisá posibles conflictos `.sbl-new` y verificá que los agentes usen Node.js 22.20.0 o superior.

## 0.4.0 — 2026-12-17

- Los agentes consultan el contexto antes de preguntar, agrupan las dudas pendientes y resumen las entregas en consola. Se mantienen las aprobaciones y verificaciones.
- La guía pide incluir `## Purpose` al definir capacidades nuevas para que la spec archivada tenga un propósito explícito.
- El [ejemplo de validación de cantidades](examples/add-quantity-validation/README.md) muestra un cambio desde la propuesta hasta la revisión. El [diseño](DESIGN.md) explica cómo se retoma el trabajo entre sesiones.

**Al actualizar**, volvé a ejecutar el instalador para recibir las instrucciones nuevas y revisá los conflictos `.sbl-new` si aparecen.

## 0.3.0 — 2026-12-17

- El proyecto define en `## Project` de `AGENTS.md` los comandos, tipos de pruebas, entorno y procedimientos funcionales. La planificación, la implementación y la revisión siguen esas indicaciones.
- Las instalaciones nuevas incluyen `sbl-review` y las skills de OpenSpec. Las migraciones y la preparación de pases quedan a cargo de cada proyecto.
- El guard inspecciona también los scripts `test` y `test:*`, incluidos sus pasos previos y posteriores. Si el script ejecuta una operación bloqueada, separá ese paso para que lo ejecute el humano. Verificá el aislamiento del entorno antes de correr las pruebas.

**Al actualizar desde 0.2.x**, ejecutá el instalador y revisá los conflictos `.sbl-new`. Las copias existentes de `sbl-migration` y `sbl-release` y sus archivos auxiliares quedan intactos y salen del manifest. Si venís de 0.2.0, revisá las correcciones de 0.2.1 antes de seguir usando las copias anteriores. Para conservar los disparadores, agregá las reglas aplicables a `## Project` como indica la [guía de actualización](README.md#upgrading-from-02x). Indicá también los requisitos de pruebas específicos que quieras mantener, por ejemplo la cobertura de API y componentes.

## 0.2.1 — 2026-12-17

- El guard reconoce las opciones de workspace antes y después del nombre de un script de npm y revisa los scripts de los paquetes seleccionados.
- El estado identifica grupos incompletos, tareas reabiertas y aprobaciones incompatibles. Indica dónde revisar sin modificar casillas.
- La preparación del pase verifica las referencias publicadas y los archivos modificados antes de retomar un pase. Las guías coordinan las migraciones incompatibles con el deploy e indican cuándo reanudar escrituras.
- El instalador requiere Node.js 22.20.0 o superior, repara integraciones incompletas de OpenSpec y reconoce la raíz de Git a través de enlaces simbólicos.
- El instalador y el estado avisan sobre configuraciones de hooks incompletas. El mensaje de inicio ya no afirma que el guard esté activo.
- Se corrigieron `npm test` y los enlaces a la documentación del pase.

**Al actualizar desde 0.2.0**, volvé a ejecutar el instalador. Si personalizaste las instrucciones, integrá los cambios de los archivos `.sbl-new` correspondientes. Comprobá en `/hooks` que estén habilitados SessionStart y PreToolUse. Esta versión conserva ambas skills operativas.

## 0.2.0 — 2026-12-16

- Skill `sbl-release`, para preparar el pase de `develop` a `main`. Se inicia diciendo "prepará el pase a producción", con Claude Code o con Codex. Hace lo siguiente:
  - comprueba que `develop` esté limpio y pusheado;
  - lista los cambios archivados, los commits y las migraciones desde el último tag;
  - acuerda con el dev la versión y las novedades;
  - actualiza `package.json` y `CHANGELOG.md`;
  - da el to-do del pase, con las guías de producción de los cambios copiadas completas.

  El commit, el PR, las migraciones y el merge los hace el dev.
- El guard bloquea `npm version` sin `--no-git-tag-version`, que commitea y crea el tag.
- El guard bloquea los scripts `release` y `release:*`, que crean el PR del pase.
- El guard deja leer el remoto con `git ls-remote`.
- Claude Code corre sin preguntar `git rev-list`, `git describe`, `git ls-tree` y `git ls-remote`.

**Al actualizar:** para usar el pase, el proyecto necesita el script que crea el PR, la Action que crea el tag y la Release, y la subsección `### Pase a producción` en `## Project` de `AGENTS.md`. Desde 0.3.0, ver la [guía de actualización](README.md#upgrading-from-02x).

## 0.1.0 — 2026-12-08

Primera versión del harness:

- Ciclo de un cambio sobre OpenSpec: análisis, plan, implementación por checkpoints, revisión y archivo, con una frase de aprobación del dev en cada fase.
- Guard para Claude Code y Codex que bloquea escrituras en git, instalación de dependencias, migraciones y comandos contra bases reales, producción y lectura de `.env*`.
- `node .sbl/status.mjs` muestra la fase del cambio y el siguiente paso; corre al iniciar cada sesión.
- Reglas por fase en `openspec/config.yaml` y reglas generales en `AGENTS.md`.
- Skills `sbl-review` (revisión con `review.md`) y `sbl-migration` (migraciones escritas a mano con guía de aplicación).
- Documentos del proyecto `docs/PRODUCT.md`, `docs/CONVENTIONS.md` y `docs/UI.md`, que el instalador crea vacíos y completa el dev, con prioridad definida entre ellos y las specs.
- Instalador que instala OpenSpec con versión fija, apaga su telemetría y no pisa archivos editados en el proyecto.
