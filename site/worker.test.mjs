// node site/worker.test.mjs: a page is served whatever the database does, and where http, www and each post end up.
import assert from 'node:assert/strict';
import worker from './worker.js';

const GPT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

async function ask(address, { agent = MAC, body, run = async () => {}, allowed = true } = {}) {
  const rows = [];
  const waits = [];
  const limit = { limit: async () => ({ success: allowed }) };
  const env = {
    ASSETS: { fetch: async (r) => new Response('page', { status: new URL(r.url ?? r).pathname === '/nope' ? 404 : 200 }) },
    DB: { prepare: (sql) => ({ bind: (...values) => ({ run: () => (rows.push([sql.split(' ')[2], ...values.slice(1)]), run()) }) }) },
    COUNT_LIMIT: limit, EVENT_LIMIT: limit,
  };
  const request = new Request(address, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'user-agent': agent } });
  const res = await worker.fetch(request, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits); // rejects if anything left running could fail
  return { status: res.status, to: res.headers.get('location'), rows };
}
const site = 'https://lofting.dev';

// Pages
assert.deepEqual(await ask(`${site}/blog/`), { status: 200, to: null, rows: [] });
assert.deepEqual((await ask(`${site}/blog/`, { agent: GPT })).rows, [['events', 'bot', '/blog/', 'ChatGPT-User', null, null, null, 'answer']]);
assert.deepEqual(await ask(`${site}/nope`, { agent: GPT }), { status: 404, to: null, rows: [] });
for (const run of [async () => { throw new Error('down'); }, () => { throw new Error('down'); }]) assert.equal((await ask(`${site}/blog/`, { agent: GPT, run })).status, 200);

// http and www go to the one address, with the query; a post from an old version doesn't
assert.equal((await ask('http://lofting.dev/blog/?a=1')).to, `${site}/blog/?a=1`);
assert.equal((await ask('https://www.lofting.dev/')).to, `${site}/`);
assert.equal((await ask('https://www.lofting.dev/count', { body: { ok: true } })).status, 204);

// Posts
const view = { kind: 'view', page: '/blog/', source: 'www.google.com' };
assert.deepEqual((await ask(`${site}/e`, { body: view })).rows, [['events', 'view', '/blog/', 'www.google.com', null, null, 'desktop', null]]);
assert.deepEqual((await ask(`${site}/e`, { body: { ...view, page: '/nope' } })).rows, []);
assert.deepEqual(await ask(`${site}/e`, { body: view, agent: GPT }), { status: 204, to: null, rows: [] });
assert.equal((await ask(`${site}/e`, { body: view, run: async () => { throw new Error('down'); } })).status, 204);
for (const path of ['/e', '/count']) {
  assert.equal((await ask(site + path)).status, 405);
  assert.equal((await ask(site + path, { body: { x: 1 } })).status, 400);
  assert.equal((await ask(site + path, { body: { ...view, ok: true }, allowed: false })).status, 429);
}
assert.deepEqual((await ask(`${site}/count`, { body: { ok: true, nth: 'first', week: true, month: false } })).rows.map((r) => [r[0], ...r.slice(-3)]), [['captures', 'first', 1, 0]]);
console.log('ok (worker.js)');
