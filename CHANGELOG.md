# Novedades

Novedades de cada versión de spec-build-lab, de la más nueva a la más vieja. Las versiones siguen [Semantic Versioning](https://semver.org/lang/es/); mientras empiecen con 0, el harness está en desarrollo inicial y puede cambiar entre versiones.

Cada versión puede tener una sección **Al actualizar** con lo que hay que hacer en los proyectos después de correr el instalador.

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

**Al actualizar:** para usar el pase, el proyecto necesita el script que crea el PR, la Action que crea el tag y la Release, y la subsección `### Pase a producción` en `## Project` de `AGENTS.md`. Ver [Production releases](README.md#production-releases).

## 0.1.0 — 2026-12-08

Primera versión del harness:

- Ciclo de un cambio sobre OpenSpec: análisis, plan, implementación por checkpoints, revisión y archivo, con una frase de aprobación del dev en cada fase.
- Guard para Claude Code y Codex que bloquea escrituras en git, instalación de dependencias, migraciones y comandos contra bases reales, producción y lectura de `.env*`.
- `node .sbl/status.mjs` muestra la fase del cambio y el siguiente paso; corre al iniciar cada sesión.
- Reglas por fase en `openspec/config.yaml` y reglas generales en `AGENTS.md`.
- Skills `sbl-review` (revisión con `review.md`) y `sbl-migration` (migraciones escritas a mano con guía de aplicación).
- Documentos del proyecto `docs/PRODUCT.md`, `docs/CONVENTIONS.md` y `docs/UI.md`, que el instalador crea vacíos y completa el dev, con prioridad definida entre ellos y las specs.
- Instalador que instala OpenSpec con versión fija, apaga su telemetría y no pisa archivos editados en el proyecto.
