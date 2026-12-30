// The pop-up the toolbar button opens with how a capture went, when the tab couldn't show it. worker.js sets it for one
// opening: put back to none here, so the next click captures again.
const q = new URLSearchParams(location.search);
document.getElementById('title').textContent = q.get('title');
document.getElementById('text').textContent = q.get('text');
chrome.action.setPopup({ tabId: Number(q.get('tab')), popup: '' });

// What to do next: each button's label and the address it opens, or no address to reload the page (buttons() in worker.js).
for (const [label, url] of JSON.parse(q.get('next') ?? '[]')) {
  const button = document.getElementById('next').appendChild(document.createElement('button'));
  button.textContent = label;
  button.addEventListener('click', async () => {
    await (url ? chrome.tabs.create({ url }) : chrome.tabs.reload(Number(q.get('tab'))));
    window.close();
  });
}

// After a second page from one site, worker.js asks whether to copy the whole site. The permission to open the site's
// pages is asked for here, as browsers allow it only straight from a click.
const site = q.get('site');
if (site) {
  const button = document.getElementById('site');
  button.hidden = false;
  button.addEventListener('click', () => {
    const answer = (allowed) => chrome.runtime.sendMessage({ offer: { tab: Number(q.get('tab')), url: site, allowed } }).finally(() => window.close());
    chrome.permissions.request({ origins: [`${new URL(site).origin}/*`] }).then(answer, () => answer(false));
  });
}

// Once, to a reader who updated: what the counts now say, and the options, to turn them off (tell() in worker.js).
if (q.has('tell')) {
  chrome.storage.local.set({ toldCounts: Number(q.get('tell')) });
  const button = document.getElementById('options');
  button.hidden = false;
  button.addEventListener('click', () => chrome.runtime.openOptionsPage());
}

// Once, after the third copy: the store's reviews (rateNow() in worker.js).
const rate = q.get('rate');
if (rate) Object.assign(document.getElementById('rate'), { hidden: false, href: rate });
