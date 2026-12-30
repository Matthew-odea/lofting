// node site/stats.test.mjs: /stats gives nothing away without the owner's cookie, shows only safe text, and adds its weeks up right.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { daysBefore, todayIs } from './daily.mjs';
import { figure, load, path, using, weeks } from './stats.mjs';
import { database, madeUp } from './test-db.mjs';
import worker from './worker.js';

const KEY = 'a long made-up key';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const today = todayIs();
const ago = (n) => daysBefore(today, n);

// Without the cookie: the answer any missing page gets, and the database isn't even asked.
const asked = [];
const ASSETS = { fetch: async () => new Response('Page not found', { status: 404, headers: { 'content-type': 'text/html' } }) };
const locked = { ASSETS, STATS_KEY: KEY, DB: new Proxy({}, { get: (_, name) => { asked.push(name); throw new Error('asked the database'); } }) };
const open = (env, url, headers = {}) => worker.fetch(new Request(`https://lofting.dev${url}`, { headers }), env, { waitUntil() {} });
const seen = async (r) => ({ status: r.status, headers: [...r.headers], body: await r.text() });
const missing = await seen(await open(locked, '/no-such-page/'));
for (const [why, url, cookie, env = locked] of [
  ['no cookie', '/stats'],
  ['a wrong key', '/stats?key=wrong'],
  ['an empty key', '/stats?key='],
  ['the right key with a letter more', `/stats?key=${encodeURIComponent(KEY)}x`],
  ['the hash as the key', `/stats?key=${sha(KEY)}`],
  ['a wrong cookie', '/stats', 'lofting_owner=wrong'],
  ['an empty cookie', '/stats', 'lofting_owner='],
  ['the key itself as the cookie', '/stats', `lofting_owner=${KEY}`],
  ['a cookie one letter short', '/stats', `lofting_owner=${sha(KEY).slice(0, -1)}`],
  ['a cookie one letter long', '/stats', `lofting_owner=${sha(KEY)}0`],
  ['a cookie of nearly that name', '/stats', `xlofting_owner=${sha(KEY)}`],
  ['a wrong key and a wrong cookie', '/stats?key=wrong', `lofting_owner=${sha('wrong')}`],
  ['no key set, and the hash of nothing', '/stats?key=', `lofting_owner=${sha('')}`, { ...locked, STATS_KEY: undefined }],
  ['no key set, and the hash of "undefined"', '/stats?key=undefined', `lofting_owner=${sha('undefined')}`, { ...locked, STATS_KEY: undefined }],
]) assert.deepEqual(await seen(await open(env, url, cookie && { cookie })), missing, why);
assert.deepEqual(asked, []);

// The right key gives the cookie, and leaves the key out of the address it goes to.
const DB = database();
const env = { ASSETS, STATS_KEY: KEY, DB };
const entered = await open(env, `/stats?key=${encodeURIComponent(KEY)}`);
assert.equal(entered.status, 303);
assert.equal(entered.headers.get('location'), '/stats');
assert.equal(entered.headers.get('set-cookie'), `lofting_owner=${sha(KEY)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
const cookie = `theme=dark; lofting_owner=${sha(KEY)}`;
const page = async () => { const r = await open(env, '/stats', { cookie }); assert.equal(r.status, 200); return { html: await r.text(), headers: r.headers }; };

// The page works before there is anything to show, and isn't kept or indexed.
const empty = await page();
assert.match(empty.html, /Waiting for a first full week: times shown in search, visits/);
assert.equal(empty.headers.get('cache-control'), 'no-store');
assert.match(empty.headers.get('x-robots-tag'), /noindex/);
assert.match(empty.headers.get('content-security-policy'), /default-src 'none'/);

// Text from outside can't become part of the page.
const add = (table, row) => DB.prepare(`insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.keys(row).map(() => '?').join(', ')})`).bind(...Object.values(row)).run();
const BAD = '"><script>x</script>';
await add('events', { at: ago(1), kind: 'view', page: `/${BAD}`, source: BAD });
await add('events', { at: ago(1), kind: 'bot', page: `/${BAD}`, source: BAD, detail: BAD });
await add('events', { at: ago(1), kind: 'removed', source: 'chrome', detail: BAD });
await add('captures', { at: ago(1), ok: 0, error: BAD });
for (const [source, name] of [[BAD, BAD], ['google', `impressions|query|${BAD}`], ['failed', `${BAD}: ${BAD}`]]) await add('metrics', { day: ago(1), source, name, value: 3 });
const { html } = await page();
assert.ok(html.split('&lt;script&gt;').length > 9);
assert.ok(!html.includes('<script') && !html.includes('"&gt;')); // the second: a quote left as it was would end an attribute

// The weeks: the seven days up to yesterday and the seven before, a visit being a page opened from outside the site.
DB.exec('delete from events; delete from captures; delete from metrics');
const step = async (name, on = today) => { const { now, was } = path(await load(env, on)).find((s) => s.step === name); return [now, was]; };
assert.deepEqual(await step('Visited'), [null, null]);
for (const [n, source] of [[0, null], [1, null], [1, 'www.google.com'], [7, null], [7, 'lofting.dev'], [8, null], [14, 'chatgpt.com'], [15, null]]) await add('events', { at: ago(n), kind: 'view', page: '/', source });
for (const detail of ['chrome', 'firefox', 'npm', 'command', 'github', 'copy']) await add('events', { at: ago(2), kind: 'click', page: '/', detail });
await add('events', { at: ago(3), kind: 'bot', page: '/', source: 'ChatGPT-User', detail: 'answer' });
await add('events', { at: ago(3), kind: 'bot', page: '/', source: 'GPTBot', detail: 'training' });
assert.deepEqual(await step('Visited'), [3, 2]);
assert.deepEqual(await step('Clicked install'), [4, 0]);
assert.deepEqual(await step('Read by an AI tool'), [1, 0]);
assert.deepEqual(await step('Visited', ago(10)), [2, null]); // counting began 5 days before that
for (const [n, ok, nth, error] of [[1, 1, 'first'], [2, 1, 'few'], [2, 1, 'many'], [3, 0, 'first', 'other'], [4, 1, null], [9, 1, 'first']]) await add('captures', { at: ago(n), ok, nth, error: error ?? null });
assert.deepEqual(await step('Made a first copy'), [1, null]); // counting began 9 days ago, so not a week of it
assert.deepEqual(await step('Came back'), [2, null]);
const { sources, copies } = await load(env, today);
assert.deepEqual(sources.map((s) => [s.source, s.month]).sort(), [['chatgpt.com', 1], ['www.google.com', 1], [null, 4]].sort());
assert.deepEqual(copies.find((c) => c.day === ago(3)), Object.assign(Object.create(null), { day: ago(3), worked: 0, failed: 1, broke: 1, first: 0, again: 0 }));

// Numbers from elsewhere: a count is summed over its last seven days, a standing number is its last, a position is weighed by how often it was shown.
const days = (values) => Object.fromEntries(values.map((v, i) => [ago(values.length - i), v]));
assert.deepEqual(figure({ source: 'npm', name: 'lofting', days: days([1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2]) }), { last: ago(1), now: 14, was: 7 });
assert.deepEqual(figure({ source: 'npm', name: 'lofting', days: days([5, 5]) }), { last: ago(1), now: 10, was: null });
assert.deepEqual(figure({ source: 'chrome', name: 'weekly users', days: days([20, 21, 22, 23, 24, 25, 26, 27]) }), { last: ago(1), now: 27, was: 20 });
assert.deepEqual(figure({ source: 'chrome', name: 'weekly users', days: days([20]) }), { last: ago(1), now: 20, was: null });
const position = { source: 'google', name: 'position', days: days([10, 40]) };
assert.deepEqual(figure(position, [position, { source: 'google', name: 'impressions', days: days([3, 1]) }]), { last: ago(1), now: 17.5, was: null });

// Three months of it draws, without a number that isn't one.
DB.exec('delete from events; delete from captures; delete from metrics');
DB.exec(madeUp(today));
const full = (await page()).html;
assert.ok(!/NaN|undefined|Infinity|null/.test(full), full.match(/.{60}(NaN|undefined|Infinity|null).{20}/)?.[0]);
assert.match(full, /Firefox Add-ons failed on/);
// The search count names the engines that are in it (the made-up rows have only Google).
const listed = async () => /<p>(Google|Bing)( and Bing| only)?[^<]*<\/p><\/section>/.exec((await page()).html)?.slice(1).join('');
assert.equal(await listed(), 'Google only');
await add('metrics', { day: ago(2), source: 'bing', name: 'impressions', value: 1 });
assert.equal(await listed(), 'Google and Bing');

// The bars: whole weeks only, ending on the last day known. A standing number is the last one known by the week's end.
const lengths = (all) => all.map((w) => w.n);
const ones = days(Array(17).fill(1));
assert.deepEqual(lengths(weeks(ones)), [7, 7]);
assert.deepEqual(weeks(ones).at(-1), { from: ago(7), to: ago(1), n: 7 });
assert.deepEqual(lengths(weeks(ones, { since: ago(6) })), []); // counting began less than a week ago
assert.deepEqual(lengths(weeks({})), []);
assert.equal(weeks(days(Array(90).fill(1))).length, 8);
assert.deepEqual(lengths(weeks({ [ago(23)]: 4, [ago(9)]: 12, [ago(1)]: 27 }, { each: false })), [4, 4, 12, 27]);

// People using it: weeks from Monday and calendar months, whole ones only, and this one so far.
DB.exec('delete from captures');
for (const [at, week, month, ok = 1] of [
  ['2026-11-30', 1, 1], // a Monday, the day the marks began, so November isn't whole
  ['2026-12-01', 0, 1], ['2026-12-06', 1, 1], ['2026-12-27', 1, 0], ['2026-12-28', 1, 0], ['2026-12-31', 1, 0], ['2027-01-01', 0, 1], // the last three are one week
  ['2027-01-03', 0, 0], ['2027-01-04', 1, 0], ['2027-01-06', 1, 1], ['2027-01-06', null, null], ['2027-01-06', 1, 1, 0],
]) await add('captures', { at, ok, week, month });
const people = async (on) => using(await load(env, on)).map(({ so, all }) => [so, all.map((w) => [w.from, w.to, w.n])]);
assert.deepEqual(await people('2027-01-06'), [
  ['2 so far this week', [['2026-11-30', '2026-12-06', 2], ['2026-12-07', '2026-12-13', 0], ['2026-12-14', '2026-12-20', 0], ['2026-12-21', '2026-12-27', 1], ['2026-12-28', '2027-01-03', 2]]],
  ['2 so far this month', [['2026-12-01', '2026-12-31', 2]]],
]);
assert.deepEqual((await people('2027-01-04'))[0][1].at(-1), ['2026-12-28', '2027-01-03', 2]); // on a Monday, last week is whole
assert.deepEqual((await people('2027-01-03'))[0][1].at(-1), ['2026-12-21', '2026-12-27', 1]); // on a Sunday, this one isn't yet
DB.exec('delete from captures');
assert.deepEqual(await people('2027-01-06'), [['0 so far this week', []], ['0 so far this month', []]]);
assert.match((await page()).html, /Waiting for a first full month: people using it each month \(0 so far this month\)\./);

// None of the scripts in this folder is served.
const kept = new Set(readFileSync(new URL('.assetsignore', import.meta.url), 'utf8').split('\n'));
assert.deepEqual(readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.mjs') && !kept.has(f)), []);
console.log('ok (stats.mjs)');
