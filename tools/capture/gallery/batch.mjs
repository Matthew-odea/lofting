// The gallery's batches, in two steps (from tools/capture, with FIGMA_TAB set to your own Figma tab: see figma.py):
//   node gallery/batch.mjs copy <slug> ...      copy each site's pages, paste them into its Figma file (a new one if
//                                               sites.json has no "file" yet), detach the variables Figma linked,
//                                               export every frame and compare it with the page (diff.py)
//   node gallery/batch.mjs publish <slug> ...   for each site with notes in gallery/pages/<slug>.json: its pictures,
//                                               Community (a first publish, or an update), then its page on the site
// Between the two, look at every frame against its page and write the notes (what came out differently).
// Publishes at least 10.5 minutes apart (out/gallery/published.log), as Figma refuses them faster.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, symlinkSync, rmSync, readdirSync } from 'node:fs';

const here = new URL('..', import.meta.url).pathname;
const listFile = `${here}gallery/sites.json`;
const sites = () => JSON.parse(readFileSync(listFile, 'utf8'));
const save = (slug, fields) => {
  const all = sites();
  Object.assign(all.find((s) => s.slug === slug), fields);
  writeFileSync(listFile, JSON.stringify(all, null, 1) + '\n');
};
const run = (cmd, args) => execFileSync(cmd, args, { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 900000 });
const py = (...args) => run('python3', args);
const log = `${here}out/gallery/published.log`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (!process.env.FIGMA_TAB) process.exit(console.error('set FIGMA_TAB to your Figma tab id (cdp.py newtab https://www.figma.com/design/new)') ?? 1);

const [step, ...slugs] = process.argv.slice(2);
for (const slug of slugs) {
  const site = sites().find((s) => s.slug === slug) ?? process.exit(console.error(`no site "${slug}" in sites.json`) ?? 1);
  if (step === 'copy') {
    run('node', ['gallery/copy.mjs', ...(process.env.REMERGE ? ['--merge'] : []), slug]); // REMERGE=1: the pages' copies as they are
    if (site.file) py('gallery/figma.py', 'open', site.file);
    else {
      const url = py('gallery/figma.py', 'new', `${site.title}, copied into Figma with Lofting`);
      save(slug, { file: /design\/([A-Za-z0-9]+)/.exec(url)[1] });
    }
    await wait(8000);
    console.log(py('gallery/figma.py', 'paste', `out/gallery/${slug}-all.paste.html`).trim().split('\n').at(-1));
    // Fonts Figma lacks, swapped for ones it has (their text can't be detached otherwise): "fonts" in sites.json.
    // System fonts Figma on the web lacks: the Mac's, Windows' (Segoe UI, Fluent UI's) and its monospace ones, Inter's old variable font (PrimeVue's), and the Mac's
    // Chinese one (TDesign's).
    const fonts = { 'SFMono-Regular': 'Roboto Mono', Menlo: 'Roboto Mono', Consolas: 'Roboto Mono', Monaco: 'Roboto Mono', 'Lucida Console': 'Roboto Mono', 'Helvetica Neue': 'Inter', 'Segoe UI': 'Inter', 'Inter var': 'Inter', 'PingFang SC': 'Noto Sans SC', 'Liberation Sans': 'Arimo', 'Liberation Mono': 'Cousine', 'Liberation Serif': 'Tinos', ...site.fonts };
    console.log(py('gallery/figma.py', 'font', ...Object.entries(fonts).map(([a, b]) => `${a}=${b}`)).trim());
    console.log(py('gallery/figma.py', 'detach').trim());
    py('gallery/figma.py', 'export', slug);
    const dir = `${here}out/gallery/d-${slug}`;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    for (const p of site.pages) for (const ext of ['png', 'figma.png']) symlinkSync(`../${slug}-${p.slug}.${ext}`, `${dir}/${slug}-${p.slug}.${ext}`);
    const diff = py('diff.py', dir).trim();
    writeFileSync(`${dir}/diff.txt`, diff + '\n'); // for writing the notes
    console.log(diff);
  } else if (step === 'publish') {
    if (!existsSync(`${here}gallery/pages/${slug}.json`)) { console.log(slug, 'has no notes yet, skipped'); continue; }
    py('gallery/images.py', slug);
    const notes = JSON.parse(readFileSync(`${here}gallery/pages/${slug}.json`, 'utf8'));
    const pics = [notes.figures[0].page, ...site.pages.map((p) => p.slug).filter((p) => p !== notes.figures[0].page)].map((p) => `out/gallery/community/${slug}/${p}.jpg`);
    const last = existsSync(log) ? +readFileSync(log, 'utf8').trim().split('\n').at(-1).split(' ')[1] : 0;
    while (Date.now() < last + 10.5 * 60000) await wait(10000);
    py('gallery/figma.py', 'open', site.file);
    await wait(8000);
    const desc = `${here}gallery/pages/${slug}.txt`; // the Community description, if it's new or changed
    // The description links to the file's own page on lofting.dev, or to the gallery's for a file with only a card:
    // from its .txt, or else from the description now live, which links to the home page in the older files.
    const own = notes.intro ? `https://lofting.dev/figma-files/${slug}/` : 'https://lofting.dev/figma-files/';
    let text = existsSync(desc) ? readFileSync(desc, 'utf8') : site.community ? py('gallery/publish.py', 'show') : '';
    if (site.community && !existsSync(desc)) await wait(3000);
    if (text && !text.includes('Lofting')) process.exit(console.error(`${slug}: the live description didn't come back: ${text.slice(0, 200)}`) ?? 1);
    if (text) {
      // Only a link to a gallery page: "Lofting is free for Chrome and Firefox" keeps the home page's.
      const linked = text.replace(/https:\/\/lofting\.dev\/figma-files\/[\w-]*\/?(?![\w/.-])/g, own).replace(/(Lofting is free for Chrome and Firefox: )\S+/, '$1https://lofting.dev');
      writeFileSync(desc, `${linked.includes(own) ? linked.trim() : `${linked.trim()}\n\nMore about this copy: ${own}`}\n`);
    }
    const out = site.community
      ? py('gallery/publish.py', 'update', ...(existsSync(desc) ? [desc] : []), ...pics)
      : py('gallery/publish.py', 'new', desc, ...pics);
    console.log(out.trim().split('\n').at(-1).slice(0, 160));
    const id = /community\/file\/(\d+)/.exec(out)?.[1];
    if (!id) process.exit(console.error(`${slug}: no Community link came back; check the tab`) ?? 1);
    appendFileSync(log, `${slug} ${Date.now()} ${id}\n`);
    save(slug, { community: id });
    console.log(run('node', ['gallery/page.mjs', slug]).trim());
    // Pictures of figures the page no longer shows.
    const img = `${here}../../site/img/`;
    const linked = ['figma-files/index.html', `figma-files/${slug}/index.html`].filter((f) => existsSync(`${here}../../site/${f}`)).map((f) => readFileSync(`${here}../../site/${f}`, 'utf8')).join(''); // a card has no page
    const longer = sites().map((s) => s.slug).filter((s) => s.startsWith(`${slug}-`)); // start-bootstrap-sb-admin-2's aren't sb-admin's
    for (const f of readdirSync(img)) if (f.startsWith(`figma-files-${slug}-`) && !longer.some((s) => f.startsWith(`figma-files-${s}-`)) && !linked.includes(f)) rmSync(img + f);
  } else process.exit(console.error('usage: node gallery/batch.mjs copy|publish <slug> ...') ?? 1);
}
