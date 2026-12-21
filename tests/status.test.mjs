// Tests de sbl-status. Correr con: npm test
// Cada caso arma un proyecto falso con los archivos de un cambio y comprueba
// la fase que informa el script.

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const script = new URL('../harness/.sbl/status.mjs', import.meta.url).pathname;

function project(files) {
  const root = mkdtempSync(join(tmpdir(), 'sbl-status-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'openspec', 'changes', 'archive'), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

function status(root, ...extra) {
  const run = spawnSync('node', [script, '--root', root, ...extra], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}

// Modo sesión: Codex y Claude Code esperan JSON con el texto en additionalContext.
function session(root) {
  const out = JSON.parse(status(root, '--session'));
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  return out.hookSpecificOutput.additionalContext;
}

const C = 'openspec/changes/turnos';
const ANALISIS = (m) => `# Proposal\n\n## Why\n\nTurnos.\n\n## What Changes\n\n- Pantalla de turnos.\n\n- [${m}] ANÁLISIS — aprobado por el humano\n`;
const analyzed = (m = 'x') => ({
  [`${C}/proposal.md`]: ANALISIS(m),
  [`${C}/specs/turnos/spec.md`]: '## ADDED Requirements',
});
const planned = analyzed();
const tasks = (body) => ({ ...planned, [`${C}/tasks.md`]: body });
const review = (m) => ({ [`${C}/review.md`]: `# Revisión\n\n- [${m}] REVISIÓN — aprobada por el humano\n` });

const PLAN_OK = '- [x] PLAN — aprobado por el humano\n';
const G1 = (t, cp) => `## 1. API de turnos   (prueba humana: no)\n- [${t}] 1.1 Endpoint\n- [${cp}] CHECKPOINT 1 — aprobado por el humano\n`;
const G2 = (t, cp) => `## 2. Pantalla de turnos   (prueba humana: sí)\n- [${t}] 2.1 Pantalla\n- [${cp}] CHECKPOINT 2 — aprobado por el humano\n`;
const FIX = (t, cp) => `## Correcciones   (prueba humana: sí)\n- [${t}] C.1 Validar fecha\n- [${cp}] CHECKPOINT C — aprobado por el humano\n`;
const DONE = PLAN_OK + G1('x', 'x') + G2('x', 'x');

test('el ejemplo reproduce la espera del CP 2 y la revisión aprobada', () => {
  const name = 'add-quantity-validation';
  const dir = `openspec/changes/001-${name}`;
  const example = (file) => readFileSync(new URL(`../examples/${name}/${file}`, import.meta.url), 'utf8');
  const plan = example('tasks.md');
  const root = project({
    [`${dir}/proposal.md`]: example('proposal.md'),
    [`${dir}/specs/quantity-validation/spec.md`]: example('specs/quantity-validation/spec.md'),
    [`${dir}/tasks.md`]: plan.replace('[x] CHECKPOINT 2', '[ ] CHECKPOINT 2'),
  });
  const pending = status(root);
  assert.doesNotMatch(pending, /numeración/);
  assert.match(pending, /Esperando tu aprobación del CP 2 de 2/);
  const excerpt = pending.match(/^Fase: .*\nCheckpoints aprobados: .*\nSiguiente: .*$/m);
  assert.ok(excerpt && example('README.md').includes(excerpt[0]));

  writeFileSync(join(root, dir, 'tasks.md'), plan);
  writeFileSync(join(root, dir, 'review.md'), example('review.md'));
  assert.match(status(root), /Fase: Revisión aprobada/);
});

test('sin openspec avisa que falta instalar', () => {
  const root = mkdtempSync(join(tmpdir(), 'sbl-status-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  assert.match(status(root), /OpenSpec no está inicializado/);
});

test('sin cambios abiertos sugiere explorar y muestra el último cerrado', () => {
  const root = project({ 'openspec/changes/archive/2026-11-20-login/proposal.md': '# Login' });
  const out = status(root);
  assert.match(out, /No hay ningún cambio abierto/);
  assert.match(out, /Último cerrado: 2026-11-20-login/);
  assert.match(out, /Siguiente: .*\/openspec-propose 001-<nombre>/);
});

test('el último cerrado sale de la fecha del nombre, no de la fecha de modificación', () => {
  const root = project({
    'openspec/changes/archive/2026-11-20-login/proposal.md': '# Login',
    'openspec/changes/archive/2026-11-25-turnos/proposal.md': '# Turnos',
  });
  // Como después de un clone: la carpeta más vieja quedó modificada después.
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'openspec/changes/archive/2026-11-20-login'), later, later);
  assert.match(status(root), /Último cerrado: 2026-11-25-turnos/);
});

test('dos cierres históricos el mismo día: muestra los candidatos sin inventar el orden', () => {
  const root = project({
    'openspec/changes/archive/2026-12-20-setup-api-routing/proposal.md': '',
    'openspec/changes/archive/2026-12-20-add-api-sessions/proposal.md': '',
    'openspec/changes/archive/notas/README.md': '',
    'openspec/changes/archive/2026-12-21-999--invalido/proposal.md': '',
    'openspec/changes/archive/2027-02-29-999-invalido/proposal.md': '',
  });
  for (const out of [status(root), session(root)]) {
    assert.doesNotMatch(out, /Último cerrado:|notas/);
    assert.match(out, /orden desconocido.*2026-12-20-add-api-sessions.*2026-12-20-setup-api-routing/);
    assert.match(out, /Siguiente: .*001-<nombre>/);
  }
});

test('el mismo día gana el mayor número, incluso en la transición y sin commits', () => {
  const root = project({
    'openspec/changes/archive/2026-12-20-setup-api-routing/proposal.md': '',
    'openspec/changes/archive/2026-12-20-007-add-api-sessions/proposal.md': '',
    'openspec/changes/archive/2026-12-21-999-futuro': 'archivo suelto',
  });
  assert.match(status(root), /Último cerrado: 2026-12-20-007-add-api-sessions\./);
  mkdirSync(join(root, 'openspec/changes/archive/2026-12-20-008-add-auth'));
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'openspec/changes/archive/2026-12-20-007-add-api-sessions'), later, later);
  for (const out of [status(root), session(root)]) {
    assert.match(out, /Último cerrado: 2026-12-20-008-add-auth\./);
    assert.match(out, /Siguiente: .*009-<nombre>/);
  }
});

test('manda el día y el próximo número sale del máximo de todo el archivo', () => {
  const out = status(project({
    'openspec/changes/archive/2026-12-19-042-login/proposal.md': '',
    'openspec/changes/archive/2026-12-20-turnos/proposal.md': '',
  }));
  assert.match(out, /Último cerrado: 2026-12-20-turnos\./);
  assert.match(out, /Siguiente: .*043-<nombre>/);
});

test('después de 999 sigue 1000 y se compara como número', () => {
  const root = project({ 'openspec/changes/archive/2026-12-20-999-login/proposal.md': '' });
  assert.match(status(root), /Siguiente: .*1000-<nombre>/);
  mkdirSync(join(root, 'openspec/changes/archive/2026-12-20-1000-turnos'));
  const out = status(root);
  assert.match(out, /Último cerrado: 2026-12-20-1000-turnos\./);
  assert.match(out, /Siguiente: .*1001-<nombre>/);
});

test('una fecha en el nombre abierto no cuenta como prefijo correlativo', () => {
  const out = status(project({
    'openspec/changes/archive/2026-12-20-2025-login/proposal.md': '',
    'openspec/changes/2026-12-21-turnos/proposal.md': '',
  }));
  assert.match(out, /Ojo: .*numeración.*2026-<nombre>/);
});

test('dos cierres con el mismo número y fecha también son ambiguos', () => {
  const out = status(project({
    'openspec/changes/archive/2026-12-20-002-login/proposal.md': '',
    'openspec/changes/archive/2026-12-20-002-turnos/proposal.md': '',
  }));
  assert.doesNotMatch(out, /Último cerrado:/);
  assert.match(out, /orden desconocido.*002-login.*002-turnos/);
  assert.match(out, /Siguiente: .*003-<nombre>/);
});

test('analizando: sólo existe la carpeta del cambio', () => {
  const out = status(project({ [`${C}/.openspec.yaml`]: 'schema: spec-driven' }));
  assert.match(out, /Fase: Analizando\. Falta la propuesta \(proposal\.md\) y los escenarios/);
});

test('análisis para aprobar', () => {
  const out = status(project(analyzed(' ')));
  assert.match(out, /Fase: Análisis para aprobar/);
  assert.match(out, /"análisis aprobado"/);
});

test('análisis sin línea ANÁLISIS: no aprobado y avisa', () => {
  const out = status(project({ ...analyzed(), [`${C}/proposal.md`]: '# Turnos' }));
  assert.match(out, /Fase: Análisis para aprobar/);
  assert.match(out, /no tiene la línea "- \[ \] ANÁLISIS/);
});

test('planificando: análisis aprobado, falta tasks.md', () => {
  assert.match(status(project(planned)), /Fase: Planificando\. Falta el plan/);
});

test('plan para aprobar', () => {
  const out = status(project(tasks(`- [ ] PLAN — aprobado por el humano\n\n${G1(' ', ' ')}`)));
  assert.match(out, /Fase: Plan para aprobar/);
  assert.match(out, /"plan aprobado"/);
});

test('plan sin línea PLAN: no aprobado y avisa', () => {
  const out = status(project(tasks(G1(' ', ' '))));
  assert.match(out, /Fase: Plan para aprobar/);
  assert.match(out, /no tiene la línea "- \[ \] PLAN/);
});

test('implementando CP 1', () => {
  const out = status(project(tasks(PLAN_OK + G1(' ', ' ') + G2(' ', ' '))));
  assert.match(out, /Fase: Implementando CP 1 de 2 — API de turnos\. Tareas: 0 de 1/);
  assert.match(out, /Checkpoints aprobados: 0 de 2/);
});

test('esperando aprobación del CP 1, prueba opcional', () => {
  const out = status(project(tasks(PLAN_OK + G1('x', ' ') + G2(' ', ' '))));
  assert.match(out, /Fase: Esperando tu aprobación del CP 1 de 2/);
  assert.match(out, /la prueba es opcional/);
  assert.match(out, /"CP 1 aprobado"/);
});

test('implementando CP 2 tras aprobar el 1', () => {
  const out = status(project(tasks(PLAN_OK + G1('x', 'x') + G2(' ', ' '))));
  assert.match(out, /Fase: Implementando CP 2 de 2 — Pantalla de turnos/);
  assert.match(out, /Checkpoints aprobados: 1 de 2/);
});

test('esperando aprobación del CP 2, prueba obligatoria', () => {
  const out = status(project(tasks(PLAN_OK + G1('x', 'x') + G2('x', ' '))));
  assert.match(out, /Fase: Esperando tu aprobación del CP 2 de 2/);
  assert.match(out, /Probalo vos/);
});

test('listo para revisar', () => {
  const out = status(project(tasks(DONE)));
  assert.match(out, /Fase: Listo para revisar/);
  assert.match(out, /\/sbl-review/);
});

test('revisado, esperando la decisión del humano', () => {
  const out = status(project({ ...tasks(DONE), ...review(' ') }));
  assert.match(out, /Fase: Revisado: esperando tu decisión/);
});

test('corrigiendo', () => {
  const out = status(project({ ...tasks(DONE + FIX(' ', ' ')), ...review(' ') }));
  assert.match(out, /Fase: Corrigiendo\. Tareas: 0 de 1/);
  assert.match(out, /Checkpoints aprobados: 2 de 2/);
});

test('esperando aprobación de las correcciones', () => {
  const out = status(project({ ...tasks(DONE + FIX('x', ' ')), ...review(' ') }));
  assert.match(out, /Fase: Esperando tu aprobación del grupo Correcciones/);
  assert.match(out, /"correcciones aprobadas"/);
});

test('correcciones aprobadas: falta verificarlas', () => {
  const out = status(project({ ...tasks(DONE + FIX('x', 'x')), ...review(' ') }));
  assert.match(out, /Fase: Correcciones aprobadas/);
  assert.match(out, /"revisión aprobada"/);
});

test('revisión aprobada sin correcciones', () => {
  const out = status(project({ ...tasks(DONE), ...review('x') }));
  assert.match(out, /Fase: Revisión aprobada/);
  assert.match(out, /descripción del PR/);
});

test('revisión aprobada después de corregir', () => {
  const out = status(project({ ...tasks(DONE + FIX('x', 'x')), ...review('x') }));
  assert.match(out, /Fase: Revisión aprobada/);
});

test('casilla con espacios cuenta como tildada, como en OpenSpec', () => {
  const out = status(project(tasks(PLAN_OK + G1(' x', 'X ') + G2(' ', ' '))));
  assert.match(out, /Fase: Implementando CP 2 de 2/);
});

test('cambio sin escenarios con skip_specs: pasa al análisis para aprobar', () => {
  const out = status(project({
    [`${C}/.openspec.yaml`]: 'schema: spec-driven\nskip_specs: true\n',
    [`${C}/proposal.md`]: ANALISIS(' '),
  }));
  assert.match(out, /Fase: Análisis para aprobar/);
});

test('una revisión sin aprobar con implementación pendiente avisa sin cambiar la fase', () => {
  const root = project({ ...tasks(PLAN_OK + G1('x', ' ')), ...review(' ') });
  const out = status(root);
  assert.match(out, /Esperando tu aprobación del CP 1/);
  assert.match(out, /review.md.*desactualizada/);
  assert.equal(readFileSync(join(root, C, 'review.md'), 'utf8'), review(' ')[`${C}/review.md`]);
});

test('las correcciones pendientes son compatibles con una revisión abierta', () => {
  const out = status(project({ ...tasks(DONE + FIX(' ', ' ')), ...review(' ') }));
  assert.match(out, /Corrigiendo/);
  assert.doesNotMatch(out, /desactualizada/);
});

test('la sección "Workflow follow-up" de OpenSpec no cuenta como grupo', () => {
  const out = status(project(tasks(`${DONE}\n## Workflow follow-up\n\n- Archivar el cambio.\n`)));
  assert.match(out, /Fase: Listo para revisar/);
});

test('grupo sin línea de checkpoint: avisa', () => {
  const out = status(project(tasks(`${PLAN_OK}## Grupo 1 — API\n- [ ] 1.1 Endpoint\n`)));
  assert.match(out, /no tiene línea de CHECKPOINT/);
});

for (const [name, body, extra, detail] of [
  ['plan sin grupos', PLAN_OK, {}, /no tiene grupos/],
  ['tarea reabierta', PLAN_OK + G1(' ', 'x'), {}, /tasks.md:2 .*tareas pendientes/],
  ['sin checkpoint', PLAN_OK + '## API\n- [x] Crear endpoint', {}, /no tiene línea de CHECKPOINT/],
  ['sin tareas', PLAN_OK + '## API\n- [x] CHECKPOINT 1', {}, /no tiene tareas/],
  ['grupo final vacío', DONE + '## 3. Pendiente', {}, /CP 3 de 3.*no tiene tareas/],
  ['aprobación fuera de orden', PLAN_OK + G1('x', ' ') + G2('x', 'x'), {}, /anterior sin aprobar/],
  ['checkpoint equivocado', PLAN_OK + G2('x', 'x'), {}, /debe tener CHECKPOINT 1/],
  ['duplicado', DONE + '- [x] CHECKPOINT 2', {}, /repite el CHECKPOINT/],
  ['correcciones sin revisión', DONE + FIX(' ', ' '), {}, /falta review.md/],
  ['correcciones pendientes', DONE + FIX('x', ' '), review('x'), /REVISIÓN aprobada/],
  ['corrección reabierta', DONE + FIX(' ', 'x'), review('x'), /Correcciones.*tareas pendientes/],
  ['implementación reabierta', PLAN_OK + G1(' ', ' '), review('x'), /REVISIÓN aprobada/],
]) {
  test('estado inconsistente: ' + name, () => {
    const root = project({ ...tasks(body), ...extra });
    const out = status(root);
    assert.match(out, /Fase: Estado inconsistente/);
    assert.match(out, detail);
    assert.doesNotMatch(out, /Listo para revisar|archiva el cambio|decile "CP/);
    assert.equal(readFileSync(join(root, C, 'tasks.md'), 'utf8'), body);
  });
}

test('un título que menciona correcciones sigue siendo un checkpoint normal', () => {
  const out = status(project(tasks(PLAN_OK + G1(' ', ' ').replace('API de turnos', 'Correcciones de formato'))));
  assert.match(out, /Implementando CP 1 de 1 — Correcciones de formato/);
});

test('propuesta con encabezados traducidos: avisa', () => {
  const out = status(project({ ...planned, [`${C}/proposal.md`]: `# Propuesta\n\n## Por qué\n\nx\n\n## What Changes\n\n- y\n\n- [x] ANÁLISIS — aprobado por el humano\n` }));
  assert.match(out, /no tiene "## Why": los encabezados de OpenSpec van en inglés/);
});

test('rama distinta del cambio: propone crear la rama con su nombre', () => {
  const root = project(planned);
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  assert.match(status(root), /estás en la rama main\. El cambio va en su propia rama: `git switch -c turnos`/);
});

test('rama con el nombre del cambio: no avisa', () => {
  const root = project(planned);
  spawnSync('git', ['init', '-q', '-b', 'turnos'], { cwd: root });
  const out = status(root);
  assert.doesNotMatch(out, /propia rama/);
  assert.match(out, /Git: rama turnos/);
});

test('la rama usa el nombre completo del cambio numerado', () => {
  const files = {
    'openspec/changes/archive/2026-12-20-006-login/proposal.md': '',
    'openspec/changes/007-turnos/proposal.md': '',
  };
  const wrong = project(files);
  spawnSync('git', ['init', '-q', '-b', 'turnos'], { cwd: wrong });
  assert.match(status(wrong), /git switch -c 007-turnos/);
  const root = project(files);
  spawnSync('git', ['init', '-q', '-b', '007-turnos'], { cwd: root });
  const out = status(root);
  assert.match(out, /Git: rama 007-turnos/);
  assert.doesNotMatch(out, /propia rama|numeración/);
});

test('un cambio abierto sin el número esperado conserva su fase y recibe un aviso', () => {
  for (const name of ['turnos', '7-turnos', '006-turnos', '008-turnos', '007-']) {
    const out = session(project({
      'openspec/changes/archive/2026-12-20-006-login/proposal.md': '',
      [`openspec/changes/${name}/proposal.md`]: '',
    }));
    assert.match(out, /Fase: Analizando/);
    assert.match(out, /Ojo: .*numeración.*007-<nombre>/);
    assert.doesNotMatch(out, /\/openspec-propose/);
  }
});

test('documentos del proyecto sin completar: avisa cuáles faltan', () => {
  const out = status(project({
    'docs/PRODUCT.md': '# Producto\n\n<!-- sbl:sin-completar: borrá esta línea. -->\n',
    'docs/CONVENTIONS.md': '# Convenciones\n\nkebab-case.\n',
  }));
  assert.match(out, /falta completar docs\/PRODUCT\.md\. Los escribe el humano/);
  assert.doesNotMatch(out, /CONVENTIONS\.md/);
});

test('dos cambios abiertos: avisa que la regla es uno a la vez', () => {
  const out = status(project({ ...planned, 'openspec/changes/otro/proposal.md': '# Otro' }));
  assert.match(out, /hay 2 cambios abiertos/);
});

test('modo sesión: incluye el aviso de inicio sin certificar el guard', () => {
  const out = session(project(planned));
  assert.match(out, /^\[spec-build-lab\] Estado de inicio\./);
  assert.match(out, /sólo explorá/);
});

test('modo sesión sin cambios abiertos: no le pide al agente que sólo explore', () => {
  const out = session(project({}));
  assert.match(out, /No hay ningún cambio abierto/);
  assert.match(out, /Siguiente: .*001-<nombre>/);
  assert.doesNotMatch(out, /Último cerrado:/);
  assert.doesNotMatch(out, /sólo explorá/);
});

test('si algo falla, igual imprime el aviso de inicio', () => {
  const root = project(planned);
  mkdirSync(join(root, C, 'tasks.md'));
  const out = session(root);
  assert.match(out, /^\[spec-build-lab\] Estado de inicio\./);
  assert.match(out, /No pude leer el estado/);
  assert.match(out, /sólo explorá/);
});
