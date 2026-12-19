#!/bin/bash
# Anima's Buddy plugin (open and signed in, in the Figma tab given): for each name=url, take the reference shot, start a
# new chat, send "Import this page: <url>" as Anima's docs say, and wait until Buddy says it's done.
#   bench/anima.sh <Figma tab url part> name=url ...
# Prints the seconds it took and the frames on the page afterwards; Buddy makes mobile, tablet and desktop frames.
cd "$(dirname "$0")/.."
tab=$1; shift
for pair in "$@"; do
  name=${pair%%=*}; url=${pair#*=}
  echo "== $name pressure $(sysctl -n kern.memorystatus_vm_pressure_level)"
  node --max-old-space-size=768 bench/ref.mjs out/bench/anima/ref $name
  python3 bench/frame_eval.py $tab data:text/html "(async()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='New Chat').click();await new Promise(r=>setTimeout(r,2000));bench.type(document.querySelector('textarea'),'Import this page: $url');await new Promise(r=>setTimeout(r,300));[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.innerText).trim()==='Send').click();return 1})()" >/dev/null
  t0=$(date +%s)
  while [ $(( $(date +%s) - t0 )) -lt 2400 ]; do
    sleep 10
    said=$(python3 bench/frame_eval.py $tab data:text/html 'document.body.innerText.slice(-1200)' | grep -o -E 'Are you happy|limit|Upgrade to continue|went wrong|[Ff]ailed[^\\]{0,80}' | head -1)
    case "$said" in "") ;; *) break ;; esac
  done
  echo "$name $(( $(date +%s) - t0 )) s: $said"
  python3 ~/.claude/scripts/cdp.py -t $tab 'eval figma.currentPage.children.map(f=>f.id+" "+f.name.slice(0,48)+" "+Math.round(f.width)+"x"+Math.round(f.height)).join("|")' | tail -1
done
