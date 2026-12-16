# spec-build-lab

Un harness para desarrollar con agentes de IA sobre [OpenSpec](https://github.com/Fission-AI/OpenSpec). Claude Code analiza, planifica y revisa; Codex implementa por checkpoints. El dev aprueba cada fase, y unas pocas reglas duras las hace cumplir el código: los agentes no escriben en git, no instalan dependencias, no migran bases reales y no tocan producción.

Se instala por proyecto. El contenido de los archivos y las instrucciones están en español.

- [Cómo se trabaja](#cómo-se-trabaja)
- [Pase a producción](#pase-a-producción)
- [Novedades](CHANGELOG.md)
- [Diseño y razones](DESIGN.md)

## Requisitos

- Git y Node.js 20 o más nuevo.
- [Claude Code](https://code.claude.com) y [Codex CLI](https://developers.openai.com/codex).
- El proyecto tiene que ser un repositorio de git.

## Instalar y actualizar

1. Cloná este repositorio en cualquier carpeta.
2. Desde la raíz de tu proyecto, corré el instalador:

   ```bash
   <ruta-al-harness>/install.sh
   ```

   La primera vez instala OpenSpec en el proyecto (como dependencia de desarrollo, con versión fija), apaga su telemetría, lo inicializa para Claude Code y Codex y copia los archivos del harness. Las siguientes veces actualiza sólo lo que cambió. Al terminar, muestra qué hacer.

3. La primera vez, y cada vez que el instalador lo pida:
   - Abrí Codex en el proyecto y aceptá que es confiable.
   - En Codex, escribí `/hooks` y aprobá los hooks de spec-build-lab. Sin eso, Codex trabaja sin el guard.
4. Completá la sección `## Project` de `AGENTS.md` con lo propio del proyecto: comandos y reglas que no se deducen leyendo el código.
5. Completá los documentos del proyecto que el instalador crea vacíos en `docs/`. Cada uno explica en un comentario qué va:
   - `PRODUCT.md`: para qué existe el producto, sus usuarios y reglas de negocio.
   - `CONVENTIONS.md`: el stack y cómo se escribe el código.
   - `UI.md`: cómo se ve la interfaz. Si el proyecto no tiene, borralo; el instalador no lo vuelve a crear.

   Al terminar cada uno, borrá su línea `sbl:sin-completar`. Mientras falte, los agentes te preguntan en lugar de suponer. El instalador nunca vuelve a tocar estos archivos.
6. Revisá los cambios con `git status` y commitealos.

**Si editaste un archivo del harness**, el instalador no lo pisa: muestra la diferencia y pregunta. Si respondés que no, deja la versión nueva al lado, como `<archivo>.sbl-new`. Combiná lo que quieras y borrá el `.sbl-new`. Para ajustes personales de Claude Code, usá `.claude/settings.local.json`, que el harness no toca.

## Cómo se trabaja

Cada cambio pasa por estas fases. Cada una termina cuando decís la frase de aprobación; hasta entonces, se itera todo lo que haga falta.

| Fase | Herramienta | Qué pasa | Para aprobar, decí |
|---|---|---|---|
| Analizar | Claude Code | Explora la idea y escribe la propuesta y los escenarios | "análisis aprobado" |
| Planificar | Claude Code (misma sesión) | Escribe el plan en grupos, cada uno con su checkpoint y si lleva prueba humana | "plan aprobado" |
| Implementar | Codex (sesión nueva) | Implementa un grupo, corre los tests y frena con un resumen y cómo probarlo | "CP 1 aprobado", "CP 2 aprobado"… |
| Revisar | Claude Code (sesión nueva) | Corre `/sbl-review` y escribe `review.md` con los problemas que encontró | "revisión aprobada", o qué corregir |
| Corregir | Codex | Aplica las correcciones elegidas como un checkpoint más | "correcciones aprobadas" |
| Archivar | Claude Code | Actualiza las specs, archiva el cambio y propone la descripción del PR | — |

- **En qué fase estás:** cada sesión arranca mostrando la fase y el siguiente paso. Para consultarlo en cualquier momento: `node .sbl/status.mjs`.
- **Pruebas funcionales:** en cada checkpoint podés probar vos o pedirle al agente que pruebe la app corriendo, siempre contra la base local.
- **Cambios chicos** que no cambian comportamiento pueden ir directo a Codex, sin pasar por OpenSpec.
- **Un cambio abierto a la vez.** Mientras uno se implementa, podés abrir otra sesión de Claude Code para explorar la próxima idea; no escribe nada hasta que el anterior esté archivado.
- **Una rama por cambio**, con el mismo nombre que su carpeta en OpenSpec (por ejemplo, `add-delete-note`). Claude te la propone al crear el cambio y el estado te avisa si estás en otra.
- **Commits:** los hacés vos, cuando quieras. Cada vez que un agente toca archivos, te propone el mensaje y el comando. El estado sale de los archivos del cambio, no de los commits.

## Pase a producción

Para publicar `develop` en `main`, abrí una sesión nueva de Claude Code o de Codex en `develop` y decí "prepará el pase a producción". También sirve "el pasaje", `/sbl-release` en Claude Code o `$sbl-release` en Codex. El agente:

1. comprueba que `develop` esté limpio y pusheado y que tengas `main` y los tags al día;
2. lista los cambios archivados, los commits y las migraciones desde el último pase (en el primer pase, todos);
3. te propone la versión y las novedades, y espera tu acuerdo;
4. actualiza `package.json` y `CHANGELOG.md`;
5. te da el to-do del pase: commit, PR, requisitos de producción, migraciones, merge y los controles después del deploy.

Todo lo del to-do lo hacés vos. Si algo falla, volvé a esa misma conversación.

**Qué tiene que tener el proyecto.** El harness no lo trae, porque depende de cada proyecto:

- **Un script que cree el PR** `develop → main` con `gh`, titulado `vX.Y.Z`. Tiene que:
  - exigir que estés en `develop`, con el árbol limpio y pusheado;
  - tomar la versión de `package.json`;
  - exigir en `CHANGELOG.md` una única sección `## X.Y.Z — AAAA-MM-DD`, con contenido;
  - poner en el cuerpo del PR esa sección y las migraciones nuevas desde el último tag `vX.Y.Z` de `main` (todas, si no hay tag).

  Si se llama `release` o `release:<algo>` (por ejemplo, `release:pr`), el guard no deja que lo corran los agentes.
- **Una GitHub Action** que, con cada push a `main`, cree el tag `vX.Y.Z` y la Release con esa sección de `CHANGELOG.md`, y falle si el tag ya existe.
- **En la sección `## Project` de `AGENTS.md`,** una subsección `### Pase a producción` con:
  - el comando del PR;
  - dónde se ve el deploy de producción y cómo se vuelve al anterior;
  - los controles después del deploy, con su resultado esperado y `X.Y.Z` donde va la versión. Conviene que uno muestre la versión (por ejemplo, `/api/health`): si el build falla, el deploy anterior sigue respondiendo bien, y sólo la versión muestra que el pase no llegó.

  Los comandos para consultar y aplicar las migraciones de producción van en `## Project`, como ya pide `sbl-migration`.

## Lo que los agentes no hacen

Cuando un agente necesita algo de esta lista, te pasa el comando exacto para que lo ejecutes vos.

- Escribir en git o GitHub (commits, ramas, tags, push, PRs). Leer sí.
- Instalar o quitar dependencias.
- Correr migraciones o comandos que se conecten a una base real. Escriben la migración y una guía para aplicarla.
- Desplegar o tocar producción.
- Leer `.env*`. En Claude Code te pregunta; en Codex está bloqueado.
- Usar tu navegador personal sin preguntarte.
- Editar los archivos de control del harness: `.sbl/`, `.codex/` y `.claude/settings*.json`.

## Problemas comunes

- **"Los hooks del harness no están activos".** En Codex, abrí `/hooks` y aprobalos. Pasa la primera vez y cuando una actualización cambia `.codex/hooks.json`.
- **El agente no frenó en un checkpoint.** Decíselo: las casillas se tildan sólo con tu aprobación, y el cambio se ve en el diff.
- **`npx openspec` ofrece instalar un paquete.** Respondé **n**: existe un paquete ajeno con ese nombre. OpenSpec ya está en el proyecto; los agentes usan `npx --no openspec`.

## Desarrollo del harness

```
harness/      archivos que se copian al proyecto, con la misma estructura
skills/       skills propias; se instalan en .claude/skills/ y .agents/skills/
starter/      documentos que se crean vacíos una sola vez (docs/) y completa el dev
tests/        tests del guard, del estado y del instalador
install.sh    instalador (la lógica está en install.mjs)
package.json  versión del harness y comando de tests
DESIGN.md     cómo funciona el harness y por qué
```

- Tests: `npm test`.
- Cada cambio al harness agrega su línea en "Sin publicar" de `CHANGELOG.md`.

### Versiones

La versión está en `package.json`. Mientras empiece con 0, algo nuevo sube el número del medio (`0.2.1 → 0.3.0`) y sólo correcciones suben el último (`0.2.1 → 0.2.2`). Si una versión obliga a hacer algo en los proyectos, sube el del medio y lleva **Al actualizar** en las novedades. Desde la 1.0.0 se sigue [Semantic Versioning](https://semver.org/lang/es/).

Para publicar una versión:

1. Definí el número y redactá las novedades a partir de "Sin publicar".
2. Actualizá la versión sin tocar git: `npm version X.Y.Z --no-git-tag-version`.
3. En `CHANGELOG.md`, pasá lo de "Sin publicar" a `## X.Y.Z — AAAA-MM-DD`.
4. Commiteá con `chore: release vX.Y.Z`, creá el tag y subilo: `git tag vX.Y.Z` y `git push origin vX.Y.Z`.
5. Reinstalá en los proyectos con `install.sh`.
