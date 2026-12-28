// Releases the extension or one of the npm packages, start to finish. Without --go it only says what it would do.
//   node tools/release.mjs <extension|cli|storybook|button> <version> [--go]
//     --ci       npm packages: publish.yml on GitHub publishes from the tag, instead of this Mac with a token
//     --upload   extension: also send the zips to the Chrome Web Store and Firefox Add-ons (tools/stores.mjs)
// Write what changed under "Unreleased" in the package's CHANGELOG.md first. If it stops partway, fix what it says and run
// the same line again: each step looks at whether it's done first.
//
// rtk sets the versions, dates the changelog, commits and tags, from the package's .rtk.json with the versions filled in,
// so nothing needs setting in there by hand. Afterwards the package's file holds the next patch version. Publishing is
// from the tag, in a temporary worktree. Secrets come from the login keychain and are never printed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { behind } from '../.githooks/hooks.mjs';
import { chrome, firefox, KEYS } from './stores.mjs';

const root = new URL('..', import.meta.url).pathname;
const CLI = 'tools/capture/cli';
export const PACKAGES = { // where each one's .rtk.json is; npm: its name there
  extension: { dir: '.' },
  cli: { dir: CLI, npm: 'lofting' },
  storybook: { dir: 'tools/storybook-addon', npm: 'lofting-storybook' },
  button: { dir: 'tools/button', npm: 'lofting-button' },
};
const NPM_TOKEN = 'npm token: lofting publish (Lofting)';
const MCP_KEY = 'MCP registry key: lofting.dev (Lofting)';
const DEFAULT = /(\n  lofting-version:\n(?:    .*\n)*?    default: )(\d+\.\d+\.\d+)/; // in lofting-action's action.yml
const at = (path) => `${root}${path}`;
const json = (path) => JSON.parse(readFileSync(at(path), 'utf8'));
const configOf = (name) => `${PACKAGES[name].dir}/.rtk.json`.replace('./', '');

// The tag, the version the file holds afterwards, and rtk's config and its -r, given the version the file holds now.
export function plan(name, version, checkedIn, current) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" isn't a version like 0.1.9.`);
  const [major, minor, patch] = version.split('.').map(Number);
  const next = `${major}.${minor}.${patch + 1}`;
  const [M, m, p] = current.split('-')[0].split('.').map(Number);
  // rtk works out the version in its commit message itself, from the file's: this is the -r that makes it ours.
  const bump = Object.entries({ patch: `${M}.${m}.${p}`, minor: `${M}.${m + 1}.0`, major: `${M + 1}.0.0` }).find(([, v]) => v === version)?.[0];
  const set = (path, property, after) => ({ path, type: 'json', params: { property, release_value: version, post_release_value: after } });
  const pin = checkedIn.resources.findIndex((r) => r.params?.post_release_value);
  const own = checkedIn.resources.map((r) => ({ ...r, params: { ...r.params, release_value: version, post_release_value: next } }));
  const config = {
    tagFormat: (checkedIn.tagFormat ?? '{version}').replace('{version}', version),
    resources: [
      ...own,
      { path: configOf(name), type: 'json', params: { property: `resources[${pin}].params.post_release_value`, release_value: next, post_release_value: next } },
      ...(name === 'cli' ? [
        set(`${CLI}/server.json`, 'version', version),
        set(`${CLI}/server.json`, 'packages[0].version', version),
        { path: 'tools/raycast/src/lofting.ts', type: 'text', params: { regex: '(?<=lofting@)\\d+\\.\\d+\\.\\d+', release_value: version, post_release_value: version } },
      ] : []),
    ],
  };
  return { tag: config.tagFormat, next, bump, config, paths: [...new Set(config.resources.map((r) => r.path))], versionIn: own.find((r) => r.type === 'json') };
}

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...options });
const ask = (cmd, args, options = {}) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
const works = (...args) => { try { ask(...args); return true; } catch { return false; } };
const git = (...args) => ask('git', args);
const inKeychain = (name) => works('security', ['find-generic-password', '-s', name]);
const secret = (name) => ask('security', ['find-generic-password', '-s', name, '-w']);
async function answers(url) {
  const r = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  if (r.status === 404) return false;
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return true;
}
const onNpm = (name, version) => answers(`https://registry.npmjs.org/${name}/${version}`);
async function until(what, done) {
  console.log(`Waiting for ${what}…`);
  for (let i = 0; i < 120; i++) { // ten minutes
    if (await done()) return;
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`${what} still isn't there after ten minutes. Run this again once it is.`);
}
const install = (dir) => run('npm', ['ci', '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir });

// Edits files nobody else is part way through changing and commits them, or puts them back.
function change(files, message, edit, cwd = root) {
  const here = (...args) => ask('git', [...args, '--', ...files], { cwd });
  if (here('status', '--porcelain')) throw new Error(`${files.join(' or ')} in ${cwd} has changes that aren't committed.`);
  try {
    edit();
    here('commit', '-m', message);
  } catch (e) {
    here('checkout', 'HEAD');
    throw e;
  }
}

// The steps in order: what each does, whether it's done already, and how to do it.
export function steps(name, version, p, { ci = false, upload = false } = {}) {
  const { tag, next, bump, config, paths, versionIn } = p;
  const { dir, npm } = PACKAGES[name];
  const converter = `site/button-converter@${version}.js`;
  const action = `${dirname(dirname(ask('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'])))}/lofting-action`;
  const vscode = ['tools/vscode/package.json', 'tools/vscode/package-lock.json'];
  const zips = ['chrome', 'firefox', 'opera', 'source'].map((b) => `tools/capture/out/lofting-capture-${version}-${b}.zip`);
  const tagged = () => works('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`]);
  const tagOnGitHub = () => git('ls-remote', 'origin', `refs/tags/${tag}`) !== '';
  const committed = (path) => ask('git', ['show', `HEAD:${path}`], { maxBuffer: 2 ** 28 });
  const versionNow = () => json(versionIn.path)[versionIn.params.property];

  let tree;
  const checkout = () => { // the tag's own files, with what they need to build
    if (tree) return tree;
    tree = realpathSync(mkdtempSync(`${tmpdir()}/lofting-release-`));
    process.on('exit', () => { works('git', ['worktree', 'remove', '--force', tree]); rmSync(tree, { recursive: true, force: true }); });
    git('worktree', 'add', '--detach', tree, tag);
    for (const d of new Set(['tools/capture', dir])) if (existsSync(`${tree}/${d}/package-lock.json`)) install(`${tree}/${d}`);
    return tree;
  };
  const waiting = +git('rev-list', '--count', 'HEAD', '--not', '--remotes=origin');
  const push = {
    name: `Push main and the tag ${tag} to GitHub${waiting ? ` (${waiting} other commits aren't there yet and go too)` : ''}`,
    done: () => tagged() && tagOnGitHub() && git('log', '--oneline', 'origin/main..HEAD', '--', ...paths, converter, ...vscode) === '',
    run: () => {
      const go = () => run('git', ['push', '--atomic', 'origin', 'main', `refs/tags/${tag}`]);
      try { go(); } catch { // someone else pushed main meanwhile, perhaps with these commits: take theirs in and look again
        git('fetch', 'origin');
        git('merge', '--no-edit', 'origin/main');
        if (!push.done()) go();
      }
    },
  };

  const list = [{
    name: `rtk: set ${version}, date the changelog, commit, tag ${tag}, then set ${next} for the next release`,
    // Tagged but still holding this version, and not on GitHub: rtk was cut off after the tag, so it goes again.
    done: () => tagged() && (tagOnGitHub() || versionNow() !== version),
    run: () => {
      if (git('status', '--porcelain', '--', ...paths)) throw new Error(`These have changes that aren't committed:\n${git('status', '--porcelain', '--', ...paths)}\nCommit them, or if a release was cut off, undo it with git checkout -- <file>.`);
      const changelog = readFileSync(at(paths.find((f) => f.endsWith('CHANGELOG.md'))), 'utf8');
      if (/^## \[?Unreleased\]?.*\n+(?=## |$(?![\s\S]))/im.test(changelog)) throw new Error(`Nothing is under "Unreleased" in the changelog. Write what changed first, and commit it.`);
      if (tagged()) git('tag', '-d', tag);
      const made = mkdtempSync(`${tmpdir()}/lofting-rtk-`);
      writeFileSync(`${made}/rtk.json`, JSON.stringify(config));
      try {
        run('rtk', ['release', '-c', `${made}/rtk.json`, '-r', bump ?? 'patch']);
      } finally {
        rmSync(made, { recursive: true });
        if (git('status', '--porcelain', '--', ...paths)) git('checkout', 'HEAD', '--', ...paths); // they were clean before
      }
      if (!tagged() || versionNow() !== next) throw new Error('rtk stopped before the end (a refused commit, above?). Run this again.'); // it exits 0 even when its last commit fails
    },
  }];

  if (name === 'button') list.push({
    name: `Build ${converter} from the tag and commit it`,
    done: () => works('git', ['cat-file', '-e', `HEAD:${converter}`]),
    run: () => {
      run('node', ['tools/button/build.mjs'], { cwd: checkout() });
      copyFileSync(`${tree}/${converter}`, at(converter));
      git('add', '--', converter);
      git('commit', '-m', `Add the button ${version} converter file, built from its release`, '--', converter);
    },
  });
  if (name === 'extension') list.push({
    name: `Build the Chrome, Firefox, Opera and source zips from the tag into tools/capture/out`,
    done: () => false, // pack.mjs run from main leaves zips of the same name, so these are always built again
    run: () => {
      run('node', ['tools/capture/extension/pack.mjs'], { cwd: checkout() });
      mkdirSync(at('tools/capture/out'), { recursive: true });
      for (const z of zips) copyFileSync(`${tree}/${z}`, at(z));
    },
  });
  list.push(push);
  if (npm) list.push({
    name: `Publish ${npm} ${version} to npm from the tag, ${ci ? 'by .github/workflows/publish.yml on GitHub' : 'from this Mac'}`,
    done: () => onNpm(npm, version),
    run: async () => {
      if (ci) {
        run('gh', ['workflow', 'run', 'publish.yml', '--repo', 'Matthew-odea/lofting', '--ref', tag]);
        console.log('Its log: https://github.com/Matthew-odea/lofting/actions/workflows/publish.yml');
      } else {
        writeFileSync(`${checkout()}/.npmrc-release`, '//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n'); // npm fills it in from its environment
        run('npm', ['publish', '--userconfig', `${tree}/.npmrc-release`], { cwd: `${tree}/${dir}`, env: { ...process.env, NPM_TOKEN: secret(NPM_TOKEN) } });
      }
      // Installs read npm's list of versions, which can be minutes behind the version's own address, and which npm keeps a copy of here.
      const listed = () => { try { return ask('npm', ['view', `${npm}@${version}`, 'version', '--prefer-online']) === version; } catch { return false; } };
      await until(`${npm} ${version} on npm`, async () => await onNpm(npm, version) && listed());
    },
  });
  if (name === 'cli') list.push({
    name: `Pin lofting ${version} in VS Code's extension and commit it`,
    done: () => !behind(JSON.parse(committed(vscode[0])).dependencies.lofting, version),
    run: () => change(vscode, `Pin lofting ${version} in the VS Code extension`, () => {
      run('npm', ['install', `lofting@${version}`, '--prefer-online', '--save-exact', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: at('tools/vscode') });
    }),
  }, push, {
    name: `List lofting ${version} in the MCP registry`,
    done: () => answers(`https://registry.modelcontextprotocol.io/v0/servers/dev.lofting%2Flofting/versions/${version}`),
    run: () => {
      run('mcp-publisher', ['login', 'http', '--domain', 'lofting.dev'], { cwd: at(CLI), env: { ...process.env, MCP_PRIVATE_KEY: secret(MCP_KEY) } });
      run('mcp-publisher', ['publish'], { cwd: at(CLI) });
    },
  });
  if (name === 'cli' && existsSync(`${action}/action.yml`)) list.push({
    name: `Pin lofting ${version} in lofting-action's action.yml and README, and commit it there (${action})`,
    done: () => !behind(ask('git', ['show', 'HEAD:action.yml'], { cwd: action }).match(DEFAULT)[2], version),
    run: () => change(['action.yml', 'README.md'], `Capture with lofting ${version} by default`, () => {
      const swap = (file, from) => {
        const text = readFileSync(`${action}/${file}`, 'utf8');
        if (!from.test(text)) throw new Error(`Couldn't find lofting-version's default in ${action}/${file}.`);
        writeFileSync(`${action}/${file}`, text.replace(from, `$1${version}`));
      };
      swap('action.yml', DEFAULT);
      swap('README.md', /(\| `lofting-version` \| `)(\d+\.\d+\.\d+)/);
    }, action),
  });
  if (name === 'extension' && upload) {
    const keys = () => Object.fromEntries(Object.entries(KEYS).map(([k, [entry]]) => [k, secret(entry)]));
    list.push({
      name: `Send ${version} to the Chrome Web Store for review`,
      done: () => false, // the store is asked first, with the sign-in
      run: async () => console.log(`Chrome Web Store: ${await chrome(version, at(zips[0]), keys())}`),
    }, {
      name: `Send ${version} and its source to Firefox Add-ons for review`,
      done: () => false,
      run: async () => console.log(`Firefox Add-ons: ${await firefox(version, at(zips[1]), at(zips[3]), keys())}`),
    });
  }

  const then = {
    extension: [...(upload ? [] : [`Upload ${zips[0]} to Chrome and ${zips[1]} (with ${zips[3]}) to Firefox, or run this again with --upload`]), `Upload ${zips[2]} to Opera by hand (tools/capture/extension/store/listing.md)`],
    cli: [
      existsSync(`${action}/action.yml`) ? `Add "Captures with lofting ${version} by default." to lofting-action's changelog, push it and release it (rtk there)` : `Set lofting-version's default to ${version} in lofting-action's action.yml and README (no checkout at ${action})`,
      "Raycast and VS Code users get the new version with those extensions' own next releases",
    ],
    storybook: [],
    button: ['Deploy the site, so lofting.dev has the new converter file: site/deploy.sh'],
  }[name];
  return { list, then };
}

// What would stop a real run, before anything is changed.
function missing(name, { ci, upload }) {
  const wrong = [];
  if (git('branch', '--show-current') !== 'main') wrong.push('Releases are made from main, and this checkout is on another branch.');
  if (PACKAGES[name].npm && !ci && !inKeychain(NPM_TOKEN)) wrong.push(`The login keychain has no "${NPM_TOKEN}". Make a token on npm's Access Tokens page and store it under that name, or use --ci.`);
  if (name === 'cli' && !inKeychain(MCP_KEY)) wrong.push(`The login keychain has no "${MCP_KEY}".`);
  const absent = upload ? Object.values(KEYS).filter(([entry]) => !inKeychain(entry)) : [];
  if (absent.length) wrong.push(`--upload needs these in the login keychain:\n${absent.map(([entry, what]) => `    "${entry}": ${what}`).join('\n')}\n  Add each with: security add-generic-password -a lofting -s "<name>" -w "<value>"  (for the key file, -w "$(base64 -i key.json)")`);
  return wrong;
}

async function main() {
  const args = process.argv.slice(2);
  const [name, version] = args.filter((a) => !a.startsWith('--'));
  const flags = args.filter((a) => a.startsWith('--'));
  if (!PACKAGES[name] || !version || flags.some((f) => !['--go', '--ci', '--upload'].includes(f))) throw new Error('Usage: node tools/release.mjs <extension|cli|storybook|button> <version> [--go] [--ci] [--upload]');
  const [go, ci, upload] = ['--go', '--ci', '--upload'].map((f) => flags.includes(f));
  if (ci && !PACKAGES[name].npm) throw new Error('--ci is for the npm packages: publish.yml publishes only those.');
  if (upload && name !== 'extension') throw new Error('--upload is for the extension.');

  const checkedIn = json(configOf(name));
  const holds = checkedIn.resources.find((r) => r.type === 'json');
  const current = json(holds.path)[holds.params.property];
  const p = plan(name, version, checkedIn, current);
  const { list, then } = steps(name, version, p, { ci, upload });
  if (behind(version, current) && !await list[0].done()) throw new Error(`${version} is behind ${holds.path}, which holds ${current}, and there is no tag ${p.tag}.`);
  const wrong = missing(name, { ci, upload });
  if (go && wrong.length) throw new Error(wrong.join('\n  '));

  if (!go && !await list[0].done()) {
    const made = mkdtempSync(`${tmpdir()}/lofting-rtk-`);
    writeFileSync(`${made}/rtk.json`, JSON.stringify(p.config));
    run('rtk', ['release', '--dry-run', '-c', `${made}/rtk.json`, '-r', p.bump ?? 'patch']);
    rmSync(made, { recursive: true });
    if (!p.bump) console.log(`(rtk's commit message will say ${current}, the version the file holds; the files and the tag say ${version}.)`);
  }
  console.log(`\n${name} ${version}${go ? '' : ', a dry run: nothing is changed without --go'}`);
  for (const [i, s] of list.entries()) {
    const done = await s.done();
    console.log(`${String(i + 1).padStart(3)}. ${done ? 'done already: ' : ''}${s.name}`);
    if (go && !done) await s.run();
  }
  if (go) console.log('Released.');
  if (then.length) console.log(`By hand after that:\n${then.map((t) => `  - ${t}`).join('\n')}`);
  if (wrong.length) console.log(`--go would stop first, because:\n  ${wrong.join('\n  ')}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  await main().catch((e) => {
    console.error(`\nStopped: ${e.stderr?.toString().trim() || e.message}`);
    process.exitCode = 1;
  });
}
