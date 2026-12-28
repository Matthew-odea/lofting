// The day each page's words last changed, kept in lastmod.json beside a hash of the words, so a new footer link, script tag or
// picture doesn't count as a change. build.mjs dates a page whose words differ from its hash; check.mjs fails until it has.
//   node site/lastmod.mjs <sitemap.xml>   adds the dates to that sitemap. deploy.sh runs it on the copy it deploys: the one in
//   git stays a plain list, which tools/capture/gallery/page.mjs adds to.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('.', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
export const sitemap = () => [...read('sitemap.xml').matchAll(/<loc>https:\/\/lofting\.dev([^<]+)<\/loc>/g)].map((m) => m[1]);

// Pages with no other date on them get an "Updated" line under the heading.
const UNDATED = new Set(['/copy-to-figma-button/', '/features/', '/figma-files/', '/html-to-figma/', '/localhost-to-figma/']);
const LINE = /\n *<p class="note">Updated <time datetime="[\d-]+">[^<]*<\/time><\/p>/;

// All that's between <main> and </main> but scripts, tags and spaces, so new markup around the same words isn't a change.
export const hash = (html) => createHash('sha256').update(html.replace(LINE, '').match(/<main[^>]*>([\s\S]*)<\/main>/)[1]
  .replace(/<(script|style|svg)[\s\S]*?<\/\1>|<[^>]+>|\s+/g, '')).digest('hex').slice(0, 12);

export function show(html, path, date) {
  if (!UNDATED.has(path)) return html;
  const day = new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return html.replace(LINE, '').replace(/\n( *)<h1[\s\S]*?<\/h1>/, `$&\n$1<p class="note">Updated <time datetime="${date}">${day}</time></p>`);
}

// { path: [date, hash] } as lastmod.json should be: today's date for a page whose words aren't the ones it holds.
export function dates(today = new Date().toISOString().slice(0, 10)) {
  const kept = JSON.parse(read('lastmod.json'));
  return Object.fromEntries(sitemap().map((path) => {
    const now = hash(read(`.${path}index.html`));
    return [path, kept[path]?.[1] === now ? kept[path] : [today, now]];
  }));
}

export function build() {
  const all = Object.entries(dates());
  writeFileSync(new URL('lastmod.json', root), `{\n${all.map(([path, entry]) => `  ${JSON.stringify(path)}: ${JSON.stringify(entry)}`).join(',\n')}\n}\n`);
  for (const [path, [date]] of all) {
    const html = read(`.${path}index.html`);
    const out = show(html, path, date);
    if (out !== html) writeFileSync(new URL(`.${path}index.html`, root), out);
  }
}

// Self-check: markup and the line itself don't change the hash, words do, and a second run changes nothing.
const page = '<main>\n  <h1>A</h1>\n  <p>B c</p>\n</main>';
const dated = show(page, '/features/', '2026-12-08');
if (!dated.includes('</h1>\n  <p class="note">Updated <time datetime="2026-12-08">8 December 2026</time></p>') || show(dated, '/features/', '2026-12-08') !== dated
  || hash(dated) !== hash(page) || hash(page.replace('B', '<b>B</b>')) !== hash(page) || hash(page.replace('B', 'D')) === hash(page)) throw new Error('lastmod.mjs self-check failed');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  const kept = dates();
  writeFileSync(file, readFileSync(file, 'utf8').replace(/<loc>https:\/\/lofting\.dev([^<]+)<\/loc>/g, (loc, path) => `${loc}<lastmod>${kept[path][0]}</lastmod>`));
}
