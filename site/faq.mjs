// Turns each question in a page's <section class="faq"> (an <h3> and the answer after it) into a <details> box, so the
// list reads as questions you can open. everyPage() does that and finish.mjs's part for each page; build.mjs runs it, and pages
// already done are left alone.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { finish } from './finish.mjs';

export function faq(html) {
  return html.replace(/(<section class="faq"[^>]*>\s*<h2[^>]*>.*?<\/h2>)([\s\S]*?)(\n\s*<\/section>)/g, (all, head, body, end) => {
    if (body.includes('<details')) return all;
    const items = body.split(/\n\s*(?=<h3)/).map((s) => s.trim()).filter(Boolean);
    if (!items.every((s) => s.startsWith('<h3'))) return all; // something unexpected: leave the page as written
    const boxes = items.map((s, i) => {
      const [, q, a] = s.match(/^<h3[^>]*>([\s\S]*?)<\/h3>\s*([\s\S]*)$/);
      return `    <details${i === 0 ? ' open' : ''}><summary><h3>${q}</h3></summary>\n      ${a.replace(/\n\s*/g, '\n      ')}\n    </details>`;
    });
    return `${head}\n${boxes.join('\n')}${end}`;
  });
}

export function everyPage(dir, path = '/') {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) everyPage(p, `${path}${f}/`);
    else if (f === 'index.html' || f === '404.html') {
      const html = readFileSync(p, 'utf8');
      const out = finish(faq(html), path + f.replace('index.html', ''));
      if (out !== html) writeFileSync(p, out);
    }
  }
}

// Self-check: one question becomes one open box; running twice changes nothing.
const sample = '<section class="faq">\n    <h2>Questions</h2>\n    <h3>A?</h3>\n    <p>Yes.</p>\n    <h3>B?</h3>\n    <ul>\n      <li>x</li>\n    </ul>\n  </section>';
const once = faq(sample);
if (!once.includes('<details open><summary><h3>A?</h3></summary>') || (once.match(/<details/g) || []).length !== 2 || faq(once) !== once) throw new Error('faq.mjs self-check failed');
