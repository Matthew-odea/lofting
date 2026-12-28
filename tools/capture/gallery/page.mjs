// Writes a gallery file's page on lofting.dev from its notes, in the same template as the others, and adds it to the
// gallery's index and the sitemap.
//   node gallery/page.mjs <slug> ...      (from tools/capture)
// Reads gallery/sites.json (the file's pages, Community link and licence) and gallery/pages/<slug>.json, what to say
// (gallery/pages/tabler.json is one): name, what (the title's "four Tabler dashboard pages"), host, owner (whose pages
// they are), intro, date, figures [{page, y (where the cut starts), name (its pictures' name, if not the page's), alt, figmaAlt}], faults (one paragraph each),
// licence, and optionally title, description and h1 (to keep a page's own), how (after the method), photos (the one
// sentence saying which photos are grey boxes, when sites.json's "photos" or the stock services' pictures were swapped), faq [[question, answer]], components (that question's answer, when
// Lofting named the layers after components) and related (other gallery slugs). And out/gallery/<slug>-<page>.figma.png
// for each frame's height. Writes site/figma-files/<slug>/index.html; gallery/images.py makes the pictures it links to.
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

export function render(site, notes) {
  // Only pages already on the site: a related file from a batch not yet published would be a broken link.
  notes = { ...notes, related: notes.related?.filter((r) => existsSync(`${siteDir}figma-files/${r}/index.html`)) };
  const url = `https://lofting.dev/figma-files/${site.slug}/`;
  const community = `https://www.figma.com/community/file/${site.community}`;
  const pages = site.pages.map((p) => ({ ...p, height: height(`${here}out/gallery/${site.slug}-${p.slug}.figma.png`) }));
  // A page tuned by hand for search keeps its own title, description and heading.
  const title = notes.title ?? `${notes.name} Figma file: ${notes.what}, free`;
  const description = notes.description ?? `A free Figma file of ${notes.what} (${list(pages.map((p) => p.name))}), copied from ${notes.host} as editable layers.`;
  const faq = [
    [`Is this the official ${notes.name} Figma file?`, `No. We copied ${notes.name}'s public pages with Lofting, and ${notes.owner} had no part in it.`],
    ['Is the file free?', 'Yes. Click Open in Figma and Figma puts a copy in your drafts for you to edit.'],
    [`Can I copy other ${notes.name} pages into Figma myself?`, 'Yes. Add Lofting to Chrome or Firefox, open any page, click the Lofting button and paste into Figma. Lofting is free and needs no account.'],
    ...(notes.faq ?? []),
    ['Are the layers real Figma components?', notes.components ?? `No. They're plain frames and groups, and Lofting didn't recognise ${notes.name}'s components, so the layers are named after the page's HTML elements.`],
  ];
  const strip = (h) => h.replace(/<[^>]+>/g, '');
  const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: strip(q), acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) };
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
<script type="application/ld+json">
${JSON.stringify(ld)}
</script>
<style>
  .caption { margin: 14px 0 0; font-size: 15px; }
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
  <p>The file has ${pages.length === 1 ? 'one frame' : `${count(pages.length)} frames, side by side`} inside one frame named "${esc(site.title)}". ${pages.length === 1 ? 'It is' : 'Each is'} 1,440 pixels wide, the width we copied them at.</p>
  <ul class="pages">
${pages.map((p) => `    <li><a href="${esc(p.url)}">${esc(p.name)}</a>, ${n(p.height)} pixels tall</li>`).join('\n')}
  </ul>

  <h2>The live page and the paste, side by side</h2>
${figures}
  <p class="caption">In each pair, "On the web" is a screenshot of the live page and "Pasted in Figma" is the same part of the Figma file, exported from Figma at full size.</p>

  <h2>How we made it</h2>
  <p>We copied each page on ${notes.date}, in a window 1,440 pixels wide, with Lofting's command line tool, which runs the same converter as the Chrome and Firefox extension. We pasted the copies into a Figma file, one frame per page. To check them, we exported every frame from Figma at full size and compared it pixel by pixel with a screenshot of the live page, then looked at each place where the two differed.${notes.how ? ` ${notes.how}` : ''}${notes.photos ? ` ${notes.photos}` : ''}</p>

  <h2>What came out differently</h2>
${notes.faults.map((f) => `  <p>${f}</p>`).join('\n')}

  <h2>Licence</h2>
  <p>${notes.licence} Figma Community shares the file under CC BY 4.0.</p>

  <section class="faq">
    <h2>Questions</h2>
${faq.map(([q, a]) => `    <h3>${q}</h3>\n    <p>${a}</p>`).join('\n')}
  </section>

  <p><a class="button" href="${community}">Open the file in Figma</a> <a class="button" href="https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli">Add Lofting to Chrome</a> <a class="button" href="https://addons.mozilla.org/en-US/firefox/addon/lofting/">Add Lofting to Firefox</a></p>
  <p class="note">There are more files like this in the <a href="/figma-files/">gallery of free Figma files</a>${notes.related?.length ? `, such as ${list(notes.related.map((r) => `<a href="/figma-files/${r}/">${esc(sites.find((s) => s.slug === r)?.title ?? r)}</a>`))}` : ''}. To copy a page of your own, see <a href="/copy-website-to-figma/">how to copy a website to Figma</a>.</p>
</main>
<footer>The pages pictured belong to ${esc(notes.owner)}. · <a href="/">Lofting</a> · <a href="/privacy/">Privacy</a> · <a href="https://github.com/Matthew-odea/lofting">GitHub</a></footer>
</body>
</html>
`;
}

// The gallery's index: one card a file, newest last; the count in its text follows.
function index(site) {
  const file = `${siteDir}figma-files/index.html`;
  let html = readFileSync(file, 'utf8');
  const card = `    <article><a href="/figma-files/${site.slug}/">
      <figure><img src="../img/figma-files-${site.slug}-card.jpg" width="640" height="360" loading="lazy" alt="${esc(site.title)} pasted into Figma."></figure>
      <h2>${esc(site.title)}</h2>
      <p>${esc(site.pages.map((p) => p.name).join(', '))}.</p>
    </a></article>`;
  const re = new RegExp(`    <article><a href="/figma-files/${site.slug}/">[\\s\\S]*?</article>`);
  html = re.test(html) ? html.replace(re, card) : html.replace(/(\n  <\/div>\n<\/main>)/, `\n${card}$1`);
  const total = (html.match(/<article>/g) ?? []).length;
  html = html.replace(/\b\d+ open-source sites/g, `${total} open-source sites`);
  writeFileSync(file, html);
}

function sitemap(slug) {
  const file = `${siteDir}sitemap.xml`;
  const xml = readFileSync(file, 'utf8');
  const loc = `  <url><loc>https://lofting.dev/figma-files/${slug}/</loc></url>`;
  if (xml.includes(loc)) return;
  const last = [...xml.matchAll(/  <url><loc>https:\/\/lofting\.dev\/figma-files\/[^<]+<\/loc><\/url>\n/g)].at(-1);
  writeFileSync(file, xml.slice(0, last.index + last[0].length) + loc + '\n' + xml.slice(last.index + last[0].length));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const slug of process.argv.slice(2)) {
    const site = sites.find((s) => s.slug === slug) ?? process.exit(console.error(`no site "${slug}" in sites.json`) ?? 1);
    const notesFile = `${here}gallery/pages/${slug}.json`;
    if (!existsSync(notesFile)) process.exit(console.error(`write ${notesFile} first`) ?? 1);
    const notes = JSON.parse(readFileSync(notesFile, 'utf8'));
    for (const f of ['name', 'what', 'host', 'owner', 'intro', 'date', 'figures', 'faults', 'licence']) if (!notes[f]) process.exit(console.error(`${slug}: notes need "${f}"`) ?? 1);
    if (!site.community) process.exit(console.error(`${slug}: no Community link in sites.json yet (publish first)`) ?? 1);
    mkdirSync(`${siteDir}figma-files/${slug}`, { recursive: true });
    writeFileSync(`${siteDir}figma-files/${slug}/index.html`, finish(faq(render(site, notes)), `/figma-files/${slug}/`)); // as build.mjs makes them: questions as open/close boxes, the visits script and store tags
    index(site);
    sitemap(slug);
    console.log(`wrote site/figma-files/${slug}/index.html`);
  }
}
