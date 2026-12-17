---
name: sbl-migration
description: Cómo cambiar la base de datos en un proyecto con spec-build-lab. El agente escribe el esquema y el SQL de la migración a mano, los valida con npm test y arma la guía para que el humano la aplique. Usala al planificar o implementar un cambio que modifica el modelo de datos.
---

# Migraciones

Los agentes no ejecutan migraciones ni comandos que se conecten a una base real; el guard los bloquea. Vos escribís la migración y su guía, y el humano la aplica.

## Al planificar

- En `design.md`, indicá qué tablas cambian, si se conservan los datos existentes y si el código que hoy está en producción sigue funcionando con la base migrada. Si no sigue funcionando, la migración es incompatible y su guía de producción necesita un procedimiento coordinado con el deploy.
- En `tasks.md`, el grupo que migra incluye el esquema, el SQL, sus tests y la guía. Lleva prueba humana: sí, porque el humano aplica la migración en dev.

## Al implementar

1. Editá el esquema (`schema.prisma`).
2. Creá una carpeta nueva de migración (`prisma/migrations/<AAAAMMDDHHMMSS>_<nombre>/migration.sql`) con el SQL que lleva la base del esquema anterior al nuevo. Agregá a mano lo que el esquema no expresa: CHECK, índices parciales y cargas de datos.
3. No edites una migración que ya existe, porque puede estar aplicada en algún ambiente. Para corregirla, escribí una nueva.
4. Corré `npm test`, que aplica todas las migraciones en una base local descartable. Si el proyecto no lo hace, avisale al humano que la migración queda sin validar.
5. Escribí la guía en `openspec/changes/<cambio>/migration.md`.

## La guía (migration.md)

Tiene dos secciones: **Dev**, que se aplica en el checkpoint que migra, y **Producción**, que se aplica en el pase. Cada una se sigue de principio a fin sin decidir nada ni buscar en otro lado; repetí lo que haga falta.

- Es una lista numerada. Cada paso es una acción del humano, con dónde se ejecuta (su terminal desde la raíz o el editor SQL de la base), el comando o el SQL completos y el resultado esperado.
- Usá los comandos del proyecto para consultar y aplicar migraciones (en `AGENTS.md`, sección `## Project`). Si no están, preguntáselos al humano; no los inventes.

En la guía de producción, indicá si la versión desplegada admite el esquema nuevo, incluidas lecturas y procesos en segundo plano. Si es incompatible, acordá con el humano una ventana coordinada antes del pase. Detallá cómo detener los servicios afectados, respaldar, migrar, desplegar, verificar y recuperarse sin ejecutar el código anterior contra una base incompatible. Si falta información, preguntá antes de continuar.

Pasos, en este orden:

1. **Antes:**
   - Detener las escrituras en las tablas que la migración modifica.
   - Consultar las migraciones pendientes y comparar con las esperadas, nombradas en el paso.
   - Si modifica tablas con datos, una consulta de **lectura previa** por tabla: cantidad de filas y una huella (md5) de los datos que deben conservarse, con orden estable. Especificá el resultado esperado de cada transformación intencional. El humano anota el resultado. Si la migración sólo crea tablas, decilo y no hay lectura.
2. **Respaldo,** sólo en producción: snapshot o backup de la base, y comprobar que existe.
3. **Aplicar:** el comando y el resultado exacto que se espera.
4. **Después:** repetí la lectura, comprobá los datos preservados y las transformaciones previstas, y los controles propios de la migración (columnas, restricciones, datos cargados), cada uno con su resultado esperado.
5. **Reanudar:** si los controles coinciden, indicá cómo reanudar y verificar las escrituras. En una ventana coordinada esperá también el deploy y la verificación de todos los servicios compatibles antes de reactivarlos.
6. **Si algo no coincide:** no seguir ni reabrir escrituras y volver a la conversación con el agente. Incluí el SQL inverso completo y qué se pierde con él. En producción, la otra salida es restaurar el respaldo, que pierde lo escrito después.

## Entrega y revisión

- En el checkpoint que migra, copiá la guía de **Dev** completa en tu entrega, antes de las demás pruebas.
- La guía de **Producción** queda en el cambio archivado. La skill `sbl-release` la copia completa en el to-do del pase, con lo que cite de otras secciones, y frena el pase si una migración nueva no aparece nombrada en la guía de algún cambio.
- Una migración sin guía, o con un SQL que no corresponde al esquema, es un problema de severidad alta en la revisión.
