// Sends the packed extension to the Chrome Web Store and Firefox Add-ons for review, for release.mjs --upload. Each asks
// the store first, so a version already there isn't sent twice. Opera is still by hand (extension/store/listing.md).
//   Chrome:  https://developer.chrome.com/docs/webstore/using-api (v2), signed in as a service account
//   Firefox: https://mozilla.github.io/addons-server/topics/api/addons.html
import { createHmac, createSign, randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';

// The login keychain's entries, and what goes in each.
export const KEYS = {
  chromeKey: ['Chrome Web Store: service account key (Lofting)', "the service account's JSON key file, in base64"],
  chromePublisher: ['Chrome Web Store: publisher ID (Lofting)', "from the developer dashboard, Publisher > Settings"],
  firefoxKey: ['Firefox Add-ons: API key (Lofting)', '"JWT issuer" at https://addons.mozilla.org/developers/addon/api/key/'],
  firefoxSecret: ['Firefox Add-ons: API secret (Lofting)', '"JWT secret" on the same page'],
};

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const seconds = () => Math.floor(Date.now() / 1000);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// The answer as JSON. An error carries what the store said, never the request, which holds the sign-in.
async function call(what, url, options, allowed = []) {
  const r = await fetch(url, options);
  if (allowed.includes(r.status)) return null;
  const text = await r.text();
  if (!r.ok) throw new Error(`${what}: ${r.status} ${text.slice(0, 1000)}`);
  return text ? JSON.parse(text) : {};
}
async function settled(ask, done, every) {
  for (let i = 0; i < 120; i++) {
    const got = await ask();
    if (done(got)) return got;
    await pause(every);
  }
  throw new Error('The store is still working on the upload. Run this again later.');
}

export async function chrome(version, zip, { chromeKey, chromePublisher }, every = 5000) {
  const { client_email: iss, private_key: key, token_uri: aud } = JSON.parse(Buffer.from(chromeKey, 'base64').toString());
  const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss, aud, scope: 'https://www.googleapis.com/auth/chromewebstore', iat: seconds(), exp: seconds() + 3600 })}`;
  const assertion = `${claim}.${createSign('RSA-SHA256').update(claim).sign(key, 'base64url')}`;
  const { access_token: token } = await call('Google sign-in', aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const headers = { authorization: `Bearer ${token}` };
  const item = `v2/publishers/${chromePublisher}/items/bmjakekghfkgkamicoldfpnbkopfdfli`;
  const api = 'https://chromewebstore.googleapis.com';
  const status = () => call('Chrome Web Store status', `${api}/${item}:fetchStatus`, { headers });
  const now = await status();
  const there = [now.submittedItemRevisionStatus, now.publishedItemRevisionStatus].find((r) => !['REJECTED', 'CANCELLED'].includes(r?.state) && r?.distributionChannels?.some((c) => c.crxVersion === version));
  if (there) return `already there (${there.state})`;
  let { uploadState } = await call('Chrome Web Store upload', `${api}/upload/${item}:upload`, { method: 'POST', headers, body: await openAsBlob(zip) });
  if (/IN_PROGRESS$/.test(uploadState)) uploadState = (await settled(status, (s) => !/IN_PROGRESS$/.test(s.lastAsyncUploadState), every)).lastAsyncUploadState;
  if (uploadState !== 'SUCCEEDED') throw new Error(`Chrome Web Store upload: ${uploadState}`);
  return (await call('Chrome Web Store publish', `${api}/${item}:publish`, { method: 'POST', headers })).state;
}

export async function firefox(version, zip, source, { firefoxKey, firefoxSecret }, every = 5000) {
  const headers = () => { // each request needs its own, good for five minutes at most
    const claim = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: firefoxKey, jti: randomUUID(), iat: seconds(), exp: seconds() + 240 })}`;
    return { authorization: `JWT ${claim}.${createHmac('sha256', firefoxSecret).update(claim).digest('base64url')}` };
  };
  const form = (fields) => Object.entries(fields).reduce((f, [k, v]) => (f.append(k, ...[v].flat()), f), new FormData());
  const api = 'https://addons.mozilla.org/api/v5/addons';
  const versions = `${api}/addon/lofting/versions/`;
  const there = await call('Firefox Add-ons version', `${versions}v${version}/`, { headers: headers() }, [404]);
  if (!there) {
    const { uuid } = await call('Firefox Add-ons upload', `${api}/upload/`, { method: 'POST', headers: headers(), body: form({ channel: 'listed', upload: [await openAsBlob(zip), 'lofting.zip'] }) });
    const checked = await settled(() => call('Firefox Add-ons validation', `${api}/upload/${uuid}/`, { headers: headers() }), (u) => u.processed, every);
    if (!checked.valid) throw new Error(`Firefox Add-ons refused the package: ${(checked.validation?.messages ?? []).filter((m) => m.type === 'error').map((m) => m.message).join('; ')}`);
    // MIT each time: Firefox keeps a licence per version. The source is for its reviewers, as capture.js is bundled.
    await call('Firefox Add-ons new version', versions, { method: 'POST', headers: headers(), body: form({ upload: uuid, license: 'MIT', source: [await openAsBlob(source), 'source.zip'] }) });
  }
  await call('Firefox Add-ons notes', `${versions}v${version}/`, { method: 'PATCH', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify({ approval_notes: "How to rebuild the bundled scripts is in the source's BUILD.txt. The innerHTML warnings: the capture rewrites the clicked tab's icons and form controls so Figma can draw them." }) });
  return there ? 'already there' : 'waiting for review';
}
