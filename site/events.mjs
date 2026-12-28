// What site/worker.js keeps of a visit, a click or a crawler's fetch: the rows of the events table (schema.sql says what each
// column holds). Nothing here identifies a visitor: no address, no id, and the day, not the time.
const COLUMNS = ['at', 'kind', 'page', 'source', 'campaign', 'country', 'device', 'detail'];
const CLICKS = new Set(['chrome', 'firefox', 'npm', 'github', 'figma', 'copy', 'command']); // what site/visits.js names
const OWN = /(^|\.)lofting\.dev$/;

// Crawlers and AI agents by the word each vendor publishes for its user agent (their pages, read 28 Dec 2026; Bing's, Baidu's,
// Naver's and ByteDance's from other lists, as theirs couldn't be read). answer: fetching a page for someone who just asked;
// search: building an index that links back; training: collecting text for models.
// Anyone can send these names, so the counts are what callers say they are, not proof of who called.
const BOTS = {
  answer: ['ChatGPT-User', 'Claude-User', 'Claude-Agent', 'Perplexity-User', 'MistralAI-User', 'DuckAssistBot', 'Google-Agent', 'Google-GeminiNotebook', 'meta-externalfetcher', 'Amzn-User'],
  search: ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Googlebot', 'bingbot', 'Applebot', 'DuckDuckBot', 'MistralAI-Index', 'meta-webindexer', 'Amzn-SearchBot', 'YandexBot', 'YandexComBot', 'Baiduspider', 'Yeti'],
  training: ['GPTBot', 'ClaudeBot', 'CCBot', 'meta-externalagent', 'Amazonbot', 'Bytespider', 'MistralAI-Training'],
};
const KNOWN = Object.entries(BOTS).flatMap(([detail, names]) => names.map((source) => ({ source, detail, word: new RegExp(`\\b${source}\\b`, 'i') })));
const ROBOT = /headless|lighthouse|phantomjs|(?<!cu)bot\b|crawler|spider/i; // Cubot makes phones

/** The crawler or AI agent a user agent names, as { source, detail }, or null. */
export function bot(agent) {
  const found = KNOWN.find(({ word }) => word.test(agent ?? ''));
  return found ? { source: found.source, detail: found.detail } : null;
}

/** Whether a post to /e is one we don't keep: a robot, the site's owner, or someone who asks not to be tracked. */
export function dropped(headers) {
  const agent = headers.get('user-agent');
  return !agent || ROBOT.test(agent) || !!bot(agent)
    || /(^|;\s*)lofting_owner=/.test(headers.get('cookie') ?? '')
    || headers.get('dnt') === '1' || headers.get('sec-gpc') === '1';
}

// Letters, digits and plain punctuation only, so whatever a link carried is safe to show on a page or in an email.
const words = (s, most) => (typeof s === 'string' ? s.replace(/[^\p{L}\p{N} ._~+:/-]/gu, '').trim().slice(0, most) || null : null);

// utm_source, or the host of the page that linked here: lofting.dev for one of our own pages, so a visit can be told from the
// pages opened after it. Null when the browser didn't say.
function source(from) {
  const name = words(from, 200)?.toLowerCase().replace(/^[a-z-]+:\/\//, '').split(/[/:]/)[0].slice(0, 60);
  return OWN.test(name) ? 'lofting.dev' : name || null;
}

// shortcut: an iPad's Safari calls itself a Mac, so it counts as desktop; the browser would have to say more to tell them apart.
function device(agent) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(agent)) return 'tablet';
  return /Mobi|iPhone|Android/i.test(agent) ? 'mobile' : 'desktop';
}

/** The event in a post to /e ({ kind, page, source, campaign, detail }), or null if it isn't one we know. */
export function event(body, agent, country) {
  const { kind, page } = body ?? {};
  if (typeof page !== 'string' || !/^\/(?!\/)[\w\-./]{0,99}$/.test(page)) return null;
  const at = { kind, page, country: /^(?!XX)[A-Z]{2}$/.test(country) ? country : null, device: device(agent) };
  if (kind === 'view') return { ...at, source: source(body.source), campaign: words(body.campaign, 60) };
  if (kind === 'click' && CLICKS.has(body.detail)) return { ...at, source: source(body.source), campaign: words(body.campaign, 60), detail: body.detail };
  if (kind === 'removed' && ['chrome', 'firefox'].includes(body.source)) return { ...at, source: body.source, detail: words(body.detail, 60) };
  return null;
}

/** The statement that adds an event to the database, dated today. */
export function add(db, values) {
  const row = { ...values, at: new Date().toISOString().slice(0, 10) };
  return db.prepare(`insert into events (${COLUMNS.join(', ')}) values (${COLUMNS.map(() => '?').join(', ')})`).bind(...COLUMNS.map((c) => row[c] ?? null));
}
