// El remoto, los commits y los tags son exclusivos de cada repositorio temporal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../skills/sbl-release/scripts/check-release.mjs', import.meta.url));
const history = '## 0.1.0 — 2026-01-01\n\n- Versión inicial.\n';
const next = '## 0.2.0 — 2026-02-01\n\n- Exportación.\n\n';

function fixture(t, { initial = '0.1.0', changelog = history } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'sbl-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = {
    ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_ALLOW_PROTOCOL: 'file',
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const opts = { cwd, env, encoding: 'utf8' };
  const git = (...args) => execFileSync('git', args, opts).trim();
  const write = (file, content) => writeFileSync(join(cwd, file), content);
  const bump = (version, pkg = {}, lock = {}) => {
    write('package.json', JSON.stringify({ name: 'demo', version, ...pkg }));
    write('package-lock.json', JSON.stringify({ version, packages: { '': { version } }, ...lock }));
  };
  const check = (expected = 0) => {
    const result = spawnSync(process.execPath, [script], opts);
    assert.equal(result.status, expected, result.stderr + result.stdout);
    return result.stderr + result.stdout;
  };
  git('init', '-q', '-b', 'main');
  bump(initial);
  if (changelog) write('CHANGELOG.md', '# Novedades\n\n' + changelog);
  git('add', '.');
  git('commit', '-qm', 'initial');
  git('switch', '-qc', 'develop');
  // El remoto bare vive en .git para no ensuciar el árbol de trabajo.
  git('clone', '-q', '--bare', '.', '.git/fixture.git');
  git('remote', 'add', 'origin', join(cwd, '.git/fixture.git'));
  git('fetch', '-q', 'origin');
  return { git, write, bump, check };
}

test('primer pase con changelog nuevo y sin tags publicados', (t) => {
  const { check, write } = fixture(t, { initial: '0.2.0', changelog: '' });
  assert.match(check(), /primer pase/);
  write('CHANGELOG.md', '# Novedades\n\nTodas las versiones.\n\n' + next);
  assert.match(check(), /Posible preparación/);
});

test('el último pase ignora tags locales y compara el objeto de los tags anotados', (t) => {
  const { git, check } = fixture(t);
  git('tag', '-a', 'v0.1.0', '-m', 'publicada');
  git('push', '-q', 'origin', 'v0.1.0');
  git('tag', 'v9.0.0');
  assert.match(check(), /Último pase: v0.1.0\nVersión actual: 0.1.0 publicada/);
  git('tag', '-f', '-a', 'v0.1.0', '-m', 'otro objeto, mismo commit');
  assert.match(check(1), /difiere de origin/);
  git('tag', '-d', 'v0.1.0');
  assert.match(check(1), /Falta v0.1.0/);
});

test('el pase detecta un tag reservado fuera de main y una rama desactualizada', (t) => {
  const { git, check } = fixture(t);
  git('tag', 'v0.0.1');
  git('commit', '--allow-empty', '-qm', 'other');
  assert.match(check(1), /develop/);
  git('tag', 'v0.1.0');
  git('push', '-q', 'origin', 'develop', '--tags');
  assert.match(check(1), /fuera de la línea principal/);
});

test('una preparación repetida admite sólo versiones y novedades de ese pase', (t) => {
  const { git, check, bump, write } = fixture(t);
  git('tag', 'v0.1.0');
  git('push', '-q', 'origin', 'v0.1.0');
  bump('0.2.0');
  write('CHANGELOG.md', '# Novedades\n\n' + next + history);
  const before = git('diff', 'HEAD');
  assert.match(check(), /Posible preparación/);
  assert.equal(git('diff', 'HEAD'), before);
  bump('0.2.0', { dependencies: { other: '1.0.0' } });
  assert.match(check(1), /package.json/);
  bump('0.2.0', {}, { dependencies: { other: {} } });
  assert.match(check(1), /package-lock.json/);
  bump('0.2.0');
  write('CHANGELOG.md', '# Novedades\n\n' + next + history.replace('inicial', 'alterada'));
  assert.match(check(1), /CHANGELOG.md/);
  write('CHANGELOG.md', '# Novedades\n\n' + next + history);
  git('add', 'package.json');
  assert.match(check(), /Posible preparación/);
  bump('0.2.0', { scripts: { extra: 'echo test' } });
  assert.match(check(1), /ambiguo/);
});

test('se puede actualizar una sección ya commiteada de una versión sin publicar', (t) => {
  const { check, write } = fixture(t, { initial: '0.2.0', changelog: next + history });
  write('CHANGELOG.md', '# Novedades\n\n' + next.replace('Exportación', 'Importación') + history);
  assert.match(check(), /Posible preparación/);
  write('otro.txt', 'ajeno');
  assert.match(check(1), /otro.txt/);
});
