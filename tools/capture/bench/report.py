# Join every tool's scores (score.py), timings (times.csv) and what each needed into the benchmark's one CSV.
#   python3 bench/report.py out/bench > accuracy.csv
# A page a tool was run on but has no render for is written as failed, with the reason from NOTES.
import csv, io, json, os, subprocess, sys

bench = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
PAGES = json.load(open(f'{here}/pages.json'))
TOOLS = {  # folder: (name, how it was run, account needed, paid plan needed, free-plan limit)
    'lofting': ('Lofting', 'Chrome extension 0.3.4', 'no', 'no', 'none'),
    'export-to-figma': ('Export to Figma', 'Chrome extension 1.3.0', 'yes', 'no', '10 exports a month'),
    'html-to-design-plugin': ('html.to.design', 'Figma plugin, viewport set to 1440', 'no', 'no',
                              '10 imports without an account, then 10 a month'),
    'html-to-design-extension': ('html.to.design', 'Chrome extension, .h2d file imported with the plugin', 'no', 'no',
                                 '10 imports without an account, then 10 a month'),
    'builder-io': ('Builder.io', 'Chrome extension 2.1.2, pasted into the Figma plugin', 'yes', 'no', 'none hit in 8 imports'),
    'anima': ('Anima', 'Figma plugin (Buddy 1.19.9)', 'yes', 'no', '5 chats'),
}
NOTES = {
    ('lofting', 'docs'): 'Copied twice; Figma made no frame from either paste',
    ('export-to-figma', 'shop'): "The extension's toolbar never showed in 300 s: the page's CSS hides its empty host element",
    ('export-to-figma', 'blog'): 'Re-run: the first render drew a layer hanging outside the frame',
    ('builder-io', 'fonts-icons'): 'Re-run: our script missed the plugin window the first time',
    ('anima', 'blog'): 'The frame was 900 tall and clipped the article below it; made 3862 tall by hand it scores 9.7',
    ('anima', 'marketing'): 'Seconds are to when we next looked, so up to two minutes high',
    ('html-to-design-extension', 'marketing'): 'Captured in dark mode, so scored against the page in dark mode',
    ('html-to-design-extension', 'docs'): 'Captured in dark mode, so scored against the page in dark mode',
}

scores = list(csv.DictReader(io.StringIO(subprocess.run(
    [sys.executable, f'{here}/score.py'] + [f'{bench}/{t}' for t in TOOLS if os.path.isdir(f'{bench}/{t}')],
    capture_output=True, text=True, check=True).stdout)))
out = csv.writer(sys.stdout)
out.writerow(['tool', 'route', 'page', 'url', 'run_at', 'viewport_width', 'result', 'mean_diff', 'mean_diff_overlap',
              'bad_band_share', 'bands', 'page_height', 'frame_width', 'frame_height', 'text_layers', 'text_recall',
              'image_layers', 'image_cover', 'layers', 'seconds', 'account_needed', 'paid_plan_needed',
              'free_plan_limit', 'note'])
for folder, (name, route, account, paid, limit) in TOOLS.items():
    if not os.path.isdir(f'{bench}/{folder}'):
        continue
    times = {}
    if os.path.exists(f'{bench}/{folder}/times.csv'):
        for row in csv.reader(open(f'{bench}/{folder}/times.csv')):
            times[row[0]] = row  # the last run of a page wins, as it's the one scored
    for page, url in PAGES.items():
        s = next((r for r in scores if r['tool'] == folder and r['page'] == page), None)
        t = times.get(page)
        if not s and not t:
            continue
        out.writerow([name, route, page, url, t[1] if t else '', 1440, 'scored' if s else 'failed',
                      *([s['mean'], s['mean_overlap'], s['bad_bands'], s['bands'], s['page_h'], s['frame_w'],
                         s['frame_h'], s['text_layers'], s['text_recall'], s['image_layers'], s['image_cover'],
                         s['layers']] if s else [''] * 12),
                      t[2] if t else '', account, paid, limit, NOTES.get((folder, page), '')])
