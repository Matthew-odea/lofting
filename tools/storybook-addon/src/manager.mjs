// Lofting's Storybook addon: toolbar buttons that copy the story on screen, or every story of its component, to the
// clipboard in Figma's own page-capture format, so a paste in Figma gives editable layers. The converter is the
// extension's page side (../capture/extension/tab.mjs), which build.mjs builds in as PAGE.
import React, { useState } from 'react';
import { addons, types, useStorybookState } from 'storybook/manager-api';
import { Button } from 'storybook/internal/components';
import { merge } from '../../capture/pages.mjs';

const ERRORS = /"type":"(storyErrored|storyThrewException|storyMissing)"/;

// The story alone, in a frame inside a blank one, so its preview talks to that blank frame and never to the manager.
// The capture rewrites the page it copies, so it works on this copy and never on the preview on screen. Out of sight
// but not off screen, so the story lays out as it does in the preview, at the preview's size.
async function copyStory(id, query, name) {
  const preview = document.getElementById('storybook-preview-iframe');
  const { width, height } = preview?.getBoundingClientRect() ?? { width: 1200, height: 800 };
  const outer = document.createElement('iframe');
  outer.setAttribute('aria-hidden', 'true');
  outer.tabIndex = -1;
  outer.style.cssText = `position: fixed; left: 0; top: 0; width: ${width}px; height: ${height}px; border: 0; opacity: 0; pointer-events: none; z-index: -1;`;
  document.body.append(outer);
  try {
    const inner = outer.contentDocument.createElement('iframe');
    inner.style.cssText = `display: block; border: 0; width: ${width}px; height: ${height}px;`;
    const url = new URL(preview?.getAttribute('src') ?? 'iframe.html', location.href);
    url.search = new URLSearchParams({ ...query, id, viewMode: 'story' });
    const win = await new Promise((resolve, reject) => {
      const quit = setTimeout(() => reject(new Error(`${name} took over 30 seconds to show.`)), 30000);
      outer.contentWindow.addEventListener('message', ({ data }) => {
        if (typeof data !== 'string') return;
        if (data.includes('"type":"storyRendered"')) clearTimeout(quit), resolve(inner.contentWindow);
        if (ERRORS.test(data)) clearTimeout(quit), reject(new Error(`${name} failed to render.`));
      });
      inner.src = url.href;
      outer.contentDocument.body.append(inner);
    });
    await win.document.fonts.ready;
    await new Promise((r) => setTimeout(r, 300)); // transitions that start on mount
    win.requestAnimationFrame = () => 0; // the page's own animations, as the extension stops them
    const script = win.document.createElement('script');
    script.textContent = PAGE;
    win.document.head.append(script);
    const capture = win.__capture;
    capture.choose('#storybook-root');
    await capture.before();
    return (await capture.after([name, false, null, false])).snapshot;
  } finally {
    outer.remove();
  }
}

// The clipboard is written straight from the click, with the copy to come, as a browser lets a page write it only
// during a click; the copy then takes as long as it needs.
function write(work) {
  let failed;
  const html = work.then((h) => new Blob([h], { type: 'text/html' }), (err) => Promise.reject((failed = err)));
  return navigator.clipboard.write([new ClipboardItem({ 'text/html': html })]).catch((err) => Promise.reject(failed ?? err));
}

function Tools() {
  const { index = {}, storyId } = useStorybookState();
  const [status, setStatus] = useState(null); // { which, text, tip }
  const story = index[storyId]; // undefined for a composed Storybook's stories, which live elsewhere
  if (story?.type !== 'story') return null;
  const component = story.title.split('/').pop();
  const params = new URLSearchParams(location.search);
  const globals = params.get('globals') ? { globals: params.get('globals') } : {};

  const go = (which, stories) => {
    if (status?.text.endsWith('…')) return;
    setStatus({ which, text: 'Copying…' });
    const work = (async () => {
      const htmls = [];
      for (const [i, s] of stories.entries()) {
        if (stories.length > 1) setStatus({ which, text: `Copying ${i + 1} of ${stories.length}…` });
        // The controls changed on screen are in the address, for the story on screen only.
        const args = s.id === story.id && params.get('args') ? { args: params.get('args') } : {};
        htmls.push(await copyStory(s.id, { ...globals, ...args }, `${component} / ${s.name}`));
      }
      return htmls.length === 1 ? htmls[0] : merge(htmls, stories.map((s) => `${component} / ${s.name}`), component);
    })();
    write(work).then(
      () => setStatus({ which, text: 'Copied. Paste in Figma' }),
      (err) => setStatus({ which, text: "Couldn't copy", tip: String(err?.message ?? err) }),
    );
    work.finally(() => setTimeout(() => setStatus((s) => (s?.text.endsWith('…') ? s : null)), 6000)).catch(() => {});
  };

  const siblings = Object.values(index).filter((e) => e.type === 'story' && e.title === story.title);
  const button = (which, label, tip, stories) => (
    <Button key={which} variant="ghost" padding="small" ariaLabel={false} tooltip={status?.which === which && status.tip ? status.tip : tip} onClick={() => go(which, stories)}>
      {status?.which === which ? status.text : label}
    </Button>
  );
  return (
    <>
      {button('one', 'Copy to Figma', 'Copy this story to the clipboard as Figma layers, then paste it in Figma.', [story])}
      {siblings.length > 1 && button('all', 'Copy all stories', `Copy every story of ${component} as one paste in Figma, a frame for each.`, siblings)}
    </>
  );
}

addons.register('lofting', () => {
  addons.add('lofting/copy', { type: types.TOOL, title: 'Copy to Figma', match: ({ viewMode }) => viewMode === 'story', render: () => <Tools /> });
});
