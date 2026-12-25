// What site/worker.js keeps of a count the extension or the lofting command line (cli/src/run.mjs) sends: the fields it knows, checked and cut to size, with the day.
const KITS = new Set(['MUI', 'Mantine', 'Ant Design', 'Bootstrap', 'Chakra', 'shadcn/ui']);
const ERRORS = new Set(['blocked', 'inspected', 'cancelled', 'gone', 'timeout', 'again', 'refused', 'other']);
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

