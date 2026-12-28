// lofting.dev's Worker: it only routes. wrangler.jsonc sends it every page; pictures, fonts and other files don't reach it.
//   /count  the anonymous counts the extension and the lofting command line send (count() in tools/capture/extension/worker.js
//           and tools/capture/cli/src/run.mjs), kept by count.mjs. Read them with site/counts.sql.
//   /e      visits and clicks, sent by visits.js on each page and kept by events.mjs, which also names the crawlers.
//   /stats  the private page of numbers (stats.mjs): a 404 for everyone but the site's owner.
//   a page  served from the site's files, noting the fetch when a crawler or AI tool makes it.
// Once a day it collects the numbers other sites hold (daily.mjs), then sends the owner's email if there is one (mail.mjs).
// The sender's address is used only as the rate limits' key (wrangler.jsonc), and isn't stored.
import { save } from './count.mjs';
import { collect } from './daily.mjs';
import { add, bot, dropped, event } from './events.mjs';
import { mail } from './mail.mjs';
import { stats } from './stats.mjs';

const CORS = { 'access-control-allow-origin': '*' };
const reply = (status) => new Response(null, { status, headers: CORS });

// The JSON in a post, or the reply that turns it away.
async function read(request, limit) {
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  if (Number(request.headers.get('content-length')) > 2000) return reply(413);
  if (!(await limit.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) return reply(429);
  const text = await request.text();
  if (text.length > 2000) return reply(413);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function count(request, env) {
  const body = await read(request, env.COUNT_LIMIT);
  if (body instanceof Response) return body;
  const statement = save(env.DB, body);
  if (!statement) return reply(400);
  await statement.run();
  return reply(204);
}

async function visit(request, env, ctx) {
  if (dropped(request.headers)) return reply(204);
  const body = await read(request, env.EVENT_LIMIT);
  if (body instanceof Response) return body;
  const values = event(body, request.headers.get('user-agent'), request.cf?.country);
  if (!values) return reply(400);
  // Only pages the site has, so the table can't be filled with made-up ones.
  const known = env.ASSETS.fetch(new URL(values.page, request.url), { method: 'HEAD' });
  ctx.waitUntil(known.then((page) => page.ok && add(env.DB, values).run()).catch(() => {}));
  return reply(204);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/count') return count(request, env);
    if (url.pathname === '/e') return visit(request, env, ctx);
    if (url.protocol === 'http:' || url.hostname === 'www.lofting.dev') return Response.redirect(`https://lofting.dev${url.pathname}${url.search}`, 301);
    if (url.pathname === '/stats') return stats(request, env);
    const page = await env.ASSETS.fetch(request);
    const crawler = (page.ok || page.status === 304) && bot(request.headers.get('user-agent'));
    // After the page has gone, and on its own, so the database can't slow or break it.
    if (crawler) ctx.waitUntil(Promise.resolve().then(() => add(env.DB, { kind: 'bot', page: url.pathname, ...crawler }).run()).catch(() => {}));
    return page;
  },
  // Two runs, so a heavy day's collecting can't use up the time the free plan gives the email.
  async scheduled({ cron }, env) {
    await (cron.startsWith('0 ') ? collect(env) : mail(env));
  },
};
