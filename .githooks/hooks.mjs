// The git hooks (core.hooksPath points here, for every worktree too). A refused commit says why; nothing is changed.
//   pre-commit   text on your private denylist, a release pin behind its file's version, a released button without its
//                converter file, and the quick checks whose files are staged (tools/check.mjs --staged)
//   commit-msg   AI attribution trailers and footers, and the denylist
// The denylist is ~/.config/lofting/denylist, a pattern (regular expression, any case) a line. It is never printed, nor
// is what matched it: only where.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2 ** 30, stdio: ['ignore', 'pipe', 'pipe'] });
const lines = (text) => text.split('\n').filter(Boolean);

export function patterns(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    try { return new RegExp(l, 'i'); } catch { return new RegExp(l.replace(/[^\p{L}\p{N}\s]/gu, '\\$&'), 'i'); } // not a pattern: its own text, and no error naming it
  });
}
function denylist() {
  const file = `${homedir()}/.config/lofting/denylist`;
  if (existsSync(file)) return patterns(readFileSync(file, 'utf8'));
  console.error('Not checked against your denylist: there is no ~/.config/lofting/denylist.');
  return [];
}

// Where a `git diff -U0` adds a line that matches: "file:line".
export function denied(diff, deny) {
  const found = [];
  let file, line, left = 0; // left: the hunk's added lines still to come, so an added "++ b/x" isn't read as a file name
  for (const l of diff.split('\n')) {
    const hunk = !left && l.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/);
    if (hunk) { line = +hunk[1]; left = +(hunk[2] ?? 1); } else if (left && l[0] === '+') {
      if (deny.some((d) => d.test(l.slice(1)))) found.push(`${file}:${line}`);
      line++;
      left--;
    } else if (!left && l.startsWith('+++ b/')) file = l.slice(6).replace(/\t$/, '');
  }
  return found;
}

const AI = /claude|anthropic|openai|chatgpt|copilot|codex|cursor|gemini|devin\b|\baider\b|windsurf/i;
export function attribution(message) {
  const text = message.split(/^# -+ >8 -+$/m)[0]; // git commit -v puts the diff under this line
  return text.split('\n').filter((l) => !l.startsWith('#')).find((l) =>
    (/^\s*[a-z]+(-[a-z]+)*-(by|with|session|model)\s*:/i.test(l) && AI.test(l)) // Co-Authored-By, Assisted-By, Claude-Session
    || (/^\W*(co-?authored|generated|created|written|made|built|assisted)\s+(with|by|using)\b/i.test(l) && AI.test(l))
    || l.includes('🤖'));
}

const triple = (v) => v.split('-')[0].split('.').map(Number);
export function behind(a, b) {
  const [x, y] = [triple(a), triple(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] < y[i];
}
// `read` gives a file's staged text, or null.
export function stalePins(configs, staged, read) {
  return configs.flatMap((config) => JSON.parse(read(config)).resources
    .filter((r) => r.type === 'json' && r.params.post_release_value && (staged.includes(config) || staged.includes(r.path)))
    .map((r) => ({ pin: r.params.post_release_value, version: r.params.property.split('.').reduce((o, k) => o[k], JSON.parse(read(r.path))), path: r.path }))
    .filter(({ pin, version }) => behind(pin, version))
    .map(({ pin, version, path }) => `${config} pins ${pin} as the version after a release, behind ${path}'s ${version}. Set post_release_value to ${version}; tools/release.mjs keeps it in step.`));
}
// Version 0.1.0 loads the file without a version in its name.
export const missingConverters = (tags, has) => tags.map((t) => t.replace('lofting-button-', '')).filter((v) => v !== '0.1.0' && !has(`site/button-converter@${v}.js`))
  .map((v) => `lofting-button ${v} is released but site/button-converter@${v}.js isn't in git, so the button would load nothing. Finish it with: node tools/release.mjs button ${v} --go`);

function preCommit() {
  const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  const read = (path) => { try { return git('show', `:${path}`); } catch { return null; } };
  const deny = denylist();
  const diff = deny.length ? git('-c', 'core.quotePath=false', 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', '--diff-filter=ACMR') : '';
  const where = [...staged.filter((f) => deny.some((d) => d.test(f))).map((f) => `${f} (its name)`), ...denied(diff, deny)];
  // The button's tag on HEAD itself is rtk's own next commit, made before release.mjs can add the converter file.
  const buttons = lines(git('tag', '--merged', 'HEAD', '--no-contains', 'HEAD', '--list', 'lofting-button-*'));
  const inGit = lines(git('ls-files', '--full-name', ':/site/button-converter@*', ':/*.rtk.json'));
  return [
    ...(where.length ? [`Staged text matches your denylist, at:\n    ${where.join('\n    ')}`] : []),
    ...stalePins(inGit.filter((f) => f.endsWith('.rtk.json')), staged, read),
    ...missingConverters(buttons, (f) => inGit.includes(f)),
  ];
}
function commitMsg(file) {
  const message = readFileSync(file, 'utf8');
  const credit = attribution(message);
  const deny = denylist();
  const text = message.split(/^# -+ >8 -+$/m)[0].split('\n').filter((l) => !l.startsWith('#')).join('\n');
  return [
    ...(credit ? [`The message credits an AI tool, which this repo's commits don't: "${credit.trim()}"`] : []),
    ...(deny.some((d) => d.test(text)) ? ['The message matches your denylist.'] : []),
  ];
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [hook, file] = process.argv.slice(2);
  // Started first, to run alongside. git runs hooks at the top of the worktree being committed, which may be older than check.mjs.
  const checks = hook === 'pre-commit' && existsSync('tools/check.mjs') && spawn(process.execPath, ['tools/check.mjs', '--staged'], { stdio: 'inherit' });
  const checked = checks ? new Promise((done) => checks.on('close', done)) : 0;
  const problems = hook === 'commit-msg' ? commitMsg(file) : preCommit();
  const code = await checked;
  if (problems.length) console.error(`Commit refused.\n  ${problems.join('\n  ')}`);
  process.exitCode = problems.length || code !== 0 ? 1 : 0;
}
