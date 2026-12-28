// What every page gets when the site is built, so a new page can't be missed: the script that counts visits (visits.js), and
// on each link to Lofting's own store pages the tags the stores report, naming the page the link is on. build.mjs runs it over
// every page, and check.mjs fails on a page it would still change. Links in JSON-LD and llms.txt have no href, so they stay clean.
export const SCRIPT = '<script src="/visits.js" defer></script>';
// The page the extension opens when it's removed says it sends nothing until a reason is clicked, so its visits aren't counted.
export const counted = (path) => path !== '/goodbye/';
const STORE = /href="(https:\/\/(?:chromewebstore\.google\.com\/detail\/bmjakekghfkgkamicoldfpnbkopfdfli|addons\.mozilla\.org\/[\w-]+\/firefox\/addon\/lofting\/)[^"]*)"/g;

// utm_campaign for the page at a path: /ja/html-to-figma-firefox/ is ja-html-to-figma-firefox. Firefox's store keeps 40
// characters of each tag (extensionworkshop.com, "Monitoring extension usage statistics"); Chrome's gives no limit.
export const campaign = (path) => path.replace(/^\/|\/$/g, '').replaceAll('/', '-').slice(0, 40) || 'home';

export function finish(html, path) {
  const tagged = html.replace(STORE, (all, href) => {
    const url = new URL(href.replaceAll('&amp;', '&'));
    for (const [name, value] of Object.entries({ source: 'lofting.dev', medium: 'website', campaign: campaign(path) })) url.searchParams.set(`utm_${name}`, value);
    return `href="${url.href.replaceAll('&', '&amp;')}"`;
  });
  return tagged.includes(SCRIPT) || !counted(path) ? tagged : tagged.replace(/<link rel="stylesheet" href="[^"]*style\.css">\n/, `$&${SCRIPT}\n`);
}

// Self-check: a link is tagged after what it already carries, a competitor's isn't, and a second run or a moved page comes out right.
const store = 'https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli?hl=ja';
const sample = `<link rel="stylesheet" href="../style.css">\n<a href="${store}">x</a><a href="https://addons.mozilla.org/ja/firefox/addon/latcap/">y</a>{"url": "${store}"}`;
const once = finish(sample, '/ja/html-to-figma-firefox/');
const want = sample.replace('css">\n', `css">\n${SCRIPT}\n`).replace(`href="${store}"`, `href="${store}&amp;utm_source=lofting.dev&amp;utm_medium=website&amp;utm_campaign=ja-html-to-figma-firefox"`);
if (once !== want || finish(once, '/ja/html-to-figma-firefox/') !== once || !finish(once, '/').includes('utm_campaign=home"') || finish(sample, '/goodbye/').includes(SCRIPT)) throw new Error('finish.mjs self-check failed');
