// node site/daily.test.mjs: what each collector keeps of a recorded answer (28 Dec 2026, cut short, the numbers changed), and that
// one that fails is written down without stopping the others.
import assert from 'node:assert/strict';
import { chrome, cloudflare, collect, collectors, daysBefore, firefox, github, npm, todayIs } from './daily.mjs';
import { database } from './test-db.mjs';

const today = todayIs();
const asked = [];
const answer = (routes) => {
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), ...init });
    const found = Object.entries(routes).find(([part]) => String(url).includes(part));
    if (!found) return new Response('', { status: 404 });
    const body = typeof found[1] === 'function' ? found[1](init) : found[1];
    return body instanceof Response ? body : new Response(typeof body === 'string' ? body : JSON.stringify(body));
  };
};
const rows = (list) => list.map((r) => [r.day, r.source, r.name, r.value]);

// npm: from the first download on, and not a day it hasn't counted yet
const NPM = (last) => ({
  lofting: { downloads: [{ downloads: 0, day: '2026-12-05' }, { downloads: 60, day: '2026-12-06' }, { downloads: 0, day: '2026-12-07' }, { downloads: last, day: '2026-12-08' }], package: 'lofting', start: '2026-12-05', end: '2026-12-08' },
  'lofting-button': { downloads: [{ downloads: 0, day: '2026-12-05' }, { downloads: 0, day: '2026-12-06' }, { downloads: 5, day: '2026-12-07' }, { downloads: 0, day: '2026-12-08' }], package: 'lofting-button', start: '2026-12-05', end: '2026-12-08' },
});
answer({ 'api.npmjs.org': NPM(3) });
assert.deepEqual(rows(await npm()), [['2026-12-06', 'npm', 'lofting', 60], ['2026-12-07', 'npm', 'lofting', 0], ['2026-12-08', 'npm', 'lofting', 3], ['2026-12-07', 'npm', 'lofting-button', 5], ['2026-12-08', 'npm', 'lofting-button', 0]]);
answer({ 'api.npmjs.org': NPM(0) });
assert.deepEqual(rows(await npm()).map((r) => r[0]), ['2026-12-06', '2026-12-07', '2026-12-07']);

// Firefox: no average until someone has rated it
const AMO = { average_daily_users: 12, weekly_downloads: 4, ratings: { average: 0, bayesian_average: 0, count: 0, text_count: 0 }, slug: 'lofting' };
answer({ 'addons.mozilla.org': AMO });
assert.deepEqual(rows(await firefox()), [[today, 'firefox', 'daily users', 12], [today, 'firefox', 'downloads in 7 days', 4], [today, 'firefox', 'ratings', 0]]);
answer({ 'addons.mozilla.org': { ...AMO, ratings: { average: 4.5, count: 2 } } });
assert.deepEqual(rows(await firefox()).at(-1), [today, 'firefox', 'average rating', 4.5]);

// Chrome's listing page
const LISTING = `<a href="./detail/lofting/bmjakekghfkgkamicoldfpnbkopfdfli/reviews" class="OPaHCf">9 ratings</a></div><div class="x5MnV"><span class="MH16jb">1,234</span><span class="OPaHCf">users</span></div>
<script>AF_initDataCallback({key: 'ds:0', hash: '2', data:[["bmjakekghfkgkamicoldfpnbkopfdfli","https://lh3.googleusercontent.com/a","Lofting \\"for\\" Figma",4.8,9,"https://lh3.googleusercontent.com/b","Copy a web page"]]});</script>`;
answer({ 'chromewebstore.google.com': LISTING });
assert.deepEqual(rows(await chrome()), [[today, 'chrome', 'weekly users', 1234], [today, 'chrome', 'average rating', 4.8], [today, 'chrome', 'ratings', 9]]);
answer({ 'chromewebstore.google.com': '<title>Before you continue to Google</title>' });
await assert.rejects(chrome(), /no user count/);

// GitHub: the views and clones only with a token
const TRAFFIC = (list) => ({ count: 9, uniques: 3, [list]: [{ timestamp: '2026-12-14T00:00:00Z', count: 7, uniques: 2 }] });
answer({ '/traffic/views': TRAFFIC('views'), '/traffic/clones': TRAFFIC('clones'), 'api.github.com': { stargazers_count: 6, forks_count: 1, open_issues_count: 0 } });
asked.length = 0;
assert.deepEqual(rows(await github({})).slice(0, 3), [[today, 'github', 'lofting stars', 6], [today, 'github', 'lofting forks', 1], [today, 'github', 'lofting open issues', 0]]);
assert.equal(asked.length, 2);
assert.ok(asked.every((a) => !a.headers.authorization && a.headers['user-agent']));
assert.deepEqual(rows(await github({ GITHUB_TOKEN: 't' })).slice(3, 7), [['2026-12-14', 'github', 'lofting views', 7], ['2026-12-14', 'github', 'lofting visitors', 2], ['2026-12-14', 'github', 'lofting clones', 7], ['2026-12-14', 'github', 'lofting cloners', 2]]);

// Cloudflare: a day at a time, an empty day is 0, and the rounded days before only the first time
const DB = database();
const days = [1, 2, 3, 4, 5, 6, 7].map((n) => daysBefore(today, n));
const group = (date, visits) => ({ count: visits + 1, dimensions: { date }, sum: { visits } });
const rum = (before) => ({ data: { viewer: { accounts: [{ ...Object.fromEntries(days.map((d, i) => [`d${i}`, i === 2 ? [] : [group(d, i)]])), ...(before && { before: [group('2026-11-20', 10)] }) }] } }, errors: null });
answer({ 'api.cloudflare.com': (init) => rum(JSON.parse(init.body).query.includes('before:')) });
const env = { DB, CF_ANALYTICS_TOKEN: 'secret-token', CF_ACCOUNT_ID: 'account' };
const visits = (list) => rows(list).filter((r) => r[2] === 'visits').map((r) => [r[0], r[3]]);
assert.deepEqual(visits(await cloudflare(env)), [...days.map((d, i) => [d, i === 2 ? 0 : i]), ['2026-11-20', 10]]);
await collect(env, [{ name: 'cloudflare', run: cloudflare, needs: ['CF_ANALYTICS_TOKEN', 'CF_ACCOUNT_ID'] }]);
assert.equal(visits(await cloudflare(env)).length, 7);
answer({ 'api.cloudflare.com': { data: null, errors: [{ message: 'not authorized' }] } });
await assert.rejects(cloudflare(env), /not authorized/);

// One failing doesn't stop the rest, says why without the secret, and one that isn't connected is skipped
const good = async () => [{ day: '2026-12-01', source: 'good', name: 'n', value: 1 }];
await collect(env, [
  { name: 'broken', run: async () => { throw new Error('refused secret-token'); }, needs: ['CF_ANALYTICS_TOKEN'] },
  { name: 'odd', run: async () => [{ day: today, source: 'odd', name: 'n', value: undefined }] },
  { name: 'later', run: async () => { throw new Error('should not run'); }, needs: ['NOT_SET'] },
  { name: 'good', run: good },
]);
await collect(env, [{ name: 'good', run: async () => [{ ...(await good())[0], value: 2.5 }] }]); // a later, revised number replaces the first
const kept = (await DB.prepare("select day, source, name, value from metrics where source <> 'cloudflare' order by source, name").all()).results;
assert.deepEqual(rows(kept), [[today, 'failed', 'broken: refused …', 1], [today, 'failed', 'odd: odd gave no usable number for n', 1], ['2026-12-01', 'good', 'n', 2.5]]);

for (const c of collectors) assert.equal(typeof c.run, 'function', c.name);
console.log('ok (daily.mjs)');
