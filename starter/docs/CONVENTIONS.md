# Convenciones de código

<!-- sbl:sin-completar: borrá esta línea cuando completes el documento. -->

<!--
Para qué sirve: define cómo se escribe el código del proyecto, en lo que no se
deduce leyendo el código ni controla el linter. Los agentes lo siguen al
planificar e implementar, y la revisión reporta lo que no lo cumple.

Qué va:
- Stack: qué tecnologías se usan y para qué sirve cada una (por ejemplo, quién
  maneja el estado del servidor). Las versiones ya están en package.json.
- Nombres de archivos, carpetas, componentes, funciones y constantes
  (kebab-case, PascalCase, camelCase, UPPER_SNAKE_CASE), con ejemplos.
- Estructura de carpetas y módulos, y qué exporta cada uno.
- Capas, qué hace cada una y hacia dónde puede ir cada dependencia.
- Reglas de TypeScript, componentes, estado, formularios, backend, base de
  datos, fechas y errores.
- Qué controla el linter, para no repetirlo acá.

Qué no va:
- Qué hace una funcionalidad (códigos de respuesta, estados, reglas de un caso):
  eso es una spec en openspec/specs/.
- Cómo se ve la interfaz: va en docs/UI.md.
- Comandos del proyecto: van en "## Project" de AGENTS.md.

Quién lo cambia: vos. Un agente sólo lo modifica con tu aprobación explícita y,
si una convención choca con un cambio, te lo plantea antes de implementar.
-->
