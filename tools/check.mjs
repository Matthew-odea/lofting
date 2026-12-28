// Runs the repo's self-checks, a line each, and says what a failed one printed.
//   node tools/check.mjs             the quick ones, side by side: a few seconds
//   node tools/check.mjs --all       then the slow ones, which drive a browser: one at a time on a Mac or in little memory
//   node tools/check.mjs --staged    the quick ones whose files are staged (.githooks/pre-commit)
//   node tools/check.mjs native cli  just those named (.github/workflows/check.yml runs each slow one as its own job)
// They need npm ci in tools/capture; cli also in tools/capture/cli, vscode in tools/vscode. They read the files as they
// are on disk, not as they are staged.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { totalmem } from 'node:os';

const root = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const staged = args.includes('--staged');

// check.mjs reads llms-full.txt, which is built and not in git: a fresh checkout has none, and a commit can't hold a stale one.
const llms = staged || !existsSync(`${root}site/llms-full.txt`) ? [['site/llms-full.mjs']] : [];
// --test-force-exit: vscode's tests leave a server open when one fails, and would never end.
const quick = {
  privacy: { run: [['tools/capture/extension/privacy.test.mjs']], on: /^tools\/capture\/(extension\/|[^/]+\.mjs$|package)/, needs: ['tools/capture'] },
  count: { run: [['site/count.test.mjs']], on: /^site\/count/ },
  stats: { run: [['site/daily.test.mjs'], ['site/google.test.mjs'], ['site/bing.test.mjs'], ['site/stats.test.mjs'], ['site/mail.test.mjs']], on: /^site\/(daily|google|bing|stats|mail|test-db|worker|schema)/ },
  'figma-plugin': { run: [['tools/figma-plugin/test.mjs']], on: /^tools\/(figma-plugin\/|capture\/components\.mjs)/ },
  pages: { run: [['tools/capture/check-site.mjs']], on: /^tools\/capture\/(pages|check-site)\.mjs/, alone: true }, // it times itself, so nothing else runs meanwhile
  site: { run: [...llms, ['site/check.mjs']], on: /^site\// },
  'vscode-quick': { run: [['--test', '--test-force-exit', '--test-skip-pattern=/copies a page|the command asks/', 'tools/vscode/extension.test.js']], on: /^tools\/vscode\// }, // the two skipped drive a browser: vscode, below
  release: { run: [['tools/release.test.mjs']], on: /^tools\/release|\.rtk\.json$|CHANGELOG\.md$/ },
  hooks: { run: [['.githooks/hooks.test.mjs']], on: /^\.githooks\// },
};
// Two rows, side by side where there's room. The first row's three all rebuild the extension in place, so they take turns.
const slow = [
  {
    native: { run: [['tools/capture/check-native.mjs']], needs: ['tools/capture'] },
    states: { run: [['tools/capture/check-states.mjs']], needs: ['tools/capture'] },
    firefox: { run: [['tools/capture/check-firefox.mjs']], needs: ['tools/capture'] },
  },
  {
    anonymise: { run: [['tools/capture/check-anonymise.mjs']], needs: ['tools/capture'] },
    dashes: { run: [['tools/capture/check-dashes.mjs']], needs: ['tools/capture'] },
    cli: { run: [['tools/capture/cli/build.mjs'], ['tools/capture/cli/check.mjs']], needs: ['tools/capture', 'tools/capture/cli'] },
    vscode: { run: [['--test', '--test-force-exit', 'tools/vscode/extension.test.js']], needs: ['tools/vscode'] },
  },
];

const node = (argv) => new Promise((done) => {
  let said = '';
  const p = spawn(process.execPath, argv, { cwd: root });
  p.stdout.on('data', (d) => (said += d));
  p.stderr.on('data', (d) => (said += d));
  p.on('close', (code) => done({ code, said }));
});

async function check([name, { run, needs = [] }]) {
  const missing = needs.filter((d) => !existsSync(`${root}${d}/node_modules`));
  if (missing.length) {
    console.log(`${staged ? 'skipped' : 'FAILED '} ${name}: run npm ci in ${missing.join(' and ')} first`);
    if (!staged) process.exitCode = 1;
    return;
  }
  const start = Date.now();
  for (const argv of run) {
    const { code, said } = await node(argv);
    if (code !== 0) {
      console.log(`FAILED  ${name}: node ${argv.join(' ')}\n${said.trim().replace(/^/gm, '    ')}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`ok      ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
}

const inTurn = async (checks) => { for (const c of checks) await check(c); };
const every = { ...quick, ...slow[0], ...slow[1] };
const names = args.filter((a) => !a.startsWith('--'));
const unknown = [...names.filter((n) => !every[n]), ...args.filter((a) => a.startsWith('--') && !['--all', '--staged'].includes(a))];
if (unknown.length) throw new Error(`No check called ${unknown.join(', ')}. There are: ${Object.keys(every).join(', ')}.`);

if (names.length) await inTurn(names.map((n) => [n, every[n]]));
else {
  const files = staged && execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { cwd: root, encoding: 'utf8' }).split('\0');
  const due = Object.entries(quick).filter(([, c]) => !files || files.some((f) => c.on.test(f)));
  await Promise.all(due.filter(([, c]) => !c.alone).map(check));
  await inTurn(due.filter(([, c]) => c.alone));
}
if (args.includes('--all')) {
  const room = process.platform !== 'darwin' && totalmem() > 6e9; // two browsers at once
  const rows = slow.map((row) => Object.entries(row));
  await (room ? Promise.all(rows.map(inTurn)) : inTurn(rows.flat()));
}
