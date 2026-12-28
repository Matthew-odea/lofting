// node site/check.mjs: fails if sitemap.xml and the pages disagree, an internal link or anchor is broken, a page's
// JSON-LD doesn't parse or carries ratings, canonicals or hreflang pairs are wrong, a page lacks a title, description
// or social image, an English title is too wide for Google, a page isn't as the build leaves it (its breadcrumbs, tagged
// store links and visits script: finish.mjs; the day its words last changed: lastmod.mjs), or a page in the sitemap is more
// than two clicks from the home page. Run it before each deploy.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRIPT, campaign, counted, finish } from './finish.mjs';
import { dates, show } from './lastmod.mjs';
import { decode, llmsFull } from './llms-full.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const site = 'https://lofting.dev';
// Pages kept out of the sitemap on purpose, until they ship.
const heldBack = new Set();
// Files site/build.mjs writes before each deploy, kept out of git.
const built = new Set(['/button.js', '/button-converter.js', '/button-licenses.txt', '/llms-full.txt']);
const skipDirs = new Set(['node_modules', '.wrangler', 'fonts', 'img']);

const htmlFiles = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return skipDirs.has(n) || n.startsWith('.') ? [] : htmlFiles(p);
  return n.endsWith('.html') ? [p] : [];
});
const pathOf = (file) => '/' + relative(root, file).replace(/index\.html$/, '');
const fileOf = (path) => {
  const p = decodeURIComponent(path.split(/[?#]/)[0]);
  const f = join(root, p);
  if (p.endsWith('/')) return existsSync(join(f, 'index.html')) ? join(f, 'index.html') : null;
  if (existsSync(f) && statSync(f).isFile()) return f;
  if (existsSync(f + '.html')) return f + '.html';
  return existsSync(join(f, 'index.html')) ? join(f, 'index.html') : null; // auto-trailing-slash
};
const redirects = new Set(readFileSync(join(root, '_redirects'), 'utf8').split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean));

const errors = [];
const fail = (page, msg) => errors.push(`${page}: ${msg}`);
const pages = new Map(); // path -> { html, links, ids, lang, alternates }

for (const file of htmlFiles(root)) {
  const path = pathOf(file);
  const html = readFileSync(file, 'utf8');
  const attr = (re) => (html.match(re) || [])[1];
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const links = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  const alternates = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]));
  pages.set(path, { file, html, ids, links, alternates, canonical: attr(/<link rel="canonical" href="([^"]+)"/) });
}

// The sitemap lists every page but the noindex ones (404, welcome, goodbye) and the held-back ones, once each.
const noindex = (path) => /<meta name="robots" content="noindex">/.test(pages.get(path)?.html);
const locs = [...readFileSync(join(root, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const listed = new Set();
for (const loc of locs) {
  const path = loc.replace(site, '');
  if (listed.has(path)) fail('sitemap.xml', `lists ${loc} twice`);
  listed.add(path);
  if (!pages.has(path)) fail('sitemap.xml', `lists ${loc}, which has no page`);
  if (heldBack.has(path)) fail('sitemap.xml', `lists ${loc}, which is held back`);
  if (noindex(path)) fail('sitemap.xml', `lists ${loc}, which is noindex`);
}
const indexable = [...pages.keys()].filter((p) => !noindex(p) && !heldBack.has(p));
for (const p of indexable) if (!listed.has(p)) fail(p, 'is missing from sitemap.xml');

// A title's width in Google's results, 20px Arial, cut at about 580px on a desktop. Letters not listed are 0.556 of the size.
const WIDTHS = Object.entries({ "ijl'|": .222, ' !,./:;I[]\\ft': .278, '()-r`"': .333, Jcksvxyz: .5, FTZ: .611, '&ABEKPSVXY': .667, CDHNRUw: .722, GOQ: .778, Mm: .833, '%W': .944 });
const width = (title) => [...title].reduce((sum, c) => sum + 20 * (WIDTHS.find(([letters]) => letters.includes(c))?.[1] ?? .556), 0);

const campaigns = new Map();
for (const [path, page] of pages) {
  const { html } = page;
  if (!counted(path) && html.includes('visits.js')) fail(path, 'has the visits script, but says it sends nothing by itself');
  else if (counted(path) && !html.includes(SCRIPT)) fail(path, `has no ${SCRIPT}, so its visits aren't counted: run node site/build.mjs, which adds it after the style.css link`);
  else if (finish(html, path) !== html) fail(path, 'has FAQPage markup, old breadcrumbs or a store link without its tags: run node site/build.mjs');
  if (campaigns.has(campaign(path))) fail(path, `has the same utm_campaign as ${campaigns.get(campaign(path))}`);
  campaigns.set(campaign(path), path);
  const title = decode((html.match(/<title>([^<]+)<\/title>/) || ['', ''])[1]);
  if (!title) fail(path, 'has no title');
  // The translations' titles are left to whoever writes them.
  if (/<html lang="en">/.test(html) && width(title) > 580) fail(path, `has a title ${Math.round(width(title))}px wide, which Google cuts at about 580`);
  if (noindex(path)) continue; // no search result or share card to fill in
  if (!/<meta name="description" content="[^"]{50,}">/.test(html)) fail(path, 'has no meta description of 50 characters or more');
  if (page.canonical !== site + path) fail(path, `canonical is ${page.canonical}, not ${site + path}`);
  const og = (html.match(/<meta property="og:image" content="([^"]+)"/) || [])[1];
  if (!og) fail(path, 'has no og:image');
  else if (og.startsWith(site) && !fileOf(og.slice(site.length))) fail(path, `og:image ${og} doesn't exist`);
  if (!/<h1[\s>]/.test(html)) fail(path, 'has no h1');

  // JSON-LD: each block parses, names a schema.org type, and carries no ratings or reviews we couldn't source.
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(json); } catch (e) { fail(path, `JSON-LD doesn't parse: ${e.message}`); continue; }
    for (const item of [data].flat().flatMap((d) => d['@graph'] || [d])) {
      if (!String(item['@context'] || data['@context'] || '').includes('schema.org')) fail(path, 'JSON-LD has no schema.org @context');
      if (!item['@type']) fail(path, 'JSON-LD item has no @type');
      if (/^(FAQPage|HowTo)$/.test(item['@type'])) fail(path, `has ${item['@type']} markup, which Google no longer uses`);
      if (item['@type'] === 'SoftwareApplication' && !(item.offers || item.aggregateRating || item.review)) fail(path, 'SoftwareApplication needs offers for Google');
    }
    if (/"(aggregateRating|review|ratingValue)"/.test(json)) fail(path, 'JSON-LD has a rating or review');
  }

  // hreflang: every alternate exists, links back with the same set, and there's an x-default.
  const alt = page.alternates;
  if (Object.keys(alt).length) {
    if (!alt['x-default']) fail(path, 'hreflang set has no x-default');
    if (!Object.values(alt).includes(site + path)) fail(path, "hreflang set doesn't include the page itself");
    for (const [lang, href] of Object.entries(alt)) {
      const other = pages.get(href.replace(site, ''));
      if (!other) { fail(path, `hreflang ${lang} points to ${href}, which has no page`); continue; }
      if (JSON.stringify(other.alternates) !== JSON.stringify(alt)) fail(path, `hreflang set differs on ${href}`);
    }
  }
}

// lastmod.json, which the sitemap's dates come from, knows each page's words, and the pages that show its date show the right one.
for (const [path, [date]] of Object.entries(dates('new'))) {
  if (date === 'new') fail(path, 'has words lastmod.json has no date for: run node site/build.mjs');
  else if (show(pages.get(path).html, path, date) !== pages.get(path).html) fail(path, `doesn't say it was updated on ${date}: run node site/build.mjs`);
}

// Internal links and anchors resolve.
for (const [path, page] of pages) {
  for (const link of page.links) {
    if (/^(https?:|mailto:|data:|javascript:|cursor:)/.test(link) && !link.startsWith(site)) continue;
    const [target, hash] = (link.startsWith(site) ? link.slice(site.length) || '/' : link).split('#');
    const abs = target === '' ? path : target.startsWith('/') ? target : resolve(dirname(path + 'x'), target) + (target.endsWith('/') ? '/' : '');
    if (redirects.has(abs.split('?')[0]) || built.has(abs.split('?')[0])) continue;
    const file = fileOf(abs);
    if (!file) { fail(path, `links to ${link}, which doesn't exist`); continue; }
    if (hash && file.endsWith('.html')) {
      const to = pages.get(pathOf(file));
      if (to && !to.ids.has(hash)) fail(path, `links to ${link}, which has no #${hash}`);
    }
  }
}

// llms.txt links only to pages that exist, and llms-full.txt is up to date.
for (const [, url] of readFileSync(join(root, 'llms.txt'), 'utf8').matchAll(/\]\((https:\/\/lofting\.dev[^)]*)\)/g)) {
  if (!fileOf(url.slice(site.length) || '/')) fail('llms.txt', `links to ${url}, which doesn't exist`);
}
if (existsSync(join(root, 'llms-full.txt')) && readFileSync(join(root, 'llms-full.txt'), 'utf8') !== llmsFull()) fail('llms-full.txt', 'is out of date: run node site/llms-full.mjs');

// Every sitemap page is within two clicks of the home page.
const depth = new Map([['/', 0]]);
for (let queue = ['/']; queue.length;) {
  const path = queue.shift();
  if (depth.get(path) >= 2) continue;
  for (const link of pages.get(path).links) {
    const target = (link.startsWith(site) ? link.slice(site.length) || '/' : link).split(/[?#]/)[0];
    if (!target.startsWith('/') && !target.startsWith('.') && target !== '' && !/^[\w-]+\//.test(target)) continue;
    const abs = target.startsWith('/') ? target : resolve(dirname(path + 'x'), target) + (target.endsWith('/') ? '/' : '');
    const file = fileOf(abs);
    const to = file && pathOf(file);
    if (to && pages.has(to) && !depth.has(to)) { depth.set(to, depth.get(path) + 1); queue.push(to); }
  }
}
for (const p of indexable) if (!depth.has(p)) fail(p, 'is more than two clicks from the home page');

if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problems`); process.exit(1); }
console.log(`ok (site/check.mjs): ${indexable.length} pages in the sitemap, links, anchors, JSON-LD, canonicals and hreflang`);
