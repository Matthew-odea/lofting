// Google searches that showed lofting.dev, for the private stats page: how often, clicks and position, each day, by page and by
// query, from the Search Console API. Reads as hello@lofting.dev, who gave our own Google app ("Lofting search stats", in the Google
// Cloud project lofting-search-stats) leave to view Search Console and nothing else. The Worker secret GOOGLE_SIGN_IN holds that
// app's client_id and client_secret and the refresh_token, as JSON. It's also in the login keychain, as "Google sign-in: Search
// Console read-only, hello@lofting.dev (Lofting)". Keep the app "In production": while it's in "Testing", Google ends a sign-in
// after 7 days.
//
// A name is `impressions`, `clicks` or `position` for the whole day, or that with `|page|/html-to-figma/` or `|query|the words`
// after it (split on the first two bars: a query can hold one). Google leaves rare queries out, so they add up to less than the day.
// `google-ai` is the part of `google` shown in Google's AI features; Google gives no queries or positions for it.
const SITE = 'sc-domain:lofting.dev';

async function json(res, who) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${who} answered ${res.status}: ${body.error_description ?? body.error?.message ?? 'no reason given'}`);
  return body;
}

async function token(signIn) {
  const body = new URLSearchParams({ ...JSON.parse(signIn), grant_type: 'refresh_token' });
  return (await json(await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body }), 'Google sign-in')).access_token;
}

// Rows for the metrics table. Addresses that differ only by http or www are one page here, so they are added up, with position
// averaged by impressions. No position is written where the source gives none.
export function metrics(source, found) {
  const sums = new Map();
  for (const { day, about = '', clicks, impressions, position } of found) {
    const sum = sums.get(day + about) ?? { day, about, clicks: 0, impressions: 0, places: 0 };
    sum.clicks += clicks;
    sum.impressions += impressions;
    sum.places += position * impressions;
    sums.set(day + about, sum);
  }
  return [...sums.values()].flatMap(({ day, about, clicks, impressions, places }) => [
    { day, source, name: `impressions${about}`, value: impressions },
    { day, source, name: `clicks${about}`, value: clicks },
    ...(places > 0 ? [{ day, source, name: `position${about}`, value: places / impressions }] : []),
  ]);
}

export const page = (url) => `|page|${new URL(url).pathname}`;

// Google finishes a day's numbers two or three days later, so each run reads the last 10 days again.
export async function google(env, days = 10) {
  const authorization = `Bearer ${await token(env.GOOGLE_SIGN_IN)}`;
  const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  const read = async (by, scope) => {
    const res = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ startDate: day(days), endDate: day(0), dimensions: ['DATE', ...(by ? [by] : [])], scope, rowLimit: 25000 }),
    });
    const { rows = [] } = await json(res, 'Search Console');
    return rows.map(({ keys: [day, key], ...row }) => ({ ...row, day, about: by === 'PAGE' ? page(key) : by && `|query|${key}` }));
  };
  const [all, pages, queries, ai, aiPages] = await Promise.all([read(), read('PAGE'), read('QUERY'), read(undefined, 'GENERATIVE_AI'), read('PAGE', 'GENERATIVE_AI')]);
  return [...metrics('google', [...all, ...pages, ...queries]), ...metrics('google-ai', [...ai, ...aiPages])];
}
