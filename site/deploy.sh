#!/bin/bash
# site/deploy.sh [--dry-run]: puts the committed site live at lofting.dev. It builds and checks the pages, deploys a clean copy
# (what's committed, plus the four files the build writes that git leaves out), then tells IndexNow which pages changed since
# the last deploy from this Mac. --dry-run does everything but the deploy and the telling. Needs `npm install` in tools/capture.
set -euo pipefail
cd "$(dirname "$0")/.."
dry=${1:-}
[[ -z $dry || $dry == --dry-run ]] || { echo "usage: site/deploy.sh [--dry-run]" >&2; exit 2; }

clean() {
  local changes
  changes=$(git status --porcelain -- site)
  [[ -z $changes ]] || { printf '%s\n%s\n' "$1" "$changes" >&2; exit 1; }
}
clean "Not deployed: commit these changes in site/ first."

node site/build.mjs
# The build also writes the button's converter under package.json's version. Until that version is released (tagged) the file
# would go live under a name that release will use for a different one.
version=$(node -p "require('./tools/button/package.json').version")
git rev-parse -q --verify "refs/tags/lofting-button-$version" >/dev/null || rm -f "site/button-converter@$version.js"
clean "Not deployed: the build changed these files, so what's committed is out of date. Commit them first."
for t in site/*.test.mjs; do node "$t"; done
node site/check.mjs

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git archive HEAD site | tar -x -C "$copy"
cp site/button.js site/button-converter.js site/button-licenses.txt site/llms-full.txt "$copy/site/"
node site/lastmod.mjs "$copy/site/sitemap.xml"
npx wrangler@4 deploy -c "$copy/site/wrangler.jsonc" $dry

# The commit last deployed is a ref of its own, so it isn't pushed and doesn't show among the tags. With none, every page counts as changed.
last=$(git rev-parse -q --verify refs/lofting/site-deployed || true)
urls=()
if [[ -n $last ]]; then
  while IFS= read -r file; do
    path=${file#site/}
    urls+=("https://lofting.dev/${path%index.html}")
  done < <(git diff --name-only "$last" HEAD -- 'site/index.html' 'site/**/index.html')
  [[ ${#urls[@]} -gt 0 ]] || echo "No pages changed since the last deploy, so IndexNow wasn't told."
fi
if [[ -z $last || ${#urls[@]} -gt 0 ]]; then node site/indexnow.mjs $dry ${urls[@]+"${urls[@]}"}; fi
[[ -n $dry ]] || git update-ref refs/lofting/site-deployed HEAD
