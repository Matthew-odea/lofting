// node site/indexnow.mjs [--dry-run] [url ...]: tells Bing, Yandex and the other IndexNow engines that pages changed, after a
// deploy. With no urls it sends every page in sitemap.xml. The key file is site/<key>.txt, which must be live on lofting.dev first.
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('.', import.meta.url);
const key = readdirSync(root).find((n) => /^[0-9a-f]{32}\.txt$/.test(n))?.slice(0, -4);
if (!key || readFileSync(new URL(key + '.txt', root), 'utf8').trim() !== key) throw new Error('no IndexNow key file in site/');
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const given = args.filter((a) => a !== '--dry-run');
const urlList = given.length ? given : [...readFileSync(new URL('sitemap.xml', root), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urlList.every((u) => u.startsWith('https://lofting.dev/'))) throw new Error('IndexNow only takes lofting.dev addresses here');

const body = { host: 'lofting.dev', key, keyLocation: `https://lofting.dev/${key}.txt`, urlList };
if (dry) {
  console.log(`would send ${urlList.length} addresses to https://api.indexnow.org/indexnow`);
} else {
  const res = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
  console.log(`IndexNow answered ${res.status} for ${urlList.length} addresses`); // 200 or 202 means accepted
  if (res.status >= 300) process.exit(1);
}
