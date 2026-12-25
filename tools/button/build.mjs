// Builds the "Copy to Figma" button: dist/ for the lofting-button package, and the same files in site/ for
// https://lofting.dev/button.js. site/build.mjs runs it, so a deploy carries the current converter.
//   index.js              the button as a module, for bundlers (import 'lofting-button')
//   button.js             the button as a plain script, for a <script> tag
//   button-converter.js   the converter, the extension's own (../capture/extension/tab.mjs), loaded on the first click;
//                         site/ also gets it as button-converter@<version>.js, the fallback each version of the button loads
//   node tools/button/build.mjs
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const { build } = createRequire(`${here}../capture/package.json`)('esbuild'); // the converter's own packages and esbuild
const dist = `${here}dist`;
const site = `${here}../../site`;
const { version } = JSON.parse(readFileSync(`${here}package.json`, 'utf8'));
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const button = { entryPoints: [`${here}src/button.mjs`], bundle: true, minify: true, target: 'es2022', logLevel: 'error', define: { VERSION: JSON.stringify(version) } };
await build({ ...button, format: 'esm', outfile: `${dist}/index.js` });
await build({ ...button, format: 'iife', outfile: `${dist}/button.js` });

// Our own finished layers (convert()) aren't wanted here, only the snapshot, so their packages are left out: a third of
// the size, and with them the only outside address the converter would reach (Fontsource's fonts on jsDelivr).
const without = { name: 'without-our-layers', setup: (b) => {
  b.onResolve({ filter: /^@figit\// }, (a) => ({ path: a.path, namespace: 'without' }));
  b.onLoad({ filter: /.*/, namespace: 'without' }, () => ({ contents: 'const no = () => { throw new Error("not in the button"); }; export { no as createFigmaConverter, no as createFontsourceLoader, no as composeClipboardHtml, no as encodeFigmaData };' }));
} };
const converter = await build({
  entryPoints: [`${here}../capture/extension/tab.mjs`], bundle: true, format: 'iife', globalName: '__loftingConverter', platform: 'browser',
  outfile: `${dist}/button-converter.js`, minifyWhitespace: true, minifySyntax: true, legalComments: 'none', metafile: true, logLevel: 'error', plugins: [without],
  banner: { js: '/*! Lofting\'s "Copy to Figma" converter, MIT, https://lofting.dev. The open-source code it bundles, and their licences: button-licenses.txt beside this file. */' },
});
if (readFileSync(`${dist}/button-converter.js`, 'utf8').includes('jsdelivr')) throw new Error('the converter names jsDelivr again: check privacy.md');

// The open-source code bundled in (fontkit and what it uses), with each one's licence, as their licences ask.
const bundled = new Set();
for (const input of Object.keys(converter.metafile.inputs)) {
  const m = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (m) bundled.add(join(process.cwd(), m[1]));
}
const notices = [...bundled].sort().map((dir) => {
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE'].map((f) => `${dir}/${f}`).find(existsSync);
  return `${pkg.name}@${pkg.version} (${pkg.license})\n\n${file ? readFileSync(file, 'utf8').trim() : `${pkg.license} licence. Its package has no licence file.`}`;
});
writeFileSync(`${dist}/button-licenses.txt`, `Lofting's converter bundles this open-source code.\n\n${notices.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);

for (const f of ['button.js', 'button-converter.js', 'button-licenses.txt']) copyFileSync(`${dist}/${f}`, `${site}/${f}`);
// The unversioned file stays for 0.1.0, which loads it. Each released version's file is committed, so a deploy keeps them all.
copyFileSync(`${dist}/button-converter.js`, `${site}/button-converter@${version}.js`);
if (!readFileSync(`${dist}/button.js`, 'utf8').includes(`button-converter@${version}.js`)) throw new Error("the button doesn't load its own version's converter");
