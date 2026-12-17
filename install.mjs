// spec-build-lab: instalador. Lo llama install.sh.
//
// La primera vez instala; las siguientes actualizan sólo los archivos del harness.
// Nunca pisa en silencio un archivo editado en el proyecto: muestra la diferencia
// y pregunta. Si no se reemplaza, deja la versión nueva al lado, como <archivo>.sbl-new.
//
// Opciones:
//   [ruta]            carpeta del proyecto (por defecto, la actual)
//   --skip-openspec   no instala ni actualiza OpenSpec (para los tests del harness)

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { hookWarnings } from './harness/.sbl/status.mjs';

const OPENSPEC_VERSION = '2.1.1';
const OPENSPEC_PKG = '@fission-ai/openspec';
const START = '<!-- harness:start -->';
const END = '<!-- harness:end -->';
const MANIFEST = '.sbl/manifest.json';
// Si cambian, Codex puede pedir aprobar los hooks de nuevo.
// Codex pide aprobar los hooks otra vez sólo si cambia este archivo; si cambian
// los scripts que llama, la aprobación sigue valiendo (probado en Codex 0.169).
const CODEX_HOOKS = '.codex/hooks.json';
// Documentos del proyecto: el instalador los crea vacíos, con un comentario que
// explica qué va, y nunca los vuelve a tocar. Los completa el humano.
const PENDING_MARK = 'sbl:sin-completar';
const PROJECT_DOCS = {
  'docs/PRODUCT.md': 'para qué existe el producto, sus usuarios y reglas de negocio',
  'docs/CONVENTIONS.md': 'el stack y cómo se escribe el código',
  'docs/UI.md': 'cómo se ve la interfaz (si el proyecto no tiene, borralo)',
};

const repo = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const skipOpenspec = args.includes('--skip-openspec');
const project = resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const { version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
const interactive = process.stdin.isTTY && process.stdout.isTTY;

const sha = (text) => createHash('sha256').update(text).digest('hex');
const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const say = (text = '') => process.stdout.write(`${text}\n`);

function write(rel, content) {
  const path = join(project, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function run(cmd, cmdArgs, { quiet = false } = {}) {
  const env = { ...process.env, OPENSPEC_TELEMETRY: '0' };
  const result = spawnSync(cmd, cmdArgs, { cwd: project, env, stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = quiet ? `\n${result.stderr || result.stdout}` : '';
    throw new Error(`Falló: ${cmd} ${cmdArgs.join(' ')}${detail}`);
  }
  return result.stdout;
}

function fail(message) {
  process.stderr.write(`\n${message}\n`);
  process.exit(1);
}

// --- Chequeos previos --------------------------------------------------------

function checkProject() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 20)) {
    fail(`spec-build-lab necesita Node.js 22.20.0 o más nuevo (tenés ${process.versions.node}).`);
  }
  if (!existsSync(project)) fail(`No existe la carpeta ${project}.`);
  if (realpathSync(project) === realpathSync(repo)) fail('Esta es la carpeta del harness. Corré el instalador desde la carpeta de tu proyecto.');
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: project, encoding: 'utf8' });
  if (top.status !== 0) {
    fail(`${project} no es un repositorio de git. Crealo con "git init" y volvé a correr el instalador.`);
  }
  if (realpathSync(top.stdout.trim()) !== realpathSync(project)) {
    fail(`El harness se instala en la raíz del repositorio (${top.stdout.trim()}), no en una subcarpeta.`);
  }
}

// --- OpenSpec ----------------------------------------------------------------

function missingOpenspecSkills() {
  const core = ['propose', 'explore', 'apply-change', 'update-change', 'sync-specs', 'archive-change'];
  return ['.agents', '.claude'].flatMap((agent) => core
    .map((name) => join(agent, 'skills', 'openspec-' + name, 'SKILL.md'))
    .filter((rel) => !read(join(project, rel))?.trim()));
}

function installOpenspec(hadOpenspecDir) {
  const pkgPath = join(project, 'package.json');
  if (!existsSync(pkgPath)) {
    write('package.json', `${JSON.stringify({ name: basename(project), private: true }, null, 2)}\n`);
    say('· Creé package.json.');
  }
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const declared = pkg.devDependencies?.[OPENSPEC_PKG] ?? pkg.dependencies?.[OPENSPEC_PKG];
  const installedPath = join(project, 'node_modules', OPENSPEC_PKG, 'package.json');
  const installed = JSON.parse(read(installedPath) ?? '{}').version;

  if (declared !== OPENSPEC_VERSION) {
    say(`· Instalando OpenSpec ${OPENSPEC_VERSION} en el proyecto…`);
    run('npm', ['install', '--save-dev', '--save-exact', `${OPENSPEC_PKG}@${OPENSPEC_VERSION}`]);
  } else if (installed !== OPENSPEC_VERSION) {
    say('· Instalando las dependencias del proyecto (falta la versión fijada de OpenSpec)…');
    run('npm', ['install']);
  }
  if (JSON.parse(read(installedPath) ?? '{}').version !== OPENSPEC_VERSION) {
    fail(`Falta OpenSpec ${OPENSPEC_VERSION} en node_modules.`);
  }

  run('npx', ['--no', 'openspec', 'config', 'set', 'telemetry.enabled', 'false'], { quiet: true });
  say('· Telemetría de OpenSpec apagada para tu usuario.');

  if (!hadOpenspecDir || missingOpenspecSkills().length) {
    say(hadOpenspecDir ? '· Reparando integraciones incompletas de OpenSpec…' : '· Inicializando OpenSpec para Claude Code y Codex…');
    run('npx', ['--no', 'openspec', 'init', '--tools', 'claude,codex', '--scope', 'project', '--profile', 'core', '--no-animation', '--no-copilot-cloud'], { quiet: true });
  } else if (declared !== OPENSPEC_VERSION) {
    say('· Actualizando las instrucciones de OpenSpec…');
    run('npx', ['--no', 'openspec', 'update'], { quiet: true });
  }
  const missing = missingOpenspecSkills();
  if (missing.length) fail(`Integración incompleta de OpenSpec. Faltan: ${missing.join(', ')}.`);
}

function checkOpenspecConfig() {
  const path = join(project, 'openspec', 'config.yaml');
  if (!existsSync(path)) return 'falta openspec/config.yaml';
  let parse;
  try {
    const fromOpenspec = createRequire(join(project, 'node_modules', OPENSPEC_PKG, 'package.json'));
    ({ parse } = fromOpenspec('yaml'));
  } catch {
    return null; // Sin OpenSpec instalado no se puede validar (por ejemplo, con --skip-openspec).
  }
  try {
    const config = parse(readFileSync(path, 'utf8'));
    if (!config || typeof config !== 'object' || !config.rules || !config.operations) {
      return 'openspec/config.yaml no tiene las reglas del harness (rules y operations)';
    }
    return null;
  } catch (err) {
    return `openspec/config.yaml tiene un error y OpenSpec lo va a ignorar: ${err.message.split('\n')[0]}`;
  }
}

// --- Archivos del harness ----------------------------------------------------

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? listFiles(path, base) : [relative(base, path)];
  });
}

function plannedFiles() {
  const files = [];
  for (const rel of listFiles(join(repo, 'harness'))) {
    if (rel === 'AGENTS.md' || rel === 'CLAUDE.md') continue;
    files.push({ dest: rel, content: readFileSync(join(repo, 'harness', rel), 'utf8') });
  }
  for (const rel of listFiles(join(repo, 'skills'))) {
    const content = readFileSync(join(repo, 'skills', rel), 'utf8');
    files.push({ dest: join('.claude', 'skills', rel), content });
    files.push({ dest: join('.agents', 'skills', rel), content });
  }
  return files;
}

// En 0.3 estas skills pasan al proyecto. El manifest nuevo sólo incluye
// plannedFiles(). No mover, renombrar ni completar las copias de cada agente.
function reportTransferredSkills(previous) {
  const paths = Object.keys(previous.files).filter((rel) =>
    /^\.(agents|claude)\/skills\/sbl-(migration|release)\//.test(rel) && existsSync(join(project, rel)));
  if (!paths.length) return;
  say('\nEstos archivos pasan al proyecto. Se conservan sin cambios y el harness deja de actualizarlos:');
  for (const path of paths) say(`  · ${path}`);
  say('En AGENTS.md, fuera del bloque del harness, agregá a ## Project las reglas que quieras mantener para ambos agentes.');
  if (paths.some((p) => p.includes('/sbl-migration/'))) {
    say('  · Para cambios de datos, seguí sbl-migration al planificar e implementar. En la revisión verificá la guía y el esquema.');
  }
  if (paths.some((p) => p.includes('/sbl-release/'))) {
    say('  · Cuando pida «prepará el pase a producción», seguí sbl-release.');
  }
  if (previous.version === '0.2.0') say('Tus copias conservan la versión instalada. Revisá las correcciones de 0.2.1 antes de usarlas.');
}

// Crea cada documento una sola vez: si el humano lo borró (por ejemplo, UI.md en
// un proyecto sin interfaz), no lo vuelve a crear. `done` sale del manifest.
function installProjectDocs(done) {
  const created = [];
  for (const rel of Object.keys(PROJECT_DOCS)) {
    if (done.includes(rel) || existsSync(join(project, rel))) continue;
    write(rel, readFileSync(join(repo, 'starter', rel), 'utf8'));
    created.push(rel);
  }
  return created;
}

function showDiff(current, next, label) {
  const tmp = mkdtempSync(join(tmpdir(), 'sbl-diff-'));
  writeFileSync(join(tmp, 'en-el-proyecto'), current);
  writeFileSync(join(tmp, 'del-harness'), next);
  say(`\n--- Diferencias en ${label} (- tu versión, + la del harness) ---`);
  spawnSync('git', ['--no-pager', 'diff', '--no-index', '--color=always', 'en-el-proyecto', 'del-harness'], { cwd: tmp, stdio: 'inherit' });
  rmSync(tmp, { recursive: true, force: true });
}

async function ask(question) {
  if (!interactive) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [s/N] `);
  rl.close();
  return /^s(i|í)?$/i.test(answer.trim());
}

// Decide qué hacer con un archivo: 'same' | 'write' | 'conflict'.
function decide(current, next, recordedHash, isNew) {
  if (current === null) return 'write';
  if (current === next) return 'same';
  if (isNew) return 'write'; // lo creó este mismo instalador (por ejemplo, openspec init).
  if (recordedHash && sha(current) === recordedHash) return 'write'; // nadie lo editó desde la última instalación.
  return 'conflict';
}

async function resolveConflict(rel, current, next, report) {
  showDiff(current, next, rel);
  if (await ask(`¿Reemplazo ${rel} con la versión del harness?`)) return true;
  write(`${rel}.sbl-new`, next);
  report.kept.push(rel);
  return false;
}

function harnessBlock() {
  const template = readFileSync(join(repo, 'harness', 'AGENTS.md'), 'utf8');
  return template.slice(template.indexOf(START), template.indexOf(END) + END.length);
}

async function installAgents(previous, existedBefore, report) {
  const rel = 'AGENTS.md';
  const block = harnessBlock();
  const current = read(join(project, rel));
  if (current === null) {
    write(rel, readFileSync(join(repo, 'harness', 'AGENTS.md'), 'utf8'));
    report.written.push(rel);
    return sha(block);
  }
  const start = current.indexOf(START);
  const end = current.indexOf(END);
  if (start < 0 || end < start) {
    write(rel, `${block}\n\n${current}`);
    report.written.push(`${rel} (agregué el bloque del harness arriba de tu contenido)`);
    return sha(block);
  }
  const currentBlock = current.slice(start, end + END.length);
  const replaced = current.slice(0, start) + block + current.slice(end + END.length);
  const action = decide(currentBlock, block, previous.agentsBlock, !existedBefore.has(rel));
  if (action === 'same') return sha(block);
  if (action === 'conflict') {
    showDiff(currentBlock, block, `${rel} (bloque del harness)`);
    if (!(await ask(`¿Reemplazo el bloque del harness en ${rel}?`))) {
      write(`${rel}.sbl-new`, replaced);
      report.kept.push(rel);
      return previous.agentsBlock ?? null;
    }
  }
  write(rel, replaced);
  report.written.push(rel);
  return sha(block);
}

function installClaude(report) {
  const rel = 'CLAUDE.md';
  const current = read(join(project, rel));
  if (current === null) {
    write(rel, '@AGENTS.md\n');
    report.written.push(rel);
  } else if (!/^@AGENTS\.md\s*$/m.test(current)) {
    write(rel, `@AGENTS.md\n\n${current}`);
    report.written.push(`${rel} (agregué la línea @AGENTS.md arriba de tu contenido)`);
  }
}

function ensureGitignore(report) {
  const current = read(join(project, '.gitignore')) ?? '';
  if (/^\/?node_modules\/?\s*$/m.test(current)) return;
  const sep = current && !current.endsWith('\n') ? '\n' : '';
  write('.gitignore', `${current}${sep}node_modules/\n`);
  report.written.push('.gitignore (agregué node_modules/)');
}

// --- Principal ---------------------------------------------------------------

async function main() {
  checkProject();
  const previous = JSON.parse(read(join(project, MANIFEST)) ?? '{"files":{}}');
  const files = plannedFiles();
  const existedBefore = new Set(
    [...files.map((f) => f.dest), 'AGENTS.md'].filter((rel) => existsSync(join(project, rel))),
  );
  const first = !previous.version;
  say(first ? `Instalando spec-build-lab ${version} en ${project}` : `Actualizando spec-build-lab ${previous.version} → ${version} en ${project}`);

  if (!skipOpenspec) installOpenspec(existsSync(join(project, 'openspec')));

  const report = { written: [], kept: [] };
  const manifest = { version, openspec: OPENSPEC_VERSION, files: {} };
  const hooksBefore = read(join(project, CODEX_HOOKS));

  for (const { dest, content } of files) {
    const current = read(join(project, dest));
    const action = decide(current, content, previous.files[dest], !existedBefore.has(dest));
    if (action === 'same' || action === 'write') {
      if (action === 'write') {
        write(dest, content);
        report.written.push(dest);
      }
      manifest.files[dest] = sha(content);
    } else if (await resolveConflict(dest, current, content, report)) {
      write(dest, content);
      report.written.push(dest);
      manifest.files[dest] = sha(content);
    } else if (previous.files[dest]) {
      manifest.files[dest] = previous.files[dest];
    }
  }
  manifest.agentsBlock = await installAgents(previous, existedBefore, report);
  installClaude(report);
  if (!skipOpenspec) ensureGitignore(report);
  const createdDocs = installProjectDocs(previous.docs ?? []);
  manifest.docs = Object.keys(PROJECT_DOCS).filter((rel) => (previous.docs ?? []).includes(rel) || existsSync(join(project, rel)));
  write(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

  const configProblem = checkOpenspecConfig();
  const hooksChanged = read(join(project, CODEX_HOOKS)) !== hooksBefore;

  say();
  if (report.written.length) {
    say('Archivos instalados o actualizados:');
    for (const rel of report.written) say(`  · ${rel}`);
  } else {
    say('Los archivos del harness ya estaban al día.');
  }
  if (report.kept.length) {
    say('\nEstos archivos tienen cambios tuyos y no los reemplacé. La versión del harness quedó al lado, como .sbl-new; combiná lo que quieras y borrá el .sbl-new:');
    for (const rel of report.kept) say(`  · ${rel}`);
  }
  reportTransferredSkills(previous);
  if (createdDocs.length) {
    say('\nDocumentos del proyecto creados vacíos. Los completás vos; cada uno explica en su comentario qué va:');
    for (const rel of createdDocs) say(`  · ${rel}: ${PROJECT_DOCS[rel]}`);
  }
  if (configProblem) say(`\nAtención: ${configProblem}.`);
  const warnings = hookWarnings(project);
  for (const warning of warnings) say(`\nAtención: ${warning}`);
  if (warnings.length) say('Revisá los archivos conservados y sus .sbl-new antes de usar los agentes. Verificá ambos hooks en /hooks.');

  say('\nQué tenés que hacer ahora:');
  let step = 1;
  if (first || hooksChanged) {
    say(`  ${step++}. Abrí Codex en este proyecto. Si pregunta si confiás en él, decile que sí.`);
    say(`  ${step++}. En Codex, escribí /hooks y aprobá los hooks de spec-build-lab. Sin eso, Codex trabaja sin el guard.`);
  }
  if (first) say(`  ${step++}. En "## Project" de AGENTS.md indicá las pruebas y los procedimientos propios del proyecto.`);
  const pendingDocs = Object.keys(PROJECT_DOCS).filter((rel) => read(join(project, rel))?.includes(PENDING_MARK));
  if (pendingDocs.length) {
    say(`  ${step++}. Completá ${pendingDocs.join(', ')} y borrá en cada uno la línea "${PENDING_MARK}". Mientras falten, los agentes te preguntan en lugar de suponer.`);
  }
  say(`  ${step++}. Revisá los cambios con git status y commitealos cuando quieras.`);
}

main().catch((err) => fail(err.message));
