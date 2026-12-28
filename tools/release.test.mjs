// node tools/release.test.mjs: the versions release.mjs works out, each package's steps, and the store uploads against
// stand-in stores. Nothing is released or sent.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PACKAGES, plan, steps } from './release.mjs';
import { chrome, firefox } from './stores.mjs';

const root = new URL('..', import.meta.url);
const configs = Object.fromEntries(Object.entries(PACKAGES).map(([name, { dir }]) => [name, JSON.parse(readFileSync(new URL(`${dir}/.rtk.json`, root), 'utf8'))]));

const cli = plan('cli', '0.1.9', configs.cli, '0.1.9');
assert.deepEqual([cli.tag, cli.next, cli.bump], ['lofting-cli-0.1.9', '0.1.10', 'patch']);
const versions = cli.config.resources.map((r) => [r.path, r.params.release_value, r.params.post_release_value]);
assert.deepEqual(versions, [
  ['tools/capture/cli/package.json', '0.1.9', '0.1.10'],
  ['tools/capture/cli/CHANGELOG.md', '0.1.9', '0.1.10'],
  ['tools/capture/cli/.rtk.json', '0.1.10', '0.1.10'],
  ['tools/capture/cli/server.json', '0.1.9', '0.1.9'],
  ['tools/capture/cli/server.json', '0.1.9', '0.1.9'],
  ['tools/raycast/src/lofting.ts', '0.1.9', '0.1.9'],
]);
assert.equal(readFileSync(new URL('tools/raycast/src/lofting.ts', root), 'utf8').match(new RegExp(cli.config.resources.at(-1).params.regex, 'g')).length, 1);
assert.equal(plan('cli', '0.2.0', configs.cli, '0.1.9').bump, 'minor');
assert.equal(plan('button', '1.0.0', configs.button, '0.1.3').bump, 'major');
const extension = plan('extension', '0.3.8', configs.extension, '0.3.7');
assert.deepEqual([extension.tag, extension.next, extension.bump], ['0.3.8', '0.3.9', undefined]);
assert.throws(() => plan('cli', '0.1.9-pre.0', configs.cli, '0.1.9'));
for (const [name, c] of Object.entries(configs)) assert.ok(c.resources.some((r) => r.type === 'keep-a-changelog' && existsSync(new URL(r.path, root))), `${name}'s changelog`);

const named = (name, version, options) => steps(name, version, plan(name, version, configs[name], version), options).list.map((s) => s.name.split(' ').slice(0, 2).join(' '));
assert.deepEqual(named('extension', '0.3.8'), ['rtk: set', 'Build the', 'Push main']);
assert.deepEqual(named('extension', '0.3.8', { upload: true }), ['rtk: set', 'Build the', 'Push main', 'Send 0.3.8', 'Send 0.3.8']);
assert.deepEqual(named('storybook', '0.1.2'), ['rtk: set', 'Push main', 'Publish lofting-storybook']);
assert.deepEqual(named('button', '0.1.3'), ['rtk: set', 'Build site/button-converter@0.1.3.js', 'Push main', 'Publish lofting-button']);
assert.deepEqual(named('cli', '0.1.9').slice(0, 6), ['rtk: set', 'Push main', 'Publish lofting', 'Pin lofting', 'Push main', 'List lofting']); // and lofting-action's, where it's checked out

// The stores: each answers in turn, and what was asked is kept.
const real = globalThis.fetch;
const stand = (...answers) => {
  const asked = [];
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    asked.push(`${method} ${new URL(url).pathname}`);
    const [status, json] = answers.shift();
    if (body instanceof FormData) asked.push([...body.keys()].join());
    return new Response(JSON.stringify(json), { status });
  };
  return asked;
};
const key = Buffer.from(JSON.stringify({ client_email: 'a@b', token_uri: 'https://oauth2.example/token', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })).toString('base64');
const zip = new URL(import.meta.url).pathname; // any file
const item = 'v2/publishers/p/items/bmjakekghfkgkamicoldfpnbkopfdfli';
const at = (state, crxVersion) => ({ state, distributionChannels: [{ crxVersion }] });
let asked = stand([200, { access_token: 't' }], [200, { publishedItemRevisionStatus: at('PUBLISHED', '0.3.7'), submittedItemRevisionStatus: at('REJECTED', '0.3.8') }], [200, { uploadState: 'IN_PROGRESS' }], [200, { lastAsyncUploadState: 'SUCCEEDED' }], [200, { state: 'PENDING_REVIEW' }]);
assert.equal(await chrome('0.3.8', zip, { chromeKey: key, chromePublisher: 'p' }, 0), 'PENDING_REVIEW');
assert.deepEqual(asked, ['POST /token', `GET /${item}:fetchStatus`, `POST /upload/${item}:upload`, `GET /${item}:fetchStatus`, `POST /${item}:publish`]);
asked = stand([200, { access_token: 't' }], [200, { submittedItemRevisionStatus: at('PENDING_REVIEW', '0.3.8') }]);
assert.match(await chrome('0.3.8', zip, { chromeKey: key, chromePublisher: 'p' }, 0), /already there/);
const firefoxKeys = { firefoxKey: 'user:1:2', firefoxSecret: 's' };
asked = stand([404, {}], [201, { uuid: 'u' }], [200, { processed: false }], [200, { processed: true, valid: true }], [201, {}], [200, {}]);
assert.equal(await firefox('0.3.8', zip, zip, firefoxKeys, 0), 'waiting for review');
const versionsUrl = '/api/v5/addons/addon/lofting/versions/';
assert.deepEqual(asked, [`GET ${versionsUrl}v0.3.8/`, 'POST /api/v5/addons/upload/', 'channel,upload', 'GET /api/v5/addons/upload/u/', 'GET /api/v5/addons/upload/u/', `POST ${versionsUrl}`, 'upload,license,source', `PATCH ${versionsUrl}v0.3.8/`]);
stand([200, {}], [200, {}]);
assert.equal(await firefox('0.3.8', zip, zip, firefoxKeys, 0), 'already there');
stand([401, { detail: 'Error decoding signature.' }]);
await assert.rejects(firefox('0.3.8', zip, zip, firefoxKeys, 0), /401 .*Error decoding signature/);
globalThis.fetch = real;
console.log('ok (release)');
