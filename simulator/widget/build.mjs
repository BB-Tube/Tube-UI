// Builds the iPhone widget from the simulator's own code: `npm run widget [out folder] [--no-samples]`.
// --no-samples leaves out the built-in sample pictures, so only your own frames are on the widget.
// - ../anim.js goes in unchanged, so the widget's shuttle is the simulator's shuttle.
// - ../pipeline.js makes the pictures: the built-in samples, stretched to fill a 300x300 screen (60x60 dots),
//   plus every frame you saved from the simulator's "Copy widget frame" button into widget/frames/*.txt.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), here = new URL('.', import.meta.url).pathname;
const { frames } = require('./sample-frames.cjs');
const args = process.argv.slice(2), noSamples = args.includes('--no-samples'), outArg = args.find(a => !a.startsWith('--'));
const photos = noSamples ? [] : Object.entries(frames(60, 60, ['Sunset', 'Bubbles', 'Test card'])).map(([name, d]) => ({ name, w: 60, h: 60, d }));
for (const f of existsSync(here + 'frames') ? readdirSync(here + 'frames').filter(f => f.endsWith('.txt')).sort() : []) {
  const [name, size, d] = readFileSync(here + 'frames/' + f, 'utf8').trim().split(':'), [w, h] = size.split('x').map(Number);
  if (!/^[0-8]+$/.test(d) || d.length !== w * h) { console.warn('skipped ' + f + ': not a widget frame'); continue; }
  photos.push({ name: name.slice(0, 20) || f.replace('.txt', ''), w, h, d });
}
const anim = readFileSync(here + '../anim.js', 'utf8').replace(/\nif \(typeof module[^\n]*\n?$/, '\n');
const code = readFileSync(here + 'widget.src.js', 'utf8').replace('/*@ANIM*/', anim.trim()).replace('/*@FRAMES*/', JSON.stringify(photos));
const out = outArg || here + 'out'; if (!photos.length) throw new Error('no pictures: add frames to widget/frames or drop --no-samples'); mkdirSync(out, { recursive: true }); writeFileSync(out + '/widget.js', code);
const json = JSON.parse(readFileSync(here + 'widget.json', 'utf8')); writeFileSync(out + '/widget.json', JSON.stringify(json, null, 1));
console.log(`widget.js: ${code.length.toLocaleString()} bytes (limit 65,536), ${photos.length} pictures -> ${out}`);
