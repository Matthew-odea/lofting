// Writes a gallery file's page on lofting.dev from its notes, in the same template as the others, adds it to the
// sitemap and rewrites the gallery's index. Only what's specific to the file goes on its page: how we copy and check
// files is said once, on the index, so the pages don't repeat each other. From batch 3 on, a file gets a card on the
// index and no page: notes with "card" (one sentence of its own) and "figures" (the card's picture) but no "intro".
//   node gallery/page.mjs <slug> ...      (from tools/capture)
// Reads gallery/sites.json (the file's pages, Community link and licence) and gallery/pages/<slug>.json, what to say
// (gallery/pages/tabler.json is one): name, what (the title's "four Tabler dashboard pages"), host, owner (whose pages
// they are), intro, date, figures [{page, y (where the cut starts), name (its pictures' name, if not the page's), alt, figmaAlt}], faults (one paragraph each),
// licence, and optionally card (the index card's sentence), title, description and h1 (to keep a page's own), how (after the method), photos (the one
// sentence saying which photos are grey boxes, when sites.json's "photos" or the stock services' pictures were swapped), faq [[question, answer]], components (to say
// what the layers are named after, in place of the count from the copies) and related (other gallery slugs). And
// out/gallery/<slug>-<page>.figma.png for each frame's height, and <slug>-<page>.html for the layers' component names.
// sites.json's "kind" puts a file's card under its heading on the index, once the index has more than 40 cards. Writes site/figma-files/<slug>/index.html; gallery/images.py makes the pictures it links to.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { faq } from '../../../site/faq.mjs';
import { finish } from '../../../site/finish.mjs';

const here = new URL('..', import.meta.url).pathname;
const siteDir = new URL('../../../site/', import.meta.url).pathname;
const sites = JSON.parse(readFileSync(process.env.SITES ?? `${here}gallery/sites.json`, 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const n = (x) => x.toLocaleString('en-GB');
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (x) => words[x] ?? String(x);
// A PNG's height is in its header: bytes 20 to 24.
const height = (file) => readFileSync(file).readUInt32BE(20);
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// What the layers are named after: the components the converter recognised (the snapshot's owningReactComponent),
// counted over the file's copies in out/gallery. Pseudo-elements (::before) aren't components.
function names(site, name) {
  const all = new Map();
  for (const p of site.pages) {
    const file = `${here}out/gallery/${site.slug}-${p.slug}.html`;
    const m = existsSync(file) && /\(figh2d\)(.*?)\(\/figh2d\)/.exec(readFileSync(file, 'utf8'));
    const walk = (node) => {
      const k = node.owningReactComponent;
      if (k && !k.startsWith('::')) all.set(k, (all.get(k) ?? 0) + 1);
      node.childNodes?.forEach(walk);
    };
    if (m) walk(JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')).root);
  }
  const total = [...all.values()].reduce((a, b) => a + b, 0);
  if (!total) return `Lofting didn't recognise ${esc(name)}'s components, so the layers carry the names of the page's HTML elements.`;
  const kinds = new Map();
  for (const [k, c] of all) kinds.set(k.split(' / ')[0], (kinds.get(k.split(' / ')[0]) ?? 0) + c);
  const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => `"${esc(k)}"`);
  const variant = [...all].filter(([k]) => k.includes(' / ') && !k.startsWith('Icon')).sort((a, b) => b[0].split(' / ').length - a[0].split(' / ').length || b[1] - a[1])[0]?.[0];
  return `Lofting named ${n(total)} layers after the component they came from, ${kinds.size === 1 ? 'all of them' : `${n(kinds.size)} components in all, most often`} ${list(top)}.${variant ? ` A variant follows a slash, as in "${esc(variant)}".` : ''} The layers are plain frames, not Figma components, but you can search for these names in the layers panel.`;
}

// Links to three other files of the same kind that have pages: the next three in sites.json's order, wrapping round,
// so every page gets as many links as it gives. A kind with too few pages is topped up from the notes' "related".
const NOUNS = { dashboards: 'admin dashboards', 'ui-kits': 'UI kits', sites: 'site templates', docs: 'docs themes', css: 'CSS frameworks' };
const paged = (slug) => existsSync(`${siteDir}figma-files/${slug}/index.html`);
export function more(site, notes = {}) {
  const same = sites.filter((s) => s.kind === site.kind && (s.slug === site.slug || paged(s.slug)));
  const at = same.findIndex((s) => s.slug === site.slug);
  const picks = [...new Set([1, 2, 3].map((k) => same[(at + k) % same.length].slug))].filter((s) => s !== site.slug);
  for (const r of notes.related ?? []) if (picks.length < 3 && r !== site.slug && !picks.includes(r) && paged(r)) picks.push(r);
  if (!picks.length) return '';
  const noun = picks.every((r) => sites.find((s) => s.slug === r)?.kind === site.kind) ? NOUNS[site.kind] : 'files';
  return `  <p class="related">More ${noun} in the gallery: ${list(picks.map((r) => `<a href="/figma-files/${r}/">${esc(sites.find((s) => s.slug === r).title)}</a>`))}.</p>`;
}

export function render(site, notes) {
  const url = `https://lofting.dev/figma-files/${site.slug}/`;
  const community = `https://www.figma.com/community/file/${site.community}`;
  const pages = site.pages.map((p) => ({ ...p, height: height(`${here}out/gallery/${site.slug}-${p.slug}.figma.png`) }));
  // A page tuned by hand for search keeps its own title, description and heading.
  const title = notes.title ?? `${notes.name} Figma file: ${notes.what}, free`;
  const description = notes.description ?? `A free Figma file of ${notes.what} (${list(pages.map((p) => p.name))}), copied from ${notes.host} as editable layers.`;
  const faq = notes.faq ?? [];
  const layers = notes.components ?? names(site, notes.name);
  const figures = notes.figures.map((f) => `  <div class="windows">
    <figure><figcaption>On the web</figcaption><img src="../../img/figma-files-${site.slug}-${f.name ?? f.page}-page.jpg" width="960" height="800" loading="lazy" alt="${esc(f.alt)}"></figure>
    <figure><figcaption>Pasted in Figma</figcaption><img src="../../img/figma-files-${site.slug}-${f.name ?? f.page}-figma.jpg" width="960" height="800" loading="lazy" alt="${esc(f.figmaAlt)}"></figure>
  </div>`).join('\n');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="canonical" href="${url}">
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Lofting">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="https://lofting.dev/img/figma-files-${site.slug}-card.jpg">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../../icon.png">
<link rel="stylesheet" href="../../style.css">
<style>
  .pages { margin-top: 12px; }
  .windows + .windows { margin-top: 24px; }
</style>
<body class="home">
<header><img src="../../icon.png" alt=""><a href="/">Lofting</a><nav><a href="/features/">Features</a><a href="/#compare">Compare</a><a href="/blog/">Blog</a><a href="/privacy/">Privacy</a></nav></header>
<main>
  <h1>${esc(notes.h1 ?? `${notes.name} Figma file, free`)}</h1>
  <p>${notes.intro}</p>
  <p><a class="button" href="${community}">Open the file in Figma</a></p>

  <h2>What's in the file</h2>
  <p>${pages.length === 1 ? 'One frame' : `${count(pages.length)[0].toUpperCase()}${count(pages.length).slice(1)} frames side by side`} in a frame named "${esc(site.title)}", 1,440 pixels wide:</p>
  <ul class="pages">
${pages.map((p) => `    <li><a href="${esc(p.url)}">${esc(p.name)}</a>, ${n(p.height)} pixels tall</li>`).join('\n')}
  </ul>
  <p>${layers}</p>

  <h2>The live page and the paste, side by side</h2>
${figures}

  <h2>How we made it</h2>
  <p>We copied ${pages.length === 1 ? 'this page' : 'these pages'} on ${notes.date}.${notes.how ? ` ${notes.how}` : ''}${notes.photos ? ` ${notes.photos}` : ''}</p>

  <h2>What came out differently</h2>
${notes.faults.map((f) => `  <p>${f}</p>`).join('\n')}

  <h2>Licence</h2>
  <p>${notes.licence} ${esc(notes.owner)} had no part in this file. Figma Community shares it under CC BY 4.0.</p>
${faq.length ? `
  <section class="faq">
    <h2>Questions</h2>
${faq.map(([q, a]) => `    <h3>${q}</h3>\n    <p>${a}</p>`).join('\n')}
  </section>
` : ''}
${more(site, notes)}
  <p class="note">The <a href="/figma-files/">gallery of free Figma files</a> has the rest, and says how we copy and check them. To copy pages yourself, add Lofting to <a href="https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli">Chrome</a> or <a href="https://addons.mozilla.org/en-US/firefox/addon/lofting/">Firefox</a>.</p>
</main>
<footer>The pages pictured belong to ${esc(notes.owner)}. · <a href="/">Lofting</a> · <a href="/privacy/">Privacy</a> · <a href="https://github.com/Matthew-odea/lofting">GitHub</a></footer>
</body>
</html>
`;
}

// The gallery's index, written whole from sites.json: a card for each published file, in the list's order, under its
// kind's heading once there are more than 40. A card links to the file's page if it has one, or else to Figma.
const KINDS = {
  dashboards: 'Admin dashboards and app templates',
  'ui-kits': 'UI kits and component libraries',
  sites: 'Landing pages, blogs and site templates',
  docs: 'Docs themes',
  css: 'CSS frameworks',
};
export function index() {
  const published = sites.filter((s) => s.community);
  const grouped = published.length > 40;
  const card = (site) => {
    const notesFile = `${here}gallery/pages/${site.slug}.json`;
    const notes = existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, 'utf8')) : {};
    const figma = `https://www.figma.com/community/file/${site.community}`;
    const page = existsSync(`${siteDir}figma-files/${site.slug}/index.html`) ? `/figma-files/${site.slug}/` : null;
    const h = grouped ? 'h3' : 'h2';
    return `    <article>
      <a href="${page ?? figma}"><figure><img src="../img/figma-files-${site.slug}-card.jpg" width="640" height="360" loading="lazy" alt="${esc(site.title)} pasted into Figma."></figure>
      <${h}>${esc(site.title)}</${h}></a>
      <p>${notes.card ?? `${esc(site.pages.map((p) => p.name).join(', '))}.`}</p>
      <p class="meta"><a href="${esc(site.licenceUrl)}">${esc(site.licence)} licence</a> · <a href="${figma}">Open in Figma</a>${page ? ` · <a href="${page}">Notes on the copy</a>` : ''}</p>
    </article>`;
  };
  const grid = (list) => `  <div class="posts">\n${list.map(card).join('\n')}\n  </div>`;
  const body = grouped
    ? Object.entries(KINDS).map(([kind, heading]) => [heading, published.filter((s) => s.kind === kind)]).filter(([, list]) => list.length)
      .map(([heading, list]) => `  <h2>${heading}</h2>\n${grid(list)}`).join('\n')
    : grid(published);
  const missing = grouped && published.filter((s) => !KINDS[s.kind]).map((s) => s.slug);
  if (missing?.length) throw new Error(`no "kind" in sites.json for ${missing.join(', ')}`);
  const total = published.length;
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Free Figma files of open-source websites</title>
<link rel="canonical" href="https://lofting.dev/figma-files/">
<meta name="description" content="Free Figma Community files of ${total} open-source sites and UI kits, including Bootstrap, Ant Design Pro, Mantine and shadcn/ui, copied into Figma as editable layers.">
<meta property="og:title" content="Free Figma files of open-source websites">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Lofting">
<meta property="og:description" content="Pages from Bootstrap, Ant Design Pro, Mantine, shadcn/ui and more, copied into Figma with Lofting.">
<meta property="og:image" content="https://lofting.dev/img/figma-files-shadcn-ui-card.jpg">
<meta property="og:url" content="https://lofting.dev/figma-files/">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../icon.png">
<link rel="stylesheet" href="../style.css">
<style>
  .posts { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 32px; }
  h2 + .posts { margin-top: 16px; }
  .posts a { color: inherit; text-decoration: none; }
  .posts figure { aspect-ratio: 16 / 9; background: #fff; }
  .posts figure img { height: 100%; object-fit: cover; object-position: top; }
  .posts h2, .posts h3 { font-size: 26px; margin: 22px 0 6px; }
  .posts a:hover h2, .posts a:hover h3 { text-decoration: underline; }
  .posts p { margin: 0; }
  .posts .meta { margin-top: 6px; font-size: 15px; }
  .posts .meta a { text-decoration: underline; }
  main > h2 { margin-top: 56px; }
  @media (max-width: 760px) { .posts { grid-template-columns: 1fr; } }
</style>
<body class="home">
<header><img src="../icon.png" alt=""><a href="/">Lofting</a><nav><a href="/features/">Features</a><a href="/#compare">Compare</a><a href="/blog/">Blog</a><a href="/privacy/">Privacy</a></nav></header>
<main>
  <h1>Free Figma files of open-source websites</h1>
  <p>We copied the demo and example pages of ${total} open-source sites and UI kits into Figma with Lofting, and put each set on Figma Community as a free file. Each page is a frame of editable layers. Open a file and Figma puts a copy in your drafts.</p>
  <p>Every page is copied in a window 1,440 pixels wide, with Lofting's command line tool, which runs the same converter as the Chrome and Firefox extension. To check a file, we export each frame from Figma at full size and compare it pixel by pixel with a screenshot of the live page. The notes on a copy give the average difference per pixel, where 0% means identical, and list what came out differently.</p>
  <p>We only copy sites whose licence lets anyone reuse them, such as MIT or Apache 2.0, and Figma Community shares the files under CC BY 4.0. In files published from 28 December 2026 on, photos of people, stock photos and photos of other brands' products are grey boxes, as they aren't ours to share.</p>
${body}
  <p class="note">To copy a page of your own, see <a href="/copy-website-to-figma/">how to copy a website to Figma</a>.</p>
</main>
<footer>The pages pictured belong to their projects. · <a href="/">Lofting</a> · <a href="/privacy/">Privacy</a> · <a href="https://github.com/Matthew-odea/lofting">GitHub</a></footer>
</body>
</html>
`;
  writeFileSync(`${siteDir}figma-files/index.html`, finish(html, '/figma-files/'));
}

function sitemap(slug) {
  const file = `${siteDir}sitemap.xml`;
  const xml = readFileSync(file, 'utf8');
  const loc = `  <url><loc>https://lofting.dev/figma-files/${slug}/</loc></url>`;
  if (xml.includes(loc)) return;
  const last = [...xml.matchAll(/  <url><loc>https:\/\/lofting\.dev\/figma-files\/[^<]+<\/loc><\/url>\n/g)].at(-1);
  writeFileSync(file, xml.slice(0, last.index + last[0].length) + loc + '\n' + xml.slice(last.index + last[0].length));
}

if (process.argv[1] === new URL(import.meta.url).pathname && process.argv[2] === '--links') {
  // node gallery/page.mjs --links: every file page's "More ... in the gallery" line, written again from sites.json
  // (pages written before the line existed get it above their closing note), without touching the rest.
  for (const site of sites.filter((s) => paged(s.slug))) {
    const file = `${siteDir}figma-files/${site.slug}/index.html`;
    const notesFile = `${here}gallery/pages/${site.slug}.json`;
    const notes = existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, 'utf8')) : {};
    let html = readFileSync(file, 'utf8').replace(/<script type="application\/ld\+json">\n\{"@context": ?"https:\/\/schema\.org", ?"@type": ?"FAQPage"[^\n]*\n<\/script>\n/, '');
    html = html.replace(/  <p class="(more|related)">[^\n]*\n/, '').replace(/(  <p class="note">)/, `${more(site, notes)}\n$1`);
    writeFileSync(file, finish(html, `/figma-files/${site.slug}/`));
  }
} else if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const slug of process.argv.slice(2)) {
    const site = sites.find((s) => s.slug === slug) ?? process.exit(console.error(`no site "${slug}" in sites.json`) ?? 1);
    const notesFile = `${here}gallery/pages/${slug}.json`;
    if (!existsSync(notesFile)) process.exit(console.error(`write ${notesFile} first`) ?? 1);
    const notes = JSON.parse(readFileSync(notesFile, 'utf8'));
    if (!site.community) process.exit(console.error(`${slug}: no Community link in sites.json yet (publish first)`) ?? 1);
    if (!notes.intro) { // a card on the index, no page
      for (const f of ['card', 'figures']) if (!notes[f]) process.exit(console.error(`${slug}: a card needs "${f}"`) ?? 1);
      index();
      console.log(`added ${slug}'s card to site/figma-files/index.html`);
      continue;
    }
    for (const f of ['name', 'what', 'host', 'owner', 'intro', 'date', 'figures', 'faults', 'licence']) if (!notes[f]) process.exit(console.error(`${slug}: notes need "${f}"`) ?? 1);
    mkdirSync(`${siteDir}figma-files/${slug}`, { recursive: true });
    writeFileSync(`${siteDir}figma-files/${slug}/index.html`, finish(faq(render(site, notes)), `/figma-files/${slug}/`)); // as build.mjs makes them: questions as open/close boxes, the visits script and store tags
    index();
    sitemap(slug);
    console.log(`wrote site/figma-files/${slug}/index.html`);
  }
  (await import(`${siteDir}lastmod.mjs`)).build(); // dates the pages whose words changed, as site/build.mjs does
}
