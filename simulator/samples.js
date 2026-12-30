/* Built-in sample pictures. All are original drawings made in code for this project. */
var Samples = (function () {
/* ---------- my own sample drawings ---------- */
function mk(fn) { const c = document.createElement('canvas'); c.width = 600; c.height = 800; fn(c.getContext('2d'), 600, 800); return c; }
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
var SAMPLES = [
  ['Sunset', mk((g, w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h * .62);
    [[0, '#1b1446'], [.35, '#6b2c7a'], [.62, '#e0466b'], [.85, '#ff9a3c'], [1, '#ffd36b']].forEach(s => gr.addColorStop(...s));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const sun = g.createRadialGradient(w * .62, h * .5, 10, w * .62, h * .5, 170); sun.addColorStop(0, '#fffbe0'); sun.addColorStop(.35, '#ffe58a'); sun.addColorStop(.36, 'rgba(255,190,90,.55)'); sun.addColorStop(1, 'rgba(255,120,80,0)');
    g.fillStyle = sun; g.fillRect(0, 0, w, h);
    const r = rnd(5); g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) { g.globalAlpha = r() * .8; g.fillRect(r() * w, r() * h * .28, 2, 2); } g.globalAlpha = 1;
    [['#5a2f6e', .58, 60], ['#2f3f7a', .63, 45], ['#1f6b5c', .7, 70], ['#13392f', .78, 55]].forEach(([c, y, a], i) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 10) g.lineTo(x, h * y - Math.sin(x / 90 + i * 2) * a - Math.sin(x / 31 + i) * a * .25);
      g.lineTo(w, h); g.fill();
    });
    gr = g.createLinearGradient(0, h * .82, 0, h); gr.addColorStop(0, '#ff8a5c'); gr.addColorStop(1, '#2a1550');
    g.fillStyle = gr; g.fillRect(0, h * .84, w, h * .16);
    g.fillStyle = 'rgba(255,240,180,.8)'; for (let i = 0; i < 9; i++) g.fillRect(w * .62 - 60 + i * 4 - (i % 3) * 8, h * .86 + i * 12, 120 - i * 10, 4);
    g.fillStyle = '#0a1a16'; g.beginPath(); g.moveTo(60, h * .84); g.lineTo(80, h * .62); g.lineTo(100, h * .84); g.fill();
    g.beginPath(); g.moveTo(95, h * .84); g.lineTo(118, h * .56); g.lineTo(141, h * .84); g.fill();
  })],
  ['Fruit', mk((g, w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2c5e8a'); gr.addColorStop(.62, '#163a5a'); gr.addColorStop(.62, '#8a5a32'); gr.addColorStop(1, '#4a2e18');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const ball = (x, y, r, c1, c2) => { const q = g.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    g.fillStyle = '#e9e4d8'; g.beginPath(); g.ellipse(300, 600, 250, 70, 0, 0, 7); g.fill();
    g.fillStyle = '#c9c1b0'; g.beginPath(); g.ellipse(300, 590, 210, 45, 0, 0, 7); g.fill();
    g.strokeStyle = '#f3d23a'; g.lineWidth = 46; g.lineCap = 'round'; g.beginPath(); g.arc(250, 380, 190, .35, 1.45); g.stroke();
    ball(200, 520, 95, '#ffb15c', '#d9590f'); ball(395, 515, 100, '#ff6a6a', '#9e0f1c');
    for (let i = 0; i < 14; i++) ball(300 + (i % 4) * 34 - 50 + (i / 4 | 0) * 8, 400 + (i / 4 | 0) * 32, 24, '#b98cff', '#4c1f86');
    ball(470, 600, 55, '#c8ff6a', '#3f8f16');
    g.fillStyle = '#3f8f16'; g.beginPath(); g.ellipse(410, 412, 34, 12, -.5, 0, 7); g.fill();
  })],
  ['Test card', mk((g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let a = 0; a < 360; a++) for (let r = 0; r < 200; r += 4) { g.fillStyle = `hsl(${a},100%,${100 - r / 4}%)`; g.beginPath(); g.arc(300, 250, 200 - r, (a - 1) * Math.PI / 180, (a + .6) * Math.PI / 180); g.lineTo(300, 250); g.fill(); }
    for (let i = 0; i < 16; i++) { const v = Math.round(i * 17); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * w / 16, 480, w / 16 + 1, 90); }
    const bars = ['#ffffff', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff', '#000000']; bars.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w / 8, 590, w / 8 + 1, 110); });
    let gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(0, 720, w, 80);
  })],
  ['Bubbles', mk((g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#081028'); gr.addColorStop(1, '#2b0a3d'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = rnd(11);
    for (let i = 0; i < 38; i++) { const x = r() * w, y = r() * h, rad = 20 + r() * 110, hue = r() * 360; const q = g.createRadialGradient(x - rad * .3, y - rad * .3, rad * .05, x, y, rad); q.addColorStop(0, `hsla(${hue},100%,85%,.95)`); q.addColorStop(.7, `hsla(${hue},90%,50%,.8)`); q.addColorStop(1, `hsla(${hue},90%,30%,0)`); g.fillStyle = q; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
  })]
];
  return SAMPLES;
})();
