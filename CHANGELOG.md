# Novedades

Novedades de cada versión de spec-build-lab, de la más nueva a la más vieja. Las versiones siguen [Semantic Versioning](https://semver.org/lang/es/); mientras empiecen con 0, el harness está en desarrollo inicial y puede cambiar entre versiones.

Cada versión puede tener una sección **Al actualizar** con lo que hay que hacer en los proyectos después de correr el instalador.

## Sin publicar

Primera versión del harness:

- Ciclo de un cambio sobre OpenSpec: análisis, plan, implementación por checkpoints, revisión y archivo, con una frase de aprobación del dev en cada fase.
- Guard para Claude Code y Codex que bloquea escrituras en git, instalación de dependencias, migraciones y comandos contra bases reales, producción y lectura de `.env*`.
- `node .sbl/status.mjs` muestra la fase del cambio y el siguiente paso; corre al iniciar cada sesión.
- Reglas por fase en `openspec/config.yaml` y reglas generales en `AGENTS.md`.
- Skills `sbl-review` (revisión con `review.md`) y `sbl-migration` (migraciones escritas a mano con guía de aplicación).
- Documentos del proyecto `docs/PRODUCT.md`, `docs/CONVENTIONS.md` y `docs/UI.md`, que el instalador crea vacíos y completa el dev, con prioridad definida entre ellos y las specs.
- Instalador que instala OpenSpec con versión fija, apaga su telemetría y no pisa archivos editados en el proyecto.
