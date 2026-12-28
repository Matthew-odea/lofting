// node site/google.test.mjs: Google is asked to sign in with the refresh token, and its answers become the right rows. The answers
// follow the API's published schema with made-up numbers.
import assert from 'node:assert/strict';
import { google } from './google.mjs';

const signIn = { client_id: 'an-id', client_secret: 'a-secret', refresh_token: 'a-refresh-token' };
const env = { GOOGLE_SIGN_IN: JSON.stringify(signIn) };

const answers = {
  'OVERALL DATE': [{ keys: ['2026-01-05'], clicks: 2, impressions: 40, ctr: 0.05, position: 12.5 }],
  'OVERALL DATE,PAGE': [
    { keys: ['2026-01-05', 'https://lofting.dev/features/'], clicks: 1, impressions: 30, ctr: 0.03, position: 10 },
    { keys: ['2026-01-05', 'http://www.lofting.dev/features/'], clicks: 1, impressions: 10, ctr: 0.1, position: 20 },
  ],
  'OVERALL DATE,QUERY': [{ keys: ['2026-01-05', 'html | figma'], clicks: 0, impressions: 3, ctr: 0, position: 8 }],
  'GENERATIVE_AI DATE': [{ keys: ['2026-01-05'], clicks: 1, impressions: 6, ctr: 0.17 }],
};
const asked = [];
globalThis.fetch = async (url, { headers, body }) => {
  if (url === 'https://oauth2.googleapis.com/token') {
    assert.deepEqual(Object.fromEntries(body), { ...signIn, grant_type: 'refresh_token' });
    return Response.json({ access_token: 'a-token', expires_in: 3599, token_type: 'Bearer' });
  }
  assert.equal(url, 'https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Alofting.dev/searchAnalytics/query');
  assert.equal(headers.authorization, 'Bearer a-token');
  const query = JSON.parse(body);
  asked.push(query);
  const rows = answers[`${query.scope ?? 'OVERALL'} ${query.dimensions}`];
  return Response.json(rows ? { rows, responseAggregationType: 'BY_PAGE' } : { responseAggregationType: 'BY_PAGE' }); // no rows key when there's nothing
};

const row = (source, name, value) => ({ day: '2026-01-05', source, name, value });
assert.deepEqual(await google(env), [
  row('google', 'impressions', 40),
  row('google', 'clicks', 2),
  row('google', 'position', 12.5),
  row('google', 'impressions|page|/features/', 40), // http and www added up, position weighted
  row('google', 'clicks|page|/features/', 2),
  row('google', 'position|page|/features/', 12.5),
  row('google', 'impressions|query|html | figma', 3),
  row('google', 'clicks|query|html | figma', 0),
  row('google', 'position|query|html | figma', 8),
  row('google-ai', 'impressions', 6), // no position
  row('google-ai', 'clicks', 1),
]);
assert.equal((Date.parse(asked[0].endDate) - Date.parse(asked[0].startDate)) / 864e5, 10);

globalThis.fetch = async (url) => (url.includes('oauth2') ? Response.json({ access_token: 'a-token' }) : Response.json({ error: { code: 403, message: 'no access to the property' } }, { status: 403 }));
await assert.rejects(google(env), /Search Console answered 403: no access to the property/);
globalThis.fetch = async () => Response.json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, { status: 400 });
await assert.rejects(google(env), /^Error: Google sign-in answered 400: Token has been expired or revoked.$/);
console.log('ok (google.mjs)');
