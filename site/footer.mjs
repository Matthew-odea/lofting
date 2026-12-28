// The footer every page shares: the site's pages in columns, then who the pictures belong to and the languages. finish.mjs
// puts it in place of whatever <footer> a page is written with, keeping that footer's opening sentence and language links.
// A new page needs a line in COLUMNS, or no footer links to it; gallery pages and posts have their own index instead.
const GITHUB = 'https://github.com/Matthew-odea/lofting';
const MAIL = 'mailto:hello@lofting.dev';
const COLUMNS = {
  '/': [
    ['Guides', [['/copy-website-to-figma/', 'Copy a website into Figma'], ['/html-to-figma/', 'HTML to Figma'], ['/url-to-figma/', 'URL to Figma'], ['/html-to-figma-firefox/', 'HTML to Figma in Firefox'], ['/localhost-to-figma/', 'Localhost to Figma'], ['/storybook-to-figma/', 'Storybook to Figma'], ['/nextjs-to-figma/', 'Next.js to Figma']]],
    ['AI tools', [['/claude-code-to-figma/', 'Claude Code to Figma'], ['/cursor-to-figma/', 'Cursor to Figma'], ['/lovable-to-figma/', 'Lovable to Figma'], ['/v0-to-figma/', 'v0 to Figma'], ['/bolt-to-figma/', 'Bolt to Figma']]],
    ['Site builders', [['/webflow-to-figma/', 'Webflow to Figma'], ['/framer-to-figma/', 'Framer to Figma'], ['/wix-to-figma/', 'Wix to Figma'], ['/wordpress-to-figma/', 'WordPress to Figma'], ['/shopify-to-figma/', 'Shopify to Figma']]],
    ['Compare', [['/html-to-design-alternative/', 'html.to.design alternative'], ['/story-to-design-alternative/', 'story.to.design alternative'], ['/figma-chrome-extension-alternative/', "Figma's extension compared"], ['/builder-io-html-to-figma-alternative/', 'Builder.io alternative'], ['/anima-website-to-figma-alternative/', 'Anima alternative'], ['/codia-web2figma-alternative/', 'Codia Web2Figma alternative'], ['/export-to-figma-alternative/', 'Export to Figma alternative']]],
    ['Lofting', [['/features/', 'Features'], ['/figma-files/', 'Free Figma files'], ['/copy-to-figma-button/', 'Copy to Figma button for docs'], ['/blog/', 'Blog'], ['/privacy/', 'Privacy'], [GITHUB, 'GitHub'], [MAIL, 'hello@lofting.dev']]],
  ],
  '/ja/': [
    ['ガイド', [['/ja/copy-website-to-figma/', 'ウェブサイトをFigmaに取り込む方法'], ['/ja/html-to-figma-firefox/', 'FirefoxでHTMLをFigmaに'], ['/ja/html-to-design-alternative/', 'html.to.designの代わり']]],
    ['Lofting', [['/privacy/', 'プライバシー'], [GITHUB, 'GitHub'], [MAIL, 'hello@lofting.dev']]],
  ],
  '/ko/': [
    ['가이드', [['/ko/copy-website-to-figma/', '웹사이트를 피그마로 가져오기'], ['/ko/html-to-figma-firefox/', 'Firefox에서 HTML을 피그마로'], ['/ko/html-to-design-alternative/', 'html.to.design 대안']]],
    ['Lofting', [['/privacy/', '개인정보'], [GITHUB, 'GitHub'], [MAIL, 'hello@lofting.dev']]],
  ],
  '/pt-br/': [
    ['Guias', [['/pt-br/copy-website-to-figma/', 'Como copiar um site para o Figma'], ['/pt-br/html-to-figma-firefox/', 'HTML para Figma no Firefox'], ['/pt-br/html-to-design-alternative/', 'Alternativa ao html.to.design']]],
    ['Lofting', [['/privacy/', 'Privacidade'], [GITHUB, 'GitHub'], [MAIL, 'hello@lofting.dev']]],
  ],
  '/es/': [
    ['Guías', [['/es/copy-website-to-figma/', 'Pasar una página web a Figma'], ['/es/html-to-figma-firefox/', 'De HTML a Figma en Firefox'], ['/es/html-to-design-alternative/', 'Alternativa a html.to.design']]],
    ['Lofting', [['/privacy/', 'Privacidad'], [GITHUB, 'GitHub'], [MAIL, 'hello@lofting.dev']]],
  ],
};

export function footer(html, path) {
  return html.replace(/<footer>([\s\S]*?)<\/footer>/, (all, old) => {
    const home = path.match(/^\/(?:(?:ja|ko|pt-br|es)\/)?/)[0];
    const credit = old.match(/<p class="credit">([\s\S]*?)<\/p>/)?.[1] ?? old.match(/^[^<]*/)[0].replace(/[\s·]+$/, '');
    const langs = old.match(/<nav class="langs"[\s\S]*?<\/nav>/)?.[0].replaceAll('</a> · <a', '</a> <a') ?? '';
    const links = COLUMNS[home].map(([name, to]) => `<nav aria-label="${name}"><b>${name}</b><ul>${to.map(([at, label]) => `<li><a href="${at}"${at === path ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ul></nav>`);
    return `<footer>
  <div class="links">
    ${links.join('\n    ')}
  </div>
  <div class="end"><a class="name" href="${home}"><img src="/icon.png" alt="" width="28" height="28">Lofting</a>${credit ? `<p class="credit">${credit}</p>` : ''}${langs}</div>
</footer>`;
  });
}

// Self-check: the opening sentence and languages survive, a page's own link is marked, and a second run changes nothing.
const once = footer('<footer>A\'s page. · <a href="/">Lofting</a><nav class="langs" aria-label="L"><a href="/">English</a> · <a href="/ja/">日本語</a></nav></footer>', '/html-to-figma/');
if (footer(once, '/html-to-figma/') !== once || !once.includes('<p class="credit">A\'s page.</p><nav class="langs" aria-label="L"><a href="/">English</a> <a') || !once.includes('href="/html-to-figma/" aria-current="page"') || footer('<footer><a href="/">x</a></footer>', '/').includes('credit')) throw new Error('footer.mjs self-check failed');
