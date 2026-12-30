// For the tests of daily.mjs, stats.mjs and mail.mjs: the database in memory, answering as D1 does, and made-up rows to fill it.
// node site/test-db.mjs prints those rows as SQL, to look at /stats with them on your machine:
//   node site/test-db.mjs > <file>, then npx wrangler@4 d1 execute lofting-counts --local -c site/wrangler.jsonc --file <file>
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { daysBefore, todayIs } from './daily.mjs';

export function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => ({
    bind: (...v) => prepare(sql, v),
    all: async () => ({ results: db.prepare(sql).all(...values) }),
    first: async () => db.prepare(sql).get(...values) ?? null,
    run: async () => db.prepare(sql).run(...values),
  });
  return { prepare, batch: (statements) => Promise.all(statements.map((s) => s.all())), exec: (sql) => db.exec(sql) };
}

const quote = (v) => (v == null ? 'null' : typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`);
const insert = (table, rows) => {
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const lines = rows.map((r) => `(${columns.map((c) => quote(r[c])).join(', ')})`);
  let sql = '';
  while (lines.length) sql += `insert into ${table} (${columns.join(', ')}) values\n${lines.splice(0, 500).join(',\n')};\n`; // D1 takes 100 KB a statement
  return sql;
};

/** About three months of made-up numbers, the same each time, ending today. */
export function madeUp(today) {
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const upTo = (n) => Math.floor(chance() * (n + 1));
  const pick = (list) => list[Math.floor(chance() ** 2 * list.length)]; // the first ones more often
  const times = (n, make) => Array.from({ length: n }, make);
  const PAGES = ['/', '/html-to-figma/', '/features/', '/storybook-to-figma/', '/blog/website-to-figma-accuracy-2026/', '/figma-files/', '/html-to-design-alternative/', '/claude-code-to-figma/', '/privacy/'];
  const events = [], captures = [], metrics = [];
  for (let back = 0; back < 20; back++) { // counting began 19 days ago
    const at = daysBefore(today, back);
    const visitor = () => ({ at, page: pick(PAGES), country: pick(['US', 'DE', 'AU', 'IN']), device: pick(['desktop', 'desktop', 'mobile']) });
    events.push(...times(3 + upTo(9), () => ({ ...visitor(), kind: 'view', source: pick([null, 'www.google.com', 'chatgpt.com', 'github.com', 'www.bing.com', 'www.reddit.com']) })));
    events.push(...times(upTo(6), () => ({ ...visitor(), kind: 'view', source: 'lofting.dev' })));
    events.push(...times(upTo(3), () => ({ ...visitor(), kind: 'click', detail: pick(['chrome', 'firefox', 'github', 'command', 'copy', 'npm']) })));
    events.push(...times(upTo(4), () => ({ at, kind: 'bot', page: pick(PAGES), ...pick([{ source: 'ChatGPT-User', detail: 'answer' }, { source: 'Googlebot', detail: 'search' }, { source: 'GPTBot', detail: 'training' }, { source: 'Claude-User', detail: 'answer' }, { source: 'PerplexityBot', detail: 'search' }]) })));
    events.push(...times(upTo(1), () => ({ at, kind: 'install', source: pick(['chrome', 'firefox']), detail: '0.3.8' })));
  }
  const week = (at) => Math.floor((Date.parse(at) / 864e5 + 3) / 7); // from Monday: 1 January 1970 was a Thursday
  const last = {}; // the day each made-up person last copied
  for (let back = 130; back >= 0; back--) {
    const at = daysBefore(today, back);
    captures.push(...times(upTo(8), () => {
      const ok = chance() > 0.25 ? 1 : 0;
      const browser = pick(['chrome', 'firefox', 'cli']);
      const who = upTo(30 - Math.floor(back / 6));
      const marks = ok && browser !== 'cli' && back < 125 ? { week: Number(!last[who] || week(at) > week(last[who])), month: Number(!last[who] || at.slice(0, 7) > last[who].slice(0, 7)) } : {};
      if ('week' in marks) last[who] = at;
      return { at, v: '0.3.9', browser, ok, error: ok ? null : pick(['blocked', 'cancelled', 'other', 'timeout', 'gone']), nth: back < 12 ? pick(['many', 'few', 'first']) : null, ...marks };
    }));
  }
  const add = (day, source, numbers) => metrics.push(...Object.entries(numbers).map(([name, value]) => ({ day, source, name, value })));
  for (let back = 90; back >= 0; back--) {
    const day = daysBefore(today, back);
    const grown = Math.floor((90 - back) / 6);
    if (back && back < 60) add(day, 'npm', { lofting: back === 22 || back === 19 ? 590 : 20 + upTo(30), 'lofting-button': back < 30 ? upTo(12) : 0, 'lofting-storybook': back < 30 ? upTo(8) : 0 });
    if (back < 50) add(day, 'chrome', { 'weekly users': 8 + grown + upTo(3), ratings: Math.floor(grown / 2), 'average rating': 5 });
    if (back < 50) add(day, 'firefox', { 'daily users': 1 + upTo(3), 'downloads in 7 days': upTo(5), ratings: 0 });
    if (back < 50) add(day, 'github', { 'lofting stars': Math.floor(grown / 5), 'lofting forks': 0, 'lofting open issues': 0, 'lofting-action stars': 0, 'lofting-action forks': 0, 'lofting-action open issues': 0, 'lofting views': upTo(4), 'lofting visitors': 1, 'lofting clones': 10 + upTo(50), 'lofting cloners': 9 + upTo(12) });
    if (back) add(day, 'cloudflare', { visits: back > 7 ? 10 * upTo(2) : 4 + upTo(9), 'page views': 6 + upTo(16) });
    if (back > 2) {
      const shown = 6 + upTo(14);
      add(day, 'google', { impressions: shown, clicks: upTo(1), position: 14 + upTo(8), 'impressions|query|html to figma': Math.ceil(shown / 3), 'clicks|query|html to figma': 0, 'position|query|html to figma': 21, 'impressions|query|lofting figma': 2, 'clicks|query|lofting figma': upTo(1), 'position|query|lofting figma': 1.4 });
      add(day, 'google-ai', { impressions: upTo(3), clicks: 0 });
    }
  }
  for (const back of [30, 1, 0]) add(daysBefore(today, back), 'failed', { 'firefox: addons.mozilla.org answered 503': 1 });
  return insert('events', events) + insert('captures', captures) + insert('metrics', metrics);
}

if (process.argv[1]?.endsWith('test-db.mjs')) process.stdout.write(madeUp(todayIs()));
