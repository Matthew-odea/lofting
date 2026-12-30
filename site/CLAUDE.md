# lofting.dev

Pages and a small Worker on Matt's personal Cloudflare account. The files' own comments have the detail: start with `worker.js` (what each address does), `schema.sql` (what's kept) and `wrangler.jsonc`.

## Changing it

- Run `node site/build.mjs`, commit what it changes, then `site/deploy.sh`. Add `--dry-run` to stop short of deploying.
- Everything committed in `site/` goes live unless `.assetsignore` names it, and a test catches only a forgotten `.mjs`. Add each new script, test or note there.
- The privacy policy is `tools/capture/extension/store/privacy.md`. The build writes `privacy/index.html` from it.
- The extension opens `welcome/` when it's added and `goodbye/` when it's removed (`added()` and `goodbye()` in `tools/capture/extension/worker.js`). The welcome page also opens for people who turned the counts off, and the goodbye page promises to send nothing until a reason is clicked, so never add a visit counter to either.

## Reading the numbers

- They're all on https://lofting.dev/stats, which is private. Open `/stats?key=<key>` once to sign a browser in; the key is in the login keychain as "Lofting stats key". That browser's own visits then stop counting.
- They're kept in the D1 database `lofting-counts`. The command to query it is at the top of `counts.sql`.
- To add a source, add an entry to `collectors` in `daily.mjs`. One that fails shows on `/stats`. To see that page with made-up numbers, use `test-db.mjs`.
- Cloudflare Web Analytics also counts visits. Cloudflare adds its script, so it isn't in the HTML. The query and site tag are in `cloudflare()` in `daily.mjs`, and `wrangler`'s login token can run it too.
- The Worker's secrets are `STATS_KEY`, `STATS_EMAIL`, `GITHUB_TOKEN`, `CF_ANALYTICS_TOKEN`, `CF_ACCOUNT_ID`, `GOOGLE_SIGN_IN` and `BING_API_KEY`. Without `STATS_KEY` there is no `/stats`; it names any other that isn't set.
