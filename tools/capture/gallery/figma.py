# Drives Figma in the browser (the debug Chrome on port 9222, through ~/.claude/scripts/cdp.py) for the gallery.
# The tab is the one whose id is in $FIGMA_TAB; open one with `cdp.py newtab https://www.figma.com/design/new`.
#   python3 gallery/figma.py new "<file name>"        make a new file in the tab, name it, print its key
#   python3 gallery/figma.py open <file key>          open a file in the tab
#   python3 gallery/figma.py rename <name>            name the file open in the tab
#   python3 gallery/figma.py paste <copy.html>        clear the page, paste the copy, wait for its frame (up to 4 min)
#   python3 gallery/figma.py export <slug>            each page frame of a site's paste at 1:1 to out/gallery/<slug>-<page>.figma.png
#   python3 gallery/figma.py frame <name> <out.png>   one top-level frame at 1:1
#   python3 gallery/figma.py detach                   detach every variable the paste linked (Figma links colours to its UI kits)
#   python3 gallery/figma.py font <from> <to>         swap a font family Figma lacks for one it has, style for style
# Then `python3 diff.py out/gallery/<slug>` (diff.py pairs <x>.png with <x>.figma.png) compares them.
import base64, json, os, re, sys, time
sys.path.insert(0, os.path.expanduser('~/.claude/scripts')); import cdp

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'out', 'gallery')
TAB = 'id:' + os.environ['FIGMA_TAB']

def site(slug):
    return next(s for s in json.load(open(os.environ.get('SITES') or os.path.join(HERE, 'sites.json'))) if s['slug'] == slug)

def rename(t, name):
    # The plugin API can't name a file (figma.root.name stays "Untitled"), and a Community file takes its title from
    # it: so the title bar's name, double-clicked into a text box.
    t.js("(()=>{const b=[...document.querySelectorAll('button')].find(b=>/, file name$/.test(b.getAttribute('aria-label')||''));if(b)b.id='fname';return !!b})()") or sys.exit('no file name in the title bar')
    cdp.op_dblclick(t, ['#fname']); time.sleep(1)
    t.js("(()=>{const i=[...document.querySelectorAll('input')].find(i=>i.getAttribute('aria-label')==='File name'||i===document.activeElement);if(i)i.id='fnamein';return !!i})()") or sys.exit('the file name box did not open')
    cdp.op_fill(t, ['#fnamein', name]); cdp.op_press(t, ['Enter']); time.sleep(2)
    if t.js("figma.root.name") != name: sys.exit(f'the file is still named {t.js("figma.root.name")!r}')

def export(t, node_js, path):
    b64 = t.js(f"""(async()=>{{const n={node_js};const u=await n.exportAsync({{format:'PNG',constraint:{{type:'SCALE',value:1}}}});
      let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}})()""")
    open(path, 'wb').write(base64.b64decode(b64))
    print('wrote', path)

cmd, args = sys.argv[1], sys.argv[2:]
with cdp.Tab(TAB, timeout=900) as t:  # detaching a big file (Docsify, 30,000px) took over 5 minutes
    if cmd in ('new', 'open'):
        cdp.op_nav(t, ['https://www.figma.com/design/' + ('new' if cmd == 'new' else args[0] + '/')])
        # Wait for the file itself, not a fixed time: on a busy 8 GB Mac a cold load takes over a minute (29 Dec 2026).
        api = "typeof figma === 'object' && !!figma.currentPage"
        page = "document.readyState === 'complete' && !!document.querySelector('canvas') && !!document.title.replace(/^Figma$/, '')"
        for _ in range(90):
            time.sleep(1)
            got = {k: t.js(js) for k, js in (('the plugin API', api), ("the file's page", page))}
            if all(got.values()): break
            # Chrome turns WebGL off after its graphics process crashes, and Figma then sends every file back to Recents.
            if t.js("document.body.innerText.includes(\"WebGL isn't supported\")"): sys.exit("Figma can't open files: this Chrome has WebGL turned off (restart Chrome)")
        else: sys.exit(f"Figma didn't load in 90 s: still missing {' and '.join(k for k, v in got.items() if not v)}")
        if cmd == 'new':
            # The plugin API comes up before the file exists: its address keeps /design/new and the title bar has no
            # name to edit for a few seconds more (geekdoc, 28 Dec 2026).
            for _ in range(60):
                if re.search(r'/design/[A-Za-z0-9]{10,}', t.js("location.href")) and t.js("!![...document.querySelectorAll('button')].find(b=>/, file name$/.test(b.getAttribute('aria-label')||''))"): break
                time.sleep(1)
            rename(t, args[0])
        print(t.js("location.href"))
    elif cmd == 'rename':
        rename(t, args[0])
    elif cmd == 'paste':
        before = t.js("figma.currentPage.children.length")
        t.js("(()=>{figma.currentPage.children.forEach(n=>n.remove());return 1})()")
        cdp.op_click(t, ['canvas']); time.sleep(0.5)
        print(cdp.op_paste(t, [args[0]]))
        for i in range(240):
            time.sleep(1)
            got = t.js("figma.currentPage.children.map(n=>n.name+' '+Math.round(n.width)+'x'+Math.round(n.height)).join(' | ')")
            if got: break
        time.sleep(3)
        print('landed after', i + 1, 's:', got or 'NOTHING')
    elif cmd == 'export':
        s = site(args[0])
        for p in s['pages']:
            export(t, f"figma.currentPage.findOne(n=>n.name==={json.dumps(p['name'])}&&n.parent.name==={json.dumps(s['title'])})", os.path.join(OUT, f"{s['slug']}-{p['slug']}.figma.png"))
    elif cmd == 'frame':
        export(t, f"figma.currentPage.findOne(n=>n.name==={json.dumps(args[0])})", args[1])
    elif cmd == 'detach':
        # Figma's paste binds colours, sizes and text styles to variables from the UI kits it turns on in every file
        # (Simple Design System, Material 3). Detach them all, keeping each value, then count what's left.
        print(t.js("""(async()=>{await figma.loadAllPagesAsync();let n=0;
          const unpaint=(ps)=>ps===figma.mixed?ps:ps.map(p=>p.boundVariables&&p.boundVariables.color?(n++,figma.variables.setBoundVariableForPaint(p,'color',null)):p);
          const TEXT=['fontSize','fontFamily','fontStyle','fontWeight','lineHeight','letterSpacing','paragraphSpacing','paragraphIndent'];
          for(const node of figma.root.findAll()){
            const b=node.boundVariables||{};
            if(node.type==='TEXT'){
              // A font Figma doesn't have (Spectrum's adobe-clean) can't be loaded, so its text can't be changed.
              try{await Promise.all(node.getRangeAllFontNames(0,node.characters.length).map(f=>figma.loadFontAsync(f)))}catch(e){continue}
              for(const s of node.getStyledTextSegments(['boundVariables','fills'])){
                for(const k of Object.keys(s.boundVariables||{}))if(TEXT.includes(k)){node.setRangeBoundVariable(s.start,s.end,k,null);n++}
                if(s.fills.some(f=>f.boundVariables&&f.boundVariables.color))node.setRangeFills(s.start,s.end,unpaint(s.fills));
              }
            }
            for(const k of Object.keys(b)){
              if(k==='fills'||k==='strokes'){if(node[k]!==figma.mixed)node[k]=unpaint(node[k])}
              else if(k==='effects')node.effects=node.effects.map(e=>{for(const f of Object.keys(e.boundVariables||{})){e=figma.variables.setBoundVariableForEffect(e,f,null);n++}return e});
              else if(!TEXT.includes(k)&&k!=='componentProperties'){try{node.setBoundVariable(k,null);n++}catch(e){}}
            }
          }
          const still=figma.root.findAll(x=>Object.keys(x.boundVariables||{}).length);
          return 'detached '+n+', nodes still bound: '+still.length+' ('+still.filter(x=>x.type==='TEXT'&&x.hasMissingFont).length+' in a missing font)'})()"""))
    elif cmd == 'font':
        # Text in a font Figma lacks can't be edited range by range, detach included, but the whole text's font can be
        # set: so each run's style is noted, the text set to the new family, then each run's style put back.
        #   font "Alibaba Sans=Noto Sans SC" "SFMono-Regular=Roboto Mono" ...
        swaps = dict(a.split('=', 1) for a in args)
        print(t.js(f"""(async()=>{{await figma.loadAllPagesAsync();const swaps={json.dumps(swaps)};let n=0,skipped=0;
          const fonts=await figma.listAvailableFontsAsync();const key=(x)=>x.toLowerCase().replace(/[ _-]/g,'');
          const styleIn=(family,style)=>{{const have=fonts.filter(f=>f.fontName.family===family).map(f=>f.fontName.style);
            return have.find(h=>key(h)===key(style))??have.find(h=>key(h)==='regular')??have[0]}};
          for(const node of figma.root.findAll(x=>x.type==='TEXT'&&x.hasMissingFont)){{
            const segs=node.getStyledTextSegments(['fontName']).map(s=>{{const to=swaps[s.fontName.family];
              return {{...s,font:to?{{family:to,style:styleIn(to,s.fontName.style)}}:s.fontName,missing:!to}}}});
            try{{for(const s of segs)await figma.loadFontAsync(s.font)}}catch(e){{skipped++;continue}}
            node.fontName=segs[0].font;for(const s of segs)node.setRangeFontName(s.start,s.end,s.font);n++}}
          return 'swapped the fonts of '+n+' texts, '+skipped+' left (another missing font in them)'}})()"""))
    else:
        sys.exit(f'unknown command {cmd}')
