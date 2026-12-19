// Builds the addon into dist/: manager.js, the toolbar buttons (src/manager.mjs, with ../capture/pages.mjs), with the
// converter's page side built in as a string (../capture/extension/tab.mjs, as the extension and the lofting package
// build it), so a converter fix lands here too. Storybook's own build bundles manager.js again, providing react and
// storybook/*. JSX is plain React.createElement: Storybook 10 shares its React but not react/jsx-runtime, so another
// copy's elements broke its toolbar. Needs tools/capture's npm install, for fontkit. npm pack and npm publish run it.
//   node build.mjs
import { build } from 'esbuild';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const dist = `${here}dist`;
rmSync(dist, { recursive: true, force: true });

const page = await build({ entryPoints: [`${here}../capture/extension/tab.mjs`], bundle: true, format: 'iife', globalName: '__capture', platform: 'browser', write: false, minifyWhitespace: true, minifySyntax: true, legalComments: 'none', metafile: true, logLevel: 'warning' });
await build({
  entryPoints: [`${here}src/manager.mjs`], bundle: true, format: 'esm', platform: 'browser', outfile: `${dist}/manager.js`,
  external: ['react', 'storybook/*'], jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', loader: { '.mjs': 'jsx' }, logLevel: 'warning',
  define: { PAGE: JSON.stringify(page.outputFiles[0].text) },
});

// The open-source code bundled in (fontkit and what it uses), with each one's licence, as their licences ask.
const notices = [...new Set(Object.keys(page.metafile.inputs).map((i) => i.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean))].sort().map((rel) => {
  const dir = join(process.cwd(), rel);
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE'].map((f) => `${dir}/${f}`).find(existsSync);
  return `${pkg.name}@${pkg.version} (${pkg.license})\n\n${file ? readFileSync(file, 'utf8').trim() : `${pkg.license} licence. Its package has no licence file.`}`;
});
writeFileSync(`${dist}/THIRD-PARTY-LICENSES.txt`, `Lofting bundles this open-source code.\n\n${notices.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);
