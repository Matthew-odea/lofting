// A copy and what it found in words, shared by the command line (cli.mjs) and the MCP server (mcp.mjs).
import { captureSite, capturePage, newContext, openBrowser, sitePages } from './capture.mjs';

const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

// What a copy found, in a few plain lines. more: how to ask for more pages, in the caller's terms.
export function summary(copy, seconds, more = '--pages') {
  const lines = [];
  const what = copy.copied ? `${plural(copy.copied.length, 'page')} of ${copy.title}` : `"${copy.title}"`;
  lines.push(`Copied ${what} in ${seconds.toFixed(1)} s: ${plural(copy.layers, 'layer')}.`);
  if (copy.components.length) {
    const names = copy.components.slice(0, 8).join(', ') + (copy.components.length > 8 ? ` and ${copy.components.length - 8} more` : '');
    lines.push(`Components found${copy.kits.length ? ` (${copy.kits.join(', ')})` : ''}: ${names}. Their layers are named after them.`);
  }
  if (copy.copied) {
    lines.push(...copy.copied.map((label) => `  ${label}`));
    if (copy.copied.some((label) => label.includes(' like it)'))) lines.push('Pages made from the same template were copied once.');
    if (copy.skipped.length) lines.push(`Couldn't copy ${copy.skipped.join(', ')}.`);
    if (copy.more > 0) lines.push(`The site has ${plural(copy.more, 'more kind')} of page; copy more with ${more}.`);
  }
  lines.push(...(copy.notes ?? []));
  return lines.join('\n');
}

// One anonymous count a copy, to lofting.dev (site/worker.js), as the extension sends: whether it worked or what kind of
// failure, how big, which UI libraries, how long, and the version and whether from the command line or the MCP server.
// No address, title or content of the page. Off with --no-count, LOFTING_NO_COUNT=1 or DO_NOT_TRACK=1.
async function count(source, fields) {
  const env = process.env;
  if (!source || /^(1|true)$/i.test(env.LOFTING_NO_COUNT ?? '') || /^(1|true)$/i.test(env.DO_NOT_TRACK ?? '')) return;
  try {
    const body = JSON.stringify({ v: VERSION, browser: source, ...fields });
    await fetch(env.LOFTING_COUNT_URL || 'https://lofting.dev/count', { method: 'POST', body, signal: AbortSignal.timeout(2000) });
  } catch {} // a count is never worth an error
}

// One page, or the whole site, in its own browser, closed afterwards. count: 'cli' or 'mcp', or false for none.
export async function copy(url, { site = false, pages = 10, width = 1440, progress, count: source = false } = {}) {
  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;
  let browser;
  try {
    browser = await openBrowser();
    const context = await newContext(browser, width);
    const result = site ? await captureSite(context, url, pages, progress) : await capturePage(context, url);
    await count(source, { ok: true, layers: result.layers, components: result.components.length, kits: result.kits, notes: result.notes?.length ?? 0, seconds: seconds(), ...(site && { pages: result.copied.length }) });
    return result;
  } catch (err) {
    await count(source, { ok: false, error: /timeout/i.test(String(err?.message ?? err)) ? 'timeout' : 'other', ...(site && { pages: 0 }), seconds: seconds() });
    throw err;
  } finally {
    await browser?.close().catch(() => {});
  }
}

export const checkUrl = (url) => {
  let u;
  try {
    u = new URL(url);
  } catch {}
  if (!u || !/^https?:$/.test(u.protocol)) throw new Error(`Give a web address starting with http:// or https://, not "${url}".`);
  return u.href;
};

// The pages a whole-site copy picks from, one of each kind, home first.
export async function listPages(url, limit) {
  const browser = await openBrowser();
  try {
    return await sitePages(await newContext(browser), url, limit);
  } finally {
    await browser.close().catch(() => {});
  }
}
