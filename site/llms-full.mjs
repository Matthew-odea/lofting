// node site/llms-full.mjs: writes site/llms-full.txt, the text of the site's English pages in one file for AI answer engines
// (llms.txt links to it). site/build.mjs writes it before each deploy, so it is kept out of git.
// Leaves out the translations and the 25 Figma file pages, which /figma-files/ sums up.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('.', import.meta.url);
const voids = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr']);
const skipTags = new Set(['script', 'style', 'svg', 'figure', 'nav', 'template']);
export const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&rarr;/g, '→').replace(/&#9654;&#xFE0E;/g, '').replace(/&amp;/g, '&');

// shortcut: a tag-stack reader, enough for this site's hand-written HTML; use a real parser if pages get messier.
export function text(html) {
  const main = html.split(/<main[^>]*>/)[1]?.split('</main>')[0] ?? '';
  let out = '';
  const stack = [];
  let skip = false;
  for (const [, close, tag, attrs, words] of main.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g)) {
    if (words !== undefined) { if (!skip) out += decode(words.replace(/\s+/g, ' ')); continue; }
    const t = tag.toLowerCase();
    if (voids.has(t)) continue;
    if (close) {
      if (stack.pop()) skip = false;
      if (skip) continue;
      if (/^(h[1-6]|p|li|tr|pre|div|section|ul|ol|table)$/.test(t)) out += '\n';
      else if (t === 'td' || t === 'th') out += ' | ';
      continue;
    }
    const starts = !skip && (skipTags.has(t) || /aria-hidden="true"|role="img"|class="(tag|ship)\b/.test(attrs)); // pictures and stickers
    stack.push(starts); // true for the element that starts a hidden stretch
    if (starts) skip = true;
    if (skip) continue;
    if (/^h[1-6]$/.test(t)) out += '\n' + '#'.repeat(Number(t[1]) + 1) + ' ';
    else if (t === 'li') out += '\n- ';
    else if (t === 'tr') out += '\n| ';
    else if (t === 'p' || t === 'pre') out += '\n';
  }
  return out.split('\n').map((l) => l.trim()).filter((l) => l && l !== '|').join('\n').replace(/\n(?=#)/g, '\n\n').replace(/(#[^\n]*)\n/g, '$1\n\n');
}

export function llmsFull() {
  const locs = [...readFileSync(new URL('sitemap.xml', root), 'utf8').matchAll(/<loc>https:\/\/lofting\.dev(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
  const pages = locs.filter((p) => !/^\/(ja|ko|es|pt-br)\//.test(p) && !/^\/figma-files\/.+/.test(p));
  const head = readFileSync(new URL('llms.txt', root), 'utf8').split('\n## ')[0].trim();
  return head + '\n\nThe text of each English page on lofting.dev follows, one section per page.\n' + pages.map((p) => {
    const html = readFileSync(new URL('.' + p + 'index.html', root), 'utf8');
    const title = decode(html.match(/<title>([^<]*)<\/title>/)[1]);
    return `\n---\n\n# ${title}\n\nURL: https://lofting.dev${p}\n\n${text(html)}\n`;
  }).join('');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('llms-full.txt', root), llmsFull());
