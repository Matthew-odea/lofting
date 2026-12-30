// What site/worker.js keeps of a count the extension or the lofting command line (cli/src/run.mjs) sends: the fields it knows, checked and cut to size, with the day.
import { add } from './events.mjs';

const KITS = new Set(['MUI', 'Mantine', 'Ant Design', 'Bootstrap', 'Chakra', 'shadcn/ui']);
const ERRORS = new Set(['blocked', 'inspected', 'cancelled', 'gone', 'timeout', 'again', 'refused', 'pdf', 'file', 'frame', 'extension', 'browser-page', 'near-empty', 'other']);
// Every check below is strict about type: includes, Set.has and Number.isFinite don't coerce, and the regex is only tried on a string.
const whole = (n) => (Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), 1e7) : null);
const flag = (b) => (typeof b === 'boolean' ? Number(b) : null);

export function row(body) {
  if (typeof body?.ok !== 'boolean') return null;
  return [
    new Date().toISOString().slice(0, 10),
    typeof body.v === 'string' && /^\d+(\.\d+){0,3}$/.test(body.v) ? body.v : null,
    ['chrome', 'firefox', 'cli', 'mcp'].includes(body.browser) ? body.browser : null,
    Number(body.ok),
    ERRORS.has(body.error) ? body.error : null,
    whole(body.layers),
    whole(body.components),
    whole(body.instances),
    Array.isArray(body.kits) ? body.kits.filter((k) => KITS.has(k)).join(',') || null : null,
    flag(body.helper),
    flag(body.library),
    whole(body.notes),
    whole(body.seconds),
    whole(body.pages),
  ];
}

/** How many copies the extension has made in that browser so far, in words. */
export const nth = (body) => (['first', 'few', 'many'].includes(body?.nth) ? body.nth : null);

/** The event for a browser that has just added the extension, or null. */
export function install(body) {
  if (body?.install !== true || !['chrome', 'firefox'].includes(body.browser)) return null;
  return { kind: 'install', source: body.browser, detail: typeof body.v === 'string' && /^\d+(\.\d+){0,3}$/.test(body.v) ? body.v : null };
}

/** The statement that keeps what was sent to /count, or null if it's nothing we know. */
export function save(db, body) {
  const added = install(body);
  if (added) return add(db, added);
  const values = row(body);
  // shortcut: anyone can still post made-up counts, 60 a minute an address; tighten the limit if the numbers ever look gamed.
  return values && db.prepare('insert into captures (at, v, browser, ok, error, layers, components, instances, kits, helper, library, notes, seconds, pages, nth, week, month) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(...values, nth(body), flag(body.week), flag(body.month));
}
