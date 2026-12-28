# Checks paste-check.py's matching and table, without Figma: python3 paste-check.test.py
import importlib, os, sys, tempfile

pc = importlib.import_module('paste-check')

with tempfile.TemporaryDirectory() as out:
    os.makedirs(f'{out}/shop')
    os.makedirs(f'{out}/empty')
    for f in ('2-cart.html', '2-cart.png', '1-home.html', '1-home.png', '1-home.figma.png'):
        open(f'{out}/shop/{f}', 'w').close()
    pages = pc.expected(['shop'], out)
    assert pages == {'shop / 1-home': f'{out}/shop/1-home.png', 'shop / 2-cart': f'{out}/shop/2-cart.png'}, pages
    try:
        pc.expected(['shop', 'empty', 'nowhere'], out)
        assert False, 'a set without captures was accepted'
    except SystemExit as e:
        assert 'empty, nowhere' in str(e), e

# An older paste's frame doesn't count as this paste's; without a paste, the last of a name does.
found = [['1:2', 'shop / 1-home', 40], ['9:9', 'shop / 2-cart', 7], ['1:5', 'shop / 1-home', 41]]
assert pc.landed(found, {'1:2', '9:9'}) == {'shop / 1-home': '1:5'}
assert pc.landed(found) == {'shop / 1-home': '1:5', 'shop / 2-cart': '9:9'}

ok, bad = ('10x10 vs 10x10 mean 1.0', False), ('10x10 vs 10x10 mean 40.0', True)
lines, code = pc.table({'shop / 1-home': ok, 'shop / 2-cart': bad, 'shop / 3-pay': None})
assert code == 1 and lines[-1] == '3 frames: 1 match, 1 flagged, 1 missing', lines
assert lines[0].startswith('shop/1-home ') and lines[2].endswith(' MISSING'), lines
assert pc.table({'shop / 1-home': ok})[1] == 0
assert pc.table({'shop / 1-home': bad})[1] == 1
assert pc.table({'shop / 1-home': None})[1] == 1
print('ok')
