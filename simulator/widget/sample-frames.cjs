// Draws the simulator's own sample pictures in plain JS (3x supersampled), stretched to fill a frame of any size, and runs the shared pipeline on them.
const P = require('../pipeline.js');
let SS = 3, W = 60, H = 60, BW = W * SS, BH = H * SS;
function canvas() { return new Float32Array(BW * BH * 3); }
function put(c, x, y, rgb, a = 1) { if (x < 0 || y < 0 || x >= BW || y >= BH) return; const i = (y * BW + x) * 3; for (let k = 0; k < 3; k++) c[i + k] = c[i + k] * (1 - a) + rgb[k] * a; }
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function grad(stops, t) { for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [t0, c0] = stops[i - 1], [t1, c1] = stops[i]; return lerp(hex(c0), hex(c1), (t - t0) / (t1 - t0 || 1)); } return hex(stops.at(-1)[1]); }
function disc(c, cx, cy, r, f) { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) { const d = Math.hypot(x - cx, y - cy) / r; if (d <= 1) put(c, x, y, ...f(d, x, y)); } }
function hsl(h, s, l) { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0) * 255, f(8) * 255, f(4) * 255]; }
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const u = v => v * BW / 600, uy = v => v * BH / 800; // the samples are drawn on 600x800, stretched to fill the frame like the simulator does

const samples = {
  Sunset() { const c = canvas();
    for (let y = 0; y < BH; y++) { const col = grad([[0, '#1b1446'], [.35, '#6b2c7a'], [.62, '#e0466b'], [.85, '#ff9a3c'], [1, '#ffd36b']], Math.min(1, y / (BH * .62))); for (let x = 0; x < BW; x++) put(c, x, y, col); }
    disc(c, u(372), u(400), u(170), d => d < .35 ? [lerp(hex('#fffbe0'), hex('#ffe58a'), d / .35), 1] : [hex('#ffbe5a'), .55 * (1 - d)]);
    [['#5a2f6e', .58, 60], ['#2f3f7a', .63, 45], ['#1f6b5c', .7, 70], ['#13392f', .78, 55]].forEach(([col, yy, a], i) => {
      for (let x = 0; x < BW; x++) { const X = x * 600 / BW, top = u(800 * yy - Math.sin(X / 90 + i * 2) * a - Math.sin(X / 31 + i) * a * .25); for (let y = Math.max(0, Math.floor(top)); y < BH; y++) put(c, x, y, hex(col)); } });
    for (let y = Math.floor(u(672)); y < BH; y++) { const col = grad([[0, '#ff8a5c'], [1, '#2a1550']], (y - u(672)) / (BH - u(672))); for (let x = 0; x < BW; x++) put(c, x, y, col); }
    for (let i = 0; i < 9; i++) for (let y = Math.floor(u(688 + i * 12)); y < u(692 + i * 12); y++) for (let x = Math.floor(u(312 + i * 4 - (i % 3) * 8)); x < u(432 - i * 6 - (i % 3) * 8); x++) put(c, x, y, hex('#fff0b4'), .8);
    return c; },
  Fruit() { const c = canvas();
    for (let y = 0; y < BH; y++) { const t = y / BH, col = t < .62 ? grad([[0, '#2c5e8a'], [1, '#163a5a']], t / .62) : grad([[0, '#8a5a32'], [1, '#4a2e18']], (t - .62) / .38); for (let x = 0; x < BW; x++) put(c, x, y, col); }
    const ell = (cx, cy, rx, ry, col) => { for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(c, x, y, hex(col)); };
    ell(u(300), u(600), u(250), u(70), '#e9e4d8'); ell(u(300), u(590), u(210), u(45), '#c9c1b0');
    for (let a = .35; a < 1.45; a += .004) for (let r = u(167); r < u(213); r += .5) put(c, Math.round(u(250) + Math.cos(a) * r), Math.round(u(380) + Math.sin(a) * r), hex('#f3d23a'));
    const ball = (x, y, r, c1, c2) => disc(c, u(x), u(y), u(r), (d, px, py) => [lerp(hex(c1), hex(c2), Math.min(1, Math.hypot(px - u(x - r * .35), py - u(y - r * .4)) / u(r) * .8)), 1]);
    ball(200, 520, 95, '#ffb15c', '#d9590f'); ball(395, 515, 100, '#ff6a6a', '#9e0f1c');
    for (let i = 0; i < 14; i++) ball(300 + (i % 4) * 34 - 50 + (i / 4 | 0) * 8, 400 + (i / 4 | 0) * 32, 24, '#b98cff', '#4c1f86');
    ball(470, 600, 55, '#c8ff6a', '#3f8f16'); return c; },
  'Test card'() { const c = canvas();
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const X = x * 600 / BW, Y = y * 800 / BH; let col = [128, 128, 128];
      const dx = X - 300, dy = Y - 250, r = Math.hypot(dx, dy);
      if (r < 200) col = hsl((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, 100, 50 + (200 - r) / 4 * 0 + (1 - r / 200) * 50);
      else if (Y >= 480 && Y < 570) { const v = Math.floor(X / 37.5) * 17; col = [v, v, v]; }
      else if (Y >= 590 && Y < 700) col = hex(['#ffffff', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff', '#000000'][Math.floor(X / 75)]);
      else if (Y >= 720) { const v = X / 600 * 255; col = [v, v, v]; }
      put(c, x, y, col); } return c; },
  Bubbles() { const c = canvas();
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) put(c, x, y, lerp(hex('#081028'), hex('#2b0a3d'), (x / BW + y / BH) / 2));
    const r = rnd(11); for (let i = 0; i < 38; i++) { const x = r() * 600, y = r() * 800, rad = 20 + r() * 110, hue = r() * 360;
      disc(c, u(x), u(y), u(rad), d => d < .7 ? [lerp(hsl(hue, 100, 85), hsl(hue, 90, 50), d / .7), .9] : [hsl(hue, 90, 40), .8 * (1 - d) / .3]); } return c; }
};
function frames(fw, fh, names = Object.keys(samples)) {
  // draw each sample on a 60x80 grid (3x supersampled, same shape as the page's 600x800 drawing), then stretch it to fw x fh
  W = 60; H = 80; BW = W * SS; BH = H * SS; const out = {};
  for (const name of names) {
    const big = samples[name](), rgba = new Uint8ClampedArray(fw * fh * 4);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const x0 = Math.floor(x * BW / fw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * BW / fw)), y0 = Math.floor(y * BH / fh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * BH / fh));
      const acc = [0, 0, 0]; let n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * BW + i) * 3; acc[0] += big[k]; acc[1] += big[k + 1]; acc[2] += big[k + 2]; n++; }
      rgba.set([acc[0] / n, acc[1] / n, acc[2] / n, 255], (y * fw + x) * 4);
    }
    const r = P.run(rgba, fw, fh, { mode: 'kmeans', k: 6, dither: 'fs', strength: 0.85, saturation: 40, contrast: 10, seed: 7 });
    out[name] = Array.from(r.idx).join('');
  }
  return out;
}
module.exports = { frames };
