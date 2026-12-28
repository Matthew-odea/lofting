// Lists what's in out/ and hasn't changed for 14 days, with sizes, biggest first. Deletes it only with --go.
//   node clean-out.mjs [--go] [folder]     out/ beside this file by default
// Always kept: the weekly run's checkout and the captured sites, every screen set by name (the project's and the public
// ones here), the files the weekly run and refresh.mjs pick up from, the design judging rounds, the ladder app's screens
// (its set isn't in either place), and loose scripts.
import { lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { needProject } from './workspace.mjs';

const here = new URL('.', import.meta.url).pathname;
const args = process.argv.slice(2);
const go = args.includes('--go');
const out = args.find((a) => !a.startsWith('-')) ?? `${here}out`;
const DAYS = 14;

const sets = [`${needProject()}screens`, `${here}screens`].flatMap((d) => readdirSync(d)).map((f) => f.replace(/\.mjs$/, '')); // stops if the project's sets can't be read
const keep = new Set(['worktree', 'sites', 'weekly.json', 'weekly.log', 'refresh.json', 'judging', 'ladder', ...sets]);

// The size on disk and the newest change anywhere inside; links are counted, never followed.
function measure(path) {
  const s = lstatSync(path);
  const all = { size: s.blocks * 512, newest: s.mtimeMs };
  if (s.isDirectory()) for (const f of readdirSync(path)) {
    const m = measure(join(path, f));
    all.size += m.size;
    all.newest = Math.max(all.newest, m.newest);
  }
  return all;
}

const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const old = readdirSync(out).filter((f) => !keep.has(f) && !/\.(mjs|js|py)$/.test(f)).map((name) => ({ name, ...measure(join(out, name)) }))
  .filter((f) => Date.now() - f.newest > DAYS * 864e5).sort((a, b) => b.size - a.size);
for (const f of old) {
  console.log(`${mb(f.size).padStart(10)}  ${new Date(f.newest).toISOString().slice(0, 10)}  ${f.name}`);
  if (go) rmSync(join(out, f.name), { recursive: true });
}
console.log(`${go ? 'Deleted' : 'Found'} ${old.length} older than ${DAYS} days, ${mb(old.reduce((n, f) => n + f.size, 0))} in all.${go || !old.length ? '' : ' Nothing is deleted without --go.'}`);
