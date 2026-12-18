#!/usr/bin/env node
// spec-build-lab · guard
//
// Hook PreToolUse de Claude Code y de Codex. Recibe por stdin el JSON de la
// herramienta que el agente quiere usar y decide: dejarla pasar, bloquearla o,
// sólo en Claude Code, preguntarle al humano.
//
//   node .sbl/guard.mjs claude    desde .claude/settings.json
//   node .sbl/guard.mjs codex     desde .codex/hooks.json
//
// Reglas (DESIGN.md §4):
//   git y gh       sólo lectura (git ls-remote lee el remoto sin escribir en
//                  .git). npm version sólo con --no-git-tag-version: sin eso
//                  commitea y crea el tag.
//   base de datos  nada de prisma migrate/db/studio ni clientes de Postgres.
//   producción     nada de vercel ni scripts prod:*, *deploy*, *migra*, db:*,
//                  release y release:*.
//   dependencias   nada de install/add/remove/update; npx sólo con --no.
//   .git           no se escribe fuera de git; leerlo está permitido.
//   control        .sbl/, .codex/ y .claude/settings*.json no se escriben: los
//                  hooks siguen aprobados aunque cambie el guard, así que el
//                  agente no puede tocar los archivos que lo controlan.
//   .env*          Claude Code pregunta; Codex bloquea (sus hooks no preguntan).
//
// Es una protección contra errores, no contra una evasión deliberada: no
// resuelve variables, globs de shell, alias ni el contenido de scripts .sh. Si algo
// falla al analizar, bloquea.

// El Node del hook puede diferir del que ejecutó el instalador. Un import
// nombrado de globSync abortaría en Node 20 antes de poder responder deny.
import fs, { readFileSync, existsSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';

const agent = process.argv[2] === 'codex' ? 'codex' : 'claude';
const HINT = 'Si hace falta, pasale al humano el comando exacto para que lo ejecute él.';
const denies = [];
const asks = [];
const deny = (reason) => denies.push(reason);

// ---------------------------------------------------------------- comandos

// Separa un comando de shell en segmentos, uno por comando simple. Corta en
// ; & | ( ) y saltos de línea. Cada segmento tiene sus palabras sin comillas
// (w), los destinos de redirecciones (r) y los cuerpos de sus heredocs (docs).
// Saltea comentarios. Una sustitución $( ) o ` ` sale como segmento aparte y
// el comando que la contiene sigue donde estaba: en `rm "$(pwd)/.git/x"` el
// segmento de rm tiene la palabra "/.git/x".
function splitCommands(src) {
  const segs = [];
  const stack = [];
  const heredocs = [];
  let w = [], r = [], docs = [], cur = '', has = false, q = '', redir = false, piped = false;
  const endWord = () => {
    if (has || cur !== '') (redir ? r : w).push(cur);
    cur = ''; has = false; redir = false;
  };
  const endSeg = () => {
    endWord();
    if (w.length || r.length || docs.length) segs.push({ w, r, docs, piped });
    w = []; r = []; docs = []; piped = false;
  };
  const open = (bt) => {
    stack.push({ bt, w, r, docs, cur, q, redir, piped });
    w = []; r = []; docs = []; cur = ''; has = false; q = ''; redir = false; piped = false;
  };
  const close = () => {
    endSeg();
    ({ w, r, docs, cur, q, redir, piped } = stack.pop());
    has = true;
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q === "'") { if (c === "'") q = ''; else cur += c; continue; }
    if (c === '\\') {
      if (src[i + 1] !== '\n') { cur += src[i + 1] ?? ''; has = true; }
      i++; continue;
    }
    if (c === '`') {
      if (stack.at(-1)?.bt) close();
      else open(true);
      continue;
    }
    if (c === '$' && src[i + 1] === '(') { open(false); i++; continue; }
    if (q === '"') { if (c === '"') q = ''; else cur += c; continue; }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === '#' && cur === '' && !has) {
      while (i + 1 < src.length && src[i + 1] !== '\n') i++;
      continue;
    }
    if (c === ')' && stack.length && !stack.at(-1).bt) { close(); continue; }
    if (src.startsWith('<<', i) && !src.startsWith('<<<', i)) {
      const m = /^<<(-?)[ \t]*(?:'([^']*)'|"([^"]*)"|\\?([\w.-]+))/.exec(src.slice(i));
      if (m) {
        endWord();
        const doc = { strip: m[1] === '-', delim: m[2] ?? m[3] ?? m[4], body: [] };
        heredocs.push(doc);
        docs.push(doc);
        i += m[0].length - 1; continue;
      }
    }
    if (c === '\n') {
      endSeg();
      while (heredocs.length) {
        const { strip, delim, body } = heredocs.shift();
        while (i < src.length) {
          const end = src.indexOf('\n', i + 1);
          const line = src.slice(i + 1, end === -1 ? src.length : end);
          i = end === -1 ? src.length : end;
          if ((strip ? line.replace(/^\t+/, '') : line) === delim) break;
          body.push(line);
        }
      }
      continue;
    }
    if (c === '<' || c === '>') {
      if (/^\d+$/.test(cur)) { cur = ''; has = false; } else endWord();
      while ('<>&|'.includes(src[i + 1] ?? 'x')) i++;
      redir = true; continue;
    }
    if (';&|()'.includes(c)) {
      endSeg();
      if (c === '|' && src[i + 1] !== '|') piped = true;
      else if (c === '|') i++;
      continue;
    }
    if (c === ' ' || c === '\t') { if (has || cur !== '') endWord(); continue; }
    cur += c;
  }
  while (stack.length) close();
  endSeg();
  return segs;
}

const base = (word) => word.replace(/^.*\//, '');
const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'fi', 'while', 'until', 'do', 'done', '!', '{', '}']);
// Envoltorios que ejecutan otro comando, con sus opciones que llevan argumento.
const WRAPPERS = {
  env: /^(-u|-C|--unset|--chdir)$/, sudo: /^(-u|-g|-h|-p|-C|-D|-R|-T|-U|-r|-t)$/,
  nice: /^(-n|--adjustment)$/, nohup: null, command: null, builtin: null, exec: /^-a$/,
  time: /^(-o|-f)$/, timeout: /^(-s|-k|--signal|--kill-after)$/,
  xargs: /^(-I|-J|-L|-n|-P|-s|-E|-d|-a)$/, stdbuf: null,
  'cross-env': null, 'cross-env-shell': null, dotenv: /^(-e|-v|-p|--print)$/,
  'env-cmd': /^(-f|--file|-e|--environments|-r|--rc-file)$/,
};

function checkCommand(src, ctx) {
  let prev = null;
  for (const seg of splitCommands(src)) {
    checkSegment(seg, ctx, seg.piped ? prev : null);
    prev = seg;
  }
}

// Sólo se exceptúa el argumento del cargador en un script de pruebas.
// El resto de los argumentos, las redirecciones y el comando se revisan igual.
function testEnvIndex(words) {
  const loader = words[0];
  const flagIndex = loader === 'node' && words[1] === '--test' ? 2 : 1;
  const [flag, inline] = (words[flagIndex] ?? '').split(/=(.*)/s);
  const index = inline === undefined ? flagIndex + 1 : flagIndex;
  if (!/^(?:\.\/)?\.env\.test(?:\.local)?$/.test(inline ?? words[index])) return -1;
  if (loader === 'node' && flag === '--env-file') {
    return flagIndex === 2 || words[index + 1] === '--test' ? index : -1;
  }
  if ((loader === 'dotenv' && flag === '-e') ||
      (loader === 'env-cmd' && ['-f', '--file'].includes(flag))) {
    const runner = index + (words[index + 1] === '--' ? 2 : 1);
    const name = words[runner];
    if (['vitest', 'jest', 'mocha'].includes(name) ||
        (name === 'node' && words[runner + 1] === '--test') ||
        (name === 'playwright' && words[runner + 1] === 'test')) return index;
  }
  return -1;
}

// `from`: el segmento que le pasa su salida por un pipe, si lo hay.
function checkSegment(seg, ctx, from = null) {
  const allowed = ctx.testScript && ctx.cwd === ctx.start ? testEnvIndex(seg.w) : -1;
  if (seg.w.some((word, i) => i !== allowed && isEnvPath(word)) || seg.r.some(isEnvPath)) envAccess();
  if (writesPath(seg, isGitPath, ctx)) deny(GIT_MSG);
  if (writesPath(seg, isControlPath, ctx)) deny(CONTROL_MSG);
  checkWords(seg.w, ctx);
  // Un shell sin -c lee los comandos de su entrada: un heredoc (bash <<'SH'),
  // un here-string (bash <<< "...") o un archivo redirigido. Se revisan como
  // comandos; un nombre de archivo revisado así no bloquea nada.
  const shell = /^(bash|sh|zsh|dash)$/.test(base(seg.w[programIndex(seg.w)] ?? ''));
  if (shell && !seg.w.some((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a))) {
    seg.docs.forEach((d) => checkCommand(d.body.join('\n'), ctx));
    seg.r.forEach((src) => checkCommand(src, ctx));
    // cat <<'EOF' | bash, echo "..." | sh
    if (from) {
      from.docs.forEach((d) => checkCommand(d.body.join('\n'), ctx));
      const feeder = from.w.slice(programIndex(from.w));
      if (/^(echo|printf)$/.test(base(feeder[0] ?? ''))) checkCommand(feeder.slice(1).filter((a) => !/^-/.test(a)).join(' '), ctx);
    }
  }
}

// Posición del programa que se ejecuta: saltea asignaciones (A=1), palabras
// clave y envoltorios con sus opciones. checkWords también necesita saber
// si cargan archivos implícitos o si ejecutan texto como un script.
function programIndex(words, details = {}) {
  let i = 0;
  while (i < words.length) {
    const t = base(words[i]);
    if (/^[A-Za-z_]\w*=/.test(words[i]) || KEYWORDS.has(words[i])) { i++; continue; }
    if (!(t in WRAPPERS)) break;
    i++;
    let shell = t === 'cross-env-shell';
    while (i < words.length && words[i].startsWith('-')) {
      if (words[i] === '--') { i++; break; }
      if (t === 'env' && /^(-S|--split-string)$/.test(words[i])) {
        details.commands?.push(words[i + 1] ?? '');
        i++;
      } else if (t === 'dotenv' && /^-c(?:=|$)/.test(words[i])) {
        // Incluso "-c test" carga .env y .env.local. El nombre es opcional.
        details.cascade = true;
        if (words[i] === '-c' && words[i + 1] && !words[i + 1].startsWith('-')) i++;
      } else if (t === 'env-cmd' && words[i] === '--use-shell') shell = true;
      else if (WRAPPERS[t]?.test(words[i])) i++;
      i++;
    }
    if (shell) {
      if (t === 'cross-env-shell') {
        while (i + 1 < words.length && /^[A-Za-z_]\w*=/.test(words[i])) i++;
      }
      // Si ya viene un shell con sus argumentos, conservá las comillas de -c.
      if (!/^(bash|sh|zsh|dash)$/.test(base(words[i] ?? ''))) {
        details.shell = true;
        break;
      }
    }
    if (t === 'timeout') i++;
  }
  return i;
}

// Revisa un comando ya separado en palabras.
function checkWords(words, ctx) {
  const details = { commands: [] };
  const i = programIndex(words, details);
  if (details.cascade) envAccess();
  details.commands.forEach((src) => checkCommand(src, ctx));
  if (i >= words.length) return;
  if (details.shell) return checkCommand(words.slice(i).join(' '), { ...ctx });
  const name = base(words[i]);
  const args = words.slice(i + 1);
  switch (name) {
    case 'concurrently': case 'conc': case 'npm-run-all': case 'run-p': case 'run-s':
      return checkRunner(name, args, ctx);
    case 'nodemon': return checkNodemon(args, ctx);
    case 'git': return checkGit(args);
    case 'gh': return checkGh(args);
    case 'prisma': return checkPrisma(args);
    case 'npm': return checkNpm(args, ctx);
    case 'pnpm': case 'yarn': case 'bun': return checkOtherPm(name, args, ctx);
    case 'npx': return checkNpx(args, ctx, 'npx');
    case 'pnpx': case 'bunx':
      return deny(`\`${name}\` descarga paquetes. Instalar dependencias lo hace el humano.`);
    case 'vercel': case 'vc':
      if (args.length === 1 && /^(-v|--version|-h|--help|help)$/.test(args[0])) return;
      return deny('`vercel` actúa sobre los proyectos y deploys de Vercel. Producción la maneja el humano.');
    case 'psql': case 'pg_dump': case 'pg_dumpall': case 'pg_restore': case 'createdb': case 'dropdb':
      return deny(`\`${name}\` se conecta a una base de datos. El humano gestiona las bases del proyecto.`);
    case 'bash': case 'sh': case 'zsh': case 'dash': {
      const flag = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
      if (flag !== -1) checkCommand(args[flag + 1] ?? '', ctx);
      return;
    }
    case 'eval': return checkCommand(args.join(' '), ctx);
    case 'cd':
      if (args[0] && args[0] !== '-') ctx.cwd = resolve(ctx.cwd, args[0]);
      return;
    case 'find':
      args.forEach((a, j) => {
        if (!/^-(exec|execdir|ok|okdir)$/.test(a)) return;
        const end = args.findIndex((b, k) => k > j && (b === ';' || b === '+'));
        checkWords(args.slice(j + 1, end === -1 ? undefined : end), ctx);
      });
      return;
  }
}

// -------------------------------------------------------- ejecutores de tareas

// Los valores de --names, --prefix, etc. son datos. En cambio --teardown
// contiene un comando. Las opciones de npm-run-all tienen otros significados.
const CONCURRENT = {
  flags: new Set(['-k', '--kill-others', '--kill-others-on-fail', '-r', '--raw', '-g', '--group',
    '-i', '--handle-input', '--timings', '--no-color', '--color', '--pad-prefix',
    '-P', '--passthrough-arguments', '-h', '--help', '-v', '-V', '--version']),
  values: new Set(['-m', '--max-processes', '-n', '--names', '-s', '--success', '--hide', '--show',
    '--teardown', '-ks', '--kill-signal', '--kill-timeout', '-p', '--prefix', '-c', '--prefix-colors',
    '-l', '--prefix-length', '-t', '--timestamp-format', '--restart-tries', '--restart-after',
    '--default-input-target']),
};
const RUN_ALL = {
  flags: new Set(['-p', '--parallel', '-s', '--serial', '--sequential', '-c', '--continue-on-error',
    '-l', '--print-label', '-n', '--print-name', '-r', '--race', '--silent', '--aggregate-output',
    '--color', '--no-color', '-h', '--help', '-v', '--version']),
  values: new Set(['--max-parallel']),
};
const NODEMON = {
  flags: new Set(['--verbose', '-V', '--quiet', '-q', '--no-stdin', '-I', '--on-change-only', '-C',
    '--legacy-watch', '-L', '--no-colors', '--no-colours', '--spawn', '--exitcrash', '--no-update-notifier']),
  values: new Set(['--exec', '-x', '--cwd', '--watch', '-w', '--ignore', '-i', '--ext', '-e',
    '--delay', '-d', '--signal', '-s', '--config', '--polling-interval', '-P']),
};

// La profundidad de checkScript limita los ciclos. También hay que acotar
// cuántas ramas pueden generar en conjunto los ejecutores de una acción.
let runnerTasks = 0;
function countRunnerTask() {
  if (++runnerTasks > 512) throw new Error('Demasiadas tareas. Revisá los comandos por separado.');
}

function checkRunner(name, args, ctx) {
  const concurrent = name === 'concurrently' || name === 'conc';
  const options = concurrent ? CONCURRENT : RUN_ALL;
  const tasks = [];
  let passthrough = false, extra = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') { extra = args.slice(i + 1); break; }
    if (!arg.startsWith('-')) { tasks.push(arg); continue; }
    const [key, inline] = arg.split(/=(.*)/s);
    if (options.flags.has(key)) {
      if (key === '-P' || key === '--passthrough-arguments') {
        const value = inline ?? (/^(true|false)$/.test(args[i + 1]) ? args[++i] : 'true');
        if (!/^(true|false)$/.test(value)) throw new Error(`Valor ambiguo de ${key}.`);
        passthrough = value === 'true';
      }
      continue;
    }
    if (!options.values.has(key)) throw new Error(`No pude verificar la opción ${key} de ${name}.`);
    const value = inline ?? args[++i];
    if (!value || /^-(?!\d)/.test(value)) throw new Error(`Falta el valor de ${key}.`);
    if (key === '--teardown') {
      countRunnerTask();
      checkCommand(value, { ...ctx });
    }
  }

  if (concurrent && !passthrough) tasks.push(...extra);
  for (const task of tasks) {
    countRunnerTask();
    if (concurrent) {
      // Cada proceso tiene su propio directorio. Un cd no afecta al siguiente.
      checkConcurrentCommand(task, passthrough ? extra : null, ctx);
    } else {
      // "lint -- --fix" es una tarea con argumentos, no un comando de shell.
      const [script, ...params] = task.trim().split(/\s+/);
      if (params.some(isEnvPath)) envAccess();
      if (/\{(?:[@*]|\d+)/.test(script)) throw new Error('No pude resolver el nombre de la tarea.');
      if (/[?*[{(]/.test(script)) checkPattern(script, ctx, false);
      else checkScript(script, ctx.cwd, ctx);
    }
  }
}

const shellWord = (arg) => "'" + arg.replaceAll("'", "'\\''") + "'";

function checkConcurrentCommand(task, extra, ctx) {
  // La CLI quita un par adicional de comillas que abarque todo el comando.
  let src = task.trim().replace(/^"([^"]*)"$|^'([^']*)'$/s, '$1$2');
  if (extra) {
    src = src.replace(/\{([@*]|[1-9]\d*)\}/g, (token, key, at) => {
      // Sólo sustituir argumentos completos. En un script npm pueden faltar
      // los argumentos que se agregarían al ejecutar el script.
      if (!extra.length || /['"]/.test(task) || (at && !/\s/.test(src[at - 1])) ||
          (src[at + token.length] && !/\s/.test(src[at + token.length]))) {
        throw new Error('No pude verificar los argumentos de concurrently.');
      }
      if (key === '@') return extra.map(shellWord).join(' ');
      if (key === '*') return shellWord(extra.join(' '));
      return extra[key - 1] === undefined ? '' : shellWord(extra[key - 1]);
    });
  }
  // Conservar las opciones de workspace y las cadenas de shell que siguen
  // al atajo. Los patrones se resuelven cuando ya se conoce el paquete.
  src = src.replace(/^(npm|pnpm|yarn|bun):(?=\S)/, '$1 run ');
  if (/\*\(!/.test(src)) throw new Error('No pude verificar el filtro de exclusión de concurrently.');
  checkCommand(src, { ...ctx, concurrent: true });
}

// concurrently sustituye un * que puede atravesar ":". npm-run-all usa
// globs de rutas con ":" como separador: * abarca un nivel y ** varios.
function checkPattern(pattern, ctx, concurrent) {
  const pkg = findPackageJson(ctx.cwd);
  if (!pkg) throw new Error('No pude resolver el patrón de scripts sin package.json.');
  let matches;
  if (concurrent) {
    const [prefix, suffix] = pattern.split('*');
    if (pattern.indexOf('*') !== pattern.lastIndexOf('*')) throw new Error('Patrón de concurrently ambiguo.');
    matches = (key) => key.startsWith(prefix) && key.endsWith(suffix) && key.length >= prefix.length + suffix.length;
  } else {
    const swap = (s) => s.replace(/[:/]/g, (c) => c === ':' ? '/' : ':');
    const glob = swap(pattern);
    // Evitar expansiones combinatorias de rangos y grupos de alternativas.
    if (/\{.*\{|\{[^}]*\.\./.test(glob)) throw new Error('Patrón de tareas demasiado complejo.');
    matches = (key) => posix.matchesGlob(swap(key), glob);
  }
  for (const key of Object.keys(pkg.json.scripts ?? {})) {
    if (!matches(key)) continue;
    countRunnerTask();
    checkScript(key, pkg.dir, { ...ctx, concurrent: false });
  }
}

function checkNodemon(args, ctx) {
  const rest = [];
  let cwd = ctx.cwd, exec;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') { rest.push(...args.slice(i + 1)); break; }
    const [key, inline] = arg.split(/=(.*)/s);
    if (NODEMON.flags.has(key)) continue;
    if (!NODEMON.values.has(key)) { rest.push(arg); continue; }
    const value = inline ?? args[++i];
    if (!value) throw new Error(`Falta el valor de ${key}.`);
    if (key === '--cwd') cwd = resolve(cwd, value);
    if (key === '--exec' || key === '-x') {
      if (exec) throw new Error('Hay más de un --exec en nodemon.');
      exec = value;
    }
  }
  // --exec npm run check también delega los argumentos posteriores a npm.
  if (exec) checkCommand([exec, ...rest.map(shellWord)].join(' '), { ...ctx, cwd });
}

// ---------------------------------------------------------------- git y gh

const GIT_READ = new Set([
  'status', 'diff', 'log', 'show', 'blame', 'annotate', 'merge-base', 'rev-parse', 'rev-list', 'ls-remote',
  'ls-files', 'ls-tree', 'cat-file', 'describe', 'shortlog', 'grep', 'name-rev', 'for-each-ref',
  'show-ref', 'check-ignore', 'range-diff', 'whatchanged', 'version', 'help',
]);

function checkGit(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    const a = args[i];
    if (a === '-c' || a.startsWith('--config-env')) {
      return deny('`git -c` puede cambiar la configuración y ejecutar programas. Usá git sin `-c`.');
    }
    if (a === '--version' || a === '--help') return;
    if (/^(-C|--git-dir|--work-tree|--namespace)$/.test(a)) i++;
    i++;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (sub === undefined) return;
  if (rest.some((a) => /^--output(=|$)/.test(a) || a === '--open-files-in-pager' || (sub === 'grep' && /^-O/.test(a)))) {
    return deny(`\`git ${sub}\` con esa opción escribe archivos o abre programas.`);
  }
  // ls-remote ejecuta el programa que le pasen con --upload-pack.
  if (sub === 'ls-remote' && rest.some((a) => /^(-u|--upload-pack)/.test(a))) {
    return deny('`git ls-remote` con `--upload-pack` ejecuta un programa. Usá `git ls-remote origin …` sin esa opción.');
  }
  const only = (allowed) => rest.every((a) => allowed.includes(a));
  if (GIT_READ.has(sub)) return;
  if (sub === 'branch' && only(['--show-current', '-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '--list', '-l'])) return;
  if (sub === 'remote' && (only(['-v', '--verbose']) || ['get-url', 'show'].includes(rest[0]))) return;
  if (sub === 'tag' && only(['-l', '--list'])) return;
  if (sub === 'stash' && ['list', 'show'].includes(rest[0])) return;
  if (sub === 'reflog' && (rest[0] === undefined || rest[0] === 'show' || rest[0].startsWith('-'))) return;
  if (sub === 'worktree' && rest[0] === 'list') return;
  if (sub === 'config' && ['--get', '--get-all', '--get-regexp', '--list', '-l'].includes(rest[0])) return;
  deny(`\`git ${sub}${rest.length ? ' …' : ''}\` escribe en git o no está entre las lecturas permitidas. Git lo maneja el humano; los agentes sólo leen (status, diff, log, show, blame…).`);
}

const GH_READ = {
  pr: ['view', 'list', 'diff', 'checks', 'status'], issue: ['view', 'list', 'status'],
  repo: ['view'], run: ['view', 'list'], release: ['view', 'list'], workflow: ['view', 'list'],
  auth: ['status'],
};

function checkGh(args) {
  if (args.length === 0 || /^(--version|--help|-h)$/.test(args[0])) return;
  if (GH_READ[args[0]]?.includes(args[1])) return;
  deny(`\`gh ${args.slice(0, 2).join(' ')}\` no está entre las lecturas permitidas. GitHub lo maneja el humano; los agentes sólo leen (gh pr view, gh pr diff, gh issue view…).`);
}

// -------------------------------------------------- base de datos y paquetes

function firstPositional(args, takesArg) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--') return args[i + 1];
    if (!args[i].startsWith('-')) return args[i];
    if (takesArg?.test(args[i])) i++;
  }
  return undefined;
}

function checkPrisma(args) {
  const sub = firstPositional(args, /^(--schema|--config)$/);
  if (['migrate', 'db', 'studio'].includes(sub)) {
    deny(`\`prisma ${sub}\` puede conectarse a la base de datos. Lo ejecuta el humano.`);
  }
}

const NPM_INSTALL = new Set([
  'install', 'i', 'in', 'ins', 'inst', 'insta', 'instal', 'isnt', 'isnta', 'isntal', 'isntall', 'add',
  'ci', 'clean-install', 'ic', 'install-clean', 'isntall-clean', 'install-test', 'it',
  'install-ci-test', 'cit', 'uninstall', 'unlink', 'un', 'remove', 'rm', 'r', 'update', 'up',
  'upgrade', 'udpate', 'link', 'ln', 'dedupe', 'ddp', 'prune', 'rebuild', 'rb', 'init', 'innit', 'create',
]);
const NPM_REGISTRY = new Set(['publish', 'unpublish', 'deprecate', 'dist-tag', 'owner', 'login', 'logout', 'adduser', 'add-user', 'token', 'access']);
const NPM_ARG = /^(--prefix|-C|--workspace|-w|--userconfig|--cache|--registry|--loglevel|--script-shell)$/;
const INSTALL_MSG = 'Instalar, quitar o actualizar dependencias lo hace el humano. Proponé la librería y el comando exacto (por ejemplo `npm install -D --save-exact <paquete>@<versión>`).';

// npm acepta opciones antes y después del subcomando. Lo que sigue a --
// pertenece al comando o al script y no selecciona un workspace.
function npmOptions(args, cwd) {
  const selectors = [];
  const positional = [];
  const execFlags = [];
  let dir = cwd, all = false, includeRoot = false, noTag = false;
  for (let j = 0; j < args.length; j++) {
    const arg = args[j];
    if (arg === '--') { positional.push(...args.slice(j + 1)); break; }
    if (!arg.startsWith('-')) {
      // Desde el ejecutable, las opciones pertenecen al programa invocado.
      if (['exec', 'x'].includes(positional[0])) { positional.push(...args.slice(j)); break; }
      positional.push(arg);
      continue;
    }
    const [key, inline] = arg.split(/=(.*)/s);
    if (NPM_ARG.test(key)) {
      const value = inline ?? args[++j];
      if (!value) throw new Error(`Falta el valor de ${key}.`);
      if (key === '--workspace' || key === '-w') selectors.push(value);
      if (key === '--prefix' || key === '-C') dir = resolve(cwd, value);
    } else if (['-ws', '--workspaces', '--workspaces=true'].includes(arg)) all = true;
    else if (['--include-workspace-root', '--include-workspace-root=true'].includes(arg)) includeRoot = true;
    else if (['--no-git-tag-version', '--git-tag-version=false'].includes(arg)) noTag = true;
    else if (['--git-tag-version', '--git-tag-version=true'].includes(arg)) noTag = false;
    else if (['-c', '--call', '-p', '--package'].includes(key) && ['exec', 'x'].includes(positional[0])) {
      const value = inline ?? args[++j];
      if (!value) throw new Error(`Falta el valor de ${key}.`);
      execFlags.push(key, value);
    } else if (['--no', '--no-install', '--yes=false', '--yes', '-y', '--yes=true'].includes(arg)) {
      execFlags.push(arg);
    }
  }
  return { positional, dir, selectors, all, includeRoot, noTag, execFlags };
}

function npmScriptDirs({ dir, selectors, all, includeRoot }) {
  if (!selectors.length && !all) return [dir];
  let root = findPackageJson(dir);
  while (root && !root.json.workspaces && dirname(root.dir) !== root.dir) {
    root = findPackageJson(dirname(root.dir));
  }
  const patterns = root?.json.workspaces?.packages ?? root?.json.workspaces;
  if (!Array.isArray(patterns)) throw new Error('No pude identificar los workspaces de npm.');
  const dirs = new Set(includeRoot ? [root.dir] : []);
  const missing = new Set(selectors);
  const paths = patterns.filter((p) => !p.startsWith('!')).map((p) => join(p, 'package.json'));
  const exclude = ['**/node_modules/**', '**/.git/**',
    ...patterns.filter((p) => p.startsWith('!')).map((p) => join(p.slice(1), 'package.json'))];
  for (const file of fs.globSync(paths, { cwd: root.dir, exclude })) {
    const path = resolve(root.dir, file);
    const workspace = dirname(path);
    const { name } = JSON.parse(readFileSync(path, 'utf8'));
    if (all) dirs.add(workspace);
    for (const selector of selectors) {
      // npm admite el nombre, la ruta y la carpeta padre de varios paquetes.
      const parent = resolve(root.dir, selector);
      if (selector === name || workspace === parent || workspace.startsWith(parent + '/')) {
        dirs.add(workspace);
        missing.delete(selector);
      }
    }
  }
  if (missing.size || !dirs.size) throw new Error('No pude verificar los workspaces seleccionados.');
  return dirs;
}

function checkNpm(args, ctx) {
  const options = npmOptions(args, ctx.cwd);
  const [sub, value] = options.positional;
  if (sub === 'exec' || sub === 'x') {
    const command = [...options.execFlags, '--', ...options.positional.slice(1)];
    for (const dir of npmScriptDirs(options)) {
      checkNpx(command, { ...ctx, cwd: dir, start: dir }, 'npm exec');
    }
    return;
  }
  const script = (name) => {
    if (!name || RISKY_SCRIPT.test(name)) return checkScript(name, options.dir, ctx);
    for (const dir of npmScriptDirs(options)) checkScript(name, dir, ctx);
  };
  if (NPM_INSTALL.has(sub)) return deny(INSTALL_MSG);
  if (NPM_REGISTRY.has(sub)) return deny(`\`npm ${sub}\` actúa sobre el registro de npm. Lo hace el humano.`);
  // Sin argumentos sólo muestra las versiones. Con uno, cambia la versión,
  // corre preversion/version/postversion y, salvo --no-git-tag-version,
  // commitea y crea el tag.
  if (sub === 'version' && value) {
    if (!options.noTag) {
      return deny('`npm version` sin `--no-git-tag-version` commitea y crea el tag. Usá `npm version X.Y.Z --no-git-tag-version`: el commit y el tag los hace el humano.');
    }
    return script('version');
  }
  if (['test', 't', 'tst', 'start', 'stop', 'restart'].includes(sub)) {
    return script({ t: 'test', tst: 'test' }[sub] ?? sub);
  }
  if (['run', 'run-script', 'rum', 'urn'].includes(sub)) return script(value);
}

function checkOtherPm(name, args, ctx) {
  const sub = firstPositional(args);
  if (name === 'yarn' && sub === undefined) return deny(INSTALL_MSG);
  if (['install', 'i', 'add', 'remove', 'rm', 'uninstall', 'un', 'update', 'up', 'upgrade', 'link', 'unlink', 'import', 'prune', 'dedupe', 'ci'].includes(sub)) return deny(INSTALL_MSG);
  if (['dlx', 'x', 'create', 'init'].includes(sub)) return deny(`\`${name} ${sub}\` descarga paquetes. Lo hace el humano.`);
  if (sub === 'version') return deny(`\`${name} version\` puede commitear y crear el tag. Usá \`npm version X.Y.Z --no-git-tag-version\`.`);
  if (sub === 'run') return checkScript(firstPositional(args.slice(args.indexOf('run') + 1)), ctx.cwd, ctx);
  // Estos gestores también admiten invocar scripts por su nombre sin "run".
  if (sub) return checkScript(sub, ctx.cwd, ctx);
}

function checkNpx(args, ctx, label) {
  let i = 0;
  let noInstall = false;
  while (i < args.length && args[i].startsWith('-') && args[i] !== '--') {
    const a = args[i];
    if (a === '--no' || a === '--no-install' || a === '--yes=false') noInstall = true;
    if (a === '--yes' || a === '--yes=true' || a === '-y') noInstall = false;
    if (a === '-c' || a === '--call') { checkCommand(args[i + 1] ?? '', ctx); i++; }
    else if (a === '-p' || a === '--package') i++;
    i++;
  }
  if (args[i] === '--') i++;
  if (!noInstall) {
    return deny(`\`${label}\` sin \`--no\` puede descargar e instalar paquetes. Usá \`npx --no ${args.slice(i).join(' ')}\`.`);
  }
  if (i < args.length) checkWords(args.slice(i), ctx);
}

// También se inspeccionan test, test:* y sus scripts pre/post. El nombre
// o la mención en AGENTS.md no demuestran que el entorno esté aislado.
const RISKY_SCRIPT = /^prod(:|$)|deploy|migra|^db(:|$)|^release(:|$)/i;

function checkScript(name, dir, ctx) {
  if (!name) return;
  if (ctx.concurrent && name.includes('*')) return checkPattern(name, { ...ctx, cwd: dir }, true);
  if (RISKY_SCRIPT.test(name)) {
    return deny(`El script \`${name}\` puede afectar producción, publicaciones o bases de datos. Lo ejecuta el humano.`);
  }
  if ((ctx.depth ?? 0) > 5) return deny(`No pude verificar la cadena de scripts que llama a \`${name}\`.`);
  const pkg = findPackageJson(dir);
  if (!pkg) return;
  const scripts = pkg.json.scripts ?? {};
  for (const n of [`pre${name}`, name, `post${name}`]) {
    if (typeof scripts[n] !== 'string') continue;
    checkCommand(scripts[n], {
      cwd: pkg.dir, start: pkg.dir, depth: (ctx.depth ?? 0) + 1, testScript: /^test(:|$)/.test(n),
    });
  }
}

function findPackageJson(dir) {
  for (let d = dir; ; d = dirname(d)) {
    const file = join(d, 'package.json');
    if (existsSync(file)) return { dir: d, json: JSON.parse(readFileSync(file, 'utf8')) };
    if (dirname(d) === d) return null;
  }
}

// ------------------------------------------------------------ rutas y archivos

const isGitPath = (p) => /(^|\/)\.git(\/|$)/.test(p);
const isEnvPath = (p) => /(^|[/=:])\.env([.*][\w.*-]*)?$/.test(p) && !/\.env\.(example|sample|template)$/.test(p);

// Archivos de control del harness: el guard, el estado, los hooks y el sandbox,
// en el proyecto y en las carpetas de configuración del usuario.
const isControlPath = (p) => /(^|\/)\.(sbl|codex)(\/|$)/.test(p) || /(^|\/)\.claude\/settings(\.local)?\.json$/.test(p);
const CONTROL_MSG = 'Los archivos de control del harness (.sbl/, .codex/, .claude/settings*.json) los cambia sólo el humano. Proponé el cambio exacto para que lo haga él.';
const GIT_MSG = 'No se escribe dentro de .git: git lo maneja el humano.';
const WRITERS = new Set(['cp', 'mv', 'rm', 'rmdir', 'unlink', 'tee', 'touch', 'truncate', 'ln', 'chmod', 'chown', 'install', 'dd', 'mkdir', 'rsync', 'shred']);

// Un programa escribe archivos si está en WRITERS, si es sed/perl con -i o si
// es find con -delete o con -exec de uno de ellos.
function writesFiles(words) {
  const args = words.slice(programIndex(words));
  const prog = base(args[0] ?? '');
  if (WRITERS.has(prog)) return true;
  if (prog === 'sed' || prog === 'perl') return args.some((a) => /^-[A-Za-z]*i|^--in-place/.test(a));
  if (prog === 'find') {
    return args.some((a, j) => a === '-delete' || (/^-(exec|execdir|ok|okdir)$/.test(a) && writesFiles(args.slice(j + 1))));
  }
  return false;
}

// Un comando escribe en una ruta que cumple `match` si la redirige ahí o si es
// un programa que escribe archivos y la nombra. Después de un `cd`, cada ruta
// se mira también desde la carpeta donde arrancó el comando: `cd .git && rm
// HEAD` nombra .git/HEAD.
function writesPath(seg, match, ctx) {
  const moved = ctx.cwd !== (ctx.start ?? ctx.cwd);
  const hits = (word) =>
    match(word) || (moved && !/^(-|\d+$)/.test(word) && match(relative(ctx.start, resolve(ctx.cwd, word))));
  if (seg.r.some(hits)) return true;
  return writesFiles(seg.w) && seg.w.slice(programIndex(seg.w) + 1).some(hits);
}

function envAccess() {
  if (agent === 'claude') {
    asks.push('Un agente quiere acceder a un archivo .env, que tiene credenciales. Permitilo sólo si se lo pediste vos.');
  } else {
    deny('Los archivos .env* tienen credenciales y los agentes no los leen ni los escriben. Si necesitás un dato de configuración, pedíselo al humano, sin que te pase secretos.');
  }
}

function checkFile(path, write) {
  if (!path) return;
  if (write && isGitPath(path)) deny(GIT_MSG);
  if (write && isControlPath(path)) deny(CONTROL_MSG);
  if (isEnvPath(path)) envAccess();
}

// Rutas que toca un patch de Codex (apply_patch).
const patchPaths = (patch) =>
  [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map((m) => m[1].trim());

// --------------------------------------------------------------------- main

function main() {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const tool = input.tool_name ?? '';
  const ti = input.tool_input ?? {};
  const cwd = input.cwd || process.cwd();
  const ctx = { cwd, start: cwd, depth: 0 };
  if (tool === 'Bash') {
    const command = String(ti.command ?? '');
    checkCommand(command, ctx);
    if (/^\s*apply_patch\b/.test(command)) patchPaths(command).forEach((p) => checkFile(p, true));
  } else if (tool === 'apply_patch') {
    patchPaths(String(ti.command ?? ti.input ?? '')).forEach((p) => checkFile(p, true));
  } else if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    checkFile(ti.file_path ?? ti.notebook_path, true);
  } else if (tool === 'Read') {
    checkFile(ti.file_path, false);
  } else if (tool === 'Grep') {
    checkFile(ti.path, false);
    checkFile(ti.glob, false);
  }
}

function respond(decision, reason) {
  const out = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } };
  process.stdout.write(`${JSON.stringify(out)}\n`);
}

// El guard debe poder arrancar aunque falten otros archivos del harness.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 20) || typeof fs.globSync !== 'function') {
  respond('deny', `Node.js ${process.versions.node} incompatible con el guard. Activá Node.js 22.20.0 o superior en el PATH del agente y reiniciá la sesión.`);
} else {
  try {
    main();
  } catch (error) {
    deny(`El guard no pudo analizar la acción (${error.message}) y la bloquea por seguridad.`);
  }
  const unique = (list) => [...new Set(list)].join(' ');
  if (denies.length) respond('deny', `Bloqueado por spec-build-lab: ${unique(denies)} ${HINT}`);
  else if (asks.length) respond('ask', `spec-build-lab: ${unique(asks)}`);
}
