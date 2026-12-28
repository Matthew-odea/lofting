# Publishes the Figma file open in the tab $FIGMA_TAB (see figma.py) to Figma Community as Lofting, through the
# browser's own dialogs, since Figma has no API for it. Publishing too often gets refused, so keep 10 minutes or more
# between two (gallery/batch.mjs waits).
#   python3 gallery/publish.py new <desc.txt> <cover.jpg> <carousel.jpg...>   first publish; prints the Community link
#   python3 gallery/publish.py show                       print the Community description now live, and close the dialog
#   python3 gallery/publish.py update [<desc.txt>] [<cover.jpg> <carousel.jpg...>]
#                                                         publish the file's changes; a new description or new pictures
#                                                         replace the old ones, otherwise they stay
# desc.txt: paragraphs split by blank lines. Pictures: 1920x1080 jpgs (gallery/covers.py).
import os, sys, time, re
sys.path.insert(0, os.path.expanduser('~/.claude/scripts')); import cdp

TAB = 'id:' + os.environ['FIGMA_TAB']

def mark(t, js, idn):
    if not t.js(f"(()=>{{const e=({js});if(!e)return false;e.id={idn!r};return true}})()"):
        sys.exit(f'not found: {js}')
    return '#' + idn

def dialog_button(t, label, idn):
    cdp.op_click(t, [mark(t, f"[...document.querySelectorAll('[role=dialog] button')].reverse().find(b=>b.innerText.trim()==={label!r})", idn)])

def describe(t, desc):
    paras = [p.strip() for p in open(desc).read().split('\n\n') if p.strip()]
    box = mark(t, "[...document.querySelectorAll('[contenteditable=true]')].find(e=>e.offsetParent&&e.closest('[role=dialog]'))", 'pubdesc')
    cdp.op_click(t, [box]); time.sleep(0.3)
    t.js("(()=>{const e=document.querySelector('#pubdesc');const r=document.createRange();r.selectNodeContents(e);const s=getSelection();s.removeAllRanges();s.addRange(r);return 1})()")
    cdp.op_press(t, ['Delete']); time.sleep(0.3)
    for i, p in enumerate(paras):
        if i: cdp.op_press(t, ['Enter']); time.sleep(0.2)
        t.once('Input.insertText', {'text': p}); time.sleep(0.3)
    got = t.js("document.querySelector('#pubdesc').innerText.replace(/\\s+/g,' ').trim()")
    want = re.sub(r'\s+', ' ', ' '.join(paras)).strip()
    if got != want: sys.exit(f'description came out different:\n{got[:300]}\nnot\n{want[:300]}')

def pictures(t, cover, carousel):
    print(cdp.op_uploadjs(t, ["[...document.getElementsByTagName(`input`)].find(i=>i.type==`file`&&!i.multiple)", cover])); time.sleep(4)
    if carousel:
        # Pictures already there stay unless removed: remove them first, so the carousel is only the new ones.
        while t.js("[...document.querySelectorAll('[role=dialog] button')].some(b=>/^(Remove|Delete)/.test(b.getAttribute('aria-label')||''))"):
            cdp.op_click(t, [mark(t, "[...document.querySelectorAll('[role=dialog] button')].find(b=>/^(Remove|Delete)/.test(b.getAttribute('aria-label')||''))", 'rm')]); time.sleep(0.8)
        print(cdp.op_uploadjs(t, ["[...document.getElementsByTagName(`input`)].find(i=>i.type==`file`&&i.multiple)", *carousel])); time.sleep(8)

def final(t):
    supp = mark(t, "[...document.querySelectorAll('[role=dialog] input')].find(i=>i.placeholder&&i.placeholder.startsWith('Email or website'))", 'supp')
    if t.js("document.querySelector('#supp').value") != 'https://lofting.dev':
        cdp.op_click(t, [supp]); t.js("document.querySelector('#supp').select()"); time.sleep(0.3)
        t.once('Input.insertText', {'text': 'https://lofting.dev'}); time.sleep(0.4)
    if t.js("[...document.querySelectorAll('[role=dialog]')].some(d=>/I agree to the Community Terms/.test(d.innerText))"):
        mark(t, "(()=>{const l=[...document.querySelectorAll('[role=dialog] label,[role=dialog] div')].find(e=>e.childElementCount<4&&/^I agree to the Community Terms of Service$/.test(e.innerText.trim()));return l&&(l.querySelector('input[type=checkbox]')||l.parentElement.querySelector('input[type=checkbox]'))})()", 'tos')
        if not t.js("document.querySelector('#tos').checked"): cdp.op_click(t, ['#tos']); time.sleep(0.6)
    author = t.js("[...document.querySelectorAll('[role=dialog] input[type=radio]')].filter(r=>r.checked).map(r=>(r.closest('label')||r.parentElement.parentElement).innerText.trim().replace(/\\s+/g,' ')).join(' | ')")
    if author and 'Lofting' not in author: sys.exit(f'author is {author}, not Lofting')
    if t.js("document.querySelector('#supp').value") != 'https://lofting.dev': sys.exit('support contact not set')

cmd, args = sys.argv[1], sys.argv[2:]
with cdp.Tab(TAB, timeout=120) as t:
    cdp.op_press(t, ['Escape']); time.sleep(0.5)
    cdp.op_click(t, [mark(t, "[...document.querySelectorAll('button,[role=button]')].find(b=>(b.getAttribute('aria-label')||b.innerText).trim()==='Share')", 'shr')]); time.sleep(3)
    if cmd == 'new':
        cdp.op_clicktext(t, ['Publish to Community']); time.sleep(5)
        describe(t, args[0])
        cdp.op_click(t, [mark(t, "[...document.querySelectorAll('[role=dialog] button,[role=dialog] [role=combobox]')].find(b=>/Select a category/.test(b.innerText))", 'pubcat')]); time.sleep(1.2)
        cdp.op_click(t, [mark(t, "[...document.querySelectorAll('[role=option],[role=menuitem],[role=menuitemradio]')].find(e=>e.innerText.trim()==='Website templates')", 'optwt')]); time.sleep(1)
        dialog_button(t, 'Next', 'nx1'); time.sleep(3)
        pictures(t, args[1], args[2:])
    elif cmd == 'show':
        cdp.op_clicktext(t, ['Update Community file']); time.sleep(3)
        cdp.op_clicktext(t, ['Publish update…']); time.sleep(5)
        print(t.js("[...document.querySelectorAll('[contenteditable=true]')].find(e=>e.offsetParent&&e.closest('[role=dialog]')).innerText.replace(/\\n{2,}/g,'\\n\\n').trim()"))
        for _ in range(3): cdp.op_press(t, ['Escape']); time.sleep(0.6)
        sys.exit(0)
    elif cmd == 'update':
        cdp.op_clicktext(t, ['Update Community file']); time.sleep(3)
        cdp.op_clicktext(t, ['Publish update…']); time.sleep(5)
        desc = next((a for a in args if a.endswith('.txt')), None)
        pics = [a for a in args if not a.endswith('.txt')]
        if desc: describe(t, desc)
        dialog_button(t, 'Next', 'nx1'); time.sleep(3)
        if pics: pictures(t, pics[0], pics[1:])
    else:
        sys.exit(f'unknown command {cmd}')
    dialog_button(t, 'Next', 'nx2'); time.sleep(3)
    final(t)
    label = 'Publish' if cmd == 'new' else next(l for l in ('Publish update', 'Publish') if t.js(f"[...document.querySelectorAll('[role=dialog] button')].some(b=>b.innerText.trim()==={l!r})"))
    if t.js(f"[...document.querySelectorAll('[role=dialog] button')].reverse().find(b=>b.innerText.trim()==={label!r}).disabled"): sys.exit(f'{label} is disabled')
    dialog_button(t, label, 'pubbtn'); time.sleep(10)
    links = t.js("[...document.querySelectorAll('a[href*=\"/community/file/\"]')].map(a=>a.href.split('?')[0])")
    text = t.js("[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText).join(' ').replace(/\\s+/g,' ').slice(0,300)")
    print('published:', links[0] if links else 'no link seen', '|', text)
