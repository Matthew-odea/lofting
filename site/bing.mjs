// Bing searches that showed lofting.dev, for the private stats page, from the Bing Webmaster API. Names are as in google.mjs.
// The whole day's numbers are daily, without a position. Pages and queries come by the week, dated the Friday after it ends.
// The key, the Worker secret BING_API_KEY, can also change the site's Bing settings (Bing has no read-only key): only read with it.
// Bing's AI Performance report (citations in Copilot) isn't in its API.
import { metrics, page } from './google.mjs';

export async function bing(env) {
  const read = async (method, about) => {
    const res = await fetch(`https://ssl.bing.com/webmaster/api.svc/json/${method}?${new URLSearchParams({ siteUrl: 'https://lofting.dev/', apikey: env.BING_API_KEY })}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.d) throw new Error(`Bing's ${method} answered ${res.status}: ${body.Message ?? 'no reason given'}`);
    // "/Date(1794960000000)/" is midnight UTC on the day.
    return body.d.map((row) => ({
      day: new Date(Number(row.Date.match(/\d+/)[0])).toISOString().slice(0, 10),
      about: about?.(row.Query),
      clicks: row.Clicks,
      impressions: row.Impressions,
      position: row.AvgImpressionPosition,
    }));
  };
  // GetPageStats puts the page's address in Query. Each call returns every day Bing has, so there is nothing to ask for again.
  const found = await Promise.all([read('GetRankAndTrafficStats'), read('GetPageStats', page), read('GetQueryStats', (query) => `|query|${query}`)]);
  return metrics('bing', found.flat());
}
