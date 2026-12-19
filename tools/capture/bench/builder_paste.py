# Write the script that hands a Builder.io Copy Layout snapshot to its Figma plugin's "Paste from Chrome" field, as a
# paste would, for frame_eval.py / plugin.py.
#   python3 bench/builder_paste.py <snapshot.json> > paste.js
import json, sys
data = open(sys.argv[1]).read()
print(f"""(async () => {{
  const cancel = [...document.querySelectorAll('button')].find((b) => ['Cancel', 'Close'].includes(b.innerText.trim()));
  if (cancel) {{ cancel.click(); await new Promise((r) => setTimeout(r, 1500)); }}
  const i = document.querySelector('input[placeholder*=snapshot]');
  if (!i) return 'no field';
  i.focus();
  const d = new DataTransfer(); d.setData('text/plain', {json.dumps(data)});
  i.dispatchEvent(new ClipboardEvent('paste', {{ clipboardData: d, bubbles: true, cancelable: true }}));
  return 'pasted';
}})()""")
