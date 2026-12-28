// Self-check for the lofting package: the clipboard commands each system would run, the command line, and the MCP server
// over stdio (list its tools, list a site's pages, copy a page and a site), all against a small site served here.
//   node check.mjs [path to lofting]     the built dist/lofting.mjs by default, or an installed copy's bin
// The clipboard is left alone (LOFTING_CLIPBOARD=off): each copy is read back from the file it saves. The anonymous
// counts go to the site served here (LOFTING_COUNT_URL), not lofting.dev, and are checked there, off switches included.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { cfHtml, clipboardCommands } from './src/clipboard.mjs';

const here = new URL('.', import.meta.url).pathname;
const bin = resolve(process.argv[2] ?? `${here}dist/lofting.mjs`);
const env = { ...process.env, LOFTING_CLIPBOARD: 'off' };
delete env.LOFTING_NO_COUNT;
delete env.DO_NOT_TRACK;

// Windows' HTML format: the offsets in its header point at the HTML and at the copy itself, in bytes.
const html = '<meta charset="utf-8"><span>Café</span>';
const cf = Buffer.from(cfHtml(html));
const at = (name) => +cf.toString().match(new RegExp(`${name}:(\\d+)`))[1];
assert.equal(cf.subarray(at('StartFragment'), at('EndFragment')).toString(), html);
assert.match(cf.subarray(at('StartHTML'), at('EndHTML')).toString(), /^<html><body><!--StartFragment-->.*<!--EndFragment--><\/body><\/html>$/);
assert.equal(at('EndHTML'), cf.length);
// The command each system runs. Only macOS's has been run for real, by hand; these say what the others would run.
assert.deepEqual(clipboardCommands('darwin', {}, '/t/c.html').map((c) => [c.cmd, c.args.at(-1)]), [['osascript', '/t/c.html']]);
const [win] = clipboardCommands('win32', {}, 'C:\\t\\c.html');
assert.equal(win.cmd, 'powershell.exe');
assert.deepEqual(win.env, { LOFTING_FILE: 'C:\\t\\c.html' });
assert.ok(win.args.includes('-STA') && win.args.at(-1).includes("SetData('HTML Format'"));
assert.deepEqual(clipboardCommands('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }, '/t/c.html').map((c) => [c.cmd, ...c.args]), [
  ['wl-copy', '--type', 'text/html'],
  ['xclip', '-selection', 'clipboard', '-t', 'text/html', '-i', '/t/c.html'],
]);
assert.equal(clipboardCommands('linux', { WAYLAND_DISPLAY: 'wayland-0' }, 'f')[0].stdin, true);
assert.deepEqual(clipboardCommands('linux', {}, 'f'), []);
console.log('clipboard commands: as expected');

// A small site with no sitemap: a home page linking to the others, three pages of one kind, and a masked picture.
const PIC = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#c00"/></svg>';
const page = (title, body) => `<!doctype html><title>${title}</title><nav><a href="/">Home</a> <a href="/about">About</a> <a href="/products/a">A</a> <a href="/products/b">B</a> <a href="/products/c">C</a></nav><main>${body}</main>`;
const counts = [];
const server = createServer(async (req, res) => {
  if (req.url === '/count') {
    let body = '';
    for await (const chunk of req) body += chunk;
    counts.push(JSON.parse(body));
    return res.writeHead(204).end();
  }
  if (req.url === '/pic.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(PIC);
  const body = { '/': page('Lofting check', '<h1>Hello from Lofting</h1><button class="MuiButton-root">Go</button><img src="/pic.svg" style="mask-image: linear-gradient(black, transparent)"><div style="position:fixed;bottom:0">We use cookies. <button>Accept</button></div><div style="height:2000px"></div><div id="affix" style="height:10px">Pinned</div><script>addEventListener(\'scroll\', () => requestAnimationFrame(() => { affix.style.position = scrollY ? \'fixed\' : \'\'; affix.style.top = \'0px\'; }));</script>'), '/about': page('About', '<h1>About us</h1>') }[req.url] ?? (req.url.startsWith('/products/') ? page('Product', `<h1>Product ${req.url.slice(10)}</h1>`) : null);
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body ?? 'Not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}/`;
env.LOFTING_COUNT_URL = `${site}count`;
const dir = mkdtempSync(join(tmpdir(), 'lofting-check-'));

// A saved copy, decoded: Figma's snapshot, with every text in it.
const snapshotOf = (file) => {
  const saved = readFileSync(file, 'utf8');
  if (!file.startsWith(dir)) rmSync(file); // the MCP server's, in the system's temporary folder
  const doc = JSON.parse(Buffer.from(saved.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString());
  const texts = [];
  (function walk(n) {
    if (n.nodeType === 3) texts.push(n.text);
    n.childNodes?.forEach(walk);
  })(doc.root);
  return { doc, text: texts.join(' ') };
};

try {
  // Not execFileSync: the site is served from this process, which has to stay free to answer.
  const runWith = async (more, ...args) => (await promisify(execFile)(process.execPath, [bin, ...args], { env: { ...env, ...more }, maxBuffer: 1e8 })).stdout;
  const run = (...args) => runWith({}, ...args);
  assert.equal((await run('--version')).trim(), JSON.parse(readFileSync(`${here}package.json`, 'utf8')).version);
  assert.match(await run('--help'), /lofting mcp/);
  const out = join(dir, 'home.html');
  assert.match(await run(site, '--out', out), /Copied "Lofting check" in [\d.]+ s: [\d,]+ layers\.\nComponents found \(MUI\): Button/);
  const home = snapshotOf(out);
  assert.match(home.text, /Hello from Lofting/);
  assert.doesNotMatch(home.text, /We use cookies/, 'a cookie banner is left out');
  assert.ok(Object.keys(home.doc.assets).some((k) => k.startsWith('data:image/png')), 'the masked picture comes out as a picture of itself');
  const pinned = (function find(n) { return n.attributes?.id === 'affix' ? n : n.childNodes?.map(find).find(Boolean); })(home.doc.root);
  assert.ok(pinned?.rect.y > 1000, `a box the page pins while it scrolls comes out pinned at the top (Ant Design Vue's sidebar): y ${pinned?.rect.y}`);
  console.log('command line: copies a page to a file');

  // With no clipboard, the copy goes to the system's temporary folder, not the folder it was run in.
  const fallback = await promisify(execFile)(process.execPath, [bin, site, '--no-count'], { env, cwd: dir }).catch((e) => e);
  assert.equal(fallback.code, 3);
  const kept = fallback.stdout.match(/Saved the copy to (.+) instead\./)[1];
  assert.ok(kept.startsWith(tmpdir()), kept);
  rmSync(kept);
  console.log('command line: with no clipboard, saves the copy to the temporary folder');

  // One count a copy, with nothing from the page; none at all with any of the off switches.
  assert.equal(counts.length, 1);
  const { seconds, ...sent } = counts[0];
  assert.ok(seconds > 0 && sent.layers > 0);
  assert.deepEqual(sent, { v: JSON.parse(readFileSync(`${here}package.json`, 'utf8')).version, browser: 'cli', ok: true, layers: sent.layers, components: 1, kits: ['MUI'], notes: 0 });
  assert.doesNotMatch(JSON.stringify(counts[0]), /127\.0\.0\.1|Lofting check|Hello/);
  await run(site, '--out', out, '--no-count');
  await runWith({ LOFTING_NO_COUNT: '1' }, site, '--out', out);
  await runWith({ DO_NOT_TRACK: '1' }, site, '--out', out);
  assert.equal(counts.length, 1, 'no count with --no-count, LOFTING_NO_COUNT=1 or DO_NOT_TRACK=1');
  console.log('command line: sends one count a copy, and none when switched off');

  const client = new Client({ name: 'lofting-check', version: '0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env, stderr: 'inherit' }));
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['copy_page', 'copy_site', 'list_site_pages']);
    assert.ok(tools.filter((t) => t.name.startsWith('copy')).every((t) => /paste it into Figma themselves with (Cmd|Ctrl)\+V/.test(t.description)));
    const text = async (name, args) => {
      const r = await client.callTool({ name, arguments: args });
      assert.ok(!r.isError, r.content[0].text);
      return r.content[0].text;
    };
    const list = await text('list_site_pages', { url: site });
    assert.match(list, /3 kinds of page, from the site's links/);
    assert.match(list, /1\. \/\n2\. \/about\n3\. \/products\/a \(and 2 like it\)/);
    const one = await text('copy_page', { url: site, width: 1024 });
    assert.match(one, /It isn't on the clipboard: The clipboard is switched off/);
    const page1 = snapshotOf(one.match(/Saved to (.+)$/m)[1]);
    assert.equal(page1.doc.documentRect.width, 1024);
    assert.match(page1.text, /Hello from Lofting/);
    const heard = [];
    const sited = await client.callTool({ name: 'copy_site', arguments: { url: site, pages: 2 } }, undefined, { onprogress: (p) => heard.push(p.message) });
    assert.ok(!sited.isError, sited.content[0].text);
    const two = sited.content[0].text;
    assert.match(two, /Copied 2 pages of 127\.0\.0\.1/);
    assert.match(two, /copy more with the pages argument\./, "an MCP client is told the tool's argument, not the command line's");
    assert.deepEqual(heard, ['Copying page 1 of 2: /', 'Copying page 2 of 2: /about'], 'a progress notification for each page');
    const merged = snapshotOf(two.match(/Saved to (.+)$/m)[1]);
    assert.equal(merged.doc.root.childNodes.length, 2);
    assert.match(merged.text, /Hello from Lofting.*About us/);
    assert.deepEqual(counts.slice(1).map((c) => [c.browser, c.ok, c.pages]), [['mcp', true, undefined], ['mcp', true, 2]]);
    const bad = await client.callTool({ name: 'copy_page', arguments: { url: 'file:///etc/hosts' } });
    assert.ok(bad.isError && /http:\/\/ or https:\/\//.test(bad.content[0].text));
    console.log('MCP server: lists its tools and a site\'s pages, copies a page and a site');
  } finally {
    await client.close();
  }

  // Started with --no-count, the MCP server sends none.
  const quiet = new Client({ name: 'lofting-check', version: '0' });
  await quiet.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp', '--no-count'], env, stderr: 'inherit' }));
  try {
    const before = counts.length;
    const r = await quiet.callTool({ name: 'copy_page', arguments: { url: site } });
    assert.ok(!r.isError, r.content[0].text);
    snapshotOf(r.content[0].text.match(/Saved to (.+)$/m)[1]);
    assert.equal(counts.length, before, 'no count from `lofting mcp --no-count`');
    console.log('MCP server: sends no count when started with --no-count');
  } finally {
    await quiet.close();
  }
} finally {
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`lofting checks pass (${bin})`);
