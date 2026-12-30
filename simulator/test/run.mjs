// Plain Node tests for the pipeline and the build animations. No packages needed.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const Pipe = require('../pipeline.js'), Anim = require('../anim.js');
const W = 300, H = 400, img = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; img.set([x / W * 255, y / H * 255, 128 + 127 * Math.sin(x / 20), 255], i); }
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('pure palette colors map to themselves', () => {
  const px = new Uint8ClampedArray(32); Pipe.PALETTE.slice(0, 8).forEach((c, i) => px.set([...c.rgb, 255], i * 4));
  assert.deepEqual(Array.from(Pipe.run(px, 8, 1, { mode: 'fixed', dither: 'none' }).idx), [0, 1, 2, 3, 4, 5, 6, 7]);
});
for (const dither of ['fs', 'bayer']) ok(`50% grey dithers to half white (${dither})`, () => {
  const g = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < g.length; i += 4) g.set([188, 188, 188, 255], i);
  const r = Pipe.run(g, W, H, { mode: 'fixed', enabled: [0, 1], dither, strength: 1 });
  assert.ok(Math.abs(r.count[1] / (W * H) - 0.5) < 0.02);
});
ok('k-means uses only enabled colors and is repeatable', () => {
  const a = Pipe.run(img, W, H, { mode: 'kmeans', k: 6, dither: 'fs', enabled: [0, 1, 2, 4], seed: 3 });
  const b = Pipe.run(img, W, H, { mode: 'kmeans', k: 6, dither: 'fs', enabled: [0, 1, 2, 4], seed: 3 });
  assert.ok(a.used.every(i => [0, 1, 2, 4].includes(i))); assert.deepEqual(a.idx, b.idx);
});
ok('pack4 is 60,000 bytes, high nibble first', () => {
  assert.equal(Pipe.pack4(new Uint8Array(W * H)).length, 60000);
  assert.deepEqual(Array.from(Pipe.pack4(new Uint8Array([2, 4, 7, 1]))), [0x24, 0x71]);
});
for (const st of Anim.STRATEGIES) ok(`${st.name} builds the whole picture`, () => {
  const sim = new Anim.Sim(W, H); sim.goal.set(Pipe.run(img, W, H, { mode: 'fixed', dither: 'fs' }).idx); sim.animate = false;
  st.start(sim); let i = 0; while (!sim.done() && i++ < 1e6) st.tick(sim, 5);
  assert.ok(sim.done()); if (st.id !== 'instant') assert.ok(Math.abs(sim.t - st.estimate(sim)) / sim.t < 0.1, 'estimate within 10%');
});
for (const st of Anim.STRATEGIES) ok(`${st.name} finishes after the picture changes mid-build`, () => {
  const sim = new Anim.Sim(100, 100); sim.goal.fill(2); sim.animate = false; st.start(sim);
  for (let i = 0; i < 1e6 && sim.placed < 3000 && st.id !== 'instant'; i++) st.tick(sim, 1);
  for (let y = 0; y < 100; y++) sim.goal.fill(4, y * 100, y * 100 + 50); // the left half changes
  const right = sim.now.filter((c, i) => i % 100 >= 50 && c === 2).length; if (st.id !== 'instant') sim.clearColumn = (f => function (x) { assert.ok(x < 50, 'keeps the unchanged half'); f.call(this, x); })(sim.clearColumn);
  let i = 0; while (!sim.done() && i++ < 1e6) st.tick(sim, 1); assert.ok(sim.done()); if (st.id === 'shuttle') assert.ok(right > 0);
});
console.log(n + ' tests passed');
