-- The anonymous capture counts (site/worker.js writes them). Applied once:
--   npx wrangler@4 d1 execute lofting-counts --remote -c site/wrangler.jsonc --file site/schema.sql
create table if not exists captures (
  at text not null,         -- the day, as 2026-11-16: no finer, so a count can't be matched to a visit in other logs
  v text,                   -- the extension's or the lofting package's version
  browser text,             -- chrome, firefox, cli or mcp
  ok integer not null,      -- 1 copied, 0 failed
  error text,               -- what kind of failure: blocked, inspected, cancelled, gone, timeout, again, refused, other; from 0.3.9 also pdf, file, frame, extension (another extension's frame), browser-page, near-empty
  layers integer,           -- elements copied
  components integer,       -- elements matched to a component in a Figma library that was found or linked, so 0 without one
  instances integer,        -- of those, pasted as instances of the reader's Figma library
  kits text,                -- the UI libraries recognised, comma separated (MUI,shadcn/ui)
  helper integer,           -- 1 if the Mac helper is installed
  library integer,          -- 1 if a Figma library was found or linked
  notes integer,            -- how many limits the capture ran into (a cut-off panel, an unmasked picture)
  seconds integer,          -- how long the capture took
  pages integer,            -- for the whole site: how many pages it copied; null for one page
  nth text,                 -- how many copies the extension has made in that browser so far: first, few (2 to 5) or many (6 or more)
  week integer,             -- 1 if it's the first copy counted from that browser this week (from Monday), 0 if not, so a week's sum is the browsers used in it; null from the command line, before 0.3.9, and until a reader who updated is told
  month integer             -- the same for the calendar month
);
-- Added 19 Nov 2026, to the table already made:
--   npx wrangler@4 d1 execute lofting-counts --remote -c site/wrangler.jsonc --command "alter table captures add column pages integer"
-- Added 28 Dec 2026, to the table already made:
--   npx wrangler@4 d1 execute lofting-counts --remote -c site/wrangler.jsonc --command "alter table captures add column nth text"
-- Added 30 Dec 2026, to the table already made. Run both before deploying: count.mjs can't keep any count without them.
--   npx wrangler@4 d1 execute lofting-counts --remote -c site/wrangler.jsonc --command "alter table captures add column week integer"
--   npx wrangler@4 d1 execute lofting-counts --remote -c site/wrangler.jsonc --command "alter table captures add column month integer"

-- What happens on lofting.dev, and the extension being added or removed (site/events.mjs). To add this table and the next one
-- to the database already made, run this whole file again, as at the top: it leaves the tables that exist alone.
create table if not exists events (
  at text not null,         -- the day, as 2026-12-28
  kind text not null,       -- view, click, bot (a crawler's or AI tool's fetch), install, removed
  page text,                -- the path, /html-to-figma/; null for install
  source text,              -- view, click: where the visit came from (utm_source, or the host that linked here), lofting.dev from another of our own pages, null if unknown; bot: its name; install, removed: chrome or firefox
  campaign text,            -- view, click: utm_campaign
  country text,             -- view, click, removed: two letters, from Cloudflare
  device text,              -- view, click, removed: desktop, mobile or tablet
  detail text               -- click: chrome, firefox, npm, github, figma, copy (the Copy to Figma button), command (a command copied); bot: answer, search, training; install: the version; removed: the reason chosen
);
-- One number a day from somewhere else, such as the stores' own figures.
create table if not exists metrics (
  day text not null,        -- as 2026-12-28
  source text not null,
  name text not null,
  value real not null,
  primary key (day, source, name)
);
