// Checks the plugin's matching: names, words and variant choice. The swap itself was tried in Figma (README).
//   node tools/figma-plugin/test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { alike } from '../capture/components.mjs';

const code = readFileSync(new URL('code.js', import.meta.url), 'utf8');
const { pick, key, parse, SAME } = vm.runInNewContext(`${code};({ pick, key, parse, SAME })`, { figma: {} });

for (const w of ['sm', 'outline', 'solid', 'danger', 'primary']) assert.deepEqual([...alike(w)], [...SAME.find((s) => s.includes(w)) ?? [w]], 'SAME differs from components.mjs');

assert.equal(key('<Button>'), 'button');
assert.equal(key('Inputs/Icon Button'), 'iconbutton');
assert.equal(JSON.stringify(parse('Button / contained / sizeSmall')), JSON.stringify({ name: 'Button', words: ['contained', 'sizesmall'] }));
assert.equal(parse('div'), null);
assert.equal(parse('Frame 12'), null);
assert.equal(parse('Container'), null); // Figma's name for a plain box
assert.equal(parse('Checkbox / sizeMedium:margin'), null); // Figma's box for its margin

const variants = [
  { props: { Size: 'Large', Variant: 'Text', State: 'Enabled' } },
  { props: { Size: 'Small', Variant: 'Outlined', State: 'Hovered' } },
  { props: { Size: 'Small', Variant: 'Outlined', State: 'Enabled' } },
  { props: { Size: 'Medium', Variant: 'Contained', State: 'Enabled' } },
];
assert.equal(pick(variants, ['outlined', 'sizesmall']), variants[2]); // MUI's words, the resting state
assert.equal(pick(variants, ['outline', 'sm']), variants[2]); // shadcn/ui's and Bootstrap's words
assert.equal(pick(variants, ['contained', 'sizemedium', 'colorprimary']), variants[3]);
assert.equal(pick(variants, []), variants[0]); // nothing said: the set's default
console.log('ok');
