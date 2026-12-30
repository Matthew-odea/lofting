// https://lofting.dev/stats: Lofting's own numbers, for its owner only. Opening /stats?key=<STATS_KEY> once in a browser gives it
// the lofting_owner cookie for a year; anyone without that cookie gets the same 404 page as for any address that isn't there.
// events.mjs keeps nothing from a browser with the cookie, so the owner's own visits don't count.
// load() reads the numbers, for this page and for the emails (mail.mjs); render() turns them into HTML.
import { collectors, daysBefore, todayIs } from './daily.mjs';

const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
// Reads both to the end, so the time it takes says nothing about how much was right.
function same(a, b) {
  let wrong = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) wrong |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return !wrong;
}

export async function stats(request, env) {
  const key = new URL(request.url).searchParams.get('key');
  const right = env.STATS_KEY && await hash(env.STATS_KEY);
  if (right && key && same(await hash(key), right)) {
    return new Response(null, { status: 303, headers: { location: '/stats', 'set-cookie': `lofting_owner=${right}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }
  const cookie = /(?:^|;\s*)lofting_owner=([^;]*)/.exec(request.headers.get('cookie') ?? '')?.[1];
  if (!right || !cookie || !same(cookie, right)) return env.ASSETS.fetch(request);
  return new Response(render(await load(env)), { headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  } });
}

const VISIT = "(kind = 'view' and source is not 'lofting.dev')"; // is not: true for an unknown source, which is null
const INSTALL_CLICK = "(kind = 'click' and detail in ('chrome', 'firefox', 'npm', 'command'))";

/** Everything /stats and the emails say, up to and including `today`. */
export async function load(env, today = todayIs()) {
  const ago = (n) => daysBefore(today, n);
  const ask = (sql, ...values) => env.DB.prepare(sql).bind(...values);
  const [events, copies, people, reasons, pages, sources, tools, removed, searches, metrics, failures, [began]] = (await env.DB.batch([
    ask(`select at as day, sum(${VISIT}) as visits, sum(${INSTALL_CLICK}) as clicks, sum(kind = 'install') as installs, sum(kind = 'removed') as removed,
      sum(kind = 'bot' and detail = 'answer') as answers from events where at >= ? group by at`, ago(56)),
    ask(`select at as day, sum(ok) as worked, count(*) - sum(ok) as failed, sum(not ok and coalesce(error, 'other') in ('other', 'timeout')) as broke,
      sum(ok and nth is 'first') as first, sum(ok and nth in ('few', 'many')) as again from captures where at >= ? group by at`, ago(56)),
    ask('select at as day, sum(week) as week, sum(month) as month from captures where ok and week is not null and at >= ? group by at', ago(300)), // eight whole months and this one
    ask("select coalesce(error, 'other') as error, sum(at >= ?) as week, count(*) as month from captures where not ok and at >= ? and at < ? group by 1 order by month desc", ago(7), ago(28), today),
    ask(`select page, sum(kind = 'view' and at >= ?) as week, sum(kind = 'view') as month, sum(${INSTALL_CLICK}) as clicks from events
      where kind in ('view', 'click') and at >= ? and at < ? group by page order by month desc, clicks desc limit 15`, ago(7), ago(28), today),
    ask(`select source, sum(at >= ?) as week, count(*) as month from events where ${VISIT} and at >= ? and at < ? group by source order by month desc limit 15`, ago(7), ago(28), today),
    ask("select source, detail, page, sum(at >= ?) as week, count(*) as month from events where kind = 'bot' and at >= ? and at < ? group by source, detail, page order by month desc limit 500", ago(7), ago(28), today),
    ask("select coalesce(detail, 'no reason given') as reason, count(*) as month from events where kind = 'removed' and at >= ? and at < ? group by 1 order by month desc", ago(28), today),
    // google.mjs and bing.mjs keep a search as '<impressions, clicks or position>|query|<words>'. A position is a day's average, so days are weighed by how often it was shown.
    ask(`with parts as (select day, source, substr(name, 1, instr(name, '|') - 1) as number, substr(name, instr(name, '|') + 7) as words, value from metrics where name like '%|query|%' and day >= ?),
      days as (select source, words, max(case number when 'impressions' then value end) as shown, max(case number when 'clicks' then value end) as clicks, max(case number when 'position' then value end) as position from parts group by day, source, words)
      select source, words, sum(shown) as shown, sum(clicks) as clicks, sum(position * shown) / sum(shown) as position from days group by source, words order by shown desc limit 15`, ago(28)),
    ask("select source, name, json_group_object(day, value) as days from metrics where source <> 'failed' and instr(name, '|') = 0 and day >= ? group by source, name order by min(rowid)", ago(90)),
    ask("select day, name from metrics where source = 'failed' and day >= ? order by day", ago(28)),
    ask("select (select min(at) from events where kind <> 'install') as visits, (select min(at) from events where kind = 'install') as installs, (select min(at) from captures where nth is not null) as copies, (select min(at) from captures where week is not null) as people, (select min(at) from captures) as captured"),
  ])).map((r) => r.results);
  return {
    today, events, copies, people, reasons, pages, sources, tools, removed, searches, began,
    metrics: metrics.map((m) => ({ ...m, days: JSON.parse(m.days) })),
    failures: failures.map(({ day, name }) => ({ day, name: name.slice(0, name.indexOf(':')), reason: name.slice(name.indexOf(':') + 2) })),
    missing: [
      ...collectors.map(({ name, needs = [] }) => ({ what: SOURCES[name].title, needs: needs.filter((secret) => !env[secret]) })).filter((c) => c.needs.length),
      ...(env.GITHUB_TOKEN ? [] : [{ what: 'GitHub views and clones', needs: ['GITHUB_TOKEN'] }]),
      ...(env.STATS_EMAIL ? [] : [{ what: 'The weekly email', needs: ['STATS_EMAIL'] }]),
    ],
  };
}

// each: these are counts for one day, so a week is their sum. The rest say how things stand, so a week is its last day.
export const SOURCES = {
  chrome: { title: 'Chrome Web Store', note: 'From the public listing. The store’s total of installs is left out, because most of those were automated.' },
  firefox: { title: 'Firefox Add-ons', note: 'From the public listing.' },
  npm: { title: 'npm downloads', each: /./, note: 'npm counts mirrors and bots too, and jumps on the day of a release, so this is far more than the people using it.' },
  github: { title: 'GitHub', each: /(views|visitors|clones|cloners)$/, note: 'Clones include automated ones. Someone who visits on two days counts as two visitors.' },
  google: { title: 'Google search', each: /impressions|clicks/, note: 'Google is two or three days behind. A lower position is better: 1 is the top result.' },
  'google-ai': { title: 'Google’s AI answers', each: /impressions|clicks/, note: 'Already counted in Google search above.' },
  bing: { title: 'Bing search', each: /impressions|clicks/, note: 'A lower position is better: 1 is the top result.' },
  cloudflare: { title: 'Cloudflare’s count of visits', each: /./, note: 'The earliest days are rounded to tens, as Cloudflare gives exact figures for only about a week.' },
};
const sourceOf = (source) => SOURCES[source] ?? { title: source };
const CALLED = { impressions: 'times shown', position: 'average position' };
export const called = (name) => CALLED[name] ?? name;

/** A number from elsewhere, now and a week before: { last, now, was }. was is null if it hadn't begun. */
export function figure({ source, name, days }, all) {
  const known = Object.keys(days).sort();
  const last = known.at(-1);
  const total = (values, from, to) => { const [after, until] = [daysBefore(last, from), daysBefore(last, to)]; return known.reduce((sum, d) => (d > after && d <= until ? sum + (values[d] ?? 0) : sum), 0); };
  if (sourceOf(source).each?.test(name)) return { last, now: total(days, 7, 0), was: known[0] > daysBefore(last, 13) ? null : total(days, 14, 7) };
  if (name === 'position') {
    const shown = all.find((m) => m.source === source && m.name === 'impressions')?.days ?? {};
    const weighed = Object.fromEntries(known.map((d) => [d, days[d] * (shown[d] ?? 0)]));
    const average = (from, to) => total(weighed, from, to) / total(shown, from, to);
    if (total(shown, 7, 0)) return { last, now: average(7, 0), was: total(shown, 14, 7) ? average(14, 7) : null };
  }
  const before = daysBefore(last, 7);
  return { last, now: days[last], was: days[known.findLast((d) => d <= before)] ?? null };
}

/** The steps from finding Lofting to coming back: { step, now, was }, null where nothing was being counted. */
export function path({ today, events, copies, metrics, began }) {
  const [yesterday, week1, week2End, week2] = [1, 7, 8, 14].map((n) => daysBefore(today, n));
  const week = (rows, name, since) => {
    const total = (from, to) => rows.reduce((sum, r) => (r.day >= from && r.day <= to ? sum + r[name] : sum), 0);
    // Half a week before would look like growth, so only a whole one shows.
    return { now: since && since <= yesterday ? total(week1, yesterday) : null, was: since && since <= week2 ? total(week2, week2End) : null };
  };
  const seen = metrics.filter((m) => ['google', 'bing'].includes(m.source) && m.name === 'impressions').map((m) => ({ source: m.source, ...figure(m, metrics) })).filter((f) => f.last >= week1);
  // Named, as with only one of them connected a low count would read as nobody finding us.
  const engines = ['google', 'bing'].filter((e) => seen.some((f) => f.source === e)).map((e) => ({ google: 'Google', bing: 'Bing' })[e]).join(' or ');
  return [
    { step: 'Shown in search', in: engines, now: seen.length ? seen.reduce((sum, f) => sum + f.now, 0) : null, was: seen.some((f) => f.was != null) ? seen.reduce((sum, f) => sum + (f.was ?? 0), 0) : null },
    { step: 'Read by an AI tool', ...week(events, 'answers', began.visits) },
    { step: 'Visited', ...week(events, 'visits', began.visits) },
    { step: 'Clicked install', ...week(events, 'clicks', began.visits) },
    { step: 'Installed', ...week(events, 'installs', began.installs) },
    { step: 'Made a first copy', ...week(copies, 'first', began.copies) },
    { step: 'Came back', ...week(copies, 'again', began.copies) },
    { step: 'Removed it', ...week(events, 'removed', began.installs) },
  ];
}

export const REASONS = {
  pdf: 'The page was a PDF',
  file: 'The page was a file on the person’s computer, which the browser keeps extensions out of until they allow it',
  frame: 'Most of the page was another page in a frame',
  extension: 'Another extension had a frame in the page',
  'browser-page': 'The page was one of the browser’s own, or an extension store',
  'near-empty': 'The page had almost nothing to copy',
  blocked: 'The browser lets no extension copy that page (before 0.3.9 this took in its own pages, the store, PDFs and files)',
  cancelled: 'The person stopped it',
  gone: 'The tab was closed or went to another page',
  inspected: 'Developer tools were open on that tab',
  again: 'The page had been copied already and needed a reload',
  refused: 'The person didn’t allow copying the whole site',
  timeout: 'The copy stopped responding',
  other: 'Lofting broke',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const date = (day) => `${Number(day.slice(8))} ${MONTHS[day.slice(5, 7) - 1]}`;
export const dates = (from, to) => (from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${date(to)}` : `${date(from)} to ${date(to)}`);
export const amount = (n) => (n == null ? '–' : String(Math.round(n * 10) / 10).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
export const count = (n, one, many = `${one}s`) => `${amount(n)} ${n === 1 ? one : many}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A number's last eight weeks, oldest first: [{ from, to, n }], leaving out a week that began before counting did. A standing number (each: false) is the last one known by the week's end. start: the first day of the bar that ends on `to`, for months. */
export function weeks(days, { each = true, last = Object.keys(days).sort().at(-1), since = Object.keys(days).sort()[0], start = (to) => daysBefore(to, 6) } = {}) {
  const known = Object.keys(days).sort();
  const all = [];
  for (let to = last, from; to && since && all.length < 8; to = daysBefore(from, 1)) {
    from = start(to);
    if ((each ? from : to) < since) break;
    all.unshift({ from, to, n: each ? known.reduce((sum, d) => (d >= from && d <= to ? sum + days[d] : sum), 0) : days[known.findLast((d) => d <= to)] });
  }
  return all;
}

/** How many browsers made a copy each week and each month, for tiles: { title, per, so, all }, so being the week or month so far. The extension marks a browser's first copy of a week from Monday and of a calendar month, so any other seven days would count some twice. */
export function using({ today, people, began }) {
  const monday = daysBefore(today, (new Date(today).getUTCDay() + 6) % 7);
  return [['week', monday], ['month', `${today.slice(0, 7)}-01`, (to) => `${to.slice(0, 7)}-01`]].map(([per, from, start]) => ({
    title: `People using it each ${per}`, per,
    so: `${amount(people.reduce((sum, r) => (r.day >= from ? sum + r[per] : sum), 0))} so far this ${per}`,
    all: weeks(Object.fromEntries(people.map((r) => [r.day, r[per]])), { last: daysBefore(from, 1), since: began.people, start }),
  }));
}

// A column a week or month, the latest in yellow. Pointing at one gives its dates.
const columns = (all, says, label = (w) => date(w.from)) => {
  const most = Math.max(1, ...all.map((w) => w.n));
  return `<div class="columns" role="img" aria-label="${esc(`${says}: ${all.map((w) => `${dates(w.from, w.to)}, ${amount(w.n)}`).join('; ')}`)}">${all.map((w) => `<div title="${dates(w.from, w.to)}: ${amount(w.n)}"><b>${amount(w.n)}</b><i style="--n:${Math.round((w.n / most) * 1000) / 1000}"></i><span>${label(w)}</span></div>`).join('')}</div>`;
};
// A row each, longest first: [words, number, small print].
const rows = (all) => {
  const most = Math.max(1, ...all.map(([, n]) => n));
  return `<ol>${all.map(([words, n, small]) => `<li><span>${esc(words)}${small ? ` <small>${esc(small)}</small>` : ''}</span><b>${amount(n)}</b><i style="width:${Math.max(1, Math.round((n / most) * 100))}%"></i></li>`).join('')}</ol>`;
};

function render(data) {
  const { today, events, copies, metrics, failures, missing, began } = data;
  const yesterday = daysBefore(today, 1);
  const so = { ...events.find((r) => r.day === today), ...copies.find((r) => r.day === today) };
  const byDay = (from, name) => Object.fromEntries(from.map((r) => [r.day, r[name]]));
  const ours = (from, name, since) => weeks(byDay(from, name), { last: yesterday, since });
  const metric = (source, name) => metrics.find((m) => m.source === source && m.name === name)?.days ?? {};
  const lately = (from, name) => from.reduce((sum, r) => (r.day >= daysBefore(today, 7) && r.day <= yesterday ? sum + r[name] : sum), 0);

  // Google and Bing together, up to the last day both have.
  const engines = [['Google', metric('google', 'impressions')], ['Bing', metric('bing', 'impressions')]].filter(([, days]) => (Object.keys(days).sort().at(-1) ?? '') >= daysBefore(today, 7));
  const searched = {};
  for (const [, days] of engines) for (const [day, n] of Object.entries(days)) searched[day] = (searched[day] ?? 0) + n;
  const searchedTo = engines.map(([, days]) => Object.keys(days).sort().at(-1)).sort()[0];

  // Cloudflare's visits until ours cover two weeks, so there is one to compare with. Never both in one chart, as they count differently.
  const visits = ours(events, 'visits', began.visits);
  const cloudflare = weeks(metric('cloudflare', 'visits'));
  const users = weeks(metric('chrome', 'weekly users'), { each: false });
  const firefox = weeks(metric('firefox', 'daily users'), { each: false }).at(-1)?.n;
  const broke = lately(copies, 'broke');
  const again = lately(copies, 'again');
  const [weekly, monthly] = using(data);
  const tiles = [
    { title: 'Times shown in search', all: weeks(searched, { last: searchedTo }), note: engines.map(([name]) => name).join(' and ') + (engines.length === 1 ? ' only: the other isn’t connected' : '') },
    visits.length > 1 || !cloudflare.length ? { title: 'Visits to lofting.dev', all: visits, note: 'Yours aren’t counted' } : { title: 'Visits to lofting.dev', all: cloudflare, note: 'Cloudflare’s count, until ours covers two weeks' },
    { title: 'Install clicks', all: ours(events, 'clicks', began.visits), note: 'To a store or npm, or a command copied' },
    { title: 'Copies that worked', all: ours(copies, 'worked', began.captured), note: `${broke ? `Lofting broke on ${broke} more` : 'Lofting broke on none'}. ${again ? `${again} by people who had copied before` : 'Yours are in here too'}` },
    { ...weekly, note: `${weekly.so}. Leaves out the command line, versions before 0.3.9 and anyone who turned the counts off. Someone who uses two browsers counts twice` },
    { ...monthly, note: `${monthly.so}. Counted the same way as each week` },
    { title: 'People who have it in Chrome', all: users, note: `${firefox == null ? '' : `And ${firefox} in Firefox. `}The store’s figure, whether or not they copied anything` },
    { title: 'Pages read by AI tools', all: ours(events, 'answers', began.visits), note: 'ChatGPT, Claude and others, to answer someone' },
  ];
  const tile = ({ title, all, note, per = 'week' }) => {
    const [before, now] = [all.at(-2), all.at(-1)];
    const more = before && Math.round(now.n - before.n);
    const change = !before ? '' : more ? `<em class="${more > 0 ? 'up' : 'down'}">${more > 0 ? '▲' : '▼'} ${amount(Math.abs(more))} ${more > 0 ? 'more' : 'fewer'}</em>` : `<em>Same as the ${per} before</em>`;
    return `<section class="tile"><h2>${title}</h2><p class="now"><strong>${amount(now.n)}</strong>${change}</p>${columns(all, title, per === 'month' ? (w) => MONTHS[w.from.slice(5, 7) - 1] : undefined)}<p>${esc(note)}</p></section>`;
  };
  const soon = ['week', 'month'].map((per) => [per, tiles.filter((t) => !t.all.length && (t.per ?? 'week') === per)]).filter(([, all]) => all.length);

  const page = (n) => (n == null ? '' : `Google page ${Math.ceil(n / 10)}`);
  const lists = [
    ['What people searched for', data.searches.filter((s) => s.source === 'google').slice(0, 8).map((s) => [s.words, s.shown, page(s.position)])],
    ['Where visits come from', data.sources.slice(0, 8).map((s) => [s.source?.replace(/^www\./, '') ?? 'Not known', s.month])],
    ['Most visited pages', data.pages.filter((p) => p.month).slice(0, 8).map((p) => [p.page === '/' ? 'Home page' : p.page, p.month, p.clicks ? count(p.clicks, 'install click') : ''])],
    ['Who reads the site for AI and search', Object.entries(data.tools.reduce((all, t) => ({ ...all, [t.source]: (all[t.source] ?? 0) + t.month }), {})).sort((a, b) => b[1] - a[1]).slice(0, 8)],
    ['Why copies failed', data.reasons.map((r) => [REASONS[r.error] ?? r.error, r.month])],
    ['Why people removed it', data.removed.map((r) => [r.reason, r.month])],
  ].filter(([, all]) => all.length);

  const failing = Object.values(failures.reduce((all, f) => { (all[f.name] ??= { name: f.name, days: [] }).days.push(date(f.day)); all[f.name].reason = f.reason; all[f.name].last = f.day; return all; }, {}));
  const title = (name) => (name === 'email' ? 'The weekly email' : sourceOf(name).title);
  const down = failing.filter((f) => f.last >= yesterday);

  const everything = [...new Set([...Object.keys(SOURCES), ...metrics.map((m) => m.source)])].map((source) => {
    const mine = metrics.filter((m) => m.source === source && Object.values(m.days).some(Boolean));
    if (!mine.length) return '';
    const { title: name, note = '', each } = sourceOf(source);
    return `<h3>${esc(name)}</h3><p>${esc(note)}</p><table><thead><tr><th></th><th></th><th>Now</th><th>Week before</th></tr></thead><tbody>${mine.map((m) => {
      const { now, was } = figure(m, metrics);
      const all = m.name === 'position' ? [] : weeks(m.days, { each: Boolean(each?.test(m.name)) }); // a position is an average, so its days don't add up
      return `<tr><td>${esc(called(m.name))}</td><td>${all.length > 1 ? columns(all, called(m.name)) : ''}</td><td>${amount(now)}</td><td>${amount(was)}</td></tr>`;
    }).join('')}</tbody></table>`;
  }).join('');

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Lofting’s numbers</title>
<link rel="icon" href="/icon.png">
<style>
@font-face { font-family: "Bricolage Grotesque"; src: url(/fonts/bricolage-grotesque.woff2) format("woff2"); font-weight: 700; font-display: swap; }
@font-face { font-family: "IBM Plex Sans"; src: url(/fonts/ibm-plex-sans.woff2) format("woff2"); font-weight: 400 600; font-display: swap; }
/* Light only, like the rest of lofting.dev. */
:root { color-scheme: light; --ink: #14161a; --soft: #555b66; --faint: #e6e8ec; --now: #ffc93c; --then: #cfdbff; --bad: #ffb3c7; --good: #b5e6a2; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 1120px; padding: 24px 20px 64px; background: #fff; color: var(--ink); font: 16px/1.45 "IBM Plex Sans", sans-serif; }
h1, h2, h3, strong { font-family: "Bricolage Grotesque", sans-serif; font-weight: 700; letter-spacing: -.02em; line-height: 1.1; }
h1 { font-size: 36px; margin: 0; } h2 { font-size: 22px; margin: 0; } h3 { font-size: 20px; margin: 32px 0 4px; }
p { margin: 0; color: var(--soft); }
.today { margin: 8px 0 24px; font-size: 18px; } .today b { color: var(--ink); }
.grid { display: grid; gap: 24px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); margin-bottom: 24px; }
section, details { min-width: 0; border: 2px solid var(--ink); border-radius: 12px; box-shadow: 0 5px 0 var(--ink); padding: 20px 24px; }
.alert { background: var(--bad); margin-bottom: 24px; } .alert p { color: var(--ink); }
.now { display: flex; align-items: center; gap: 12px; } .now strong { font-size: 64px; color: var(--ink); }
em { font-style: normal; font-size: 15px; font-weight: 600; color: var(--ink); background: var(--faint); border-radius: 99px; padding: 3px 12px; } em.up { background: var(--good); } em.down { background: var(--bad); }
.columns { display: flex; gap: 10px; height: 190px; margin: 12px 0; }
.columns div { flex: 1; max-width: 72px; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; text-align: center; font-size: 14px; }
.columns b { font-weight: 600; } .columns span { color: var(--soft); font-size: 13px; border-top: 2px solid var(--ink); margin: 0 -5px; padding-top: 4px; white-space: nowrap; }
.columns i { flex: none; height: calc((100% - 46px) * var(--n)); /* the labels take 46px */ background: var(--then); border: 2px solid var(--ink); border-bottom: 0; border-radius: 6px 6px 0 0; } .columns div:last-child i { background: var(--now); } .columns div:hover i { background: var(--ink); }
ol { list-style: none; margin: 16px 0 0; padding: 0; display: grid; gap: 12px; }
li { display: grid; grid-template-columns: 1fr auto; gap: 2px 16px; } li span { min-width: 0; overflow-wrap: anywhere; } li b { font-weight: 600; font-variant-numeric: tabular-nums; }
li i { grid-column: 1 / -1; height: 12px; background: var(--then); border: 2px solid var(--ink); border-radius: 0 6px 6px 0; }
small { font-size: 14px; color: var(--soft); white-space: nowrap; }
summary { cursor: pointer; font-weight: 600; } details p { max-width: 70ch; font-size: 15px; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; table-layout: fixed; } th:nth-child(2) { width: 130px; } th:nth-child(n + 3) { width: 100px; } th { font-weight: 400; font-size: 14px; color: var(--soft); }
th, td { text-align: right; padding: 8px 0 8px 16px; border-top: 1px solid var(--faint); font-variant-numeric: tabular-nums; } th { border: 0; padding-bottom: 0; } td:first-child { text-align: left; padding-left: 0; overflow-wrap: anywhere; }
td .columns { height: 32px; gap: 3px; margin: 0; justify-content: flex-end; } td .columns div { max-width: 12px; } td .columns :is(b, span) { display: none; } td .columns i { height: calc(100% * var(--n)); border-width: 1px; border-radius: 2px 2px 0 0; }
@media (max-width: 480px) { section, details { padding: 16px; } .now strong { font-size: 52px; } .columns { gap: 6px; } .columns span { font-size: 11px; } th:nth-child(2) { width: 84px; } th:nth-child(n + 3) { width: 64px; } td .columns { gap: 2px; } }
</style>
<h1>Lofting’s numbers</h1>
<p class="today">Today so far: <b>${count(so.visits ?? 0, 'visit')}</b>, <b>${count(so.clicks ?? 0, 'install click')}</b>, <b>${count(so.worked ?? 0, 'copy', 'copies')}</b>. Below, each bar is a week, or a month where the title says so, and yellow is the latest.</p>
${down.length ? `<section class="alert">${down.map((f) => `<p>${esc(title(f.name))} failed on ${esc(date(f.last))}: ${esc(f.reason)}.</p>`).join('')}</section>` : ''}
<div class="grid">${tiles.filter((t) => t.all.length).map(tile).join('\n')}</div>
${soon.map(([per, all]) => `<p class="today">Waiting for a first full ${per}: ${esc(all.map((t) => t.title.toLowerCase().replace('ai', 'AI') + (t.so ? ` (${t.so})` : '')).join(', '))}.</p>`).join('\n')}
<div class="grid">${lists.map(([name, all]) => `<section><h2>${name}</h2><p>Last 28 days</p>${rows(all)}</section>`).join('\n')}</div>
<details><summary>Everything else</summary>
${everything || '<p>Nothing yet.</p>'}
${failing.length || missing.length ? `<h3>Failed or not connected</h3>${[...failing.map((f) => `${title(f.name)} failed on ${f.days.join(', ')}: ${f.reason}`), ...missing.map((m) => `Not connected: ${m.what}, which needs ${m.needs.join(' and ')}`)].map((t) => `<p>${esc(t)}.</p>`).join('')}` : ''}
<h3>How it’s counted</h3>
<p>A day runs from midnight to midnight UTC. Other sites are asked once a day, at 6:00. A visit isn’t a person: a reload or a new tab counts again. AI tools go by the name they give, which anyone can fake. The people using it each week and month are browsers: the extension says when a copy is its browser’s first since Monday or since the 1st, and nothing that tells one browser from another.</p>
</details>
</html>
`;
}
