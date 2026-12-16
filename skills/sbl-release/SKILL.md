---
name: sbl-release
description: Preparación del pase a producción (develop → main) en un proyecto con spec-build-lab. Comprueba develop, arma el inventario de cambios archivados, commits y migraciones desde el último tag de main, acuerda con el humano la versión y las novedades, actualiza package.json y CHANGELOG.md y da por consola el to-do del pase, que ejecuta el humano. Usala cuando el humano dice "prepará el pase a producción" o "prepará el pasaje a producción".
---

# Preparación del pase a producción

Preparás el pase de `develop` a `main`, y el humano lo ejecuta. Sólo escribís `package.json` y su lockfile, con `npm version`, y `CHANGELOG.md`. No commiteás ni pusheás, no corrés el comando del PR, no aplicás migraciones, no te conectás a ninguna base y no mergeás.

El pase no es un cambio de OpenSpec: no tiene propuesta, checkpoints ni revisión.

## Qué viene del proyecto

De la sección `## Project` de `AGENTS.md`:

- el comando que crea el PR del pase (por ejemplo, `npm run release:pr`);
- los comandos para consultar y aplicar las migraciones en producción;
- dónde se ve el deploy de producción y cómo se vuelve al anterior;
- los controles después del deploy, con su resultado esperado y `X.Y.Z` donde va la versión.

Si falta alguno, preguntáselo al humano; no lo inventes. Si falta el comando del PR, frená: el proyecto todavía no tiene el flujo del pase (está en "Pase a producción", en el README de spec-build-lab).

Lo demás vale para todos los proyectos:

- `develop` se publica en `main`.
- Cada versión publicada es un tag `vX.Y.Z` en `main`, que crea la Action del proyecto al mergear.
- `CHANGELOG.md` tiene una sección `## X.Y.Z — AAAA-MM-DD` por versión. El comando del PR la valida y la Action la usa para la Release.

## 1. Chequeos

Si alguno falla, frená, explicá el motivo y pasale al humano el comando exacto. No sigas hasta que lo resuelva.

1. La rama es `develop` (`git branch --show-current`) y `git status --porcelain` está vacío. Si lo único sin commitear es `package.json`, `package-lock.json` o `CHANGELOG.md`, es una preparación que se repite: seguí.
2. No hay cambios abiertos: `openspec/changes/` no tiene carpetas fuera de `archive/`. Un cambio abierto en `develop` se archiva antes del pase.
3. `develop`, `main` y los tags están al día con GitHub. Leé el remoto con `git ls-remote origin refs/heads/develop refs/heads/main` y `git ls-remote --tags --refs origin 'v*'`. En Codex necesita red: pedí la aprobación para correrlo fuera del sandbox.
   - El `develop` de GitHub tiene que ser `git rev-parse develop`. Si no lo es y su hash es ancestro de `develop` (`git merge-base --is-ancestor <hash> develop`), hay commits sin subir: `git push`. Si no es ancestro, GitHub tiene commits que no están acá: `git pull`. Si GitHub no tiene `develop`: `git push -u origin develop`.
   - El `main` de GitHub tiene que ser `git rev-parse origin/main`, y cada tag remoto tiene que existir acá (`git rev-parse -q --verify refs/tags/<tag>`). Si no: `git fetch origin --tags`.
4. Último pase: `git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main`, con formato `vX.Y.Z`. Si no hay ningún tag, es el **primer pase**: entran todos los cambios archivados, todas las migraciones y todos los commits.

## 2. Inventario

`<tag>` es el último pase. En el primer pase no hay `<tag>`: usá las variantes indicadas.

1. **Cambios del pase:** las carpetas de `git ls-tree -d --name-only HEAD:openspec/changes/archive` que no están en `git ls-tree -d --name-only <tag>:openspec/changes/archive`. Si el tag no tiene esa carpeta, o en el primer pase, son todas.
2. **Lectura:** todos los archivos de cada cambio del pase. `proposal.md` y los escenarios, para las novedades. `design.md`, `tasks.md`, `migration.md` y cualquier otro archivo (por ejemplo, una guía de ambientes), para lo que hay que hacer en producción.
3. **Commits sueltos:** `git log --first-parent --format='%h %s' <tag>..HEAD` (en el primer pase, `HEAD`). Los merges de una rama con el nombre de un cambio del pase ya están cubiertos. Los demás, merges de otras ramas y commits directos en `develop`, son sueltos: leelos (para un merge, `git log --format='%h %s' <merge>^1..<merge>^2`) y decidí si van a las novedades.
4. **Migraciones nuevas:** `git diff --name-only --diff-filter=A <tag> HEAD -- '*migrations/*/migration.sql'` (en el primer pase, `git ls-files '*migrations/*/migration.sql'`). Frená si:
   - una migración nueva no aparece nombrada en la sección Producción del `migration.md` de algún cambio del pase: no tiene guía;
   - cambió una migración que ya estaba en el tag (`git diff --name-only --diff-filter=MDR <tag> HEAD -- '*migrations/*/migration.sql'` no está vacío): una migración publicada no se edita.

## 3. Versión y novedades

La versión:

- Leé la de `package.json`. Si no existe el tag `v<esa versión>`, nunca se publicó: proponé la misma, sin cambiarla. Es el caso del primer pase y el de una preparación que se repite. Si es menor o igual que el último tag, frená y preguntá.
- Si ya se publicó, mientras empiece con 0, algo nuevo sube la menor y reinicia el parche (`0.2.1 → 0.3.0`); sólo correcciones suben el parche (`0.2.1 → 0.2.2`). Desde 1.0.0, Semantic Versioning: la mayor sube si deja de funcionar algo que los usuarios o las integraciones ya usaban. El paso a 1.0.0 lo decide el humano.

Las novedades: una oración por novedad, en español, sobre algo que se nota al usar el producto, sin términos técnicos ni nombres de cambios. Omití lo interno. Si todo el pase es interno, escribí "Mejoras internas, sin cambios visibles.".

Mostrale al humano, en este orden:

1. los chequeos;
2. el inventario: cambios, commits sueltos y migraciones, con la guía de cada una;
3. la versión, con su motivo;
4. el borrador de las novedades.

Frená y esperá su acuerdo explícito. Una pregunta o un comentario no son un acuerdo. No escribas nada antes.

## 4. Archivos

Con la versión y las novedades acordadas:

1. Si la versión cambia, corré `npm version X.Y.Z --no-git-tag-version`, que actualiza `package.json` y el lockfile sin tocar git. Sin `--no-git-tag-version`, commitea y crea el tag: el guard lo bloquea.
2. En `CHANGELOG.md`, agregá la sección `## X.Y.Z — AAAA-MM-DD`, con la fecha de hoy, arriba de las demás versiones, y las novedades como lista.
   - Si ya existe una sección de esa versión, reemplazala: nunca dos con la misma versión.
   - Si el archivo no existe, crealo con el título `# Novedades` y una línea que diga que tiene las novedades de cada versión, de la más nueva a la más vieja.

## 5. To-do del pase

Dalo por consola, completo: acá no rige la brevedad de las respuestas. Es una lista numerada que el humano sigue de principio a fin, sin decidir nada ni buscar en otro lado. Cada paso dice dónde se ejecuta, el comando o el SQL completos y el resultado esperado. Los comandos de migraciones se corren en una terminal propia, fuera de la sesión del agente.

**Antes del merge**

1. Commit y push de la preparación, nombrando sólo los archivos que cambiaron: `git add package.json package-lock.json CHANGELOG.md && git commit -m "chore: release vX.Y.Z" && git push`. Desde acá hasta el merge no se integra nada más a `develop`: el PR tiene que coincidir con las novedades acordadas.
2. El comando del PR del proyecto, desde `develop` con el árbol limpio. Si `gh` no tiene sesión, antes `gh auth login`.
3. Lo que los cambios del pase piden hacer en producción antes del deploy (variables, configuración, cuentas), copiado completo de sus archivos. Si no hay nada, decilo.
4. Si el proyecto tiene comandos de migraciones, la consulta de estado en producción, aunque el pase no traiga migraciones. Resultado esperado: exactamente las migraciones nuevas del inventario, nombradas en el paso, o ninguna.
5. Si hay migraciones, las guías de producción de los cambios del pase, copiadas completas en el orden de sus migraciones, con su SQL, sus resultados esperados y lo que citen de otras secciones. El comando de aplicar aplica todas las pendientes juntas, así que lo común va una sola vez:
   - primero, lo que cada guía hace antes (detener escrituras, lecturas previas), salvo la consulta de estado, que es el paso 4;
   - un solo respaldo, identificado con la versión;
   - una sola aplicación;
   - los controles de cada guía. No se mergea hasta que coincidan todos.
6. Los checks del PR en verde. Si el PR no tiene checks, omití este paso.
7. El merge del PR `develop → main`, enseguida.

**Después del merge**

8. Esperar que termine el deploy de producción, donde lo muestra el proyecto.
9. Los controles después del deploy del proyecto, con la versión en lugar de `X.Y.Z`, y los que traigan los cambios del pase, copiados completos. Un control que muestra la versión prueba que corre el deploy nuevo: si el build falla, el anterior sigue respondiendo bien.
10. La Release: `gh release view vX.Y.Z` muestra las novedades acordadas. Si no existe, revisar la Action del proyecto con `gh run list --branch main --limit 3`.
11. El cambio principal del pase, en uno a tres pasos que sólo leen: qué abrir y qué tiene que verse. Sin crear ni modificar datos en producción.

**Si algo falla**, como lista numerada:

1. Antes del merge (un error al consultar o aplicar, migraciones pendientes inesperadas, un control que no coincide): no mergear, no reabrir escrituras y volver a esta conversación con la salida.
2. Para revertir la base: el SQL inverso de cada guía, copiado completo, en el orden inverso al de las migraciones, con lo que se pierde. La otra salida es restaurar el respaldo del paso 5, que pierde lo escrito después.
3. Si la app falla después del deploy: volver al deploy anterior como indica el proyecto y, si se migró, decidir en esta conversación si se revierte la base.
4. Si falla la Action: el deploy no depende de ella. Revisar la causa y, si quedó el tag sin Release, decidir en esta conversación antes de reintentar.

Si el humano vuelve con una falla, ayudalo desde el paso que falló, en esta misma conversación.
