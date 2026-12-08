#!/usr/bin/env node
// spec-build-lab: sbl-status.
//
// Muestra en qué fase está el cambio abierto y cuál es el próximo paso.
// El estado sale de los archivos del cambio (openspec/changes/<nombre>/),
// nunca de los commits: el humano commitea cuando quiere.
//
// Uso:
//   node .sbl/status.mjs              estado para el humano
//   node .sbl/status.mjs --session    lo mismo, como JSON para el hook de inicio de sesión
//   node .sbl/status.mjs --root <dir> proyecto a leer (por defecto, el de este script)
//
// Fases, en orden. Cada aprobación del humano es una casilla que el agente tilda
// sólo cuando el humano dice la frase:
//   1. Analizando: faltan proposal.md o los escenarios (specs/).
//   2. Análisis para aprobar: "- [ ] ANÁLISIS" de proposal.md sin tildar ("análisis aprobado").
//   3. Planificando: falta tasks.md.
//   4. Plan para aprobar: "- [ ] PLAN" de tasks.md sin tildar ("plan aprobado").
//   5. Implementando CP N: el primer grupo sin aprobar tiene tareas sin tildar.
//   6. Esperando aprobación del CP N: todo tildado menos su CHECKPOINT ("CP N aprobado").
//   7. Listo para revisar: todos los checkpoints tildados y no hay review.md.
//   8. Revisado: hay review.md y todavía no hay grupo "## Correcciones".
//   9. Corrigiendo / esperando aprobación de las correcciones (es un checkpoint más).
//  10. Correcciones aprobadas: Claude las verifica y el humano aprueba la revisión.
//  11. Revisión aprobada: "- [ ] REVISIÓN" de review.md tildada. Se archiva.
//   Cerrado: el cambio está en openspec/changes/archive/.
//
// Nunca falla: si algo sale mal, igual imprime la línea de hooks activos y el error.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HEADER = '[spec-build-lab] Hooks activos.';

const args = process.argv.slice(2);
const session = args.includes('--session');
const rootArg = args.indexOf('--root');
const root = rootArg >= 0 ? args[rootArg + 1] : dirname(dirname(fileURLToPath(import.meta.url)));

// Igual que OpenSpec: sólo una x (con o sin espacios) cuenta como hecha.
const BOX = /^\s*[-*]\s+\[([^\]]*)\]\s+(.*)$/;
const isChecked = (mark) => mark.trim().toLowerCase() === 'x';

// --- Lectura de tasks.md -----------------------------------------------------

export function parseTasks(text) {
  const plan = { found: false, done: false };
  const groups = [];
  let current = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^##\s+(.*)$/);
    if (heading) {
      const title = heading[1].trim();
      const flag = title.match(/\(\s*prueba humana:\s*(s[ií]|no)\s*\)/i);
      current = {
        title: title
          .replace(/\s*\(\s*prueba humana:[^)]*\)\s*$/i, '')
          .replace(/^(grupo\s+\w+\s*[—–:.-]\s*|\d+[.)]\s*)/i, '')
          .trim(),
        humanTest: flag ? /^s/i.test(flag[1]) : null,
        fixes: /correcciones/i.test(title),
        tasks: 0,
        done: 0,
        checkpoint: null,
      };
      groups.push(current);
      continue;
    }
    const box = line.match(BOX);
    if (!box) continue;
    const [, mark, label] = box;
    if (/^PLAN\b/.test(label)) {
      plan.found = true;
      plan.done = isChecked(mark);
    } else if (current && /^CHECKPOINT\b/.test(label)) {
      current.checkpoint = isChecked(mark);
    } else if (current) {
      current.tasks += 1;
      if (isChecked(mark)) current.done += 1;
    }
  }
  return { plan, groups: groups.filter((g) => g.tasks > 0 || g.checkpoint !== null) };
}

// --- Fase de un cambio -------------------------------------------------------

function hasSpecs(dir) {
  if (!existsSync(dir)) return false;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && hasSpecs(join(dir, entry.name))) return true;
    if (entry.isFile() && entry.name.endsWith('.md')) return true;
  }
  return false;
}

const groupLabel = (g, i, total) => {
  const name = g.fixes ? 'Correcciones' : `CP ${i + 1} de ${total}`;
  const title = g.fixes || !g.title ? '' : ` — ${g.title}`;
  return `${name}${title}`;
};

// Busca la casilla "- [ ] <PALABRA> ..." en un archivo. null si no está.
function approval(path, word) {
  if (!existsSync(path)) return null;
  const re = new RegExp(`^${word}\\b`, 'i');
  const box = readFileSync(path, 'utf8')
    .split('\n')
    .map((l) => l.match(BOX))
    .find((m) => m && re.test(m[2]));
  return box ? isChecked(box[1]) : null;
}

// Un cambio sin cambio de comportamiento declara skip_specs: true y no lleva escenarios.
function skipsSpecs(dir) {
  const meta = join(dir, '.openspec.yaml');
  return existsSync(meta) && /^skip_specs:\s*true\s*$/m.test(readFileSync(meta, 'utf8'));
}

export function changeState(dir) {
  const notes = [];
  const state = (phase, detail, next, progress = null) => ({ phase, detail, next, progress, notes });

  // Análisis: propuesta + escenarios.
  const missing = [];
  const proposalPath = join(dir, 'proposal.md');
  if (!existsSync(proposalPath)) missing.push('la propuesta (proposal.md)');
  if (!hasSpecs(join(dir, 'specs')) && !skipsSpecs(dir)) missing.push('los escenarios (specs/)');
  if (missing.length) {
    return state('Analizando', `Falta ${missing.join(' y ')}.`, 'Seguí el análisis con Claude Code.');
  }
  const analysis = approval(proposalPath, 'AN[ÁA]LISIS');
  if (analysis === null) notes.push('proposal.md no tiene la línea "- [ ] ANÁLISIS — aprobado por el humano".');
  // `openspec validate` no detecta estos encabezados traducidos; sin ellos, OpenSpec no lee la propuesta.
  const proposal = readFileSync(proposalPath, 'utf8');
  const lost = ['## Why', '## What Changes'].filter((h) => !new RegExp(`^${h}\\s*$`, 'm').test(proposal));
  if (lost.length) notes.push(`proposal.md no tiene ${lost.map((h) => `"${h}"`).join(' ni ')}: los encabezados de OpenSpec van en inglés.`);
  if (!analysis) {
    return state(
      'Análisis para aprobar',
      'La propuesta y los escenarios están escritos.',
      'Leé la propuesta y los escenarios. Pedí los cambios que quieras; cuando esté bien, decile a Claude Code "análisis aprobado".',
    );
  }

  // Plan: design.md + tasks.md.
  const tasksPath = join(dir, 'tasks.md');
  if (!existsSync(tasksPath)) {
    return state('Planificando', 'Falta el plan (tasks.md).', 'Claude Code escribe el plan por checkpoints.');
  }
  const { plan, groups } = parseTasks(readFileSync(tasksPath, 'utf8'));
  const work = groups.filter((g) => !g.fixes);
  const fixes = groups.filter((g) => g.fixes).at(-1) ?? null;
  for (const [i, g] of work.entries()) {
    if (g.checkpoint === null) notes.push(`El ${groupLabel(g, i, work.length)} no tiene línea de CHECKPOINT.`);
  }
  if (fixes && fixes.checkpoint === null) notes.push('El grupo Correcciones no tiene línea de CHECKPOINT.');
  if (!work.length) notes.push('tasks.md no tiene grupos (títulos "## …").');
  const approved = work.filter((g) => g.checkpoint === true).length;
  const progress = work.length ? `Checkpoints aprobados: ${approved} de ${work.length}.` : null;

  if (!plan.found) notes.push('tasks.md no tiene la línea "- [ ] PLAN — aprobado por el humano".');
  if (!plan.done) {
    return state(
      'Plan para aprobar',
      'El plan está escrito.',
      'Leé los checkpoints de tasks.md (con su prueba humana) y resolvé las dudas del agente. Cuando esté bien, decile "plan aprobado".',
      progress,
    );
  }

  // Un grupo: implementando o esperando aprobación.
  const groupState = (g, label, short) => {
    const test = g.humanTest === true ? ' (prueba humana: sí)' : g.humanTest === false ? ' (prueba humana: no)' : '';
    if (g.done < g.tasks) {
      return state(
        g.fixes ? 'Corrigiendo' : `Implementando ${label}`,
        `Tareas: ${g.done} de ${g.tasks} tildadas${test}.`,
        `Codex ${g.fixes ? 'aplica las correcciones' : `implementa el ${short}`}, corre los tests y frena para tu aprobación.`,
        progress,
      );
    }
    const phrase = g.fixes ? '"correcciones aprobadas"' : `"${short} aprobado"`;
    return state(
      `Esperando tu aprobación del ${g.fixes ? 'grupo Correcciones' : label}`,
      `Todas las tareas tildadas${test}.`,
      g.humanTest === true
        ? `Probalo vos (o pedile al agente la prueba funcional). Si está bien, decile ${phrase}.`
        : `Leé la entrega del agente; la prueba es opcional. Si está bien, decile ${phrase}.`,
      progress,
    );
  };

  const index = work.findIndex((g) => g.checkpoint !== true);
  if (index >= 0) {
    const label = groupLabel(work[index], index, work.length);
    return groupState(work[index], label, `CP ${index + 1}`);
  }

  // Revisión.
  const reviewPath = join(dir, 'review.md');
  if (!existsSync(reviewPath)) {
    return state(
      'Listo para revisar',
      'Todos los checkpoints están aprobados.',
      'Abrí una sesión nueva de Claude Code y corré /sbl-review.',
      progress,
    );
  }
  const review = approval(reviewPath, 'REVISI[ÓO]N');
  if (review === null) notes.push('review.md no tiene la línea "- [ ] REVISIÓN — aprobada por el humano".');
  if (review) {
    return state(
      'Revisión aprobada',
      'Nada pendiente.',
      'Claude Code archiva el cambio (/openspec-archive-change) y te propone la descripción del PR.',
      progress,
    );
  }
  if (!fixes) {
    return state(
      'Revisado: esperando tu decisión',
      'review.md está escrito.',
      'Leé review.md y decile a Claude Code qué está bien y qué corregir. Si no hay nada que corregir, decile "revisión aprobada".',
      progress,
    );
  }
  if (fixes.checkpoint !== true) return groupState(fixes, 'Correcciones', 'Correcciones');
  return state(
    'Correcciones aprobadas',
    'Falta verificarlas.',
    'Claude Code verifica sólo las correcciones y lo anota en review.md. Si está bien, decile "revisión aprobada".',
    progress,
  );
}

// --- Proyecto ----------------------------------------------------------------

function listChanges(changesDir) {
  if (!existsSync(changesDir)) return [];
  return readdirSync(changesDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== 'archive' && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
}

// OpenSpec nombra las carpetas archivadas AAAA-MM-DD-<cambio>, así que el orden
// por nombre es el de archivo. La fecha de modificación no sirve: el archivo
// mueve la carpeta sin cambiarla y un clone o un checkout la reescriben.
function lastArchived(changesDir) {
  const dir = join(changesDir, 'archive');
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();
  return names[0] ?? null;
}

function gitInfo(cwd) {
  try {
    const opts = { cwd, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] };
    const branch = execFileSync('git', ['branch', '--show-current'], opts).trim();
    const changed = execFileSync('git', ['status', '--porcelain'], opts).split('\n').filter(Boolean).length;
    const files = changed === 1 ? '1 archivo' : `${changed} archivos`;
    return { branch, line: `Git: rama ${branch || '(sin rama)'}, ${changed ? `${files} sin commitear` : 'sin cambios'} (sólo informativo).` };
  } catch {
    return null;
  }
}

// Devuelve las líneas del estado y los cambios abiertos.
export function report(projectRoot) {
  const lines = [];
  const changesDir = join(projectRoot, 'openspec', 'changes');
  if (!existsSync(join(projectRoot, 'openspec'))) {
    lines.push('OpenSpec no está inicializado en este proyecto. Corré el install.sh de spec-build-lab.');
    return { lines, active: [] };
  }

  const active = listChanges(changesDir);
  if (!active.length) {
    const last = lastArchived(changesDir);
    lines.push('No hay ningún cambio abierto.');
    if (last) lines.push(`Último cerrado: ${last}.`);
    lines.push('Siguiente: explorá la próxima idea con Claude Code y, cuando esté clara, /openspec-propose.');
  }

  for (const name of active) {
    const s = changeState(join(changesDir, name));
    lines.push(`Cambio: ${name} (${relative(projectRoot, join(changesDir, name))}/)`);
    lines.push(`Fase: ${s.phase}. ${s.detail}`);
    if (s.progress) lines.push(s.progress);
    lines.push(`Siguiente: ${s.next}`);
    for (const note of s.notes) lines.push(`Ojo: ${note}`);
    if (active.length > 1) lines.push('');
  }
  if (active.length > 1) {
    lines.push(`Ojo: hay ${active.length} cambios abiertos y la regla es uno a la vez. Cerrá o archivá los que sobran.`);
  }

  // Documentos del proyecto que el humano todavía no completó.
  const pendingDocs = ['docs/PRODUCT.md', 'docs/CONVENTIONS.md', 'docs/UI.md']
    .filter((rel) => existsSync(join(projectRoot, rel)) && readFileSync(join(projectRoot, rel), 'utf8').includes('sbl:sin-completar'));
  if (pendingDocs.length) {
    lines.push(`Ojo: falta completar ${pendingDocs.join(', ')}. Los escribe el humano; mientras tanto, el agente pregunta en lugar de suponer su contenido.`);
  }

  const git = gitInfo(projectRoot);
  // Cada cambio va en su rama, con el mismo nombre que su carpeta en OpenSpec.
  if (git && active.length === 1 && git.branch !== active[0]) {
    lines.push(`Ojo: estás en la rama ${git.branch || '(sin rama)'}. El cambio va en su propia rama: \`git switch -c ${active[0]}\` (lo que no commiteaste pasa a la rama nueva), o \`git switch ${active[0]}\` si ya existe.`);
  }
  if (git) lines.push(git.line);
  return { lines, active };
}

function main() {
  let lines;
  let active = null;
  try {
    ({ lines, active } = report(root));
  } catch (err) {
    lines = [`No pude leer el estado del cambio: ${err.message}`];
  }
  const out = [];
  if (session) {
    out.push(`${HEADER} Estado del proyecto:`);
    out.push(...lines.map((l) => (l ? `  ${l}` : l)));
    out.push('');
    out.push('Para el agente: en tu primer mensaje, mostrale al humano la fase y el siguiente paso.');
    // Sin cambios abiertos no hay nada que proteger. Si no se pudo leer el
    // estado, se avisa igual.
    if (active === null || active.length) {
      out.push('Si el pedido no es sobre el cambio abierto, sólo explorá: no escribas nada hasta que ese cambio esté archivado.');
    }
    // Codex rechaza la salida de SessionStart si no es JSON válido (un texto que
    // empieza con "[" lo intenta leer como JSON). Claude Code acepta el mismo formato.
    const context = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: out.join('\n') } };
    process.stdout.write(`${JSON.stringify(context)}\n`);
    return;
  }
  out.push(...lines);
  process.stdout.write(`${out.join('\n')}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
