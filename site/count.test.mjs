// node site/count.test.mjs: what the count endpoint keeps of a good count, and that it drops anything else.
import assert from 'node:assert/strict';
import { install, nth, row, save } from './count.mjs';

const [day, ...rest] = row({ v: '0.2.0', browser: 'chrome', ok: true, layers: 812.4, components: 30, instances: 0, kits: ['MUI', '<script>'], helper: false, library: true, notes: 1, seconds: 9, url: 'https://secret.example' });
assert.match(day, /^\d{4}-\d\d-\d\d$/);
assert.deepEqual(rest, ['0.2.0', 'chrome', 1, null, 812, 30, 0, 'MUI', 0, 1, 1, 9, null]);
assert.deepEqual(row({ ok: true, pages: 7, layers: 900, kits: [] }).slice(-1), [7]); // the whole site
assert.equal(row({ ok: false, error: 'refused', pages: 0 })[4], 'refused');
for (const error of ['pdf', 'file', 'frame', 'extension', 'browser-page', 'near-empty']) assert.equal(row({ ok: false, error })[4], error);
assert.deepEqual([row({ ok: false, error: 'https://secret.example/report.pdf' })[4], row({ ok: false, error: 'pdf', frame: 'https://secret.example' }).includes('https://secret.example')], [null, false]);
assert.deepEqual(row({ ok: false, error: 'timeout', v: 'x; drop table', browser: 'safari', layers: -5, kits: 'MUI' }).slice(1), [null, null, 0, 'timeout', 0, null, null, null, null, null, null, null, null]);
assert.deepEqual(['cli', 'mcp'].map((browser) => row({ v: '0.1.7', browser, ok: true, layers: 40, components: 1, kits: ['MUI'], notes: 0, seconds: 2.4 }).slice(1, 3)), [['0.1.7', 'cli'], ['0.1.7', 'mcp']]); // the command line and its MCP server
// Values of the wrong type are dropped, even ones that would pass once coerced to a string or number.
assert.deepEqual(row({ ok: true, v: ['1'], browser: ['chrome'], error: ['blocked'], layers: '5', components: [3], kits: [['MUI']], helper: 1, library: 'true', seconds: '9', pages: true }).slice(1), [null, null, 1, null, null, null, null, null, null, null, null, null, null]);
assert.equal(row({ ok: 'true' }), null);
assert.equal(row({ layers: 3 }), null);
assert.equal(row(null), null);
// How many captures so far: one of three words
assert.deepEqual(['first', 'few', 'many', 'lots', 3, ['first'], undefined].map((n) => nth({ ok: true, nth: n })), ['first', 'few', 'many', null, null, null, null]);
// The extension being added
assert.deepEqual(install({ install: true, v: '0.3.8', browser: 'firefox', url: 'https://secret.example' }), { kind: 'install', source: 'firefox', detail: '0.3.8' });
assert.deepEqual(install({ install: true, v: '<b>', browser: 'chrome' }), { kind: 'install', source: 'chrome', detail: null });
for (const body of [{ install: 'true', browser: 'chrome' }, { install: true, browser: 'cli' }, { install: true }, { ok: true }, null]) assert.equal(install(body), null);
// Each goes to its own table, with a value for every column
const db = { prepare: (sql) => ({ bind: (...values) => ({ sql, values }) }) };
for (const [body, table] of [[{ ok: true, nth: 'few' }, 'captures'], [{ install: true, v: '0.3.8', browser: 'chrome' }, 'events']]) {
  const { sql, values } = save(db, body);
  assert.ok(sql.startsWith(`insert into ${table} `));
  assert.equal(sql.match(/\?/g).length, values.length);
  assert.equal(sql.match(/\((.*?)\)/)[1].split(',').length, values.length);
}
assert.deepEqual(save(db, { ok: true, nth: 'few' }).values.slice(-3), ['few', null, null]); // from 0.3.8, or before a reader is told of the marks
// The first copy of its week and month: kept as 1 or 0, and only from a real true or false
assert.deepEqual(save(db, { ok: true, nth: 'many', week: true, month: false }).values.slice(-3), ['many', 1, 0]);
for (const odd of [1, 'true', '2026-12-28', [true], null]) assert.deepEqual(save(db, { ok: true, week: odd, month: odd }).values.slice(-3), [null, null, null]);
assert.ok(!JSON.stringify(save(db, { ok: true, week: true, lastCopy: '2026-12-28' })).includes('2026-12-28')); // a field we don't know isn't kept
assert.equal(save(db, { layers: 3 }), null);
console.log('ok (count.mjs)');
