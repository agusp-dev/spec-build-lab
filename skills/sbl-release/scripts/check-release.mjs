// Sólo lectura. Ejecutar desde la raíz de develop antes y después de preparar el pase.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
});
const read = (file) => readFileSync(file, 'utf8');
const tagPattern = /^v\d+\.\d+\.\d+$/;

function verifyRefs(version) {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    throw new Error('Falta historia para verificar el último pase. Completá el clon antes de continuar.');
  }
  const remote = git('ls-remote', '--refs', 'origin', 'refs/heads/develop', 'refs/heads/main', 'refs/tags/v*');
  const refs = new Map(remote.trim().split('\n').map((row) => row.split('\t').reverse()));
  for (const branch of ['develop', 'main']) {
    const hash = refs.get('refs/heads/' + branch);
    const local = branch === 'develop' ? 'HEAD' : 'refs/remotes/origin/main';
    if (!hash || git('rev-parse', '--verify', local).trim() !== hash) {
      throw new Error(`Revisá ${branch} con el humano. ${local} no coincide con origin.`);
    }
  }

  // Comparar el objeto del tag (también en tags anotados) antes de resolver el commit.
  const tags = new Set();
  const byCommit = new Map();
  const localTags = git('for-each-ref', '--format=%(refname) %(objectname) %(*objectname)', 'refs/tags/v*');
  for (const row of localTags.trim().split('\n')) {
    const [ref, hash, target] = row.split(' ');
    const tag = ref.slice('refs/tags/'.length);
    if (!tagPattern.test(tag) || !refs.has(ref)) continue;
    if (refs.get(ref) !== hash) throw new Error(`El tag ${tag} difiere de origin. Revisalo sin sobrescribirlo.`);
    tags.add(tag);
    const commit = target || hash;
    if (!byCommit.has(commit)) byCommit.set(commit, []);
    byCommit.get(commit).push(tag);
  }
  for (const ref of refs.keys()) {
    const tag = ref.replace(/^refs\/tags\//, '');
    if (tagPattern.test(tag) && !tags.has(tag)) throw new Error(`Falta ${tag} localmente. Pedí git fetch origin --tags.`);
  }
  const published = [];
  if (tags.size) {
    for (const commit of git('rev-list', '--first-parent', 'refs/remotes/origin/main').trim().split('\n')) {
      const matches = byCommit.get(commit) ?? [];
      if (matches.length > 1) throw new Error(`Varios tags de versión en el mismo commit de main: ${matches.join(', ')}.`);
      published.push(...matches);
    }
    if (!published.length) throw new Error('Hay tags de versión en origin pero ninguno en la línea principal de main. Revisá la base del pase.');
  }
  if (tags.has('v' + version) && !published.includes('v' + version)) {
    throw new Error(`El tag v${version} ya existe fuera de la línea principal de main.`);
  }
  return published;
}

function checkChangelog(before, after, version) {
  const lines = after.split(/\r?\n/);
  const sections = lines.flatMap((line, i) => /^##\s/.test(line) ? [i] : []);
  const [start, end = lines.length] = sections;
  const heading = '## ' + version + ' — ';
  if (start === undefined || !lines[start].startsWith(heading) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(lines[start].slice(heading.length)) ||
      sections.slice(1).some((i) => lines[i].startsWith(heading)) ||
      !lines.slice(start + 1, end).every((line) => !line.trim() || /^-\s+\S/.test(line)) ||
      !lines.slice(start + 1, end).some((line) => line.trim())) return false;
  const rest = [...lines.slice(0, start), ...lines.slice(end)].join('\n').trim();
  if (!before) return /^# Novedades\s*\n+[^#\n]+$/.test(rest);
  const old = before.split(/\r?\n/);
  const first = old.findIndex((line) => /^##\s/.test(line));
  if (first >= 0 && old[first].startsWith(heading)) {
    const next = old.findIndex((line, i) => i > first && /^##\s/.test(line));
    old.splice(first, (next < 0 ? old.length : next) - first);
  }
  return rest === old.join('\n').trim();
}

function checkPreparation(published, version) {
  const changes = git('status', '--porcelain=v1', '-z', '--untracked-files=all').split('\0').filter(Boolean);
  if (!changes.length) return;
  if (published.includes('v' + version)) throw new Error('Hay cambios locales sobre una versión publicada.');
  for (const entry of changes) {
    const file = entry.slice(3);
    const status = entry.slice(0, 2);
    const added = file === 'CHANGELOG.md' && ['??', 'A '].includes(status);
    // Rechazar borrados, renombres y cambios parciales que oculten otro diff en el índice.
    if ((!added && ![' M', 'M '].includes(status)) ||
        !['package.json', 'package-lock.json', 'CHANGELOG.md'].includes(file) ||
        !lstatSync(file).isFile() || git('diff', '--summary', 'HEAD', '--', file).includes('mode change')) {
      throw new Error(`Cambio ajeno o ambiguo en ${file}. Revisá el índice y el árbol de trabajo.`);
    }
    const before = added ? '' : git('show', 'HEAD:' + file);
    const after = read(file);
    if (file === 'CHANGELOG.md') {
      if (checkChangelog(before, after, version)) continue;
    } else {
      const expected = JSON.parse(before);
      if (expected.version === version) throw new Error(`Cambio sin incremento de versión en ${file}.`);
      expected.version = version;
      if (file === 'package-lock.json' && expected.packages?.['']) expected.packages[''].version = version;
      if (isDeepStrictEqual(expected, JSON.parse(after))) continue;
    }
    throw new Error(`Hay cambios fuera de la preparación de ${version} en ${file}.`);
  }
  console.log('Posible preparación anterior. Mostrá el diff completo y confirmá su origen con el humano.');
}

try {
  if (git('branch', '--show-current').trim() !== 'develop' || git('rev-parse', '--show-prefix').trim()) {
    throw new Error('Ejecutá el chequeo en la raíz de develop.');
  }
  const version = JSON.parse(read('package.json')).version;
  if (!tagPattern.test('v' + version)) throw new Error('Revisá la versión X.Y.Z de package.json.');
  const published = verifyRefs(version);
  checkPreparation(published, version);
  if (existsSync('package-lock.json')) {
    const lock = JSON.parse(read('package-lock.json'));
    if (lock.version !== version || (lock.packages?.[''] && lock.packages[''].version !== version)) {
      throw new Error('Las versiones de package.json y package-lock.json no coinciden.');
    }
  }
  console.log('Último pase:', published[0] ?? 'primer pase');
  console.log('Versión actual:', version, published.includes('v' + version) ? 'publicada' : 'sin publicar');
} catch (err) {
  console.error('Pase detenido:', err.message);
  process.exitCode = 1;
}
