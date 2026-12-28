// Tells lofting.dev which page was opened and which install or copy link was clicked (site/events.mjs has what is kept; the
// privacy policy says it in words). It sets no cookie and keeps nothing in the browser. site/build.mjs puts it on every page.
(() => {
  if (location.hostname !== 'lofting.dev') return; // not on localhost, a preview or a saved copy
  if (navigator.webdriver) return; // a browser run by a script, such as our own checks and the lofting command, which hide that they're headless
  const host = (address) => { try { return new URL(address).hostname; } catch { return ''; } };
  const from = new URLSearchParams(location.search);
  const send = (kind, detail) => navigator.sendBeacon('/e', JSON.stringify({ kind, page: location.pathname, source: from.get('utm_source') || host(document.referrer), campaign: from.get('utm_campaign'), detail }));

  // A page Chrome loads ahead of time counts once it's shown.
  if (document.prerendering) document.addEventListener('prerenderingchange', () => send('view'), { once: true });
  else send('view');

  const LINKS = {
    chrome: /^https:\/\/chromewebstore\.google\.com\/.*bmjakekghfkgkamicoldfpnbkopfdfli(?!\/reviews)/, // the link to a review isn't an install
    firefox: /^https:\/\/addons\.mozilla\.org\/.*\/addon\/lofting\//,
    npm: /^https:\/\/www\.npmjs\.com\/package\/lofting/,
    github: /^https:\/\/github\.com\/Matthew-odea\//,
    figma: /^https:\/\/www\.figma\.com\/community\/file\//,
  };
  const click = (e) => {
    if (e.button > 1) return; // a right click opens a menu; a middle one opens the link
    const at = e.target.closest?.('a[href], lofting-copy');
    const detail = at?.localName === 'lofting-copy' ? 'copy' : at && Object.keys(LINKS).find((name) => LINKS[name].test(at.href));
    if (detail) send('click', detail);
  };
  document.addEventListener('click', click, true);
  document.addEventListener('auxclick', click, true);
  document.addEventListener('copy', () => {
    const at = getSelection()?.anchorNode; // a piece of text, or the element when all of it is selected
    if ((at?.closest ? at : at?.parentElement)?.closest('pre, code')) send('click', 'command');
  });
})();
