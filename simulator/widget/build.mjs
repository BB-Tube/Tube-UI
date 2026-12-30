// Builds the iPhone widget from the simulator's own code: `npm run widget [out folder] [--no-samples]`.
// --no-samples leaves out the built-in sample pictures, so only your own frames are on the widget.
// - ../anim.js goes in unchanged, so the widget's shuttle is the simulator's shuttle.
// - ../pipeline.js makes the pictures: the built-in samples, stretched to fill a 300x300 screen (60x60 dots),
//   plus every frame you saved from the simulator's "Copy widget frame" button into widget/frames/*.txt.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), here = fileURLToPath(new URL('.', import.meta.url));
const { frames } = require('./sample-frames.cjs');
const args = process.argv.slice(2), noSamples = args.includes('--no-samples'), outArg = args.find(a => !a.startsWith('--'));
const photos = noSamples ? [] : Object.entries(frames(60, 60, ['Sunset', 'Bubbles', 'Test card'])).map(([name, d]) => ({ name, w: 60, h: 60, d }));
// 2 codes (0-8) per character, so a 160x160 picture takes 12.8 KB of the widget's 64 KB
const pack = d => { let o = ''; for (let i = 0; i < d.length; i += 2) { let v = +d[i] * 9 + (+d[i + 1] || 0) + 35; if (v >= 92) v++; o += String.fromCharCode(v); } return o; };
const shrink = (p, side) => { const k = Math.min(1, side / Math.max(p.w, p.h)); if (k === 1) return p; const w = Math.round(p.w * k), h = Math.round(p.h * k); let d = '';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d += p.d[Math.floor(y / k) * p.w + Math.floor(x / k)]; return { ...p, w, h, d }; };
for (const f of existsSync(here + 'frames') ? readdirSync(here + 'frames').filter(f => f.endsWith('.txt')).sort() : []) {
  const [name, size, d, o] = readFileSync(here + 'frames/' + f, 'utf8').trim().split(':'), [w, h] = size.split('x').map(Number);
  if (!/^[0-8]+$/.test(d) || d.length !== w * h) { console.warn('skipped ' + f + ': not a widget frame'); continue; }
  photos.push({ name: name.slice(0, 20) || f.replace('.txt', ''), w, h, d, ...(/^[0-9a-f]{3456}$/.test(o || '') ? { o } : {}) });
}
const anim = readFileSync(here + '../anim.js', 'utf8').replace(/\nif \(typeof module[^\n]*\n?$/, '\n');
const src = readFileSync(here + 'widget.src.js', 'utf8').replace('/*@ANIM*/', anim.trim());
if (!photos.length) throw new Error('no pictures: add frames to widget/frames or drop --no-samples');
// the largest picture size, up to 160 dots a side, that keeps the widget under its 64 KB; the original-photo previews go only if nothing fits with them
const LIMIT = 64000, SIDES = [160, 150, 140, 130, 120, 110, 100, 90, 80, 70, 60, 50, 40];
const make = (side, previews) => src.replace('/*@FRAMES*/', () => JSON.stringify(photos.map(p => shrink(p, side)).map(({ o, ...p }) => ({ ...p, d: pack(p.d), ...(previews && o ? { o } : {}) }))));
let code, side, size;
search: for (const previews of [true, false]) for (side of SIDES) {
  code = make(side, previews); size = Buffer.byteLength(code);
  if (size <= LIMIT) { if (!previews) console.warn('left out the original-photo previews so that ' + photos.length + ' pictures fit'); break search; }
}
if (size > LIMIT) { console.error(`${photos.length} pictures don't fit in the widget: ${size.toLocaleString()} bytes at the smallest size, limit ${LIMIT.toLocaleString()}. Remove some from widget/frames. Nothing was written.`); process.exit(1); }
const out = outArg || here + 'out'; mkdirSync(out, { recursive: true }); writeFileSync(out + '/widget.js', code);
const json = JSON.parse(readFileSync(here + 'widget.json', 'utf8')); writeFileSync(out + '/widget.json', JSON.stringify(json, null, 1));
console.log(`widget.js: ${size.toLocaleString()} bytes (limit 65,536), ${photos.length} pictures, up to ${side} dots a side -> ${out}`);
