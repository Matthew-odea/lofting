// lofting.dev: the site's files, and /count, where the extension and the lofting command line send one anonymous count a
// capture (count() in tools/capture/extension/worker.js and tools/capture/cli/src/run.mjs). Only what count.mjs lets
// through is kept, with the day; not the sender's address or anything else about the request. The address is used only as the
// rate limit's key (COUNT_LIMIT in wrangler.jsonc), and isn't stored. Read them with site/counts.sql.
import { row } from './count.mjs';

const CORS = { 'access-control-allow-origin': '*' };
const reply = (status) => new Response(null, { status, headers: CORS });

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/count') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'POST') return reply(405);
    if (Number(request.headers.get('content-length')) > 2000) return reply(413);
    if (!(await env.COUNT_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) return reply(429);
    const text = await request.text();
    if (text.length > 2000) return reply(413);
    let values;
    try {
      values = row(JSON.parse(text));
    } catch {}
    if (!values) return reply(400);
    // shortcut: anyone can still post made-up counts, 60 a minute an address; tighten the limit if the numbers ever look gamed.
    await env.DB.prepare('insert into captures (at, v, browser, ok, error, layers, components, instances, kits, helper, library, notes, seconds, pages) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(...values)
      .run();
    return reply(204);
  },
};
