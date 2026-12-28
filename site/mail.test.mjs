// node site/mail.test.mjs: what the emails say and when one goes. Nothing is sent: the binding here only keeps what it was given.
import assert from 'node:assert/strict';
import { daysBefore } from './daily.mjs';
import { alert, broken, mail, weekly } from './mail.mjs';
import { load } from './stats.mjs';
import { database } from './test-db.mjs';

const MONDAY = '2026-12-28';
const TUESDAY = '2026-12-29';
const DB = database();
const sent = [];
const env = { DB, STATS_EMAIL: 'owner@example.com', EMAIL: { send: async (m) => { sent.push(m); } } };
const add = (table, row) => DB.prepare(`insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.keys(row).map(() => '?').join(', ')})`).bind(...Object.values(row)).run();
const copies = async (at, n, row) => { for (let i = 0; i < n; i++) await add('captures', { at, ok: 1, nth: 'few', ...row }); };
const before = (n, from = MONDAY) => daysBefore(from, n);

// A quiet week still gets its email, and nothing goes on a quiet Tuesday.
await mail(env, MONDAY);
assert.equal(sent.length, 1);
assert.match(sent[0].subject, /^Lofting, 21 to 27 Dec: 0 visits, 0 install clicks, 0 first copies$/);
assert.match(sent[0].text, /STOPPED WORKING\nNothing\./);
await mail(env, TUESDAY);
assert.equal(sent.length, 1);

// A full week, in sentences.
for (const [n, source] of [[1, 'www.google.com'], [2, 'www.google.com'], [3, 'chatgpt.com'], [4, null], [5, 'lofting.dev'], [9, null], [20, null]]) await add('events', { at: before(n), kind: 'view', page: '/', source });
await add('events', { at: before(2), kind: 'click', page: '/', detail: 'chrome' });
await copies(before(2), 1, { nth: 'first' });
await copies(before(20), 6, {});
await copies(before(3), 2, { ok: 0, error: 'blocked' });
for (const [day, value] of [[before(8), 14], [before(0), 27]]) await add('metrics', { day, source: 'chrome', name: 'weekly users', value });
await add('metrics', { day: before(12), source: 'npm', name: 'lofting', value: 9 });
for (const n of [1, 2]) await add('metrics', { day: before(n), source: 'failed', name: 'firefox: addons.mozilla.org answered 503', value: 1 });
const { subject, text } = weekly(await load(env, MONDAY));
assert.equal(subject, 'Lofting, 21 to 27 Dec: 4 visits, 1 install click, 1 first copy');
for (const said of [
  '4 visits to lofting.dev, 1 the week before.', 'Most came from www.google.com (2) and chatgpt.com (1).', '1 click to a store or npm, or command copied, 0 the week before.',
  '1 first copy, 0 the week before.', '2: The browser lets no extension copy that page', 'Chrome Web Store, weekly users: 27, was 14',
  'Firefox Add-ons failed on 26 Dec and 27 Dec. It said: addons.mozilla.org answered 503.', 'npm downloads has given nothing new since 16 Dec.', 'https://lofting.dev/stats',
]) assert.ok(text.includes(said), `${said}\nisn't in\n${text}`);
assert.ok(!/undefined|NaN|null|owner@/.test(text), text);

// A source is told of on its third day of failing, and not again on the fourth.
await add('metrics', { day: before(0), source: 'failed', name: 'firefox: addons.mozilla.org answered 503', value: 1 });
assert.match(alert(await load(env, MONDAY)).subject, /no numbers from Firefox Add-ons for three days/);
await add('metrics', { day: TUESDAY, source: 'failed', name: 'firefox: addons.mozilla.org answered 503', value: 1 });
assert.equal(alert(await load(env, TUESDAY)), null);

// Copies: far more than usual breaking is told of. A page the browser protects, or a couple of breaks, isn't.
const day = (broke, worked, failed = broke) => broken({ today: MONDAY, copies: [{ day: before(1), broke, worked, failed }, { day: before(2), broke: 2, worked: 40, failed: 9 }] });
assert.match(day(4, 6), /^4 copies broke on 27 Dec and 6 worked\. In the four weeks before, 2 broke and 40 worked\.$/);
assert.equal(day(2, 1), null);
assert.equal(day(3, 60), null);
assert.equal(day(0, 4, 8), null);
assert.match(day(0, 0, 6), /^None of the 6 copies tried on 27 Dec worked\.$/);
assert.equal(broken({ today: MONDAY, copies: [] }), null);
await copies(before(0), 5, { ok: 0, error: 'other' });
await mail(env, TUESDAY);
assert.equal(sent.length, 2);
assert.deepEqual([sent[1].to, sent[1].from.email, sent[1].subject], ['owner@example.com', 'numbers@lofting.dev', 'Lofting: copies are failing']);

// Without an address nothing is sent, and a send that fails is kept for /stats, without the address.
await mail({ ...env, STATS_EMAIL: undefined }, MONDAY);
assert.equal(sent.length, 2);
await mail({ ...env, EMAIL: { send: async () => { throw new Error('owner@example.com is not verified'); } } }, MONDAY);
assert.equal((await DB.prepare("select name from metrics where source = 'failed' and name like 'email:%'").first()).name, 'email: … is not verified');
console.log('ok (mail.mjs)');
