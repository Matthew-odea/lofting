# Chrome Web Store listing

What to paste into the Web Store's developer dashboard for each field. The privacy policy is `privacy.md`, which needs
to be hosted at a public URL first; the dashboard asks for the link.

## Name

Lofting for Figma: copy any website

Lofting is the product's name (Matt, 14 Nov 2026), chosen so it can grow past capture; the site will be lofting.dev.
Figma's trademark guidelines say not to put "Figma" in a product name or domain, and allow saying a product is "for
Figma" (https://www.figma.com/using-the-figma-brand/), so the name leaves it out and the description says what it
works with. The extension is called plain "Lofting" for now (Matt, 15 Nov 2026); that may change if more products
are added. From 0.3.2 (9 Dec 2026, Matt asked for search words in the store name) it is "Lofting for Figma: copy
any website", the "for Figma" form Figma's guidelines allow; the toolbar button still says plain "Lofting". The description's last line says it isn't Figma's.

## Short description (132 characters at most)

Copy a web page, or a whole site, into Figma as editable layers. Click the button, then paste into Figma.

## Description

Lofting copies the page you're on as editable layers: frames, text you can edit, pictures and icons, named
after the page's own components where it can tell (MUI's buttons come out as "Button / contained").

1. Open the page you want and click the Lofting button.
2. Wait for the tick on the button, or "Copied" on the page.
3. Switch to Figma, in the browser or the desktop app, and press Cmd+V (Ctrl+V on Windows).

It takes the whole page, not just the part on screen, including panels that scroll inside the page. Before it copies,
it scrolls down the page once so pictures that load late are there, and it stops animations where they are. Password
fields come out as dots. It works on pages you're logged in to and on sites running on your own computer (localhost).
Your view of the page stays where it was while it works.

To copy one part of the page, right-click the Lofting button, choose "Copy part of the page" and click the part you
want. In Chrome, the same menu copies the page at a phone, tablet, laptop or desktop width, at phone, tablet and
desktop widths side by side in one paste, or in light or dark mode, without changing your window. Alt+Shift+L (Option+Shift+L on a Mac) copies the page without the mouse, so menus you
have open stay open.

To copy a whole site, right-click the Lofting button and choose "Copy the whole site", or say yes when it offers, after
you copy a second page from one site. It asks to open that site's pages, then shows them, one of each kind, with a
preview and how long they'll take, for you to pick from. The pages you pick paste as one: a frame per page, side by
side, named by its address.

While it captures, Chrome shows "Lofting started debugging this browser". The extension uses Chrome's
debugger to take the screenshots and sizes it needs, and only while it captures.

The capture changes the page, so reload the tab before you use it again. Clicking Lofting again on the same tab reloads
it for you and copies it afresh.

The copy goes to your clipboard and nowhere else. The extension sends one anonymous count for each capture (whether it
worked, how many layers, which UI library), never the page's address or anything on it; turn it off in its options.

## Category

Tools (or Developer Tools)

## Single purpose

Copy the current page to the clipboard as editable Figma layers.

## Permission justifications

- **activeTab:** reads the tab you clicked the button on, and only that tab, to capture it.
- **scripting:** runs the capture's code in that tab, to read its layout, text, styles and pictures.
- **debugger:** Chrome's debugger is the only way an extension can (1) enlarge the page's viewport so a panel that scrolls
  inside the page shows in full, (2) screenshot a picture drawn with a mask, which can't be copied any other way,
  (3) read a picture from another site that won't let the page read it, from the browser's own cache, and (4) take a
  picture of the window to show over the page while it captures, so the view doesn't jump. It's attached only during
  a capture and detached straight after.
- **clipboardWrite:** puts the captured layers on the clipboard, for pasting into Figma.
- **system.memory:** checks free memory before enlarging the viewport, so a long page can't run the computer out of
  memory; it stops early and says so instead.
- **storage:** keeps the component list of a Figma library the reader chose in the options, and remembers, for the
  browser session only, which tabs are mid-capture, so if Chrome stops the extension part way it can say so on that tab,
  and whether the reader turned off the anonymous counts; and, for the browser session only, how many pages were copied
  from each site (its name only), to offer the whole site after the second; and how many pages have been copied, up to
  three, to ask once for a rating.
- **nativeMessaging:** talks to an optional helper on the reader's Mac, which they install themselves from the options
  page. After a capture it removes the mark Chrome puts on every copy saying which page it came from, because Figma's
  desktop app ignores a copy with that mark when it holds a library's components. It changes nothing else, and only
  a copy the extension just made. Without the helper the extension works as before.
- **contextMenus:** adds "Copy the whole site", "Copy part of the page" and, in Chrome, copying at another width or in
  light or dark mode to the toolbar button's right-click menu.
- **Optional access to any http or https site, asked for one site at a time:** when the reader chooses "Copy the whole
  site", the extension asks for that one site only, to read its sitemap, download its pages' HTML for the previews the
  reader picks from, and open the pages picked in the same tab to capture them. Nothing is asked for until then, and no other site is opened.
- **www.figma.com:** finds, in the reader's own signed-in Figma, the library whose components match the page's
  (MUI, Ant Design, Bootstrap, Mantine, shadcn/ui, Chakra), so they paste as that library's components. It sends only
  component names ("Button").
- **api.figma.com (optional, asked for in the options):** reads the component names and properties of a Figma library
  the reader links to, with their own access token, so MUI components paste as that library's components.

## Data use (the dashboard's privacy practices form)

- Collects: website content, read from the tab you choose, to make the copy. It goes to your clipboard only.
- Sold, transferred or used for anything else: no.
- Remote code: none. Every script ships in the package.

## Screenshots (1280x800)

Drafts taken 14 Nov 2026, both of MUI's public dashboard template, for Matt to accept or retake:

- `screenshot-1-copied.png`: the page with "Copied. Paste into Figma with Cmd+V." showing. It is the page only, so the
  extension's toolbar button isn't in it.
- `screenshot-2-pasted.png`: the same page pasted in Figma in the browser, in a scratch file ("Lofting demo",
  in Matt's Figma drafts), with the layers panel open on its named layers.

## Small promo tile (440x280)

`promo-tile.png`, rendered from `promo-tile.html` (the command is at its top): the icon, the name and one line on the
site's yellow. The store requires it.

## Firefox Add-ons

Submitted 15 Nov 2026 as https://addons.mozilla.org/en-US/firefox/addon/lofting/ (desktop only, All Rights Reserved until 14 Dec 2026, now MIT,
Web Development), with the privacy policy pasted as text, which is what that form takes. The notes to reviewers
explain the innerHTML warnings: the capture rewrites the clicked tab's icons and form controls so Figma can draw them.

The same listing text works, with two changes: in Firefox, say that a panel that scrolls inside the page is cut off
where it ends on screen, as Firefox doesn't let extensions enlarge the page; and leave out copying at another width or
in light or dark mode, which need Chrome's debugger. Upload `out/lofting-capture-<version>-firefox.zip`
(made by `node extension/pack.mjs`); it declares the anonymous counts as optional "technical and interaction data"
(`data_collection_permissions`), which Firefox lets the reader turn off when installing, and the extension sends
nothing unless it's on. Mozilla asks for the source of `capture.js`, which is bundled: give it this folder and
`../page.mjs`, `../snapshot.mjs` and `../fonts.mjs`, built with `node extension/build.mjs`. AMO keeps a licence per version, and "Manage Authors & License" sets only the listed version's: after a new version is approved, save MIT there again if the listing shows All Rights Reserved.

## Opera add-ons

https://addons.opera.com/developer/package/310893/ (Google sign-in as hello@). Opera refuses a package holding
`helper/install.sh` ("Invalid type on file"), so it takes `out/lofting-capture-<version>-opera.zip`: the Chrome package
without `helper/` and without `nativeMessaging`. Each version needs a description for every language in the package,
the source link for its tag and the build steps; "Copy metadata from version" on upload carries them over, so change
the tag in both.

## Other languages

The name and short description come from the package's `_locales`. The longer descriptions below are short
translations of the English one, written 19 Dec 2026 for 0.3.5 (not checked by a native speaker). The menu items and
"Copied" stay in English because the extension shows them in English. Chrome and Opera take the text as it is; Firefox
takes it with its third paragraph and last paragraph swapped for the Firefox ones under it (panels cut off where they
end on screen; counts only with Firefox's data choice on), and without the paragraph about Chrome's debugger.

### Spanish (es)

> Lofting copia la página que tienes abierta como capas editables: marcos, texto que puedes editar, imágenes e iconos, con los nombres de los propios componentes de la página cuando puede reconocerlos.
>
> 1. Abre la página que quieras y haz clic en el botón de Lofting.
> 2. Espera a que aparezca la marca en el botón, o "Copied" en la página.
> 3. Cambia a Figma, en el navegador o en la app de escritorio, y pulsa Cmd+V (Ctrl+V en Windows).
>
> Copia la página entera, no solo la parte que se ve en pantalla. Funciona en páginas en las que has iniciado sesión y en sitios que se ejecutan en tu propio ordenador (localhost).
>
> Para copiar una parte de la página, haz clic derecho en el botón de Lofting y elige "Copy part of the page". Para copiar un sitio entero, elige "Copy the whole site": las páginas que elijas se pegan una al lado de otra, un marco por página.
>
> Mientras copia, Chrome muestra un aviso de que Lofting está depurando el navegador. La extensión usa el depurador de Chrome para tomar las capturas y medidas que necesita, y solo mientras copia.
>
> La copia va a tu portapapeles y a ningún otro sitio. La extensión envía un recuento anónimo por cada copia, nunca la dirección de la página ni nada de lo que contiene; puedes desactivarlo en sus opciones.

Firefox's third and last paragraphs:

> Copia la página entera, no solo la parte que se ve en pantalla. Un panel que se desplaza dentro de la página se corta donde termina en pantalla, porque Firefox no deja que las extensiones agranden la página. Funciona en páginas en las que has iniciado sesión y en sitios que se ejecutan en tu propio ordenador (localhost).
>
> La copia va a tu portapapeles y a ningún otro sitio. La extensión envía un recuento anónimo por cada copia, nunca la dirección de la página ni nada de lo que contiene, y solo si dejas activada la opción de Firefox de datos técnicos y de interacción; puedes desactivarla al instalarla, en sus permisos o en sus opciones.

### Japanese (ja)

> Loftingは、開いているページを編集できるレイヤーとしてコピーします。フレーム、編集できるテキスト、画像、アイコンがそろい、判別できる場合はページのコンポーネント名がレイヤー名になります。
>
> 1. コピーしたいページを開き、Loftingのボタンをクリックします。
> 2. ボタンにチェックマークが付くか、ページに「Copied」と表示されるまで待ちます。
> 3. ブラウザ版またはデスクトップアプリのFigmaに切り替え、Cmd+V（WindowsではCtrl+V）を押します。
>
> 画面に見えている部分だけでなく、ページ全体をコピーします。ログインが必要なページや、自分のパソコンで動いているサイト（localhost）でも使えます。
>
> ページの一部だけをコピーするには、Loftingのボタンを右クリックして「Copy part of the page」を選びます。サイト全体をコピーするには「Copy the whole site」を選びます。選んだページは1ページにつき1フレームで、横に並べて貼り付けられます。
>
> コピー中、ChromeにはLoftingがブラウザをデバッグしているという表示が出ます。拡張機能は必要なスクリーンショットとサイズを取るためにChromeのデバッガーを使い、使うのはコピー中だけです。
>
> コピーはクリップボードにだけ送られ、ほかには送られません。拡張機能はコピーごとに匿名のカウントを1件送信しますが、ページのアドレスや内容は送りません。オプションでオフにできます。

Firefox's third and last paragraphs:

> 画面に見えている部分だけでなく、ページ全体をコピーします。ただし、Firefoxでは拡張機能がページを広げられないため、ページ内でスクロールするパネルは画面上で見えている端で切れます。ログインが必要なページや、自分のパソコンで動いているサイト（localhost）でも使えます。
>
> コピーはクリップボードにだけ送られ、ほかには送られません。拡張機能はコピーごとに匿名のカウントを1件送信しますが、ページのアドレスや内容は送りません。送信するのは、Firefoxの「技術データと操作データ」の選択をオンにしている場合だけです。インストール時、権限の設定、またはオプションでオフにできます。

### Korean (ko)

> Lofting은 지금 보고 있는 페이지를 편집 가능한 레이어로 복사합니다. 프레임, 편집할 수 있는 텍스트, 이미지와 아이콘이 들어 있고, 알아볼 수 있는 경우 페이지의 컴포넌트 이름이 레이어 이름이 됩니다.
>
> 1. 원하는 페이지를 열고 Lofting 버튼을 클릭합니다.
> 2. 버튼에 체크 표시가 나타나거나 페이지에 "Copied"가 표시될 때까지 기다립니다.
> 3. 브라우저나 데스크톱 앱에서 Figma로 전환한 뒤 Cmd+V(Windows에서는 Ctrl+V)를 누릅니다.
>
> 화면에 보이는 부분만이 아니라 페이지 전체를 복사합니다. 로그인한 페이지와 내 컴퓨터에서 실행 중인 사이트(localhost)에서도 작동합니다.
>
> 페이지의 일부만 복사하려면 Lofting 버튼을 마우스 오른쪽 버튼으로 클릭하고 "Copy part of the page"를 선택하세요. 사이트 전체를 복사하려면 "Copy the whole site"를 선택하세요. 선택한 페이지는 페이지마다 프레임 하나씩 나란히 붙여 넣어집니다.
>
> 복사하는 동안 Chrome에 Lofting이 브라우저를 디버깅하고 있다는 알림이 표시됩니다. 확장 프로그램은 필요한 스크린샷과 크기를 얻기 위해 Chrome 디버거를 사용하며, 복사하는 동안에만 사용합니다.
>
> 복사본은 클립보드로만 가고 다른 곳으로는 보내지지 않습니다. 확장 프로그램은 복사할 때마다 익명 집계 하나를 보내지만, 페이지 주소나 내용은 보내지 않습니다. 옵션에서 끌 수 있습니다.

Firefox's third and last paragraphs:

> 화면에 보이는 부분만이 아니라 페이지 전체를 복사합니다. 다만 Firefox는 확장 프로그램이 페이지를 늘리지 못하게 하므로, 페이지 안에서 스크롤되는 패널은 화면에 보이는 끝에서 잘립니다. 로그인한 페이지와 내 컴퓨터에서 실행 중인 사이트(localhost)에서도 작동합니다.
>
> 복사본은 클립보드로만 가고 다른 곳으로는 보내지지 않습니다. 확장 프로그램은 복사할 때마다 익명 집계 하나를 보내지만, 페이지 주소나 내용은 보내지 않으며, Firefox의 '기술 및 상호 작용 데이터' 항목을 켜 둔 경우에만 보냅니다. 설치할 때, 권한 설정에서 또는 옵션에서 끌 수 있습니다.

### Brazilian Portuguese (pt_BR)

> O Lofting copia a página que você está vendo como camadas editáveis: frames, texto que você pode editar, imagens e ícones, com os nomes dos próprios componentes da página quando consegue reconhecê-los.
>
> 1. Abra a página que quiser e clique no botão do Lofting.
> 2. Espere o sinal de visto no botão, ou "Copied" na página.
> 3. Vá para o Figma, no navegador ou no app para desktop, e pressione Cmd+V (Ctrl+V no Windows).
>
> Ele copia a página inteira, não só a parte que aparece na tela. Funciona em páginas em que você está logado e em sites rodando no seu próprio computador (localhost).
>
> Para copiar uma parte da página, clique com o botão direito no botão do Lofting e escolha "Copy part of the page". Para copiar um site inteiro, escolha "Copy the whole site": as páginas que você escolher são coladas lado a lado, um frame por página.
>
> Enquanto copia, o Chrome mostra um aviso de que o Lofting está depurando o navegador. A extensão usa o depurador do Chrome para tirar as capturas de tela e as medidas de que precisa, e só enquanto copia.
>
> A cópia vai para a sua área de transferência e para nenhum outro lugar. A extensão envia uma contagem anônima a cada cópia, nunca o endereço da página nem nada do que há nela; dá para desativar nas opções.

Firefox's third and last paragraphs:

> Ele copia a página inteira, não só a parte que aparece na tela. Um painel que rola dentro da página é cortado onde termina na tela, porque o Firefox não deixa as extensões aumentarem a página. Funciona em páginas em que você está logado e em sites rodando no seu próprio computador (localhost).
>
> A cópia vai para a sua área de transferência e para nenhum outro lugar. A extensão envia uma contagem anônima a cada cópia, nunca o endereço da página nem nada do que há nela, e só se você deixar ativada a opção do Firefox de dados técnicos e de interação; dá para desativar ao instalar, nas permissões ou nas opções.

## Submitted versions

- 0.3.6, 25 Dec 2026: the converter fixes from the gallery (web components' icons and scroll panels, closed details,
  spaces at line breaks, list bullets, swatch buttons) and the audit's (pictures that never finish or are broken left out
  after 15 seconds, Firefox's second click, Ctrl+V on Windows and Linux, "copy part" numbers, a lone % in a sitemap,
  figma.com asked only when the page uses a UI library). Chrome: pending review, publishing automatically; permissions
  and privacy answers unchanged. Firefox: awaiting review, with the source zip, release notes and notes to reviewers
  (they cover the insertAdjacentHTML warning). Opera: awaiting moderation, source link tree/0.3.6, with 0.3.4 and 0.3.5
  still waiting there.
- 0.3.5, 19 Dec 2026: the font fix (DM Sans and other Google fonts named after an optical size, such as "DM Sans 9pt",
  now paste as the family) and the translated name and description. Chrome: pending review, publishing automatically
  once it passes, with the four translated descriptions. Firefox: awaiting review, with the source zip, release notes
  and notes to reviewers; the listing has the translated name, summary and description in es-ES, ja, ko and pt-BR.
  Opera: submitted for moderation, with 0.3.4 still waiting there, with the translated descriptions.
