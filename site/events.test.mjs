// node site/events.test.mjs: what /e keeps of a visit or click, whose posts it drops, and which crawlers it names.
import assert from 'node:assert/strict';
import { add, bot, dropped, event } from './events.mjs';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const TABLET = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const view = (body, agent = MAC, country = 'AU') => event({ kind: 'view', page: '/', ...body }, agent, country);

// A visit and a click
assert.deepEqual(view({ page: '/html-to-figma/', source: 'www.google.com', campaign: 'spring', detail: 'x', id: 7 }), { kind: 'view', page: '/html-to-figma/', country: 'AU', device: 'desktop', source: 'www.google.com', campaign: 'spring' });
assert.equal(event({ kind: 'click', page: '/', detail: 'chrome' }, MAC, 'AU').detail, 'chrome');
assert.equal(event({ kind: 'click', page: '/', detail: 'buy' }, MAC, 'AU'), null);
assert.deepEqual(event({ kind: 'removed', page: '/goodbye/', source: 'firefox', detail: 'missing <b>' }, PIXEL, 'JP'), { kind: 'removed', page: '/goodbye/', country: 'JP', device: 'mobile', source: 'firefox', detail: 'missing b' });
assert.equal(event({ kind: 'removed', page: '/goodbye/', source: 'opera' }, MAC, 'AU'), null);
for (const kind of ['bot', 'install', 'x', ['view'], undefined]) assert.equal(event({ kind, page: '/' }, MAC, 'AU'), null);
for (const body of [null, 'view', 7, []]) assert.equal(event(body, MAC, 'AU'), null);

// The page is a path on the site
for (const page of ['https://evil.example/', '//evil.example', 'html-to-figma', '/?a=b', '/<script>', '/' + 'a'.repeat(100), 7, null]) assert.equal(view({ page }), null, String(page));

// Where it came from
for (const [from, name] of [['chatgpt.com', 'chatgpt.com'], ['https://News.example/a?b=c', 'news.example'], ['android-app://com.google.android.gm/', 'com.google.android.gm'],
  ['lofting.dev', 'lofting.dev'], ['www.lofting.dev', 'lofting.dev'], ['https://www.lofting.dev/blog/', 'lofting.dev'], ['notlofting.dev', 'notlofting.dev'], ['', null], [undefined, null], [['a'], null], ['a'.repeat(300), 'a'.repeat(60)], ['<img onerror=x>', 'img onerrorx']]) assert.equal(view({ source: from }).source, name, String(from));
assert.equal(view({ campaign: 'c'.repeat(99) }).campaign.length, 60);
assert.equal(view({ campaign: '"><svg/onload=1>' }).campaign, 'svg/onload1');

// Country and device
assert.deepEqual(['AU', 'XX', 'T1', undefined].map((c) => event({ kind: 'view', page: '/' }, MAC, c).country), ['AU', null, null, null]);
assert.deepEqual([MAC, IPHONE, PIXEL, TABLET, 'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) Mobile/15E148'].map((ua) => view({}, ua).device), ['desktop', 'mobile', 'mobile', 'tablet', 'tablet']);

// Crawlers, by the user agents their vendors publish
for (const [agent, source, detail] of [
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot', 'ChatGPT-User', 'answer'],
  ['Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)', 'Perplexity-User', 'answer'],
  ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0) Chrome/154.0.0.0 Safari/537.36', 'Claude-Agent', 'answer'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot', 'OAI-SearchBot', 'search'],
  ['Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)', 'PerplexityBot', 'search'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/143.0.0.0 Safari/537.36', 'Googlebot', 'search'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/143.0.0.0 Safari/537.36', 'bingbot', 'search'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot', 'GPTBot', 'training'],
  ['CCBot/2.0 (https://commoncrawl.org/faq/)', 'CCBot', 'training'],
  ['meta-externalagent/1.1', 'meta-externalagent', 'training'],
]) assert.deepEqual(bot(agent), { source, detail });
for (const agent of [MAC, IPHONE, '', null]) assert.equal(bot(agent), null);

// Whose posts are dropped
const from = (headers) => dropped(new Headers({ 'user-agent': MAC, ...headers }));
assert.equal(from({}), false);
assert.equal(from({ cookie: 'a=1; b=lofting_owner=2', dnt: '0' }), false);
assert.equal(from({ 'user-agent': 'Mozilla/5.0 (Linux; Android 9; CUBOT X19) Mobile Safari/537.36' }), false);
for (const headers of [{ dnt: '1' }, { 'sec-gpc': '1' }, { cookie: 'lofting_owner=abc' }, { cookie: 'a=1; lofting_owner=abc' }, { 'user-agent': '' },
  { 'user-agent': MAC.replace('Chrome', 'HeadlessChrome') }, { 'user-agent': 'Claude-User/1.0' }, { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)' }]) assert.equal(from(headers), true, JSON.stringify(headers));

// The statement: every column in order, dated today, and null for what isn't known
const db = { prepare: (sql) => ({ bind: (...values) => ({ sql, values }) }) };
const { sql, values } = add(db, { kind: 'bot', page: '/', source: 'GPTBot', detail: 'training' });
assert.equal(sql, 'insert into events (at, kind, page, source, campaign, country, device, detail) values (?, ?, ?, ?, ?, ?, ?, ?)');
assert.match(values[0], /^\d{4}-\d\d-\d\d$/);
assert.deepEqual(values.slice(1), ['bot', '/', 'GPTBot', null, null, null, 'training']);
console.log('ok (events.mjs)');
