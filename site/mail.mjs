// The emails about lofting.dev/stats, sent after each day's collecting (daily.mjs): the week in plain sentences on a Monday, and
// on any other day a short one, only if a source has failed three days running or yesterday's copies broke far more than usual.
// Sent with Cloudflare's send_email binding, which is free to an address verified under Email Routing. The address is the secret
// STATS_EMAIL, as this repo is public. weekly() and alert() only write the text, so the tests need send nothing.
import { daysBefore, fail, todayIs } from './daily.mjs';
import { amount, called, count, date, dates, figure, load, path, REASONS, SOURCES } from './stats.mjs';

const title = (name) => SOURCES[name]?.title ?? name;
const add = (rows, name) => rows.reduce((sum, r) => sum + r[name], 0);
const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join());

/** Yesterday's copies in a sentence, if far more broke than usual. Someone stopping a copy, or trying a page the browser protects, isn't Lofting breaking. */
export function broken({ today, copies }) {
  const yesterday = daysBefore(today, 1);
  const { broke = 0, worked = 0, failed = 0 } = copies.find((r) => r.day === yesterday) ?? {};
  const before = copies.filter((r) => r.day < yesterday && r.day >= daysBefore(yesterday, 28));
  const share = (bad, good) => (bad ? bad / (bad + good) : 0);
  const usual = share(add(before, 'broke'), add(before, 'worked'));
  if (!worked && failed >= 5) return `None of the ${failed} copies tried on ${date(yesterday)} worked.`;
  if (broke < 3 || share(broke, worked) < Math.max(0.25, 3 * usual)) return null;
  return `${count(broke, 'copy', 'copies')} broke on ${date(yesterday)} and ${worked} worked. In the four weeks before, ${add(before, 'broke')} broke and ${add(before, 'worked')} worked.`;
}

// The sources that failed in the last week: { name, days, reason, running }, running being how many days in a row up to today.
function failing({ today, failures }) {
  const recent = failures.filter((f) => f.day > daysBefore(today, 7));
  return [...new Set(recent.map((f) => f.name))].map((name) => {
    const days = [...new Set(recent.filter((f) => f.name === name).map((f) => f.day))];
    let running = 0;
    while (days.includes(daysBefore(today, running))) running++;
    return { name, days, running, reason: recent.findLast((f) => f.name === name).reason };
  });
}

/** The email for a day that isn't a Monday, or null when there is nothing to say. A source is told of once, on its third day. */
export function alert(data) {
  const copies = broken(data);
  const sources = failing(data).filter((f) => f.running === 3);
  if (!copies && !sources.length) return null;
  return {
    subject: copies ? 'Lofting: copies are failing' : `Lofting: no numbers from ${list(sources.map((f) => title(f.name)))} for three days`,
    text: [
      copies && `${copies} The reasons are on https://lofting.dev/stats`,
      ...sources.map((f) => `${title(f.name)} has given no numbers for three days running. The last try said: ${f.reason}.\nYou won't be told again about this until it has worked once; Monday's email will still mention it.`),
    ].filter(Boolean).join('\n\n') + '\n',
  };
}

/** Monday's email. */
export function weekly(data) {
  const { today, metrics, reasons, sources, missing } = data;
  const steps = Object.fromEntries(path(data).map((s) => [s.step, s]));
  const line = (step, one, many) => {
    const { now, was } = steps[step];
    return now == null ? null : `${count(now, one, many)}${was == null ? '' : `, ${amount(was)} the week before`}.`;
  };
  const visited = sources.filter((s) => s.source && s.week).sort((a, b) => b.week - a.week).slice(0, 3).map((s) => `${s.source} (${s.week})`);
  const changed = metrics.filter((m) => m.source !== 'cloudflare' && !/clone/.test(m.name)) // clones are mostly automated: /stats has them
    .map((m) => ({ ...m, ...figure(m, metrics) })).filter((m) => m.was != null && amount(m.now) !== amount(m.was) && m.last > daysBefore(today, 7));
  const failedCopies = reasons.filter((r) => r.week).map((r) => `  ${r.week}: ${REASONS[r.error] ?? r.error}`);
  const stopped = [
    ...failing(data).map((f) => `${title(f.name)} failed on ${list(f.days.map(date))}. It said: ${f.reason}.`),
    ...metrics.filter((m) => m.name !== 'position').reduce((quiet, m) => { // a source that neither failed nor gave anything new
      const last = Object.keys(m.days).sort().at(-1);
      const other = quiet.find((q) => q.source === m.source);
      if (other) other.last = other.last > last ? other.last : last; else quiet.push({ source: m.source, last });
      return quiet;
    }, []).filter((q) => q.last < daysBefore(today, 7)).map((q) => `${title(q.source)} has given nothing new since ${date(q.last)}.`),
    broken(data),
  ].filter(Boolean);
  const part = (heading, lines) => { const said = lines.filter(Boolean); return said.length ? `${heading}\n${said.join('\n')}` : null; };
  const week = dates(daysBefore(today, 7), daysBefore(today, 1));
  return {
    subject: `Lofting, ${week}: ${count(steps.Visited.now ?? 0, 'visit')}, ${count(steps['Clicked install'].now ?? 0, 'install click')}, ${count(steps['Made a first copy'].now ?? 0, 'first copy', 'first copies')}`,
    text: [
      `Lofting from ${week}.`,
      part('FOUND', [
        line('Shown in search', `time shown in ${steps['Shown in search'].in}`, `times shown in ${steps['Shown in search'].in}`),
        line('Read by an AI tool', 'page opened by an AI tool to answer someone', 'pages opened by an AI tool to answer someone'),
      ]),
      part('VISITED', [line('Visited', 'visit to lofting.dev', 'visits to lofting.dev'), visited.length && `Most came from ${list(visited)}.`]),
      part('CLICKED INSTALL', [line('Clicked install', 'click to a store or npm, or command copied', 'clicks to a store or npm, or commands copied'), line('Installed', 'extension added')]),
      part('COPIED', [
        line('Made a first copy', 'first copy', 'first copies'),
        line('Came back', 'copy by someone who had copied before', 'copies by someone who had copied before'),
        line('Removed it', 'extension removed', 'extensions removed'),
        failedCopies.length && `Copies that failed:\n${failedCopies.join('\n')}`,
      ]),
      part('CHANGED ELSEWHERE', changed.length ? changed.map((m) => `${title(m.source)}, ${called(m.name)}: ${amount(m.now)}, was ${amount(m.was)}${m.source === 'npm' ? ' (bots included)' : ''}`) : ['Nothing.']),
      part('STOPPED WORKING', stopped.length ? stopped : ['Nothing.']),
      part('NOT CONNECTED YET', missing.map((m) => `${m.what}: needs ${m.needs.join(' and ')}`)),
      'The charts: https://lofting.dev/stats',
    ].filter(Boolean).join('\n\n') + '\n',
  };
}

/** Sends today's email, if there is one to send. A send that fails is kept for /stats to show. */
export async function mail(env, today = todayIs()) {
  if (!env.STATS_EMAIL) return;
  try {
    const data = await load(env, today);
    const message = new Date(today).getUTCDay() === 1 ? weekly(data) : alert(data);
    if (message) await env.EMAIL.send({ to: env.STATS_EMAIL, from: { email: 'numbers@lofting.dev', name: 'Lofting numbers' }, ...message });
  } catch (error) {
    await fail(env, 'email', error, ['STATS_EMAIL']);
  }
}
