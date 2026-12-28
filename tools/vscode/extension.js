// Lofting for VS Code and Cursor: runs the lofting package (a dependency, so it works offline) with the editor's own
// Node, and puts the copy on the clipboard for Figma.
const vscode = require('vscode');
const { spawn } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

// The port each dev server starts on unless told otherwise, by the word that starts it in a package.json script.
const DEFAULT_PORTS = [[/\bvite\b|svelte-kit dev/, 5173], [/\bnext\b|react-scripts|\bremix\b|\bnuxi?\b/, 3000], [/\bastro\b/, 4321], [/\bng serve\b/, 4200], [/\bgatsby\b/, 8000], [/webpack(-dev-server| serve)/, 8080]];

// The ports the workspace's package.json scripts would serve on, in the order the scripts come.
async function scriptPorts(folders) {
  const ports = [];
  for (const folder of folders) {
    let scripts = {};
    try {
      scripts = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')).scripts ?? {};
    } catch {
      continue; // no package.json, or not JSON
    }
    for (const script of Object.values(scripts)) {
      const port = /(?:--port[= ]|-p |PORT=)(\d{2,5})\b/.exec(script)?.[1] ?? DEFAULT_PORTS.find(([re]) => re.test(script))?.[1];
      if (port && !ports.includes(+port)) ports.push(+port);
    }
  }
  return ports;
}

// The URL to offer: a dev server of this workspace that answers now, else the last one copied, else where one would run.
async function suggestUrl(folders, lastUsed, wait = 500) {
  const ports = await scriptPorts(folders);
  const answers = await Promise.all(ports.map((p) => fetch(`http://localhost:${p}/`, { signal: AbortSignal.timeout(wait) }).then(() => true, () => false)));
  const running = ports.find((_, i) => answers[i]);
  if (running) return `http://localhost:${running}/`;
  return lastUsed ?? (ports.length ? `http://localhost:${ports[0]}/` : '');
}

// Runs lofting; resolves to { code, out, err }. progress gets each line it reports.
function runLofting(args, { progress = () => {}, token, nodePath = process.execPath } = {}) {
  const bin = require.resolve('lofting/dist/lofting.mjs');
  // ELECTRON_RUN_AS_NODE: the editor's own binary, run as plain Node, so nothing else has to be installed.
  const child = spawn(nodePath, [bin, ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NO_COLOR: '1', FORCE_COLOR: '0' } });
  token?.onCancellationRequested(() => child.kill());
  let out = '', err = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => {
    err += d;
    const line = String(d).trim().split('\n').pop();
    if (line) progress(line);
  });
  return new Promise((resolve) => {
    child.on('error', (e) => resolve({ code: 1, out, err: err + e.message }));
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

// The line to show for a failed run: the error itself, not Playwright's indented call log under it.
const errorLine = (text) => text.split('\n').filter((l) => /^\S/.test(l) && l !== 'Call log:').pop() ?? 'Lofting stopped without saying why.';

function validUrl(text) {
  try {
    return /^https?:$/.test(new URL(text).protocol) ? null : 'Give an address starting with http:// or https://';
  } catch {
    return 'Give an address starting with http:// or https://';
  }
}

async function copy(context, site) {
  const folders = (vscode.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
  const url = await vscode.window.showInputBox({
    title: site ? 'Copy a whole site to Figma' : 'Copy a page to Figma',
    prompt: site ? 'The site’s address. One page of each kind is copied.' : 'The page’s address, such as your app on localhost.',
    value: await suggestUrl(folders, context.globalState.get('lastUrl')),
    validateInput: validUrl,
    ignoreFocusOut: true,
  });
  if (!url) return;
  let pages = '10';
  if (site) {
    pages = await vscode.window.showInputBox({ title: 'How many pages?', value: '10', validateInput: (v) => (/^[1-9]\d*$/.test(v) ? null : 'A whole number, 1 or more'), ignoreFocusOut: true });
    if (!pages) return;
  }
  await context.globalState.update('lastUrl', url);
  // Lofting's one anonymous count a copy follows the editor's telemetry setting.
  const args = [url, ...(site ? ['--site', '--pages', pages] : []), ...(vscode.env.isTelemetryEnabled ? [] : ['--no-count'])];
  const { code, out, err } = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: site ? 'Copying the site' : 'Copying the page', cancellable: true },
    (progress, token) => runLofting(args, { progress: (message) => progress.report({ message }), token }),
  );
  if (code === 0) vscode.window.showInformationMessage(`Copied. Paste into Figma. ${out.trim().split('\n')[0]}`);
  else if (code === 3) vscode.window.showWarningMessage(errorLine(out)); // no clipboard: it says where it saved the copy
  else if (code !== null) vscode.window.showErrorMessage(`Lofting couldn’t copy it: ${errorLine(err)}`);
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('lofting.copyUrl', () => copy(context, false)),
    vscode.commands.registerCommand('lofting.copySite', () => copy(context, true)),
  );
};
exports.deactivate = () => {};
exports.test = { scriptPorts, suggestUrl, runLofting, errorLine, validUrl };
