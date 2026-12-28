// The daily cron (wrangler.jsonc's triggers): asks each outside source for its numbers and keeps them in the metrics table, a
// row a day, since most of them show only today's or the last fortnight's. /stats (stats.mjs) shows them.
// A collector is async (env) => [{ day, source, name, value }], listed in collectors below. One that fails is kept as a row
// with source 'failed' and the name '<collector>: <what went wrong>', and doesn't stop the others.

export const daysBefore = (day, n) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10);
export const todayIs = () => new Date().toISOString().slice(0, 10);

const REPOS = ['lofting', 'lofting-action'];
const CHROME = 'bmjakekghfkgkamicoldfpnbkopfdfli';
const SITE_TAG = 'b550c2a5601d4c9abe0fbd29cc9ddc52'; // lofting.dev in Cloudflare Web Analytics
const ONLINE_SINCE = '2026-11-15';

async function get(url, init = {}) {
  // GitHub refuses a request that doesn't name its client.
  const reply = await fetch(url, { ...init, headers: { 'user-agent': 'stats-collector', ...init.headers }, signal: AbortSignal.timeout(20_000) });
  if (!reply.ok) throw new Error(`${new URL(url).hostname} answered ${reply.status}`);
  return reply;
}

// Rows dated today, for sources that only say how things stand now.
const now = (source, numbers) => Object.entries(numbers).map(([name, value]) => ({ day: todayIs(), source, name, value }));

// Downloads a day for the last year, so the first run fills in the history.
export async function npm() {
  const found = Object.entries(await (await get('https://api.npmjs.org/downloads/range/last-year/lofting,lofting-button,lofting-storybook')).json());
  const counted = found.some(([, { downloads }]) => downloads.at(-1).downloads); // npm shows a day as 0 until it has counted it
  return found.flatMap(([name, { downloads }]) =>
    downloads.slice(downloads.findIndex((d) => d.downloads), counted ? undefined : -1).map((d) => ({ day: d.day, source: 'npm', name, value: d.downloads })));
}

export async function firefox() {
  const { average_daily_users, weekly_downloads, ratings } = await (await get('https://addons.mozilla.org/api/v5/addons/addon/lofting/')).json();
  return now('firefox', { 'daily users': average_daily_users, 'downloads in 7 days': weekly_downloads, ratings: ratings.count, ...(ratings.count && { 'average rating': ratings.average }) });
}

// The public listing's page, as Google offers these two numbers nowhere else without signing in.
export async function chrome() {
  const html = await (await get(`https://chromewebstore.google.com/detail/${CHROME}?hl=en`)).text();
  const users = html.match(/>([\d,]+)\+?<\/span><span[^>]*>users?</);
  if (!users) throw new Error('the listing page showed no user count, so Google changed the page or turned the request away');
  const rated = html.match(new RegExp(`\\["${CHROME}","[^"]*","(?:[^"\\\\]|\\\\.)*",([\\d.]+),(\\d+),`));
  return now('chrome', { 'weekly users': Number(users[1].replaceAll(',', '')), ...(rated && { 'average rating': Number(rated[1]), ratings: Number(rated[2]) }) });
}

// Stars and forks are public. Views and clones need the token, and GitHub keeps them for only 14 days.
export async function github(env) {
  const headers = env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {};
  const ask = async (path) => (await get(`https://api.github.com/repos/Matthew-odea/${path}`, { headers })).json();
  const rows = await Promise.all(REPOS.map(async (repo) => {
    const { stargazers_count, forks_count, open_issues_count } = await ask(repo);
    const kept = now('github', { [`${repo} stars`]: stargazers_count, [`${repo} forks`]: forks_count, [`${repo} open issues`]: open_issues_count });
    if (!env.GITHUB_TOKEN) return kept;
    const [{ views }, { clones }] = await Promise.all([ask(`${repo}/traffic/views`), ask(`${repo}/traffic/clones`)]);
    const daily = (list, all, unique) => list.flatMap((d) => [[all, d.count], [unique, d.uniques]].map(([name, value]) => ({ day: d.timestamp.slice(0, 10), source: 'github', name: `${repo} ${name}`, value })));
    return [...kept, ...daily(views, 'views', 'visitors'), ...daily(clones, 'clones', 'cloners')];
  }));
  return rows.flat();
}

// Cloudflare Web Analytics' count, as a check on our own. It is exact only when asked for one day within about a week, so the
// last seven days are asked for one by one. The days before those come once, rounded to tens, when there is nothing yet.
export async function cloudflare(env) {
  const today = todayIs();
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => daysBefore(today, n));
  const first = !(await env.DB.prepare("select 1 from metrics where source = 'cloudflare' limit 1").first());
  const group = (as, dates) => `${as}: rumPageloadEventsAdaptiveGroups(limit: 1000, filter: {siteTag: "${SITE_TAG}", bot: 0, ${dates}}) { count sum { visits } dimensions { date } }`;
  const query = `query ($account: string!) { viewer { accounts(filter: {accountTag: $account}) { ${days.map((d, i) => group(`d${i}`, `date: "${d}"`)).join(' ')} ${first ? group('before', `date_geq: "${ONLINE_SINCE}", date_lt: "${days.at(-1)}"`) : ''} } } }`;
  const { data, errors } = await (await get('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { account: env.CF_ACCOUNT_ID } }),
  })).json();
  if (errors?.length) throw new Error(`Cloudflare said: ${errors[0].message}`);
  const account = data.viewer.accounts[0];
  if (!account) throw new Error('Cloudflare gave nothing for this account: check CF_ACCOUNT_ID and what the token may read');
  const row = (day, found) => [['visits', found?.sum.visits ?? 0], ['page views', found?.count ?? 0]].map(([name, value]) => ({ day, source: 'cloudflare', name, value }));
  return [...days.flatMap((d, i) => row(d, account[`d${i}`][0])), ...(account.before ?? []).flatMap((g) => row(g.dimensions.date, g))];
}

// needs: the secrets it can't run without. While one isn't set, the collector is skipped and /stats says it isn't connected.
export const collectors = [
  { name: 'npm', run: npm },
  { name: 'firefox', run: firefox },
  { name: 'chrome', run: chrome },
  { name: 'github', run: github },
  { name: 'cloudflare', run: cloudflare, needs: ['CF_ANALYTICS_TOKEN', 'CF_ACCOUNT_ID'] },
  // Google Search Console and Bing go here, from google.mjs and bing.mjs:
  // { name: 'google', run: google, needs: ['GOOGLE_SERVICE_ACCOUNT'] },
  // { name: 'bing', run: bing, needs: ['BING_API_KEY'] },
];

// One statement however many rows, as the free plan allows 50 a run.
const keep = (db, rows) =>
  db.prepare(`insert into metrics (day, source, name, value)
    select value ->> 'day', value ->> 'source', value ->> 'name', value ->> 'value' from json_each(?) where true
    on conflict (day, source, name) do update set value = excluded.value`).bind(JSON.stringify(rows)).run();

/** Keeps a failure for /stats and the emails to tell, without any secret that found its way into the message. */
export async function fail(env, name, error, needs = []) {
  const message = needs.reduce((said, secret) => said.replaceAll(env[secret], '…'), String(error?.message ?? error)).slice(0, 200);
  console.error(name, message);
  await keep(env.DB, [{ day: todayIs(), source: 'failed', name: `${name}: ${message}`, value: 1 }]).catch(() => {});
}

export async function collect(env, list = collectors) {
  await Promise.all(list.map(async ({ name, run, needs = [] }) => {
    if (!needs.every((secret) => env[secret])) return;
    try {
      const rows = await run(env);
      const bad = rows.find((r) => !/^\d{4}-\d\d-\d\d$/.test(r.day) || !Number.isFinite(r.value));
      if (bad) throw new Error(`${bad.source} gave no usable number for ${bad.name}`);
      await keep(env.DB, rows);
    } catch (error) {
      await fail(env, name, error, needs);
    }
  }));
}
