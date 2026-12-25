// Turns the Figma screenshots (cdp.py `shot` at --size 1600x1000, so 3200x2000) into the film's footage: JPEGs, with
// the account avatar in the top right painted over in the toolbar's own colour (white in light mode, grey in dark).
// README.md, "Footage", says how each shot was taken.
//   node scripts/figma-shots.mjs <dir with fig-*.png>
import { readdirSync } from 'node:fs';
import sharp from 'sharp';

const [dir] = process.argv.slice(2);
const out = new URL('../public/footage/', import.meta.url).pathname;
for (const f of readdirSync(dir).filter((f) => /^fig-.*\.png$/.test(f))) {
  const img = sharp(`${dir}/${f}`);
  const { width, height } = await img.metadata();
  if (width !== 3200 || height !== 2000) throw new Error(`${f} is ${width}x${height}, not 3200x2000`);
  const { data } = await img.clone().extract({ left: 2700, top: 20, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const cover = Buffer.from(`<svg width="140" height="80"><rect width="140" height="80" fill="rgb(${data[0]},${data[1]},${data[2]})"/></svg>`);
  await img.composite([{ input: cover, left: 2715, top: 8 }]).jpeg({ quality: 86, mozjpeg: true }).toFile(`${out}${f.replace('.png', '.jpg')}`);
  console.log(f);
}
