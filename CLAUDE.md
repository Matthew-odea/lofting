# Lofting

Copies live web pages into Figma as editable layers: a Chrome and Firefox extension, the `lofting` npm package and the scripts in `tools/capture`, all sharing one converter, `tools/capture/page.mjs`. The site, https://lofting.dev, is in `site/`, which has its own CLAUDE.md. Matt owns the repo and does the product and design work.

The scripts also keep one project's screens in Figma. `tools/workspace.json` sets the project, its Figma file and its app's repo: change them there (and the Figma key and name in the project's `figma-map.js`), not in scripts. Today it's the oral assessment apps. Their screen sets, maps and design records are in `~/development/AI-Tutor-Agent/design` (start with its `README.md`). Changes to the apps go through PRs in that repo, under its CLAUDE.md.

Every script says what it does and how to run it in the comment at its top.

## Files to know about

- `plan.md`: open work only, with who decided or suggested each thing. Keep it current and under about 8 KB.
- `notes/`: finished work and dated findings, a file a month. Grep it rather than reading it whole.
- `ideas.md`: Matt's product ideas, not decided or ordered.
- `tools/capture/QA.md`: what to know before changing the converter, and what can't be fixed. Each round of testing has a file in `qa/`.
- `tools/capture/screens/`: public sites, re-captured to test the converter. The project's own sets live with the project.
- `tools/capture/extension/store/`: the store listings, launch posts and privacy policy.
- `tools/figma-playbook.md`: read it before working in the Figma file.
- `Matthew-odea/lofting-action`: a separate public repo, the GitHub Action. It's released there with `rtk`.

## Rules

- This repo is public: no employer or client names, and no student data. No student data in Figma either. Capture the oral apps only from their screen sets, which use made-up data, never from production.
- Commit and push once the checks pass; no need to ask (Matt, 28 Dec 2026).
- When work is finished, move it out of `plan.md` in the same turn: to this month's file in `notes/`, or to the package's `CHANGELOG.md` if it shipped. A round of converter testing gets a file in `tools/capture/qa/` and a row in `QA.md`'s table.
- In Figma, add nothing that isn't needed: no titles, notes, placeholders, boxes or backgrounds. Keep layouts loose, so things can be moved.
- After adding, moving, renaming or deleting a page or top-level frame in the Figma file, run `node tools/capture/regen-map.mjs` in the same turn. Never edit the maps by hand. A new page also needs a line in `about` in the project's `figma-map.js`.
- After changing a project's screen set, run `node tools/capture/screen-map.mjs` and commit the map with the set. Every screen needs `shows` (what it shows and when) and `source` (the `file:line` that renders it).
- Paste with `python3 tools/capture/paste-check.py <set>`. Read the strips it lists, then look over the other frames.
- `copy.mjs --paste` is only for testing Figma's desktop app, and asks Matt first, but pastes after 30 seconds without an answer. Never drive that app with keystrokes.
- Give evidence anyone can check: a file path, a PR or issue number, or a link.

## Checks

- `node tools/check.mjs` runs the quick ones, and `--all` adds those that drive a browser. GitHub runs both on every push.
- `.githooks/` runs the checks that match a commit, and refuses text listed in `~/.config/lofting/denylist`. In a new clone, run `git config core.hooksPath .githooks`.

## Releases and deploys

- Write what changed under "Unreleased" in the package's `CHANGELOG.md`. Then, on `main`, run `node tools/release.mjs <extension|cli|storybook|button> <version>`: a dry run until you add `--go`. It runs `rtk` itself.
- npm packages are published only by GitHub (`publish.yml`), never from here. Releases need no sign-in. The npm account is `lofting` (hello@lofting.dev, keychain "npm: lofting (Lofting)"); signing in takes Matt's passkey, or a code from "npm recovery codes: lofting (Lofting)".
- Deploy the site with `site/deploy.sh`. Keep `site/.well-known/mcp-registry-auth` live: the MCP registry checks it at each `lofting` release.
- The repo was called design-workspace until 6 Dec 2026, when its history was rewritten, so older commit ids are gone. The old history is in `~/development/design-workspace-backup-2026-12-06.git`. It holds private names: never push it or copy from it.
