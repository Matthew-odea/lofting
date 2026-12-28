// node --test: the extension's own code, with a stand-in for the vscode module. Copies two pages served here, not lofting.dev, whose visits it would add to.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const http = require('node:http');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const shown = [];
const fake = {
  inputs: [],
  window: {
    showInputBox: async (o) => (fake.offered.push(o.value), fake.inputs.shift()),
    withProgress: (_, task) => task({ report: () => {} }, { onCancellationRequested: () => {} }),
    showInformationMessage: (m) => shown.push(['info', m]),
    showWarningMessage: (m) => shown.push(['warning', m]),
    showErrorMessage: (m) => shown.push(['error', m]),
  },
  offered: [],
  commands: { registerCommand: (id, fn) => ((fake.registered[id] = fn), {}) },
  registered: {},
  workspace: { workspaceFolders: [] },
  env: { isTelemetryEnabled: false },
  ProgressLocation: { Notification: 15 },
};
const load = Module._load;
Module._load = (request, ...rest) => (request === 'vscode' ? fake : load(request, ...rest));
const ext = require('./extension.js');
const { scriptPorts, suggestUrl, runLofting, errorLine, validUrl } = ext.test;

const folder = (scripts) => {
  const dir = mkdtempSync(join(tmpdir(), 'lofting-vscode-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts }));
  return dir;
};

// A home page linking to a second one, to copy.
const pages = http.createServer((req, res) => {
  const two = req.url === '/two';
  res.writeHead(two || req.url === '/' ? 200 : 404, { 'content-type': 'text/html' });
  res.end(`<!doctype html><title>${two ? 'Two' : 'One'}</title><h1>${two ? 'The second page' : 'The first page'}</h1><a href="/">One</a> <a href="/two">Two</a>`);
});
let site;
test.before(() => new Promise((r) => pages.listen(0, '127.0.0.1', () => ((site = `http://127.0.0.1:${pages.address().port}/`), r()))));
test.after(() => pages.close());

test('ports from package.json scripts', async () => {
  const dir = folder({ dev: 'vite', start: 'next start -p 4000', api: 'PORT=8081 node server.js', lint: 'eslint .' });
  assert.deepStrictEqual(await scriptPorts([dir, '/nowhere']), [5173, 4000, 8081]);
});

test('offers a running dev server, else the last URL, else the script port', async () => {
  const server = http.createServer((_, res) => res.end('ok')).listen(0);
  await new Promise((r) => server.once('listening', r));
  const port = server.address().port;
  const dir = folder({ dev: `vite --port ${port + 1}`, preview: `vite preview --port ${port}` });
  assert.strictEqual(await suggestUrl([dir], 'https://last.example/', 10000), `http://localhost:${port}/`);
  server.close();
  assert.strictEqual(await suggestUrl([dir], 'https://last.example/'), 'https://last.example/');
  assert.strictEqual(await suggestUrl([dir], undefined), `http://localhost:${port + 1}/`);
  assert.strictEqual(await suggestUrl([], undefined), '');
});

test('errors and addresses', () => {
  assert.strictEqual(errorLine('Copying x…\npage.goto: net::ERR_NAME_NOT_RESOLVED at https://x/\nCall log:\n  - navigating'), 'page.goto: net::ERR_NAME_NOT_RESOLVED at https://x/');
  assert.strictEqual(validUrl('https://a.b/'), null);
  assert.ok(validUrl('a.b'));
  assert.ok(validUrl('file:///etc/passwd'));
});

// VS Code's own binary run as Node, as the extension runs lofting there. Skipped where VS Code isn't installed.
const CODE = '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
test('copies a page with the editor binary', { skip: !require('node:fs').existsSync(CODE) && 'no VS Code here' }, async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lofting-vscode-')), 'copy.html');
  const r = await runLofting([site, '--no-count', '--out', out], { nodePath: CODE });
  assert.strictEqual(r.code, 0, r.err);
  assert.match(require('node:fs').readFileSync(out, 'utf8'), /data-h2d=/);
});

test('the command asks, runs and reports', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'lofting-vscode-'));
  process.chdir(cwd); // with the clipboard off, lofting before 0.1.7 saved the copy here, later ones in the temporary folder
  process.env.LOFTING_CLIPBOARD = process.env.REAL_CLIPBOARD ? '' : 'off';
  const state = new Map();
  ext.activate({ subscriptions: [], globalState: { get: (k) => state.get(k), update: async (k, v) => state.set(k, v) } });
  fake.inputs = [site, '2'];
  await fake.registered['lofting.copySite']();
  const [kind, message] = shown.pop();
  if (process.env.REAL_CLIPBOARD) assert.match(message, /^Copied\. Paste into Figma\. Copied 2 pages/);
  else {
    assert.strictEqual(kind, 'warning');
    const saved = message.match(/Saved the copy to (.+) instead\./)?.[1];
    assert.ok(saved && require('node:fs').existsSync(saved), message);
    require('node:fs').rmSync(saved);
  }
  assert.strictEqual(state.get('lastUrl'), site);
  fake.inputs = [undefined]; // Escape at the address
  await fake.registered['lofting.copyUrl']();
  assert.strictEqual(fake.offered.at(-1), site);
  assert.strictEqual(shown.length, 0);
});
