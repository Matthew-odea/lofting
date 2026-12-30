// What every page gets when the site is built, so a new page can't be missed: the script that counts visits (visits.js), its
// place in the site for search results (BreadcrumbList), the footer (footer.mjs), and on each link to Lofting's own store pages the tags the stores
// report, naming the page the link is on. build.mjs runs it over every page, and check.mjs fails on a page it would still
// change. Links in JSON-LD and llms.txt have no href, so they stay clean.
import { footer } from './footer.mjs';
import { decode } from './llms-full.mjs';

export const SCRIPT = '<script src="/visits.js" defer></script>';
// Not counted: the page the extension opens when it's added, also for people who turned its counts off, and the one for when
// it's removed, which says it sends nothing until a reason is clicked.
export const counted = (path) => !['/welcome/', '/goodbye/'].includes(path);
const STORE = /href="(https:\/\/(?:chromewebstore\.google\.com\/detail\/bmjakekghfkgkamicoldfpnbkopfdfli|addons\.mozilla\.org\/[\w-]+\/firefox\/addon\/lofting\/)[^"]*)"/g;

// utm_campaign for the page at a path: /ja/html-to-figma-firefox/ is ja-html-to-figma-firefox. Firefox's store keeps 40
// characters of each tag (extensionworkshop.com, "Monitoring extension usage statistics"); Chrome's gives no limit.
export const campaign = (path) => path.replace(/^\/|\/$/g, '').replaceAll('/', '-').slice(0, 40) || 'home';

const SECTIONS = { '/blog/': 'Blog', '/figma-files/': 'Free Figma files' };
const CRUMBS = /<script type="application\/ld\+json">\{"@context":"https:\/\/schema\.org","@type":"BreadcrumbList".*\n/;
// Google stopped using FAQPage in 2026. The gallery's page.mjs still writes it.
const FAQ = /<script type="application\/ld\+json">\s*\{"@context": ?"https:\/\/schema\.org", ?"@type": ?"FAQPage"[\s\S]*?<\/script>\n/;

function crumbs(html, path) {
  const home = path.match(/^\/(?:(?:ja|ko|pt-br|es)\/)?/)[0];
  const name = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  if (path === home || !name || html.includes('<meta name="robots" content="noindex">')) return '';
  const section = Object.entries(SECTIONS).filter(([at]) => path.startsWith(at) && path !== at);
  const items = [[home, 'Lofting'], ...section, [path, decode(name.replace(/<[^>]+>/g, ''))]];
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([at, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `https://lofting.dev${at}` })) }).replaceAll('<', '\\u003c')}</script>\n`;
}

export function finish(html, path) {
  const tagged = html.replace(FAQ, '').replace(CRUMBS, '').replace(STORE, (all, href) => {
    const url = new URL(href.replaceAll('&amp;', '&'));
    for (const [name, value] of Object.entries({ source: 'lofting.dev', medium: 'website', campaign: campaign(path) })) url.searchParams.set(`utm_${name}`, value);
    return `href="${url.href.replaceAll('&', '&amp;')}"`;
  });
  const script = tagged.includes(SCRIPT) || !counted(path) ? '' : `${SCRIPT}\n`;
  return footer(tagged, path).replace(/<link rel="stylesheet" href="[^"]*style\.css">\n(?:<script src="\/visits\.js" defer><\/script>\n)?/, (all) => all + script + crumbs(html, path));
}

// Self-check: a link is tagged after what it already carries, a competitor's isn't, and a second run or a moved page comes out right.
const store = 'https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli?hl=ja';
const sample = `<link rel="stylesheet" href="../style.css">\n<a href="${store}">x</a><a href="https://addons.mozilla.org/ja/firefox/addon/latcap/">y</a>{"url": "${store}"}`;
const once = finish(sample, '/ja/html-to-figma-firefox/');
const want = sample.replace('css">\n', `css">\n${SCRIPT}\n`).replace(`href="${store}"`, `href="${store}&amp;utm_source=lofting.dev&amp;utm_medium=website&amp;utm_campaign=ja-html-to-figma-firefox"`);
if (once !== want || finish(once, '/ja/html-to-figma-firefox/') !== once || !finish(once, '/').includes('utm_campaign=home"') || finish(sample, '/goodbye/').includes(SCRIPT)) throw new Error('finish.mjs self-check failed');

const post = finish(`${sample}<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}\n</script>\n<h1>A &amp; <b>B</b></h1>`, '/blog/a/');
if (!post.includes('"position":2,"name":"Blog","item":"https://lofting.dev/blog/"},{"@type":"ListItem","position":3,"name":"A & B","item":"https://lofting.dev/blog/a/"}]}</script>\n') || post.includes('FAQPage') || finish(post, '/blog/a/') !== post || finish(post, '/').includes('BreadcrumbList')) throw new Error('finish.mjs breadcrumb self-check failed');
