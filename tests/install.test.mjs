// Tests del instalador. Correr con: npm test
// Las pruebas de copia usan --skip-openspec. La de reparación simula npx sin red.

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const repo = new URL('..', import.meta.url).pathname;
const installer = join(repo, 'install.sh');
const block = (text) => text.slice(text.indexOf('<!-- harness:start -->'), text.indexOf('<!-- harness:end -->'));

function project(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sbl-install-'));
  after(() => rmSync(root, { recursive: true, force: true }));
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
    '.agents/skills/sbl-review/SKILL.md', '.sbl/manifest.json']) {
    assert.ok(existsSync(join(root, rel)), rel);
  }
  assert.equal(file(root, 'AGENTS.md'), harness('AGENTS.md'));
  assert.equal(file(root, 'CLAUDE.md'), '@AGENTS.md\n');
  assert.match(out, /\/hooks/);
  assert.match(out, /## Project/);
});

test('los hooks vuelven a comprobar la versión de Node después de instalar', () => {
  const root = project();
  install(root);
  // Cada proceso simula el Node que encontró el agente en su PATH.
  const hook = (version, script, arg) => {
    const preload = `Object.defineProperty(process.versions, 'node', {value: '${version}'});`;
    const run = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload),
      `.sbl/${script}.mjs`, arg], {
      cwd: root, encoding: 'utf8', input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } }),
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout && JSON.parse(run.stdout).hookSpecificOutput;
  };
  for (const version of ['20.15.1', '22.19.0']) {
    const message = hook(version, 'status', '--session').additionalContext;
    assert.match(message, /Frená.*Node.js.*22\.20\.0/);
    assert.doesNotMatch(message, /Siguiente:/);
    for (const agent of ['claude', 'codex']) {
      const result = hook(version, 'guard', agent);
      assert.equal(result.permissionDecision, 'deny');
      assert.match(result.permissionDecisionReason, /Node.js.*22\.20\.0/);
    }
  }
  assert.equal(hook('22.20.0', 'guard', 'codex'), '');
  assert.doesNotMatch(hook('22.20.0', 'status', '--session').additionalContext, /incompatible/);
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
  after(() => rmSync(root, { recursive: true, force: true }));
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

test('acepta un enlace a la raíz del proyecto', () => {
  const root = project();
  const alias = root + '-link';
  symlinkSync(root, alias, 'dir');
  after(() => rmSync(alias, { force: true }));
  install(alias);
  assert.ok(existsSync(join(root, '.sbl/manifest.json')));
});

const agents = ['.agents', '.claude'];
const legacy = ['sbl-migration/SKILL.md', 'sbl-release/SKILL.md'];
const releaseCheck = 'sbl-release/scripts/check-release.mjs';

test('instalación nueva sin procedimientos operativos ni supuestos de stack', () => {
  const root = project();
  const out = install(root);
  assert.doesNotMatch(out, /sbl-(release|migration)/);
  for (const agent of agents) {
    for (const name of ['sbl-migration', 'sbl-release']) {
      assert.ok(!existsSync(join(root, agent, 'skills', name)));
    }
  }
  const manifest = JSON.parse(file(root, '.sbl/manifest.json'));
  assert.deepEqual(Object.keys(manifest.files).filter((f) => f.includes('/skills/')).sort(),
    agents.map((agent) => agent + '/skills/sbl-review/SKILL.md'));
  for (const rel of ['AGENTS.md', 'openspec/config.yaml', '.agents/skills/sbl-review/SKILL.md']) {
    assert.doesNotMatch(file(root, rel), /sbl-(release|migration)|Playwright|schema\.prisma|develop → main/);
  }
  assert.doesNotMatch(file(root, 'openspec/config.yaml'), /npm test/);
  assert.doesNotMatch(file(root, '.agents/skills/sbl-review/SKILL.md'), /npm test/);
});

for (const version of ['0.2.0', '0.2.1']) {
  test(`actualizar desde ${version} conserva skills, scripts y ediciones y cede la gestión una sola vez`, () => {
    const previous = { version, files: {} };
    const files = { 'docs/PRODUCT.md': 'Mi producto.', 'AGENTS.md': '## Project\n\nPruebas: dotnet test.\n' };
    for (const agent of agents) {
      for (const rel of version === '0.2.1' ? [...legacy, releaseCheck] : legacy) {
        const path = join(agent, 'skills', rel);
        const original = 'Original ' + rel;
        previous.files[path] = createHash('sha256').update(original).digest('hex');
        files[path] = agent === '.agents' ? original : 'Personalizado ' + rel;
      }
    }
    const root = project({ ...files, '.sbl/manifest.json': JSON.stringify(previous) });
    const out = install(root);
    assert.match(out, /pasan al proyecto/);
    assert.match(out, /## Project/);
    assert.match(out, /sbl-migration/);
    assert.match(out, /sbl-release/);
    const verify = () => {
      const manifest = JSON.parse(file(root, '.sbl/manifest.json'));
      assert.equal(manifest.version, JSON.parse(file(repo, 'package.json')).version);
      assert.equal(file(root, 'docs/PRODUCT.md'), files['docs/PRODUCT.md']);
      assert.ok(file(root, 'AGENTS.md').endsWith(files['AGENTS.md']));
      for (const path of Object.keys(previous.files)) {
        assert.equal(file(root, path), files[path]);
        assert.ok(!(path in manifest.files));
        assert.ok(!existsSync(join(root, path + '.sbl-new')));
      }
      if (version === '0.2.0') assert.ok(!existsSync(join(root, '.agents/skills', releaseCheck)));
    };
    verify();
    const local = '.agents/skills/sbl-release/SKILL.md';
    files[local] = 'Editado después de actualizar';
    writeFileSync(join(root, local), files[local]);
    assert.doesNotMatch(install(root), /pasan al proyecto/);
    verify();
    rmSync(join(root, local));
    install(root);
    assert.ok(!existsSync(join(root, local)));
  });
}

test('un proyecto sin interfaz conserva su comando y sus skills locales en ambos agentes', () => {
  const files = {
    'AGENTS.md': '## Project\n\nEjecutá python3 -m unittest. Para validar el formato usá project-format.\n',
    '.agents/skills/project-format/SKILL.md': 'Formato local',
    '.claude/skills/project-format/SKILL.md': 'Formato local',
  };
  const root = project(files);
  install(root);
  rmSync(join(root, 'docs/UI.md'));
  install(root);
  assert.ok(!existsSync(join(root, 'docs/UI.md')));
  assert.ok(file(root, 'AGENTS.md').endsWith(files['AGENTS.md']));
  for (const agent of agents) {
    const rel = join(agent, 'skills/project-format/SKILL.md');
    assert.equal(file(root, rel), files[rel]);
    assert.ok(!(rel in JSON.parse(file(root, '.sbl/manifest.json')).files));
  }
});

test('el instalador y la sesión advierten si sólo se configuró el inicio o falta cubrir una herramienta', () => {
  const config = JSON.parse(harness('.codex/hooks.json'));
  config.hooks.PreToolUse[0].matcher = '^Bash$';
  const root = project({ '.codex/hooks.json': JSON.stringify(config), '.claude/settings.json': '{}' });
  const output = install(root);
  assert.match(output, /PreToolUse reconocible para apply_patch/);
  assert.match(output, /\.claude\/settings.json sin SessionStart/);
  assert.match(output, /\.sbl-new/);
  const session = () => JSON.parse(spawnSync(process.execPath, ['.sbl/status.mjs', '--session'],
    { cwd: root, encoding: 'utf8' }).stdout).hookSpecificOutput.additionalContext;
  assert.match(session(), /PreToolUse reconocible para apply_patch/);
  assert.doesNotMatch(session(), /Hooks activos/);
  delete config.hooks.PreToolUse;
  writeFileSync(join(root, '.codex/hooks.json'), JSON.stringify(config));
  assert.match(session(), /PreToolUse reconocible para Bash, apply_patch/);
  writeFileSync(join(root, '.codex/hooks.json'), '{');
  assert.match(session(), /No se pudo verificar.*hooks.json/);
  writeFileSync(join(root, '.codex/config.toml'), '[features]\nhooks = false\n');
  assert.match(session(), /config.toml deshabilita/);
});

test('OpenSpec ya instalado: repara skills ausentes de ambos agentes y verifica el resultado', () => {
  const root = project({
    'package.json': '{"devDependencies":{"@fission-ai/openspec":"2.1.1"}}',
    'node_modules/@fission-ai/openspec/package.json': '{"version":"2.1.1"}',
    'openspec/specs/demo/spec.md': 'mi spec',
    'bin/npx': `#!/usr/bin/env bash
set -eu
if [[ "$3" == config ]]; then exit 0; fi
[[ "$3" == init && "$5" == claude,codex ]]
if [[ "$OMITIR" == 1 ]]; then exit 0; fi
for agent in .agents .claude; do
  for skill in propose explore apply-change update-change sync-specs archive-change; do
    dir="$agent/skills/openspec-$skill"
    mkdir -p "$dir"
    echo "skill" > "$dir/SKILL.md"
  done
done
`,
  });
  chmodSync(join(root, 'bin/npx'), 0o755);
  const run = (omit) => spawnSync(installer, [root], {
    encoding: 'utf8', env: { ...process.env, PATH: join(root, 'bin') + ':' + process.env.PATH, OMITIR: omit },
  });
  const failure = run('1');
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /Integración incompleta.*openspec-propose/);
  assert.ok(!existsSync(join(root, '.sbl/manifest.json')));
  assert.match(run('0').stdout, /Reparando integraciones/);
  assert.equal(file(root, 'openspec/specs/demo/spec.md'), 'mi spec');
  assert.equal(run('1').status, 0);
  rmSync(join(root, '.claude/skills/openspec-apply-change/SKILL.md'));
  assert.match(run('0').stdout, /Reparando integraciones/);
  assert.ok(existsSync(join(root, '.claude/skills/openspec-apply-change/SKILL.md')));
});
