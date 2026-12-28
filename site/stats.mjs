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
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  } });
}

const VISIT = "(kind = 'view' and source is not 'lofting.dev')"; // is not: true for an unknown source, which is null
const INSTALL_CLICK = "(kind = 'click' and detail in ('chrome', 'firefox', 'npm', 'command'))";

/** Everything /stats and the emails say, up to and including `today`. */
export async function load(env, today = todayIs()) {
  const ago = (n) => daysBefore(today, n);
  const ask = (sql, ...values) => env.DB.prepare(sql).bind(...values);
  const [events, copies, reasons, pages, sources, tools, removed, searches, metrics, failures, [began]] = (await env.DB.batch([
    ask(`select at as day, sum(${VISIT}) as visits, sum(${INSTALL_CLICK}) as clicks, sum(kind = 'install') as installs, sum(kind = 'removed') as removed,
      sum(kind = 'bot' and detail = 'answer') as answers from events where at >= ? group by at`, ago(28)),
    ask(`select at as day, sum(ok) as worked, count(*) - sum(ok) as failed, sum(not ok and coalesce(error, 'other') in ('other', 'timeout')) as broke,
      sum(ok and nth is 'first') as first, sum(ok and nth in ('few', 'many')) as again, sum(ok and nth is null) as unsaid from captures where at >= ? group by at`, ago(29)),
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
    ask("select (select min(at) from events where kind <> 'install') as visits, (select min(at) from events where kind = 'install') as installs, (select min(at) from captures where nth is not null) as copies"),
  ])).map((r) => r.results);
  return {
    today, events, copies, reasons, pages, sources, tools, removed, searches, began,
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

/** The steps from finding Lofting to coming back: { step, says, now, was }, null where nothing was being counted. */
export function path({ today, events, copies, metrics, began, removed }) {
  const [yesterday, week1, week2End, week2] = [1, 7, 8, 14].map((n) => daysBefore(today, n));
  const week = (rows, name, since) => {
    const total = (from, to) => rows.reduce((sum, r) => (r.day >= from && r.day <= to ? sum + r[name] : sum), 0);
    // Half a week before would look like growth, so only a whole one shows.
    return { now: since && since <= yesterday ? total(week1, yesterday) : null, was: since && since <= week2 ? total(week2, week2End) : null };
  };
  const seen = metrics.filter((m) => ['google', 'bing'].includes(m.source) && m.name === 'impressions').map((m) => ({ source: m.source, ...figure(m, metrics) })).filter((f) => f.last >= week1);
  // Named, as with only one of them connected a low count would read as nobody finding us.
  const engines = ['google', 'bing'].filter((e) => seen.some((f) => f.source === e)).map((e) => ({ google: 'Google', bing: 'Bing' })[e]).join(' or ');
  const unsaid = week(copies, 'unsaid', '0').now;
  return [
    { step: 'Shown in search', in: engines, says: !seen.length ? 'Google and Bing aren’t connected yet.'
      : `Times ${engines} listed a lofting.dev page. ${seen.length > 1 ? 'They run' : 'It runs'} a few days behind, so this is the last 7 days ${seen.length > 1 ? 'they have' : 'it has'}.${seen.length > 1 ? '' : ` ${engines === 'Bing' ? 'Google' : 'Bing'} isn’t connected yet, so its searches are missing.`}`, now: seen.length ? seen.reduce((sum, f) => sum + f.now, 0) : null, was: seen.some((f) => f.was != null) ? seen.reduce((sum, f) => sum + (f.was ?? 0), 0) : null },
    { step: 'Read by an AI tool', says: 'Times ChatGPT, Claude or another assistant opened a page to answer someone.', ...week(events, 'answers', began.visits) },
    { step: 'Visited', says: 'Visits, not people: a reload or a new tab counts again.', ...week(events, 'visits', began.visits) },
    { step: 'Clicked install', says: 'Clicks through to the Chrome or Firefox store or to npm, and commands copied.', ...week(events, 'clicks', began.visits) },
    { step: 'Installed', says: 'Extensions added. Some of Chrome’s are automated, so trust its weekly users further down.', ...week(events, 'installs', began.installs) },
    { step: 'Made a first copy', says: `The first copy in a browser.${unsaid ? ` ${unsaid} more came from the command line or versions before 0.3.8, which don’t say if it was the first.` : ''}`, ...week(copies, 'first', began.copies) },
    { step: 'Came back', says: 'Copies by someone who had copied before, which can be minutes earlier.', ...week(copies, 'again', began.copies) },
    { step: 'Removed it', says: removed.length ? `Reasons in the last 28 days: ${removed.map((r) => `${r.reason} (${r.month})`).join(', ')}.` : 'Extensions removed.', ...week(events, 'removed', began.installs) },
  ];
}

export const REASONS = {
  blocked: 'The browser lets no extension copy that page: its own pages, the store, a PDF',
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

// The first column is words, the rest numbers. A cell is text, or [text, small print under it].
const table = (heads, rows) => `<div class="scroll"><table>${heads.some(Boolean) ? `<thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.map((r) => `<tr>${r.map((c) => (Array.isArray(c) ? `<td>${esc(c[0])}<small>${esc(c[1])}</small></td>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

// Across in percentages and down in pixels, so a chart fits any width without stretching its text. Pointing at a day names its numbers,
// except on the small ones: that was half the page's work, and the free plan allows 10 ms of processor time a page.
// series: [{ name, colour, values }], one value a day, null where there is none. columns stacks them; otherwise each is a line.
function chart({ days, series, columns = false, small = false, says }) {
  const height = small ? 104 : 170;
  const plot = height - 38;
  const most = Math.max(1, ...days.map((_, i) => (columns ? series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0) : Math.max(...series.map((s) => s.values[i] ?? 0)))));
  const power = 10 ** Math.floor(Math.log10(most));
  const top = [1, 2, 4, 5, 10].map((n) => n * power).find((n) => n >= most);
  const slot = 100 / days.length;
  const pc = (n) => `${Math.round(n * 100) / 100}%`;
  const tall = (v) => (v / top) * plot;
  const marks = columns
    ? days.map((_, i) => {
      let under = 0;
      return series.map((s) => {
        const v = s.values[i] ?? 0;
        if (!v) return '';
        const gap = under ? 2 : 0; // a sliver of background between the two parts
        const high = Math.max(2, tall(v) - gap);
        const y = plot - tall(under) - gap - high;
        under += v;
        return `<rect class="${s.colour}" x="${pc((i + 0.12) * slot)}" width="${pc(slot * 0.76)}" y="${y.toFixed(1)}" height="${high.toFixed(1)}" rx="2"/>`;
      }).join('');
    }).join('')
    : series.map((s) => {
      const points = s.values.flatMap((v, i) => (v == null ? [] : [[i + 0.5, plot - tall(v)]]));
      const [x, y] = points.at(-1) ?? [];
      return `<svg class="line" width="100%" height="${plot}" viewBox="0 0 ${days.length} ${plot}" preserveAspectRatio="none"><polyline class="${s.colour}" points="${points.map(([px, py]) => `${px},${py.toFixed(1)}`).join(' ')}"/></svg>${points.length ? `<circle class="${s.colour}" cx="${pc(x * slot)}" cy="${y.toFixed(1)}" r="4"/>` : ''}`;
    }).join('');
  const tip = (i) => `${date(days[i])}: ${series.map((s) => (series.length > 1 ? `${amount(s.values[i])} ${s.name}` : amount(s.values[i]))).join(', ')}`;
  return `<svg class="chart" width="100%" height="${height}" role="img" aria-label="${esc(says)}">
<line class="grid" x2="100%" y1="18" y2="18"/><line class="base" x2="100%" y1="${plot + 18}" y2="${plot + 18}"/><text y="12">${amount(top)}</text>
<text y="${height - 4}">${date(days[0])}</text><text x="100%" y="${height - 4}" class="end">${date(days.at(-1))}</text>
<svg y="18" width="100%" height="${plot}" class="plot">${marks}</svg>
${small ? '' : days.map((_, i) => `<g class="day"><rect x="${pc(i * slot)}" y="18" width="${pc(slot)}" height="${plot}"/><text x="100%" y="12" class="end">${esc(tip(i))}</text></g>`).join('')}</svg>`;
}
const legend = (series) => `<p class="legend">${series.map((s) => `<span><i class="${s.colour}"></i>${esc(s.name)}</span>`).join('')}</p>`;
const byDay = (days, series) => `<details><summary>The numbers by day</summary>${table(['Day', ...series.map((s) => s.name)], days.map((d, i) => [date(d), ...series.map((s) => amount(s.values[i]))]).reverse())}</details>`;
const daysTo = (last, n) => Array.from({ length: n }, (_, i) => daysBefore(last, n - 1 - i));

function render(data) {
  const { today, events, copies, metrics, failures, missing, tools } = data;
  const yesterday = daysBefore(today, 1);
  const month = daysTo(yesterday, 28);
  const on = (rows, name, since = '0') => { const found = new Map(rows.map((r) => [r.day, r[name]])); return (d) => found.get(d) ?? (since && d >= since ? 0 : null); };
  const so = { ...events.find((r) => r.day === today), ...copies.find((r) => r.day === today) };

  const cloudflare = metrics.find((m) => m.source === 'cloudflare' && m.name === 'visits')?.days ?? {};
  const visits = [{ name: 'counted here', colour: 'a', values: month.map(on(events, 'visits', data.began.visits)) }, { name: 'by Cloudflare', colour: 'b', values: month.map((d) => cloudflare[d] ?? null) }].filter((s) => s.values.some((v) => v != null));
  const copied = [{ name: 'worked', colour: 'a', values: month.map(on(copies, 'worked')) }, { name: 'failed', colour: 'bad', values: month.map(on(copies, 'failed')) }];

  const FOR = { answer: 'Answering someone’s question', search: 'Building a search index', training: 'Collecting text to train on' };
  const readers = Object.values(tools.reduce((all, t) => {
    const one = (all[t.source] ??= { ...t, week: 0, month: 0, pages: [] });
    one.week += t.week;
    one.month += t.month;
    one.pages.push(`${t.page} (${t.month})`);
    return all;
  }, {})).sort((a, b) => Object.keys(FOR).indexOf(a.detail) - Object.keys(FOR).indexOf(b.detail) || b.month - a.month);

  const failing = Object.values(failures.reduce((all, f) => { (all[f.name] ??= { name: f.name, days: [] }).days.push(date(f.day)); all[f.name].reason = f.reason; all[f.name].last = f.day; return all; }, {}));
  const down = failing.filter((f) => f.last >= yesterday);
  const title = (name) => (name === 'email' ? 'The weekly email' : sourceOf(name).title);

  const elsewhere = [...new Set([...Object.keys(SOURCES), ...metrics.map((m) => m.source)])].map((source) => {
    const mine = metrics.filter((m) => m.source === source);
    if (!mine.length) return '';
    const { title: name, note = '', each } = sourceOf(source);
    const some = mine.filter((m) => Object.values(m.days).some(Boolean));
    const nothing = mine.filter((m) => !some.includes(m)).map((m) => called(m.name));
    const first = some.flatMap((m) => Object.keys(m.days)).sort()[0] ?? today;
    const days = daysTo(today, Math.min(90, Math.max(14, (Date.parse(today) - Date.parse(first)) / 864e5 + 1)));
    const series = some.map((m) => ({ name: called(m.name), colour: 'a', values: days.map((d) => m.days[d] ?? null) }));
    return `<h3>${esc(name)}</h3><p>${esc(note)}</p><div class="cards">${some.map((m, i) => {
      const { last, now, was } = figure(m, metrics);
      const daily = each?.test(m.name);
      const before = was == null ? '' : `, ${amount(was)} ${daily ? 'the 7 before' : 'a week before'}`;
      return `<figure><figcaption>${esc(called(m.name))}</figcaption><p><b>${amount(now)}</b> ${daily ? `in 7 days to ${date(last)}` : `on ${date(last)}`}${before}</p>${chart({ days, series: [series[i]], small: true, says: `${called(m.name)}, ${dates(days[0], today)}` })}</figure>`;
    }).join('')}</div>${nothing.length ? `<p>Still at zero: ${esc(nothing.join(', '))}.</p>` : ''}${some.length ? byDay(days, series) : ''}`;
  }).join('');

  const steps = path(data);

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Lofting’s numbers</title>
<link rel="icon" href="/icon.png">
<style>
:root { color-scheme: light dark; --page: #f9f9f9; --card: #fff; --ink: #191919; --soft: #666; --grid: #e7e7e7; --base: #c2c2c2; --a: #257de0; --b: #f47230; --bad: #dc3c3d; }
@media (prefers-color-scheme: dark) { :root { --page: #0b0b0b; --card: #191919; --ink: #efefef; --soft: #9c9c9c; --grid: #303030; --base: #474747; --a: #338ced; --b: #e76624; } }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 1080px; padding: 24px 16px 64px; background: var(--page); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
h1 { font-size: 28px; line-height: 1.2; margin: 0 0 8px; }
h2 { font-size: 20px; margin: 48px 0 4px; }
h3 { font-size: 16px; margin: 32px 0 0; }
p { margin: 4px 0 12px; max-width: 70ch; color: var(--soft); }
section, figure { background: var(--card); border-radius: 8px; padding: 12px 16px; margin: 0; min-width: 0; }
.two { display: grid; gap: 0 24px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); }
.cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
body > section { max-width: 760px; }
figcaption { font-weight: 600; }
figure p { font-size: 14px; margin: 0 0 8px; }
figure b { font-size: 24px; font-weight: 600; color: var(--ink); }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 8px 0 8px 16px; text-align: right; vertical-align: top; border-top: 1px solid var(--grid); font-variant-numeric: tabular-nums; }
th { border: 0; font-size: 14px; font-weight: 400; color: var(--soft); vertical-align: bottom; }
th:first-child, td:first-child { text-align: left; padding-left: 0; overflow-wrap: anywhere; }
small { display: block; font-size: 14px; color: var(--soft); max-width: 60ch; }
.path td:first-child { font-weight: 600; } .path small { font-weight: 400; } .path td:nth-child(2) { font-weight: 600; } .path th:not(:first-child) { min-width: 76px; }
/* On a phone the small print gets a row of its own under the numbers, rather than a narrow column. */
@media (max-width: 560px) {
  .path tr { display: grid; grid-template-columns: 1fr 72px 72px; border-top: 1px solid var(--grid); padding: 8px 0; } .path thead tr { border: 0; }
  .path td, .path th { border: 0; padding: 0; min-width: 0 !important; } .path td:first-child { display: contents; } .path small { grid-column: 1 / -1; order: 1; }
}
details { margin-top: 8px; } summary { cursor: pointer; color: var(--soft); font-size: 14px; } details .scroll { max-height: 320px; overflow-y: auto; }
.alert { border-left: 4px solid var(--bad); margin: 16px 0; } .alert p { color: var(--ink); margin: 0; }
.legend { display: flex; gap: 16px; font-size: 14px; margin: 0 0 8px; } .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; }
i.a { background: var(--a); } i.b { background: var(--b); } i.bad { background: var(--bad); }
.chart { display: block; overflow: visible; } .chart text { font-size: 12px; fill: var(--soft); font-variant-numeric: tabular-nums; } .chart .end { text-anchor: end; }
.plot, .line { overflow: visible; }
.grid { stroke: var(--grid); } .base { stroke: var(--base); }
rect.a, circle.a { fill: var(--a); } circle.b { fill: var(--b); } rect.bad { fill: var(--bad); } circle { stroke: var(--card); stroke-width: 2; }
polyline { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; } polyline.a { stroke: var(--a); } polyline.b { stroke: var(--b); }
.day rect { fill: transparent; } .day text { visibility: hidden; fill: var(--ink) !important; font-weight: 600; } .day:hover rect { fill: var(--ink); fill-opacity: .1; } .day:hover text { visibility: visible; }
</style>
<h1>Lofting’s numbers</h1>
<p>Today so far: ${count(so.visits ?? 0, 'visit')}, ${count(so.clicks ?? 0, 'install click')} and ${count((so.worked ?? 0) + (so.failed ?? 0), 'copy', 'copies')}. A day runs from midnight to midnight UTC. Your own visits don’t count in any browser that has opened this page.</p>
${down.length ? `<section class="alert">${down.map((f) => `<p>${esc(title(f.name))} failed on ${esc(date(f.last))}: ${esc(f.reason)}.</p>`).join('')}</section>` : ''}
<h2>From finding Lofting to coming back</h2>
<section class="path">${table(['', dates(daysBefore(today, 7), yesterday), dates(daysBefore(today, 14), daysBefore(today, 8))], steps.map((s) => [[s.step, s.says], amount(s.now), amount(s.was)]))}</section>
<p>${steps.some((s) => s.was == null) ? 'A dash means it wasn’t being counted then, or not for the whole week.' : ''}${data.began.visits > daysBefore(today, 14) ? ` Visits, clicks and AI tools have been counted since ${date(data.began.visits)}.` : ''}</p>
<div class="two">
<div><h2>Visits by day</h2><p>Cloudflare’s own count is here as a check on ours.</p><section>${visits.length ? `${legend(visits)}${chart({ days: month, series: visits, says: `Visits by day, ${dates(month[0], yesterday)}` })}${byDay(month, visits)}` : 'No visits counted yet.'}</section></div>
<div><h2>Copies by day</h2><p>From the extension and the command line. Your own copies are in here too.</p><section>${legend(copied)}${chart({ days: month, series: copied, columns: true, says: `Copies by day, ${dates(month[0], yesterday)}` })}${byDay(month, copied)}</section></div>
</div>
<h2>Why copies failed</h2>
<section>${data.reasons.length ? table(['', '7\u00a0days', '28\u00a0days'], data.reasons.map((r) => [REASONS[r.error] ?? r.error, amount(r.week), amount(r.month)])) : 'No copy failed in the last 28 days.'}</section>
<div class="two">
<div><h2>Pages</h2><p>How often each was opened, and the install clicks on it. The 15 opened most.</p><section>${data.pages.length ? table(['', '7\u00a0days', '28\u00a0days', 'Install clicks, 28\u00a0days'], data.pages.map((p) => [p.page, amount(p.week), amount(p.month), amount(p.clicks)])) : 'No page counted yet.'}</section></div>
<div><h2>Where visits come from</h2><p>The site that linked here, or the name in a tagged link. The 15 that sent most.</p><section>${data.sources.length ? table(['', '7\u00a0days', '28\u00a0days'], data.sources.map((s) => [s.source ?? 'Unknown: typed, bookmarked, or an app that doesn’t say', amount(s.week), amount(s.month)])) : 'No visit counted yet.'}</section></div>
</div>
<h2>AI tools and search engines reading the site</h2>
<p>Each time one opened a page. They go by the name they give, which anyone can fake.</p>
<section class="path">${readers.length ? table(['', '7\u00a0days', '28\u00a0days'], readers.map((r) => [[r.source, `${FOR[r.detail] ?? r.detail}: ${r.pages.slice(0, 4).join(', ')}${r.pages.length > 4 ? ` and ${r.pages.length - 4} more` : ''}`], amount(r.week), amount(r.month)])) : 'None counted yet.'}</section>
${data.searches.length ? `<h2>Searches that showed Lofting</h2><p>In the last 28 days. Rare searches are left out by Google, so these don’t add up to its total. Position 1 is the top result.</p>
<section>${table(['', 'Shown', 'Clicked', 'Position'], data.searches.map((s) => [[s.words, sourceOf(s.source).title], amount(s.shown), amount(s.clicks), amount(s.position)]))}</section>` : ''}
<h2>Numbers from elsewhere</h2>
<p>Asked for once a day, at 6:00 UTC, and kept for good. The lines show up to 90 days.</p>
${elsewhere || '<section>Nothing yet.</section>'}
<h2>What failed or isn’t connected</h2>
<section class="path">${failing.length || missing.length ? table([''], [...failing.map((f) => [[title(f.name), `Failed on ${f.days.join(', ')}: ${f.reason}`]]), ...missing.map((m) => [[m.what, `Not connected: needs the secret${m.needs.length > 1 ? 's' : ''} ${m.needs.join(' and ')}`]])]) : 'Everything is connected, and nothing has failed in the last 28 days.'}</section>
</html>
`;
}
