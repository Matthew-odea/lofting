// node .githooks/hooks.test.mjs: what the hooks refuse and let through, then real commits in a scratch repo and a worktree of it.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { attribution, behind, denied, missingConverters, patterns, stalePins } from './hooks.mjs';

for (const m of ['Fix it\n\nCo-Authored-By: Claude <noreply@anthropic.com>', 'Fix it\n\nco-authored-by: Cursor Agent <a@cursor.com>', 'Fix it\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)', 'Fix it\n\nGenerated with Codex', 'Fix it\n\nClaude-Session: https://claude.ai/code/1', 'Fix it\n\nAssisted-by: GitHub Copilot']) assert.ok(attribution(m), m);
for (const m of ['Package Lofting as a Claude Code plugin', 'Say cursor: pointer works', 'Fix it\n\nCo-authored-by: Ana Silva <ana@example.com>', 'Fix it\n# Co-Authored-By: Claude', 'Fix it\n# ------------------------ >8 ------------------------\n+Generated with Claude Code']) assert.equal(attribution(m), undefined, m);

const deny = patterns('acme corp\n\nfoo(\nz[eé]bra\r\n');
assert.equal(deny.length, 3); // a line that isn't a pattern is matched as its own text
const diff = '--- a/x.md\n+++ b/x.md\n@@ -0,0 +4,2 @@\n+fine\n+By ACME Corp\n@@ -9 +11 @@\n-acme corp\n+++ b/acme corp\n@@ -20,0 +22 @@\n+foo(\n';
assert.deepEqual(denied(diff, deny), ['x.md:5', 'x.md:11', 'x.md:22']);

assert.ok(behind('0.3.5', '0.3.7') && behind('0.9.9', '0.10.0') && !behind('0.3.7', '0.3.7') && !behind('0.4.0', '0.3.9') && !behind('0.1.3', '0.1.3-pre.0'));
const files = { 'a/.rtk.json': JSON.stringify({ resources: [{ type: 'json', path: 'a/package.json', params: { property: 'version', post_release_value: '0.3.5' } }, { type: 'keep-a-changelog', path: 'a/CHANGELOG.md' }] }), 'a/package.json': '{"version":"0.3.7"}' };
assert.equal(stalePins(['a/.rtk.json'], ['a/package.json'], (f) => files[f]).length, 1);
assert.equal(stalePins(['a/.rtk.json'], ['b.txt'], (f) => files[f]).length, 0);
assert.equal(missingConverters(['lofting-button-0.1.0', 'lofting-button-0.1.1', 'lofting-button-0.1.2'], (f) => f === 'site/button-converter@0.1.1.js').length, 1);

// Run by a hook itself, this must not touch the repo being committed to, so git's own variables go.
const dir = mkdtempSync(`${tmpdir()}/hooks-`);
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env, encoding: 'utf8', stdio: 'pipe' });
const commit = (cwd, message) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', message], { cwd, env, encoding: 'utf8' });
try {
  mkdirSync(`${dir}/.config/lofting`, { recursive: true });
  mkdirSync(`${dir}/repo`);
  git(`${dir}/repo`, 'init', '-q');
  git(`${dir}/repo`, 'commit', '-q', '--allow-empty', '-m', 'Start');
  git(`${dir}/repo`, 'config', 'core.hooksPath', new URL('.', import.meta.url).pathname);
  git(`${dir}/repo`, 'worktree', 'add', '-q', `${dir}/tree`);
  const tree = `${dir}/tree`;
  writeFileSync(`${tree}/note.txt`, 'one\nSecret Client\n');
  git(tree, 'add', '.');
  writeFileSync(`${dir}/.config/lofting/denylist`, 'secret client\n');
  const refused = commit(tree, 'Add a note');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /note\.txt:2/);
  assert.doesNotMatch(refused.stderr, /secret client/i, 'the list and what matched stay unprinted');
  rmSync(`${dir}/.config/lofting/denylist`);
  assert.equal(commit(tree, 'Add a note\n\nGenerated with Claude Code').status, 1);
  const fine = commit(tree, 'Add a note');
  assert.equal(fine.status, 0, fine.stderr);
  assert.match(fine.stderr, /no ~\/\.config\/lofting\/denylist/);
  git(tree, 'tag', 'lofting-button-9.9.9');
  writeFileSync(`${tree}/note.txt`, 'two\n');
  git(tree, 'add', '.');
  assert.equal(commit(tree, "The release's own next commit").status, 0);
  writeFileSync(`${tree}/note.txt`, 'three\n');
  git(tree, 'add', '.');
  assert.match(commit(tree, 'Something else').stderr, /button-converter@9\.9\.9\.js isn't in git/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('ok (hooks)');
