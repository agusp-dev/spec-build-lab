// Tests del instalador. Correr con: node --test tests/
// Usan --skip-openspec para no descargar nada; la instalación de OpenSpec se
// prueba a mano en un proyecto descartable.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const repo = new URL('..', import.meta.url).pathname;
const installer = join(repo, 'install.sh');
const block = (text) => text.slice(text.indexOf('<!-- harness:start -->'), text.indexOf('<!-- harness:end -->'));

function project(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sbl-install-'));
  spawnSync('git', ['init', '-q'], { cwd: root });
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

function install(root) {
  const run = spawnSync(installer, [root, '--skip-openspec'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  return run.stdout;
}

const file = (root, rel) => readFileSync(join(root, rel), 'utf8');
const harness = (rel) => readFileSync(join(repo, 'harness', rel), 'utf8');

test('primera instalación: copia todo y pide aprobar los hooks en Codex', () => {
  const root = project();
  const out = install(root);
  for (const rel of ['.sbl/guard.mjs', '.sbl/status.mjs', '.claude/settings.json', '.codex/hooks.json',
    '.codex/config.toml', 'openspec/config.yaml', '.claude/skills/sbl-review/SKILL.md',
    '.agents/skills/sbl-review/SKILL.md', '.agents/skills/sbl-migration/SKILL.md',
    '.claude/skills/sbl-release/SKILL.md', '.agents/skills/sbl-release/SKILL.md', '.sbl/manifest.json']) {
    assert.ok(existsSync(join(root, rel)), rel);
  }
  assert.equal(file(root, 'AGENTS.md'), harness('AGENTS.md'));
  assert.equal(file(root, 'CLAUDE.md'), '@AGENTS.md\n');
  assert.match(out, /\/hooks/);
  assert.match(out, /## Project/);
});

test('segunda instalación sin cambios: no toca nada ni pide los hooks', () => {
  const root = project();
  install(root);
  const out = install(root);
  assert.match(out, /ya estaban al día/);
  assert.doesNotMatch(out, /\/hooks/);
});

test('actualización: reemplaza un archivo que nadie editó', () => {
  const root = project();
  install(root);
  // Simula que la versión anterior del harness tenía otro guard.
  const manifest = JSON.parse(file(root, '.sbl/manifest.json'));
  writeFileSync(join(root, '.sbl/guard.mjs'), '// guard viejo\n');
  manifest.files['.sbl/guard.mjs'] = createHash('sha256').update('// guard viejo\n').digest('hex');
  writeFileSync(join(root, '.sbl/manifest.json'), JSON.stringify(manifest));
  const out = install(root);
  assert.equal(file(root, '.sbl/guard.mjs'), harness('.sbl/guard.mjs'));
  assert.doesNotMatch(out, /\/hooks/, 'Codex no pide reaprobar los hooks si sólo cambia un script');
});

test('actualización de .codex/hooks.json: pide volver a aprobar los hooks', () => {
  const root = project();
  install(root);
  const manifest = JSON.parse(file(root, '.sbl/manifest.json'));
  writeFileSync(join(root, '.codex/hooks.json'), '{}\n');
  manifest.files['.codex/hooks.json'] = createHash('sha256').update('{}\n').digest('hex');
  writeFileSync(join(root, '.sbl/manifest.json'), JSON.stringify(manifest));
  const out = install(root);
  assert.equal(file(root, '.codex/hooks.json'), harness('.codex/hooks.json'));
  assert.match(out, /\/hooks/);
});

test('archivo editado en el proyecto: no lo pisa y deja .sbl-new', () => {
  const root = project();
  install(root);
  writeFileSync(join(root, '.codex/config.toml'), 'sandbox_mode = "read-only"\n');
  const out = install(root);
  assert.equal(file(root, '.codex/config.toml'), 'sandbox_mode = "read-only"\n');
  assert.equal(file(root, '.codex/config.toml.sbl-new'), harness('.codex/config.toml'));
  assert.match(out, /no los reemplacé/);
  // La edición sigue protegida en la instalación siguiente.
  install(root);
  assert.equal(file(root, '.codex/config.toml'), 'sandbox_mode = "read-only"\n');
});

test('archivo propio que ya existía antes del harness: no lo pisa', () => {
  const root = project({ '.claude/settings.json': '{ "model": "opus" }\n' });
  install(root);
  assert.equal(file(root, '.claude/settings.json'), '{ "model": "opus" }\n');
  assert.ok(existsSync(join(root, '.claude/settings.json.sbl-new')));
});

test('AGENTS.md propio sin bloque: agrega el bloque arriba y conserva el contenido', () => {
  const root = project({ 'AGENTS.md': '# Mi proyecto\n\nUsá pnpm.\n' });
  install(root);
  const text = file(root, 'AGENTS.md');
  assert.ok(text.startsWith('<!-- harness:start -->'));
  assert.match(text, /# Mi proyecto\n\nUsá pnpm\.\n$/);
});

test('AGENTS.md: actualiza sólo el bloque y nunca toca ## Project', () => {
  const root = project();
  install(root);
  const old = file(root, 'AGENTS.md')
    .replace('### Respuestas en consola', '### Respuestas viejas')
    .replace(/## Project\n.*$/s, '## Project\n\n- Comando de tests: npm test.\n');
  writeFileSync(join(root, 'AGENTS.md'), old);
  // Simula que el bloque viejo es el que instaló el harness.
  const manifest = JSON.parse(file(root, '.sbl/manifest.json'));
  const oldBlock = old.slice(old.indexOf('<!-- harness:start -->'), old.indexOf('<!-- harness:end -->') + '<!-- harness:end -->'.length);
  manifest.agentsBlock = createHash('sha256').update(oldBlock).digest('hex');
  writeFileSync(join(root, '.sbl/manifest.json'), JSON.stringify(manifest));
  install(root);
  const text = file(root, 'AGENTS.md');
  assert.equal(block(text), block(harness('AGENTS.md')));
  assert.match(text, /## Project\n\n- Comando de tests: npm test\.\n$/);
});

test('AGENTS.md con el bloque editado a mano: no lo pisa', () => {
  const root = project();
  install(root);
  const edited = file(root, 'AGENTS.md').replace('### Límites', '### Límites (editado)');
  writeFileSync(join(root, 'AGENTS.md'), edited);
  install(root);
  assert.equal(file(root, 'AGENTS.md'), edited);
  assert.ok(existsSync(join(root, 'AGENTS.md.sbl-new')));
});

test('CLAUDE.md propio: agrega @AGENTS.md arriba una sola vez', () => {
  const root = project({ 'CLAUDE.md': 'Respondé corto.\n' });
  install(root);
  install(root);
  assert.equal(file(root, 'CLAUDE.md'), '@AGENTS.md\n\nRespondé corto.\n');
});

test('documentos del proyecto: los crea vacíos, avisa y pide completarlos', () => {
  const root = project();
  const out = install(root);
  for (const rel of ['docs/PRODUCT.md', 'docs/CONVENTIONS.md', 'docs/UI.md']) {
    assert.equal(file(root, rel), readFileSync(join(repo, 'starter', rel), 'utf8'));
    assert.match(out, new RegExp(`· ${rel}: `));
  }
  assert.match(out, /Documentos del proyecto creados vacíos/);
  assert.match(out, /Completá docs\/PRODUCT\.md, docs\/CONVENTIONS\.md, docs\/UI\.md/);
});

test('documentos del proyecto: nunca pisa lo que escribió el humano', () => {
  const root = project({ 'docs/PRODUCT.md': '# Producto\n\nTurnos para consultorios.\n' });
  install(root);
  writeFileSync(join(root, 'docs/CONVENTIONS.md'), '# Convenciones\n\nkebab-case.\n');
  const out = install(root);
  assert.equal(file(root, 'docs/PRODUCT.md'), '# Producto\n\nTurnos para consultorios.\n');
  assert.equal(file(root, 'docs/CONVENTIONS.md'), '# Convenciones\n\nkebab-case.\n');
  assert.doesNotMatch(out, /creados vacíos/);
  assert.match(out, /Completá docs\/UI\.md y borrá/, 'UI.md sigue sin completar');
});

test('documentos del proyecto: si el humano borró UI.md, no lo vuelve a crear', () => {
  const root = project();
  install(root);
  rmSync(join(root, 'docs/UI.md'));
  install(root);
  assert.ok(!existsSync(join(root, 'docs/UI.md')));
});

test('rechaza una carpeta que no es repositorio de git', () => {
  const root = mkdtempSync(join(tmpdir(), 'sbl-install-'));
  const run = spawnSync(installer, [root, '--skip-openspec'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /git init/);
});

test('rechaza una subcarpeta del repositorio', () => {
  const root = project({ 'apps/api/x.txt': 'x' });
  const run = spawnSync(installer, [join(root, 'apps/api'), '--skip-openspec'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /raíz del repositorio/);
});
