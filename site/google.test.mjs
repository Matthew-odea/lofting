// node site/google.test.mjs: the sign-in Google gets is signed as it asks, and its answers become the right rows. The answers
// follow the API's published schema with made-up numbers.
import assert from 'node:assert/strict';
import { google } from './google.mjs';

const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64').replace(/.{64}/g, '$&\n')}\n-----END PRIVATE KEY-----\n`;
const env = { GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'reader@example.iam.gserviceaccount.com', private_key: pem }) };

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
let signIn;
globalThis.fetch = async (url, { headers, body }) => {
  if (url === 'https://oauth2.googleapis.com/token') {
    signIn = body.get('assertion').split('.');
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

const [head, claims, signature] = signIn;
const read = (part) => JSON.parse(Buffer.from(part, 'base64url'));
assert.deepEqual(read(head), { alg: 'RS256', typ: 'JWT' });
const { iat, exp, ...rest } = read(claims);
assert.deepEqual(rest, { iss: 'reader@example.iam.gserviceaccount.com', scope: 'https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token' });
assert.equal(exp - iat, 3600);
assert.match(signature, /^[\w-]+$/);
assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, Buffer.from(signature, 'base64url'), new TextEncoder().encode(`${head}.${claims}`)));

globalThis.fetch = async (url) => (url.includes('oauth2') ? Response.json({ access_token: 'a-token' }) : Response.json({ error: { code: 403, message: 'no access to the property' } }, { status: 403 }));
await assert.rejects(google(env), /Search Console answered 403: no access to the property/);
console.log('ok (google.mjs)');
