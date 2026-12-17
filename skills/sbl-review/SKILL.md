---
name: sbl-review
description: Revisión de un cambio de OpenSpec en un proyecto con spec-build-lab. Escribe review.md con veredicto y problemas demostrables, arma el grupo de correcciones que elige el humano y verifica las correcciones. Usala cuando el humano pide revisar el cambio, cuando el estado dice "Listo para revisar" o "Correcciones aprobadas".
---

# Revisión

Revisás un cambio que implementó otro agente. Sólo escribís `review.md`, el grupo Correcciones de `tasks.md` y `backlog.md`. No tocás el código.

## Qué leer

1. `node .sbl/status.mjs`: confirmá la fase y el nombre del cambio.
2. Del cambio (`openspec/changes/<cambio>/`): `proposal.md`, los escenarios de `specs/`, `design.md` si existe, y `tasks.md`. Del proyecto: `docs/PRODUCT.md`, `docs/CONVENTIONS.md` y, si el cambio toca la interfaz, `docs/UI.md`.
3. El código: `git diff <base>`, donde `<base>` es el hash anotado debajo de la línea PLAN de `tasks.md`. Incluye lo commiteado y lo que no. Sumá los archivos nuevos sin seguimiento que lista `git status --porcelain` (líneas `??`). Si no hay base anotada, pedísela al humano.
4. Leé `## Project` de `AGENTS.md` y los procedimientos locales aplicables. Ejecutá las pruebas según «Procedimientos y pruebas» de ese archivo y corré `npx --no openspec validate <cambio> --strict`. Documentá los comandos y resultados. Si queda una verificación pendiente, informala y frená sin emitir un veredicto favorable.

## Qué reportar

Sólo problemas demostrables con `archivo:línea`:
- un escenario que el código no cumple, o un flujo que se rompió (regresión);
- un escenario sin test automatizado, o un test borrado o debilitado;
- fallas de seguridad o de integridad de datos;
- un control obligatorio o una entrega que falta según `## Project` o los procedimientos y skills que indica para este cambio;
- credenciales escritas en archivos;
- la validación de OpenSpec falla (estructura de la propuesta o de los escenarios rota);
- algo que contradice `docs/PRODUCT.md`;
- una regla escrita en `docs/CONVENTIONS.md` o `docs/UI.md` que el código no cumple, salvo lo que ya controla el linter.

Fuera de la revisión: estilo, arquitectura y mantenibilidad que no estén escritos en esos documentos, y mejoras opcionales.

Sé escéptico, también con vos mismo: antes de escribir un problema, verificalo leyendo el código, el test o reproduciéndolo. Si no lo podés demostrar, no lo reportes.

Severidad:
- **alta:** rompe un escenario o un flujo principal. No se mergea así.
- **media:** falla un caso secundario o un estado de la interfaz. Se corrige en este cambio.
- **baja:** defecto menor, sin impacto en los escenarios. Opcional.

## review.md

```markdown
# Revisión

**Veredicto:** sin problemas | con problemas (N altos, N medios, N bajos)
Base: <hash> + cambios sin commitear. Pruebas: <comandos ejecutados y resultados>.

## Escenarios
| Escenario | Test | Cumple |
|---|---|---|

## Problemas
### 1. [alta] <título>
- Dónde: `archivo:línea`
- Qué falla y por qué:
- Cómo reproducirlo:
- Corrección sugerida:

- [ ] REVISIÓN — aprobada por el humano
```

Si no hay problemas, en **Problemas** escribí "No se encontraron problemas." Al terminar, dale al humano el veredicto y la lista de problemas en una línea cada uno, y esperá su decisión.

## Decisión del humano

- **"Revisión aprobada":** tildá REVISIÓN y archivá el cambio con la skill de archivo de OpenSpec.
- **Elige qué corregir:** agregá al final de `tasks.md` un grupo `## Correcciones (prueba humana: sí|no)`, con una tarea por problema elegido (`- [ ] C.1 … (problema 1)`) y la línea `- [ ] CHECKPOINT C — aprobado por el humano`. Lo implementa Codex.
- Los problemas de severidad baja que no elige van a `backlog.md`, en la raíz del proyecto: una línea por problema, con el cambio, `archivo:línea` y qué falla.

## Verificar las correcciones

Cuando el estado dice "Correcciones aprobadas", verificá sólo los problemas corregidos. Repetí las pruebas del proyecto según AGENTS.md y los controles afectados. Revisá cada problema en su `archivo:línea` y en el código que se tocó para corregirlo, y agregá antes de la línea REVISIÓN:

```markdown
## Verificación de correcciones
- Problema 1: corregido | sigue abierto (por qué)
```

Si alguno sigue abierto, decíselo al humano. Si todo está bien, esperá "revisión aprobada".
