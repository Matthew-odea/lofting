// node site/bing.test.mjs: Bing's answers become the right rows. The answers were recorded on 28 Dec 2026, then their numbers and
// queries replaced with made-up ones.
import assert from 'node:assert/strict';
import { bing } from './bing.mjs';

const answers = {
  GetRankAndTrafficStats: [
    { __type: 'RankAndTrafficStats:#Microsoft.Bing.Webmaster.Api', Clicks: 1, Date: '/Date(1767571200000)/', Impressions: 9 },
    { __type: 'RankAndTrafficStats:#Microsoft.Bing.Webmaster.Api', Clicks: 0, Date: '/Date(1767657600000)/', Impressions: 0 },
  ],
  GetPageStats: [{ __type: 'QueryStats:#Microsoft.Bing.Webmaster.Api', AvgClickPosition: -1, AvgImpressionPosition: 4, Clicks: 0, Date: '/Date(1767916800000)/', Impressions: 5, Query: 'http://lofting.dev/' }],
  GetQueryStats: [{ __type: 'QueryStats:#Microsoft.Bing.Webmaster.Api', AvgClickPosition: 2, AvgImpressionPosition: 3, Clicks: 1, Date: '/Date(1767916800000)/', Impressions: 5, Query: 'copy a page' }],
};
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(url);
  assert.deepEqual([...searchParams], [['siteUrl', 'https://lofting.dev/'], ['apikey', 'a-key']]);
  return Response.json({ d: answers[pathname.split('/').pop()] });
};

const row = (day, name, value) => ({ day, source: 'bing', name, value });
assert.deepEqual(await bing({ BING_API_KEY: 'a-key' }), [
  row('2026-01-05', 'impressions', 9),
  row('2026-01-05', 'clicks', 1),
  row('2026-01-06', 'impressions', 0),
  row('2026-01-06', 'clicks', 0),
  row('2026-01-09', 'impressions|page|/', 5),
  row('2026-01-09', 'clicks|page|/', 0),
  row('2026-01-09', 'position|page|/', 4),
  row('2026-01-09', 'impressions|query|copy a page', 5),
  row('2026-01-09', 'clicks|query|copy a page', 1),
  row('2026-01-09', 'position|query|copy a page', 3),
]);

globalThis.fetch = async () => Response.json({ ErrorCode: 3, Message: 'ERROR!!! InvalidApiKey' }, { status: 400 });
await assert.rejects(bing({ BING_API_KEY: 'a-key' }), /^Error: Bing's GetRankAndTrafficStats answered 400: ERROR!!! InvalidApiKey$/);
console.log('ok (bing.mjs)');
