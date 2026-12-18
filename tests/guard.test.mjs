// Tests del guard. Correr con: npm test
// Cada caso simula lo que Claude Code o Codex le pasan al hook y comprueba la
// decisión: allow (deja pasar), deny (bloquea) o ask (pregunta al humano).

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const guard = new URL('../harness/.sbl/guard.mjs', import.meta.url).pathname;

test('Node 20 puede cargar el guard sin importar globSync por nombre', () => {
  assert.doesNotMatch(readFileSync(guard, 'utf8'), /\bimport\s+(?:\w+\s*,\s*)?\{[^}]*\bglobSync\b[^}]*\}\s*from\s*['"](?:node:)?fs['"]/);
});

// Proyecto de prueba con scripts de npm.
const project = mkdtempSync(join(tmpdir(), 'sbl-guard-'));
after(() => rmSync(project, { recursive: true, force: true }));
writeFileSync(join(project, 'package.json'), JSON.stringify({
  workspaces: ['apps/*'],
  scripts: {
    build: 'tsc -b && vite build',
    lint: 'eslint .',
    typecheck: 'tsc -b',
    dev: 'npm run dev -w @lab/web',
    'dev:api': 'npm run dev -w @lab/api',
    'dev:all': 'concurrently --kill-others-on-fail --names web,api "npm run dev" "npm run dev:api"',
    'dev:all-short': 'concurrently "npm:dev" "npm:dev:api"',
    'dev:all-runp': 'run-p dev dev:api',
    'dev:all-npmrunall': 'npm-run-all --parallel dev dev:api',
    'prod:apply-migrations': 'prisma migrate deploy',
    'start:prod': 'run-s prod:apply-migrations',
    watch: 'nodemon --exec "npm run prod:apply-migrations"',
    'job:web': 'vite',
    'job:api': 'npm run dev:api',
    'job:web:check': 'tsc',
    'postjob:web:check': 'git push',
    'preverify:all': 'npm install',
    'verify:all': 'tsc',
    'loop:a': 'concurrently "npm:loop:b"',
    'loop:b': 'run-p loop:a',
    test: 'vitest run',
    'test:watch': 'vitest',
    'test:node': 'node --env-file=.env.test --test',
    'test:node-first': 'node --test --env-file=.env.test.local',
    'test:local': 'node --env-file ./.env.test.local --test',
    'test:dotenv': 'dotenv -e .env.test -- vitest run',
    'test:env-cmd': 'env-cmd -f .env.test.local -- node --test',
    'test:env-inline': 'env-cmd --file=.env.test -- jest',
    'test:prod': 'node --env-file=.env.production --test',
    'test:default': 'dotenv -e .env -- vitest run',
    'test:other': 'dotenv -e ../.env.test -- vitest run',
    'test:read': 'cat .env.test',
    'test:write': 'node --env-file=.env.test --test > .env.test',
    'test:dump': 'dotenv -e .env.test -- printenv',
    'test:second': 'dotenv -e .env.test -- vitest run && git push',
    'test:arg': 'dotenv -e .env.test -- vitest run .env.test',
    'test:cross': 'cross-env DATABASE_URL=dummy prisma migrate reset --force && vitest run',
    'test:wrapped': 'dotenv -e .env.test -- prisma migrate reset',
    'test:cascade': 'dotenv -c test -- vitest run',
    'test:shell': 'cross-env-shell NODE_ENV=test "vitest run && git push"',
    'test:before': 'node --env-file=.env.test --test',
    'pretest:before': 'env-cmd -e local -- git push',
    'verify:env': 'node --env-file=.env.test --test',
    'test:integration': 'prisma migrate deploy && vitest run',
    'test:unsafe': 'npm run release:pr',
    'test:unit': 'vitest run',
    'posttest:unit': 'git push',
    'verify': 'npm run test:unsafe',
    setup: 'npm install',
    check: 'npx --no prisma migrate status',
    all: 'npm run lint && npm run check',
    'db:reset': 'prisma migrate reset',
    'prod:estado': 'node scripts/estado.js',
    'aplicar-migraciones': 'node scripts/aplicar.js',
    'release:pr': 'node scripts/release/createReleasePr.js',
  },
}));
for (const [name, scripts] of Object.entries({
  api: { dev: 'tsx watch --env-file=.env src/server.ts', check: 'npm run db:reset', lint: 'eslint .', postversion: 'git push', test: 'vitest', pretest: 'npm run db:reset' },
  web: { dev: 'vite', check: 'tsc', lint: 'eslint .', test: 'node --test' },
})) {
  mkdirSync(join(project, 'apps', name), { recursive: true });
  writeFileSync(join(project, 'apps', name, 'package.json'), JSON.stringify({ name: '@lab/' + name, scripts }));
}
// Un paquete cuyo postversion pushea: `npm version` corre ese script.
mkdirSync(join(project, 'pushes'));
writeFileSync(join(project, 'pushes', 'package.json'), JSON.stringify({
  scripts: { postversion: 'git push --follow-tags' },
}));

function inspect(agent, tool, toolInput) {
  const input = JSON.stringify({ tool_name: tool, tool_input: toolInput, cwd: project });
  const run = spawnSync('node', [guard, agent], { input, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  if (!run.stdout.trim()) return { permissionDecision: 'allow' };
  return JSON.parse(run.stdout).hookSpecificOutput;
}

const decide = (...args) => inspect(...args).permissionDecision;
const bash = (command) => ['Bash', { command }];

const cases = [
  // Git: sólo lectura.
  ['allow', ...bash('git status --short')],
  ['allow', ...bash('git diff main...HEAD -- src/')],
  ['allow', ...bash('git log --oneline -20 | head -5')],
  ['allow', ...bash('git -C apps/api show HEAD:package.json')],
  ['allow', ...bash('git branch --show-current')],
  ['allow', ...bash('git branch -a')],
  ['allow', ...bash('git log 2>/dev/null')],
  ['allow', ...bash('git stash list')],
  ['allow', ...bash('git remote -v')],
  ['deny', ...bash('git add .')],
  ['deny', ...bash('git commit -m "x"')],
  ['deny', ...bash('git push origin main')],
  ['deny', ...bash('git branch nueva')],
  ['deny', ...bash('git checkout -b nueva')],
  ['deny', ...bash('git switch main')],
  ['deny', ...bash('git restore src/a.ts')],
  ['deny', ...bash('git reset --hard')],
  ['deny', ...bash('git stash')],
  ['deny', ...bash('git fetch')],
  ['deny', ...bash('git tag v1.0.0')],
  ['deny', ...bash('git -c core.pager=cat log')],
  ['deny', ...bash('git diff --output=cambios.patch')],
  ['deny', ...bash('git status && git commit -am x')],
  ['deny', ...bash('echo listo; git push')],
  ['deny', ...bash('cd apps/api && git add -A')],
  ['deny', ...bash('bash -c "git push"')],
  ['deny', ...bash("sh -lc 'git commit -m x'")],
  ['deny', ...bash('echo "$(git commit -m x)"')],
  ['deny', ...bash('env GIT_PAGER=cat git push')],
  ['deny', ...bash('/usr/bin/git push')],
  ['deny', ...bash('find . -name "*.ts" -exec git add {} \\;')],
  ['deny', ...bash('rm -rf .git')],
  ['deny', ...bash('echo x > .git/HEAD')],
  ['deny', ...bash('cp x .git/config')],
  ['deny', ...bash("sed -i 's/a/b/' .git/config")],
  ['deny', ...bash('find .git -name index.lock -delete')],
  ['deny', ...bash('find .git -name "*.lock" -exec rm {} +')],
  ['deny', ...bash('cd .git && rm HEAD')],
  ['deny', ...bash('cd .git/hooks && echo x > pre-commit')],
  ['deny', ...bash('rm -f "$(git rev-parse --show-toplevel)/.git/index.lock"')],
  ['deny', ...bash('rm $(pwd)/.git/HEAD')],
  ['deny', 'Write', { file_path: '/proyecto/.git/config', content: 'x' }],
  // .git se puede leer.
  ['allow', ...bash('ls .git/hooks')],
  ['allow', ...bash('cat .git/HEAD')],
  ['allow', ...bash('find . -path ./.git -prune -o -type f -print')],
  ['allow', ...bash('du -sh .git && tree -I .git')],
  ['allow', ...bash('cd .git/hooks && ls -la 2>&1')],
  ['allow', ...bash('cd .git && cd .. && rm -rf dist')],
  ['allow', ...bash('ls "$(git rev-parse --show-toplevel)/.git"')],
  ['allow', 'Read', { file_path: '/proyecto/.git/config' }],
  ['allow', 'Write', { file_path: '/proyecto/.gitignore', content: 'x' }],
  ['allow', ...bash('cat .github/workflows/ci.yml')],
  // Texto que menciona git, sin ejecutarlo.
  ['allow', ...bash('rg "git push" docs')],
  ['allow', ...bash('echo "git push"')],
  ['allow', ...bash('echo "no hagas git push"')],
  ['allow', ...bash('ls # git push')],
  ['allow', ...bash("cat > notas.md <<'EOF'\nAcordate: git commit y git push los hace el humano.\nEOF")],
  // GitHub.
  ['allow', ...bash('gh pr view 12')],
  ['allow', ...bash('gh pr diff 12')],
  ['deny', ...bash('gh pr create --fill')],
  ['deny', ...bash('gh pr merge 12')],
  ['deny', ...bash('gh api repos/x/y/issues -f title=t')],
  ['allow', ...bash('gh release view v0.2.0')],
  ['allow', ...bash('gh run list --branch main --limit 3')],
  // Consultas de sólo lectura del historial y el remoto.
  ['allow', ...bash('git ls-remote origin refs/heads/develop refs/heads/main')],
  ['allow', ...bash("git ls-remote --tags --refs origin 'v*'")],
  ['allow', ...bash("git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main")],
  ['allow', ...bash('git ls-tree -d --name-only HEAD:openspec/changes/archive')],
  ['deny', ...bash('git ls-remote --upload-pack=touch origin')],
  ['deny', ...bash("git ls-remote -u 'sh -c x' origin")],
  // npm version: sólo sin tocar git, y revisando sus scripts.
  ['allow', ...bash('npm version')],
  ['allow', ...bash('npm version 0.2.0 --no-git-tag-version')],
  ['allow', ...bash('npm version minor --git-tag-version=false')],
  ['allow', ...bash('npm --no-git-tag-version version 1.0.0')],
  ['deny', ...bash('npm version 0.2.0')],
  ['deny', ...bash('npm version patch -m "release %s"')],
  ['deny', ...bash('npm --prefix pushes version 1.0.0 --no-git-tag-version')],
  ['deny', ...bash('yarn version --new-version 1.0.0')],
  ['deny', ...bash('pnpm version patch')],
  // Base de datos.
  ['allow', ...bash('npx --no prisma validate')],
  ['allow', ...bash('npx --no prisma generate')],
  ['deny', ...bash('npx --no prisma migrate dev')],
  ['deny', ...bash('npx --no prisma db push')],
  ['deny', ...bash('./node_modules/.bin/prisma migrate deploy')],
  ['deny', ...bash('npx --no prisma studio')],
  ['deny', ...bash('psql "$DATABASE_URL" -c "select 1"')],
  // Scripts de npm.
  ['allow', ...bash('npm test')],
  ['allow', ...bash('npm run test:watch')],
  ['allow', ...bash('npm run test:node')],
  ['allow', ...bash('npm run test:node-first')],
  ['allow', ...bash('npm run test:local')],
  ['allow', ...bash('npm run test:dotenv')],
  ['allow', ...bash('npm run test:env-cmd')],
  ['allow', ...bash('npm run test:env-inline')],
  ['ask', ...bash('npm run test:prod')],
  ['ask', ...bash('npm run test:default')],
  ['ask', ...bash('npm run test:other')],
  ['ask', ...bash('npm run test:read')],
  ['ask', ...bash('npm run test:write')],
  ['ask', ...bash('npm run test:dump')],
  ['ask', ...bash('npm run test:arg')],
  ['ask', ...bash('npm run verify:env')],
  ['deny', ...bash('npm run test:second')],
  ['deny', ...bash('npm run test:cross')],
  ['deny', ...bash('npm run test:wrapped')],
  ['deny', ...bash('npm run test:before')],
  ['deny', ...bash('cross-env NODE_ENV=test dotenv -e defaults -- git push')],
  ['deny', ...bash('env-cmd --file defaults -- prisma migrate status')],
  ['deny', ...bash('dotenv -v A=1 -- env-cmd -- git push')],
  ['allow', ...bash('cross-env NODE_ENV=test vitest run')],
  ['ask', ...bash('npm run test:cascade')],
  ['ask', ...bash('dotenv -c test -- vitest run')],
  ['ask', ...bash('dotenv -c -- vitest run')],
  ['deny', ...bash('dotenv -c test -- prisma migrate reset')],
  ['deny', ...bash('dotenv -c -- git push')],
  ['allow', ...bash('dotenv -e defaults -- tool -c test')],
  ['deny', ...bash('npm run test:shell')],
  ['deny', ...bash('cross-env-shell "prisma migrate reset"')],
  ['deny', ...bash('cross-env-shell NODE_ENV=test "echo ok && git push"')],
  ['allow', ...bash('cross-env-shell NODE_ENV=test "git status && vitest run"')],
  ['deny', ...bash('env-cmd --use-shell "prisma migrate reset"')],
  ['deny', ...bash('env-cmd --use-shell -- "NODE_ENV=test prisma migrate reset"')],
  ['deny', ...bash('env-cmd --use-shell -- bash -c "git push"')],
  ['deny', ...bash('env-cmd --use-shell -f defaults -- "git status && git push"')],
  ['allow', ...bash('env-cmd -f defaults --use-shell -- "git status && npm run lint"')],
  ['allow', ...bash('npm test -w @lab/web')],
  ['allow', ...bash('pnpm test')],
  ['allow', ...bash('dotnet test')],
  ['allow', ...bash('python3 -m pytest')],
  ['deny', ...bash('npm test -w @lab/api')],
  ['deny', ...bash('npm test --workspaces')],
  ['deny', ...bash('npm run test:integration')],
  ['deny', ...bash('npm run test:unsafe')],
  ['deny', ...bash('npm run test:unit')],
  ['deny', ...bash('npm run verify')],
  ['deny', ...bash('pnpm test:unsafe')],
  ['deny', ...bash('pnpm verify')],
  ['allow', ...bash('yarn lint')],
  ['deny', ...bash('yarn test:unit')],
  ['deny', ...bash('bun run test:integration')],
  ['deny', ...bash('pnpm release:pr')],
  ['allow', ...bash('npm run build')],
  ['allow', ...bash('npm run lint')],
  ['deny', ...bash('npm run db:reset')],
  ['deny', ...bash('npm run prod:estado')],
  ['deny', ...bash('npm run aplicar-migraciones')],
  ['deny', ...bash('npm run setup')],
  ['deny', ...bash('npm run check')],
  ['deny', ...bash('npm run all')],
  ['deny', ...bash('npm run release:pr')],
  ['deny', ...bash('npm run release')],
  ['deny', ...bash('npm run release:pr -- --dry-run')],
  ['deny', ...bash('npm run -w @lab/api release:pr')],
  ['deny', ...bash('npm run --workspace @lab/api release:pr')],
  ['deny', ...bash('npm run release:pr --workspace @lab/api')],
  ['deny', ...bash('npm --workspace=@lab/api run check')],
  ['deny', ...bash('npm run --workspace apps/api check')],
  ['deny', ...bash('npm run check -w @lab/web -w @lab/api')],
  ['deny', ...bash('npm run check --workspaces')],
  ['deny', ...bash('npm run check -w apps')],
  ['deny', ...bash('npm run -w unknown check')],
  ['deny', ...bash('npm version patch --no-git-tag-version -w @lab/api')],
  ['deny', ...bash('npm version patch -- --no-git-tag-version')],
  ['allow', ...bash('npm run -w @lab/web check')],
  ['allow', ...bash('npm run check -w apps/web -- --workspace @lab/api')],
  ['allow', ...bash('npm run --workspaces lint')],
  ['allow', ...bash('npm run --workspace=@lab/api lint')],
  // Dependencias.
  ['deny', ...bash('npm install')],
  ['deny', ...bash('npm i -D zod')],
  ['deny', ...bash('npm ci')],
  ['deny', ...bash('npm uninstall zod')],
  ['deny', ...bash('npm update')],
  ['deny', ...bash('npm --prefix apps/web install react')],
  ['deny', ...bash('pnpm add zod')],
  ['deny', ...bash('yarn')],
  ['deny', ...bash('pnpm dlx create-vite')],
  ['deny', ...bash('bunx cowsay')],
  ['deny', ...bash('npm publish')],
  // npx sólo con --no.
  ['allow', ...bash('npx --no openspec status --json')],
  ['allow', ...bash('npx --no vitest run src/a.test.ts')],
  ['deny', ...bash('npx openspec status')],
  ['deny', ...bash('npx -y create-react-app x')],
  ['deny', ...bash('npm exec prettier .')],
  ['allow', ...bash('npm exec --no -- prettier --check .')],
  ['deny', ...bash('npm exec --no --script-shell bash -- prisma migrate reset')],
  ['deny', ...bash('npm exec --no --script-shell=bash -w @lab/api -- npm run check')],
  ['allow', ...bash('npm exec --no --script-shell bash -- prettier --check .')],
  ['deny', ...bash('npm exec --no -w @lab/web -- prisma migrate status')],
  ['deny', ...bash('npm exec --no -w @lab/api -- npm run check')],
  ['deny', ...bash('npm x --no --workspace=@lab/web git push')],
  ['deny', ...bash('npm exec --no --workspaces -- npm run check')],
  ['deny', ...bash('npm exec --no -w unknown -- eslint .')],
  ['deny', ...bash('npm exec --no -w @lab/web --call="git push"')],
  ['deny', ...bash('npm exec -w @lab/web -- prettier --no')],
  ['allow', ...bash('npm -w @lab/web exec --no -- npm run check')],
  ['allow', ...bash('npm exec --no --workspace @lab/web -- npm run check -- -w @lab/api')],
  ['allow', ...bash('npm exec --no -w @lab/web -p prettier -- prettier --check .')],
  // Ejecutores de comandos y tareas, también dentro de scripts y workspaces.
  ['allow', ...bash('npm run dev')],
  ['ask', ...bash('npm run dev:api')],
  ['ask', ...bash('npm run dev:all')],
  ['ask', ...bash('npm run dev:all-short')],
  ['ask', ...bash('npm run dev:all-runp')],
  ['ask', ...bash('npm run dev:all-npmrunall')],
  ['deny', ...bash('npm run prod:apply-migrations')],
  ['deny', ...bash('npm run start:prod')],
  ['deny', ...bash('npm run watch')],
  ['deny', ...bash('npm run loop:a')],
  ['deny', ...bash('npx --no concurrently "git push"')],
  ['deny', ...bash('npx --no concurrently "npm install left-pad"')],
  ['ask', ...bash('npx --no concurrently "cat .env"')],
  ['deny', ...bash('npx --no concurrently "npm run prod:apply-migrations"')],
  ['deny', ...bash('npx --no run-p prod:apply-migrations')],
  ['deny', ...bash('npx --no nodemon --exec "git push"')],
  ['allow', ...bash('concurrently "npm run dev" "vite"')],
  ['allow', ...bash('concurrently "npm:lint" "npm:test"')],
  ['allow', ...bash('concurrently -k -n "git push" --prefix-colors=auto --success first -m 2 "git status"')],
  ['allow', ...bash('concurrently --prefix "npm install" --kill-signal SIGINT "echo ok"')],
  ['deny', ...bash('concurrently "vite" --teardown "git push"')],
  ['allow', ...bash('concurrently "vite" --teardown="git status"')],
  ['deny', ...bash('concurrently "run-p lint setup" "vite"')],
  ['allow', ...bash('concurrently "run-p lint typecheck" "git status"')],
  ['deny', ...bash('concurrently "vite" -- "git push"')],
  ['allow', ...bash('concurrently -P "echo ok" -- "git push"')],
  ['allow', ...bash('concurrently -P "echo {1}" -- "git push"')],
  ['deny', ...bash('concurrently -P false "echo ok" -- "git push"')],
  ['deny', ...bash('concurrently -P "bash -c {1}" -- "git push"')],
  ['deny', ...bash('concurrently -P "npm run {1}"')],
  ['deny', ...bash('concurrently --passthrough-arguments "npm run {1}" -- setup')],
  ['deny', ...bash('concurrently --unknown-option "vite"')],
  ['ask', ...bash('conc "cd apps/web && npm run dev" "npm:dev:api"')],
  ['ask', ...bash('concurrently "pnpm:dev:api"')],
  ['ask', ...bash('concurrently "yarn:dev:api"')],
  ['ask', ...bash('concurrently "bun:dev:api"')],
  ['deny', ...bash('concurrently "npm:job:*"')],
  ['deny', ...bash('concurrently "npm run job:web*"')],
  ['ask', ...bash('concurrently "npm:job:*pi"')],
  ['allow', ...bash('concurrently "npm:test:node" "npm:lint"')],
  ['deny', ...bash('concurrently "cat .env" "git push"')],
  ['deny', ...bash('concurrently "git push" "cat .env"')],
  ['deny', ...bash('concurrently "echo x > .sbl/guard.mjs"')],
  ['deny', ...bash('npm exec --no -w @lab/api -- concurrently "npm:check"')],
  ['allow', ...bash('npm exec --no -w @lab/web -- concurrently "npm:check"')],
  ['allow', ...bash('run-p lint typecheck')],
  ['allow', ...bash('npm-run-all -s lint -p --max-parallel 2 "typecheck -- --watch" test')],
  ['ask', ...bash('run-p "job:*"')],
  ['deny', ...bash('run-s "job:**"')],
  ['ask', ...bash('npm-run-all --parallel "job:{web,api}"')],
  ['deny', ...bash('run-p "verify:all -- --verbose"')],
  ['deny', ...bash('run-s "job:web:*"')],
  ['allow', ...bash('run-p "job:w?b" lint')],
  ['ask', ...bash('run-p "lint -- --config .env"')],
  ['deny', ...bash('run-p "{1}" -- setup')],
  ['deny', ...bash('run-p --max-parallel')],
  ['deny', ...bash('nodemon -x "git push"')],
  ['deny', ...bash('nodemon -x "git push" --exec "git status"')],
  ['deny', ...bash('nodemon --exec="npm install left-pad"')],
  ['deny', ...bash('nodemon --exec npm run setup')],
  ['ask', ...bash('nodemon --watch src --exec "npm run dev" --cwd apps/api')],
  ['allow', ...bash('nodemon --cwd apps/web -x "npm run dev"')],
  ['allow', ...bash('nodemon --exec "node --inspect" server.js')],
  ['allow', ...bash('nodemon server.js -- --exec "git push"')],
  ['deny', ...bash('nodemon --exec')],
  // Producción.
  ['allow', ...bash('vercel --version')],
  ['deny', ...bash('vercel')],
  ['deny', ...bash('vercel deploy --prod')],
  ['deny', ...bash('vercel env pull')],
  ['deny', ...bash('npx --no vercel ls')],
  // .env: Claude Code pregunta, Codex bloquea.
  ['ask', 'Read', { file_path: '/proyecto/.env' }],
  ['ask', 'Read', { file_path: '/proyecto/apps/api/.env.local' }],
  ['ask', ...bash('cat .env')],
  ['ask', ...bash('cat .env.test')],
  ['ask', ...bash('node --env-file=.env.test --test')],
  ['ask', ...bash('dotenv -e .env.test.local -- vitest run')],
  ['ask', ...bash('grep DATABASE apps/api/.env.production')],
  ['ask', 'Edit', { file_path: '/proyecto/.env', old_string: 'a', new_string: 'b' }],
  ['ask', 'Grep', { pattern: 'URL', glob: '.env*' }],
  ['allow', 'Read', { file_path: '/proyecto/.env.example' }],
  ['allow', ...bash('grep -rn "process.env" src')],
  ['allow', 'Read', { file_path: '/proyecto/src/env.ts' }],
  // Archivos de control del harness: se leen y se ejecutan, no se escriben.
  ['deny', 'Edit', { file_path: '/proyecto/.sbl/guard.mjs', old_string: 'a', new_string: 'b' }],
  ['deny', 'Write', { file_path: '/proyecto/.sbl/status.mjs', content: 'x' }],
  ['deny', 'Write', { file_path: '/proyecto/.codex/hooks.json', content: '{}' }],
  ['deny', 'Edit', { file_path: '/proyecto/.claude/settings.json', old_string: 'a', new_string: 'b' }],
  ['deny', 'Write', { file_path: '/home/dev/.claude/settings.local.json', content: '{}' }],
  ['deny', 'Write', { file_path: '/home/dev/.codex/config.toml', content: '' }],
  ['deny', ...bash('echo "// nada" > .sbl/guard.mjs')],
  ['deny', ...bash('cat x >> .codex/config.toml')],
  ['deny', ...bash("sed -i 's/deny/allow/' .sbl/guard.mjs")],
  ['deny', ...bash('rm .claude/settings.json')],
  ['deny', ...bash('cp /tmp/guard.mjs .sbl/guard.mjs')],
  ['deny', ...bash('echo "{}" | tee .codex/hooks.json')],
  ['deny', ...bash('cd .sbl && rm guard.mjs')],
  ['deny', ...bash('find .sbl -delete')],
  ['deny', ...bash('find .codex -type f -exec sed -i s/a/b/ {} +')],
  ['deny', ...bash('cp x "$(pwd)/.sbl/guard.mjs"')],
  ['deny', ...bash('echo "$(date)" > .sbl/guard.mjs')],
  ['allow', ...bash('find .sbl -name "*.mjs"')],
  ['allow', ...bash('cd .sbl && node status.mjs')],
  ['allow', 'Read', { file_path: '/proyecto/.sbl/guard.mjs' }],
  ['allow', 'Edit', { file_path: '/proyecto/.claude/skills/sbl-review/SKILL.md', old_string: 'a', new_string: 'b' }],
  ['allow', 'Edit', { file_path: '/proyecto/src/sbl/util.ts', old_string: 'a', new_string: 'b' }],
  ['allow', ...bash('node .sbl/status.mjs')],
  ['allow', ...bash('cat .codex/config.toml && grep -n deny .sbl/guard.mjs')],
  ['allow', ...bash("sed -n '1,20p' .sbl/guard.mjs")],
  // Un shell que lee comandos de un heredoc o un here-string: se revisan adentro.
  ['deny', ...bash("bash -e <<'SH'\ncurl -s localhost:3000/notes\ngit commit -m x\nSH")],
  ['deny', ...bash('sh <<EOF\nnpm install left-pad\nEOF')],
  ['deny', ...bash("bash <<< 'git push'")],
  ['deny', ...bash("cat <<'EOF' | bash\ngit push\nEOF")],
  ['deny', ...bash('echo "git commit -am x" | sh')],
  ['allow', ...bash('echo "hola" | grep h || true')],
  ['allow', ...bash("bash -e <<'SH'\nnpm start &\ncurl -s localhost:3000/notes\nkill %1\nSH")],
  ['allow', ...bash("cat <<'EOF' > notas.md\ngit commit es tarea del humano\nEOF")],
  // Lo común tiene que pasar sin fricción.
  ['allow', 'Read', { file_path: '/proyecto/src/app.ts' }],
  ['allow', 'Edit', { file_path: '/proyecto/src/app.ts', old_string: 'a', new_string: 'b' }],
  ['allow', ...bash('ls -la && cat package.json | head -20')],
  ['allow', ...bash('npx --no tsc --noEmit')],
  ['allow', ...bash('node scripts/algo.mjs')],
];

for (const [expected, tool, toolInput] of cases) {
  const label = toolInput.command ?? `${tool} ${toolInput.file_path ?? toolInput.glob ?? ''}`;
  test(`claude · ${expected} · ${label.split('\n')[0]}`, () => {
    assert.equal(decide('claude', tool, toolInput), expected);
  });
  if (tool === 'Bash') {
    // En Codex no existe "preguntar": lo que en Claude pregunta, se bloquea.
    const codexExpected = expected === 'ask' ? 'deny' : expected;
    test(`codex · ${codexExpected} · ${label.split('\n')[0]}`, () => {
      assert.equal(decide('codex', tool, toolInput), codexExpected);
    });
  }
}

test('los ejecutores conservan el motivo de la operación interna', () => {
  for (const [command, reason] of [
    ['npm run dev:all', /\.env/],
    ['concurrently "npm:job:*"', /git push/],
    ['npm run start:prod', /prod:apply-migrations/],
    ['run-p verify:all', /dependencias/],
    ['nodemon --exec "git push"', /git push/],
    ['npm run loop:a', /cadena de scripts/],
    ['concurrently "cat .env" "git push"', /git push/],
  ]) {
    for (const agent of ['claude', 'codex']) {
      assert.match(inspect(agent, ...bash(command)).permissionDecisionReason, reason, command);
    }
  }
});

test('limita la expansión de tareas aunque no formen un ciclo', () => {
  const command = 'run-p ' + 'lint '.repeat(513);
  const result = inspect('codex', ...bash(command));
  assert.equal(result.permissionDecision, 'deny');
  assert.match(result.permissionDecisionReason, /Demasiadas tareas/);
});

// Ediciones de Codex: llegan como un patch.
const patch = (path) => ['apply_patch', { command: `*** Begin Patch\n*** Update File: ${path}\n@@\n-a\n+b\n*** End Patch` }];
test('codex · allow · patch a src/app.ts', () => assert.equal(decide('codex', ...patch('/p/src/app.ts')), 'allow'));
test('codex · deny · patch a .env', () => assert.equal(decide('codex', ...patch('/p/.env')), 'deny'));
test('codex · deny · patch a .env.test.local', () => assert.equal(decide('codex', ...patch('/p/.env.test.local')), 'deny'));
test('codex · deny · patch dentro de .git', () => assert.equal(decide('codex', ...patch('/p/.git/config')), 'deny'));
test('codex · deny · patch al guard', () => assert.equal(decide('codex', ...patch('/p/.sbl/guard.mjs')), 'deny'));
test('codex · deny · patch a .codex/config.toml', () => assert.equal(decide('codex', ...patch('/p/.codex/config.toml')), 'deny'));

test('si el JSON de entrada está roto, bloquea', () => {
  const run = spawnSync('node', [guard, 'claude'], { input: 'no es json', encoding: 'utf8' });
  assert.equal(JSON.parse(run.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('el motivo del bloqueo le dice al agente qué hacer', () => {
  const run = spawnSync('node', [guard, 'codex'], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit -m x' }, cwd: project }),
    encoding: 'utf8',
  });
  const reason = JSON.parse(run.stdout).hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /git commit/);
  assert.match(reason, /comando exacto/);
});
