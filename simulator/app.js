/* Page code: photo in, pipeline in a worker, zoomable grid view, build animations, gallery, export. */
{
const PAL = Pipe.PALETTE;
let W = 300, H = 300; // the screen size; set from settings below and changed with setSize()
const $ = id => document.getElementById(id);
const view = $('view'), ctx = view.getContext('2d');
const DEF = { w:300, h:300, mode:'kmeans', k:6, dither:'fs', strength:85, saturation:40, contrast:10, brightness:0, fit:'stretch', look:'grid', enabled:[0,1,2,3,4,5,6,7], rot:0 };
let S = Object.assign({}, DEF);
try { Object.assign(S, JSON.parse(localStorage.getItem('pix8.settings') || '{}')); } catch (e) {}
if (!S.fitV2) { S.fit = 'stretch'; S.fitV2 = 1; } // stretch to fill became the default
if (!S.sizeV2) { S.w = 300; S.h = 300; S.sizeV2 = 1; } // the square screen became the default
W = clampSize(S.w); H = clampSize(S.h);
function clampSize(v) { return Math.max(10, Math.min(600, Math.round((+v || 300) / 10) * 10)); }
const hot = window.claude && window.claude.hot;
if (hot && hot.data && hot.data.S) Object.assign(S, hot.data.S);
hot && hot.snapshot && hot.snapshot(() => ({ S }));

let srcCanvas = null, srcName = 'sunset', frame = new Uint8Array(W * H), result = null;
const img300 = document.createElement('canvas'); img300.width = W; img300.height = H;
const ictx = img300.getContext('2d');

/* ---------- worker ---------- */
let worker = null, busy = false, queued = false, jobId = 0, job = null;
try { worker = new Worker('worker.js'); worker.onmessage = e => finish(e.data); worker.onerror = () => { worker = null; busy = false; process(); }; } catch (e) { worker = null; }
function opts() {
  return { mode:S.mode, k:S.k, dither:S.dither, strength:S.strength/100, saturation:S.saturation, contrast:S.contrast, brightness:S.brightness, enabled:S.enabled.length ? S.enabled : [0,1], seed:7 };
}
function process() {
  if (!srcCanvas) return;
  if (busy) { queued = true; return; }
  busy = true; $('busy').classList.add('on');
  const src = prepared();
  const msg = { id: ++jobId, buf: src.data.buffer, w: W, h: H, o: opts() };
  job = { w: W, h: H };
  if (worker) worker.postMessage(msg, [msg.buf]);
  else setTimeout(() => { const r = Pipe.run(new Uint8ClampedArray(msg.buf), msg.w, msg.h, msg.o); finish({ idx: r.idx.buffer, used: r.used, clusters: r.clusters, count: r.count }); }, 0);
}
function finish(r) {
  if (job.w !== W || job.h !== H) { busy = queued = false; process(); return; } // the screen size changed while this ran
  frame = new Uint8Array(r.idx); result = r; busy = false;
  const sim = build.sim, midBuild = sim.placed > 0 && !build.fresh && !sim.done();
  sim.goal.set(frame); sim.dirty = true; build.playing = false; // a new picture waits for a press
  build.fresh = !midBuild && !sim.done(); // mid-build, Resume keeps the balls and redoes only what differs; otherwise the next build starts empty
  if (build.startNext) { build.startNext = false; restart(); build.fresh = false; build.playing = true; }
  playLabel();
  autoSave();
  if (build.on) loop();
  paint300(); draw(); showMap();
  if (queued) { queued = false; process(); } else $('busy').classList.remove('on');
}

/* ---------- source image ---------- */
function prepared(from = srcCanvas) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rot = ((S.rot % 360) + 360) % 360, sw = rot % 180 ? from.height : from.width, sh = rot % 180 ? from.width : from.height;
  // stretch: fill the whole screen, squashing the photo if it has another shape; cover: fill and crop; contain: whole photo with bars
  const sc = S.fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh), sx = S.fit === 'stretch' ? W / sw : sc, sy = S.fit === 'stretch' ? H / sh : sc;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.save(); g.translate(W / 2, H / 2); g.rotate(rot * Math.PI / 180); g.scale(rot % 180 ? sy : sx, rot % 180 ? sx : sy);
  g.drawImage(from, -from.width / 2, -from.height / 2); g.restore();
  return g.getImageData(0, 0, W, H);
}
function setSource(canvas, name) { emptyUI(false); srcCanvas = canvas; srcName = name; process(); const o = $('orig'), g = o.getContext('2d'); g.clearRect(0, 0, o.width, o.height); g.drawImage(canvas, 0, 0, o.width, o.height); }
function loadFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = () => {
    const m = 1200 / Math.max(im.naturalWidth, im.naturalHeight), s = Math.min(1, m);
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    S.rot = 0; const name = (file.name || 'photo').replace(/\.[^.]+$/, ''); setSource(c, name); store(); keepPhoto(c, name);
  };
  im.onerror = () => { URL.revokeObjectURL(url); toast("That file didn't open as a picture. HEIC photos may need to be exported as JPEG first."); };
  im.src = url;
}
function thumbOf(c) { const t = document.createElement('canvas'); t.width = 75; t.height = 100; const g = t.getContext('2d'); const s = Math.max(75 / c.width, 100 / c.height); g.drawImage(c, (75 - c.width * s) / 2, (100 - c.height * s) / 2, c.width * s, c.height * s); return t; }

/* ---------- screen image + view ---------- */
const RGB = PAL.map(p => p.rgb), EMPTY_I = RGB.length; RGB.push([24, 25, 30]); // an empty slot in build mode
const GHOST_I = RGB.length; for (let i = 0; i < 9; i++) RGB.push(RGB[i].map(v => Math.round(24 + v * 0.13))); // faint target colours for empty slots
function shown() { if (!build.on) return frame; const n = build.sim.now, g = build.sim.goal, ghost = build.ghost, out = build.view;
  for (let i = 0; i < n.length; i++) out[i] = n[i] !== 255 ? n[i] : ghost ? GHOST_I + g[i] : EMPTY_I; return out; }
function paint300() {
  const id = ictx.createImageData(W, H), d = id.data, f = shown();
  for (let i = 0; i < W * H; i++) { const c = RGB[f[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
  ictx.putImageData(id, 0, 0);
}
let cam = { s: 1, x: 0, y: 0 }, fitS = 1, dpr = 1;
function resize() {
  dpr = Math.min(3, window.devicePixelRatio || 1);
  const r = view.getBoundingClientRect(); view.width = Math.round(r.width * dpr); view.height = Math.round(r.height * dpr);
  const was = fitS; fitS = fitScale();
  if (cam.s === was || !cam.init) fit(); else draw();
}
// in build mode the view also holds the machine: a rail above the screen and the shuttle's filling spot to its right
function world() { return build.on ? { x0: -6, y0: -24, x1: W + (build.st.shuttle ? 20 : 6), y1: H + 6 } : { x0: -4, y0: -4, x1: W + 4, y1: H + 4 }; }
const panelW = () => build.on && build.st.shuttle ? (view.getBoundingClientRect().width > 600 ? 210 : 136) : 0; // room kept free for the enlarged shuttle
function fitScale() { const r = view.getBoundingClientRect(), b = world(); return Math.min((r.width - panelW()) / (b.x1 - b.x0), r.height / (b.y1 - b.y0)); }
function fit() { const r = view.getBoundingClientRect(), b = world(); fitS = fitScale(); cam.s = fitS; cam.x = (r.width - panelW() - (b.x1 - b.x0) * cam.s) / 2 - b.x0 * cam.s; cam.y = (r.height - (b.y1 - b.y0) * cam.s) / 2 - b.y0 * cam.s; cam.init = 1; draw(); }
const ledMask = document.createElement('canvas');
function draw() {
  const cw = view.width, ch = view.height, s = cam.s * dpr, ox = cam.x * dpr, oy = cam.y * dpr;
  const look = S.look;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d0e11'; ctx.fillRect(0, 0, cw, ch);
  // frame
  const fpad = Math.max(2, s * 4);
  ctx.fillStyle = look === 'grid' ? '#7d7f86' : '#050506';
  ctx.fillRect(ox - fpad, oy - fpad, W * s + fpad * 2, H * s + fpad * 2);
  // visible cell range
  const x0 = Math.max(0, Math.floor(-ox / s)), y0 = Math.max(0, Math.floor(-oy / s));
  const x1 = Math.min(W, Math.ceil((cw - ox) / s)), y1 = Math.min(H, Math.ceil((ch - oy) / s));
  if (x1 <= x0 || y1 <= y0) return;
  const big = s >= 4;
  ctx.imageSmoothingEnabled = false;
  if (look === 'led' && big) {
    ctx.fillStyle = '#050506'; ctx.fillRect(ox + x0 * s, oy + y0 * s, (x1 - x0) * s, (y1 - y0) * s);
    ctx.save(); ctx.globalAlpha = .28; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img300, x0, y0, x1 - x0, y1 - y0, ox + x0 * s, oy + y0 * s, (x1 - x0) * s, (y1 - y0) * s); ctx.restore();
    // round dots, batched per color
    const rad = s * .4;
    const f = shown();
    for (let c = 0; c < RGB.length; c++) {
      ctx.fillStyle = `rgb(${RGB[c]})`; ctx.beginPath(); let any = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (f[y * W + x] === c) { const cx = ox + (x + .5) * s, cy = oy + (y + .5) * s; ctx.moveTo(cx + rad, cy); ctx.arc(cx, cy, rad, 0, 6.2832); any = 1; }
      if (any) ctx.fill();
    }
    overlays(s, ox, oy); return;
  }
  ctx.drawImage(img300, x0, y0, x1 - x0, y1 - y0, ox + x0 * s, oy + y0 * s, (x1 - x0) * s, (y1 - y0) * s);
  if (big && look !== 'flat') {
    const gap = Math.max(1, Math.round(s * .1));
    ctx.fillStyle = look === 'grid' ? '#7d7f86' : '#050506';
    for (let x = x0; x <= x1; x++) ctx.fillRect(Math.round(ox + x * s - gap / 2), oy + y0 * s, gap, (y1 - y0) * s);
    for (let y = y0; y <= y1; y++) ctx.fillRect(ox + x0 * s, Math.round(oy + y * s - gap / 2), (x1 - x0) * s, gap);
  } else if (look === 'grid' && s >= 2.2) {
    ctx.fillStyle = 'rgba(125,127,134,.45)';
    for (let x = x0; x <= x1; x++) ctx.fillRect(Math.round(ox + x * s), oy + y0 * s, 1, (y1 - y0) * s);
    for (let y = y0; y <= y1; y++) ctx.fillRect(ox + x0 * s, Math.round(oy + y * s), (x1 - x0) * s, 1);
  }
  overlays(s, ox, oy);
  $('zlabel').textContent = Math.round(cam.s / fitS * 100) + '%';
}
function label(text, x, y, color = '#e8e9ee', align = 'left') { ctx.font = `600 ${Math.round(12 * dpr)}px Archivo, system-ui, sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(13,14,17,.85)'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y); }
function machine(s, ox, oy) { // the parts that move balls, drawn in screen-cell units around the screen
  const m = build.st.machine ? build.st.machine(build.sim) : null; if (!m) return;
  const X = x => ox + x * s, Y = y => oy + y * s, railY = -4, acc = '#ff2e63', steel = '#9aa0ab';
  ctx.fillStyle = steel; ctx.fillRect(X(-2), Y(railY) - 1.5 * dpr, (W + (m.kind === 'shuttle' ? 24 : 4)) * s, 3 * dpr); // top rail
  if (m.kind === 'carriage') {
    const cx = X(m.x + .5);
    ctx.fillStyle = steel; ctx.fillRect(cx - 5 * s, Y(railY - 12), 10 * s, 9 * s);                     // hopper
    ctx.beginPath(); ctx.moveTo(cx - 5 * s, Y(railY - 3)); ctx.lineTo(cx + 5 * s, Y(railY - 3)); ctx.lineTo(cx + s, Y(railY)); ctx.lineTo(cx - s, Y(railY)); ctx.fill();
    if (m.target >= 0) { ctx.strokeStyle = acc; ctx.lineWidth = Math.max(1, dpr); ctx.strokeRect(X(m.target), Y(0), s, H * s); }
    label('Dispenser', cx + 7 * s, Y(railY - 8)); return;
  }
  // shuttle: its filling spot to scale (the panel shows it enlarged) and the path to the target slot
  const st = m.stage, N = 10, sh = build.st.shuttle;
  if (!m.carrying && sh) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = sh.cells[y * N + x]; ctx.fillStyle = v === 255 ? '#18191e' : `rgb(${RGB[v]})`; ctx.fillRect(X(st.x + x), Y(st.y + y), Math.max(1, s - .5), Math.max(1, s - .5)); }
    if (sh.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(X(st.x), Y(st.y), N * s, N * s); }
  }
  ctx.strokeStyle = steel; ctx.lineWidth = Math.max(1, dpr); ctx.strokeRect(X(st.x), Y(st.y), N * s, N * s);
  label('Shuttle', X(st.x + N / 2), Y(st.y - 4), '#e8e9ee', 'center');
  if (m.target) { const t = m.target;
    ctx.setLineDash([4 * dpr, 4 * dpr]); ctx.strokeStyle = 'rgba(255,46,99,.8)'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath();
    ctx.moveTo(X(st.x + N / 2), Y(railY)); ctx.lineTo(X(t.x + N / 2), Y(railY)); ctx.lineTo(X(t.x + N / 2), Y(t.y)); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = acc; ctx.lineWidth = 2 * dpr; ctx.strokeRect(X(t.x), Y(t.y), N * s, N * s);
    label('Band ' + t.band + ', level ' + t.level, X(t.x + N + 1), Y(t.y + N / 2), '#ffd0dc'); }
}
function overlays(s, ox, oy) { // the machine, falling balls and a carried shuttle block, in build mode
  if (!build.on) return;
  machine(s, ox, oy);
  const sim = build.sim, r = Math.max(.5, s * .42);
  for (const b of sim.falling) { ctx.fillStyle = `rgb(${RGB[b.c]})`; ctx.beginPath(); ctx.arc(ox + (b.x + .5) * s, oy + (b.y + .5) * s, r, 0, 6.2832); ctx.fill(); }
  for (const o of (build.st.overlay ? build.st.overlay(sim) : [])) {
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const c = o.cells[y * o.w + x]; if (c === 255) continue; ctx.fillStyle = `rgb(${RGB[c]})`; ctx.fillRect(ox + (o.x + x) * s, oy + (o.y + y) * s, Math.max(1, s * .9), Math.max(1, s * .9)); }
    ctx.strokeStyle = '#ff2e63'; ctx.lineWidth = Math.max(1, s * .3); ctx.strokeRect(ox + o.x * s, oy + o.y * s, o.w * s, o.h * s);
  }
}
function zoomAt(f, px, py) {
  const ns = Math.max(fitS * .5, Math.min(fitS * 40, cam.s * f)); f = ns / cam.s;
  cam.x = px - (px - cam.x) * f; cam.y = py - (py - cam.y) * f; cam.s = ns; draw();
}
const pts = new Map(); let pinch = null, lastTap = 0;
view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: cam.s }; }
  if (pts.size === 1) { const t = Date.now(); if (t - lastTap < 300) { cam.s > fitS * 1.5 ? fit() : zoomAt(6, e.offsetX, e.offsetY); } lastTap = t; } });
view.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return;
  if (pts.size === 1) { cam.x += e.offsetX - p.x; cam.y += e.offsetY - p.y; p.x = e.offsetX; p.y = e.offsetY; draw(); return; }
  const oldMid = mid(); p.x = e.offsetX; p.y = e.offsetY; const nm = mid(), [a, b] = [...pts.values()];
  cam.x += nm.x - oldMid.x; cam.y += nm.y - oldMid.y;
  const want = pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d; zoomAt(want / cam.s, nm.x, nm.y); });
function mid() { const v = [...pts.values()]; return { x: (v[0].x + v[1].x) / 2, y: (v[0].y + v[1].y) / 2 }; }
['pointerup', 'pointercancel'].forEach(t => view.addEventListener(t, e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; }));
view.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * .002), e.offsetX, e.offsetY); }, { passive: false });
const ctr = () => { const r = view.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
$('zin').onclick = () => zoomAt(2, ...ctr()); $('zout').onclick = () => zoomAt(.5, ...ctr()); $('zfit').onclick = fit;
new ResizeObserver(resize).observe(view);

/* ---------- controls ---------- */
function store() { try { localStorage.setItem('pix8.settings', JSON.stringify(S)); } catch (e) {} }
function seg(id, key) { const el = $(id); const sync = () => [...el.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === S[key])));
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; S[key] = b.dataset.v; sync(); store(); ui(); key === 'look' ? draw() : process(); }; sync(); }
seg('mode', 'mode'); seg('dither', 'dither'); seg('fit', 'fit'); seg('look', 'look');
[['k', 'kv'], ['strength', 'sv'], ['saturation', 'satv'], ['contrast', 'cv'], ['brightness', 'bv']].forEach(([id, out]) => {
  const el = $(id); el.value = S[id]; $(out).textContent = S[id];
  el.oninput = () => { S[id] = +el.value; $(out).textContent = el.value; store(); process(); };
});
$('pal').innerHTML = PAL.map((p, i) => `<label class="chip"><input type="checkbox" data-i="${i}" ${S.enabled.includes(i) ? 'checked' : ''}><b style="background:rgb(${p.rgb})"></b>${p.name}</label>`).join('');
$('pal').onchange = e => { const i = +e.target.dataset.i; S.enabled = e.target.checked ? [...new Set([...S.enabled, i])].sort() : S.enabled.filter(x => x !== i);
  if (S.enabled.length < 2) { e.target.checked = true; S.enabled = [...new Set([...S.enabled, i])].sort(); toast('Keep at least two colors on.'); return; } store(); process(); };
function ui() { $('kwrap').style.display = S.mode === 'kmeans' ? '' : 'none'; $('strength').disabled = S.dither === 'none'; }
ui();
function hex(lab) { // OKLab -> sRGB for swatches
  const [L, a, b] = lab, l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const f = v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)); };
  return `rgb(${f(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s)},${f(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s)},${f(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)})`;
}
function showMap() {
  const n = W * H;
  if (result.clusters && result.clusters.length) {
    const cl = result.clusters.slice().sort((a, b) => b.share - a.share);
    $('map').innerHTML = cl.map(c => `<div class="mrow"><div class="sw" style="background:${hex(c.lab)}"></div><span style="color:var(--dim)">→</span><div class="sw" style="background:rgb(${RGB[c.pal]})"></div><div class="bar"><i style="width:${(c.share * 100).toFixed(1)}%;background:rgb(${RGB[c.pal]})"></i></div><span>${Math.round(c.share * 100)}%</span></div>`).join('');
  } else {
    $('map').innerHTML = result.count.map((c, i) => c ? `<div class="mrow"><div class="sw" style="background:rgb(${RGB[i]})"></div><span></span><span></span><div class="bar"><i style="width:${(c / n * 100).toFixed(1)}%;background:rgb(${RGB[i]})"></i></div><span>${Math.round(c / n * 100)}%</span></div>` : '').join('');
  }
}
$('pick').onclick = () => $('file').click();
$('file').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
$('rot').onclick = () => { S.rot = (S.rot + 90) % 360; process(); };
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }

/* ---------- gallery (IndexedDB) ---------- */
let db = null;
function openDB() { return new Promise(res => { try { const r = indexedDB.open('pix8', 1); r.onupgradeneeded = () => r.result.createObjectStore('frames', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }); }
function tx(mode) { return db.transaction('frames', mode).objectStore('frames'); }
function all() { return new Promise(res => { if (!db) return res([]); const r = tx('readonly').getAll(); r.onsuccess = () => res(r.result.sort((a, b) => b.id - a.id)); r.onerror = () => res([]); }); }
function frameThumb(idx, fw = 300, fh = 400) { const c = document.createElement('canvas'); c.width = fw; c.height = fh; const g = c.getContext('2d'), id = g.createImageData(fw, fh);
  for (let i = 0; i < fw * fh; i++) { const p = RGB[idx[i]]; id.data.set([p[0], p[1], p[2], 255], i * 4); } g.putImageData(id, 0, 0); return c; }
async function renderGallery() {
  const items = await all(), el = $('gallery'); el.innerHTML = '';
  items.forEach(it => { const b = document.createElement('button'); b.setAttribute('aria-label', it.name + ', press and hold to remove');
    const c = frameThumb(new Uint8Array(it.idx), it.w || 300, it.h || 400); b.appendChild(c); const s = document.createElement('span'); s.textContent = it.name; b.appendChild(s);
    let hold; b.onpointerdown = () => { hold = setTimeout(() => { hold = 'x'; delFrame(it); }, 650); };
    b.onpointerup = b.onpointerleave = () => { if (hold !== 'x') clearTimeout(hold); };
    b.onclick = () => { if (hold === 'x') hold = null; };
    el.appendChild(b); });
}
function delFrame(it) { if (!db) return; tx('readwrite').delete(it.id).onsuccess = () => { renderGallery(); toast('Deleted ' + it.name); }; }
function openFrame(it) {
  Object.assign(S, it.settings, { w: it.w || 300, h: it.h || 400 }); store(); setSize(S.w, S.h, true); ['k', 'strength', 'saturation', 'contrast', 'brightness'].forEach(k => { $(k).value = S[k]; });
  [['k', 'kv'], ['strength', 'sv'], ['saturation', 'satv'], ['contrast', 'cv'], ['brightness', 'bv']].forEach(([k, o]) => $(o).textContent = S[k]);
  ['mode', 'dither', 'fit', 'look'].forEach(k => [...$(k).children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === S[k]))));
  [...$('pal').querySelectorAll('input')].forEach(i => i.checked = S.enabled.includes(+i.dataset.i)); ui();
  if (it.src) { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); srcCanvas = c; srcName = it.name; }; im.src = URL.createObjectURL(it.src); }
  frame = new Uint8Array(it.idx); result = { clusters: it.clusters || [], count: countOf(frame) }; paint300(); draw(); showMap();
}
function countOf(f) { const c = new Array(PAL.length).fill(0); f.forEach(v => c[v]++); return c; }
function printOf(canvas) { // tells photos apart by content: the size plus a hash of every pixel
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; let a = 2166136261, b = 5381;
  for (let i = 0; i < d.length; i++) { a = Math.imul(a ^ d[i], 16777619); b = Math.imul(b, 33) + d[i] | 0; }
  return canvas.width + 'x' + canvas.height + ':' + (a >>> 0) + ':' + (b >>> 0);
}
// every photo you import is kept here; the build picks one of these at random, never a sample
async function keepPhoto(canvas, name) {
  if (!db) return;
  // the picture for the gallery is made here from this photo, because the worker's result isn't in yet
  const w = W, h = H, idx = Pipe.run(prepared(canvas).data, w, h, opts()).idx, print = printOf(canvas), items = await all();
  const rename = n => { if (srcCanvas === canvas) srcName = n; };
  const same = items.find(it => it.print === print); if (same) { rename(same.name); return; } // this very photo is already here
  // phones reuse names like image.jpg, so another photo with a taken name gets a number (short enough for the widget's 20 characters)
  const taken = new Set(items.map(it => it.name)), base = name; for (let n = 2; taken.has(name); n++) name = base.slice(0, 16) + ' ' + n;
  rename(name);
  if (items.length >= 40) { toast('Your photos hold 40. Press and hold one to remove it.'); return; }
  const c = document.createElement('canvas'), m = Math.min(1, 800 / Math.max(canvas.width, canvas.height)); c.width = Math.round(canvas.width * m); c.height = Math.round(canvas.height * m);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  c.toBlob(blob => { tx('readwrite').put({ id: Date.now(), name, print, w, h, idx: idx.buffer, src: blob }).onsuccess = () => renderGallery(); }, 'image/jpeg', .85);
}
function openPhoto(it) { return new Promise(res => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); S.rot = 0; setSource(c, it.name); res(true); }; im.onerror = () => res(false); im.src = URL.createObjectURL(it.src); }); }
async function randomPhoto(start) {
  const items = (await all()).filter(it => it.src); if (!items.length) { emptyUI(true); return false; }
  const pool = items.length > 1 ? items.filter(it => it.name !== srcName) : items, it = pool[Math.floor(Math.random() * pool.length)];
  build.startNext = !!start; return openPhoto(it);
}
function emptyUI(on) { $('empty').hidden = !on; $('origbox').hidden = on; $('play').disabled = on; $('rush').disabled = on; $('skip').disabled = on; }
$('save').onclick = async () => {
  if (!db) return toast("This browser isn't letting the page save frames.");
  const items = await all(); if (items.length >= 24) return toast('The gallery holds 24 frames. Press and hold one to delete it.');
  const c = document.createElement('canvas'), m = Math.min(1, 800 / Math.max(srcCanvas.width, srcCanvas.height)); c.width = Math.round(srcCanvas.width * m); c.height = Math.round(srcCanvas.height * m);
  c.getContext('2d').drawImage(srcCanvas, 0, 0, c.width, c.height);
  c.toBlob(blob => { const it = { id: Date.now(), name: srcName + ' ' + (items.length + 1), w: W, h: H, idx: frame.slice().buffer, src: blob, settings: Object.assign({}, S), clusters: result && result.clusters };
    tx('readwrite').put(it).onsuccess = () => { renderGallery(); toast('Saved. Press and hold a saved frame to delete it.'); }; }, 'image/jpeg', .85);
};

/* ---------- export ---------- */
function cHeader() {
  const b = Pipe.pack4(frame), lines = [];
  for (let i = 0; i < b.length; i += 20) lines.push('  ' + Array.from(b.subarray(i, i + 20), v => '0x' + v.toString(16).padStart(2, '0')).join(','));
  return `// ${W}x${H} frame, 4 bits per pixel, high nibble first, rows top to bottom.\n// 0 black 1 white 2 red 3 green 4 blue 5 cyan 6 magenta 7 yellow 8 grey\n#include <stdint.h>\n#define FRAME_W ${W}\n#define FRAME_H ${H}\nconst uint8_t frame_${srcName.replace(/\W/g, '_')}[${b.length}] = {\n${lines.join(',\n')}\n};\n`;
}
function gridPNG() { const s = 6, c = document.createElement('canvas'); c.width = W * s + 24; c.height = H * s + 24; const g = c.getContext('2d');
  g.fillStyle = '#7d7f86'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < W * H; i++) { g.fillStyle = `rgb(${RGB[frame[i]]})`; g.fillRect(12 + (i % W) * s, 12 + ((i / W) | 0) * s, s - 1, s - 1); } return c; }
const blobOf = c => new Promise(r => c.toBlob(r, 'image/png'));
let downloads = null;
(async () => { try { downloads = window.claude && await window.claude.use('downloads'); } catch (e) { downloads = null; } if (downloads) $('dlrow').hidden = false; })();
$('dlrow').onclick = async e => {
  const b = e.target.closest('button'); if (!b || !downloads) return; const k = b.dataset.dl, base = 'display-' + srcName.replace(/\W+/g, '-');
  try {
    if (k === 'png') await downloads.save({ filename: base + '.png', data: await blobOf(img300) });
    if (k === 'grid') await downloads.save({ filename: base + '-grid.png', data: await blobOf(gridPNG()) });
    if (k === 'bin') await downloads.save({ filename: base + '.bin', data: new Blob([Pipe.pack4(frame)], { type: 'application/octet-stream' }) });
    if (k === 'h') await downloads.save({ filename: base + '.h', data: new Blob([cHeader()], { type: 'text/plain' }) });
  } catch (err) { toast("The file wasn't saved."); }
};
$('copyh').onclick = async () => { try { await navigator.clipboard.writeText(cHeader()); toast('C array copied (' + Pipe.pack4(frame).length.toLocaleString() + ' bytes).'); } catch (e) { toast("Copy isn't allowed here."); } };

/* ---------- build mode: balls into the screen ---------- */
const build = { on: false, sim: new Anim.Sim(W, H), st: Anim.STRATEGIES[1], playing: false, speed: 4, slow: 4, fast: 200, ghost: true, view: new Uint8Array(W * H), last: 0 };
const RATE_UI = [ // [key, label, min, max, step, unit]
  ['dispense', 'Balls per second', 1, 30, 0.5, '/s'], ['dispensers', 'Dispensers', 1, 10, 1, ''], ['mistake', 'Mistakes', 0, 5, 0.05, '%'],
  ['camera', 'Camera check', 0.2, 5, 0.1, 's'], ['travel', 'Shuttle trip', 0.5, 10, 0.5, 's'], ['emptyCol', 'Empty a column', 0.5, 6, 0.5, 's']];
try { const r = JSON.parse(localStorage.getItem('pix8.rates') || '{}'); if (!localStorage.getItem('pix8.rareV1')) { delete r.mistake; localStorage.setItem('pix8.rareV1', '1'); } Object.assign(build.sim.rates, r); } catch (e) {}
$('strat').innerHTML = Anim.STRATEGIES.map(st => `<button data-v="${st.id}" aria-pressed="${st === build.st}">${st.name}</button>`).join('');
$('rates').innerHTML = RATE_UI.map(([k, l, mn, mx, st, u]) => `<div class="ctl"><label for="r-${k}">${l}</label><input type="range" id="r-${k}" min="${mn}" max="${mx}" step="${st}" value="${build.sim.rates[k]}"><output id="o-${k}">${build.sim.rates[k]}${u}</output></div>`).join('');
RATE_UI.forEach(([k, , , , , u]) => { const el = $('r-' + k); el.oninput = () => { build.sim.rates[k] = +el.value; $('o-' + k).textContent = el.value + u; try { localStorage.setItem('pix8.rates', JSON.stringify(build.sim.rates)); } catch (e) {} estimates(); }; });
function setMode(on) {
  build.on = on; document.body.classList.toggle('building', on); [...$('viewmode').children].forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'build') === on)));
  $('buildCard').hidden = !on; $('buildbar').hidden = !on; $('mpanel').hidden = !(on && build.st.shuttle);
  if (on && !build.started) restart(); fit(); paint300(); draw(); if (on) loop();
}
$('viewmode').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.v === 'build'); };
$('strat').onclick = e => { const b = e.target.closest('button'); if (!b) return; build.st = Anim.STRATEGIES.find(x => x.id === b.dataset.v);
  [...$('strat').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); restart(); };
function restart() {
  const sim = build.sim; sim.now.fill(255); sim.falling = []; sim.t = 0; sim.placed = 0; sim.rand = rngSeed(3); sim.dirty = true;
  build.st.start(sim); build.started = true; $('blurb').textContent = build.st.blurb;
  $('stages').innerHTML = build.st.stages.map(([id, text], i) => `<li data-id="${id}"><b>${i + 1}</b>${text}</li>`).join('');
  $('mpanel').hidden = !(build.on && build.st.shuttle); fit(); estimates(); paint300(); draw(); loop();
}
function rngSeed(seed) { let s = seed; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
// a build only starts when you press Start build or Rebuild; it then plays slowly by itself, and Rush speeds it up
function playLabel() { const sim = build.sim; $('play').textContent = build.playing ? 'Pause' : build.fresh ? 'Start build' : sim.done() && sim.placed ? 'Next picture' : sim.placed ? 'Resume' : 'Start build';
  $('rush').textContent = build.speed >= build.fast ? 'Slow down' : 'Rush'; }
$('play').onclick = () => { const sim = build.sim; if (!build.playing && sim.done() && sim.placed) { randomPhoto(true); return; } if (!build.playing && (sim.done() || build.fresh)) { restart(); build.fresh = false; } build.playing = !build.playing; playLabel(); loop(); };
$('skip').onclick = () => { // jump 10% further into the build, then carry on as before
  const sim = build.sim, st = build.st; if (sim.done()) return; if (build.fresh) { restart(); build.fresh = false; }
  const need = Math.ceil(sim.goal.length / 10), target = sim.placed + need; sim.animate = false; let n = 0;
  while (!sim.done() && sim.placed < target && n++ < 3e5) st.tick(sim, 1);
  for (const b of sim.falling) sim.land(b.x, b.row, b.c); sim.falling = []; paint300(); draw(); hud(); playLabel(); };
$('rush').onclick = () => { build.speed = build.speed >= build.fast ? build.slow : build.fast; spd.value = Math.log10(build.speed); $('speedv').textContent = sayX(build.speed); playLabel(); loop(); };
$('restart').onclick = restart;
$('step').onclick = () => { // run until the machine moves on to its next stage, then pause
  const sim = build.sim, st = build.st, from = st.stage; build.playing = false; build.fresh = false; playLabel(); sim.animate = true;
  let n = 0; while (!sim.done() && st.stage === from && n++ < 4e5) st.tick(sim, 0.02);
  if (from === st.stage) { n = 0; while (!sim.done() && n++ < 4e5 && st.stage === from) st.tick(sim, 0.02); }
  for (const b of sim.falling) sim.land(b.x, b.row, b.c); sim.falling = []; paint300(); draw(); hud(); };
$('ghost').onchange = e => { build.ghost = e.target.checked; paint300(); draw(); };
$('finish').onclick = () => { const sim = build.sim; sim.animate = false; let n = 0; while (!sim.done() && n++ < 3e5) build.st.tick(sim, 30); sim.falling = []; paint300(); draw(); hud(); };
const sayX = v => (v < 1 ? v.toFixed(2).replace(/0$/, '') : Math.round(v)) + '×';
const spd = $('speed'); spd.oninput = () => { const v = Math.pow(10, +spd.value); build.speed = v < 1 ? Math.round(v * 4) / 4 || 0.25 : Math.round(v); $('speedv').textContent = sayX(build.speed); loop(); };
spd.value = Math.log10(build.speed); $('speedv').textContent = sayX(build.speed);
function hms(t) { t = Math.round(t); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${s} s` : `${s} s`; }
function estimates() {
  const rows = Anim.STRATEGIES.filter(s => s.id !== 'instant').map(s => [s.name, s.estimate(build.sim)]), max = Math.max(...rows.map(r => r[1]), 1);
  $('est').innerHTML = rows.map(([n, t]) => `<div class="erow"><span>${n}</span><div class="bar"><i style="width:${(t / max * 100).toFixed(1)}%"></i></div><b>${hms(t)}</b></div>`).join('');
}
function hud() {
  const sim = build.sim; $('bstat').textContent = build.st.status || '';
  for (const li of $('stages').children) li.classList.toggle('on', li.dataset.id === build.st.stage);
  $('bclock').textContent = hms(sim.t) + ' · ' + sim.placed.toLocaleString() + ' balls placed';
  const st = build.st.shuttle, cv = $('shuttle');
  if (st && !$('mpanel').hidden) {
    const g = cv.getContext('2d'), n = 10, c = 28, tx = 20, ty = 70, d = Math.max(1, Math.min(n, sim.rates.dispensers)), stage = build.st.stage;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#9aa0ab'; for (let i = 0; i < d; i++) { const w = n * c / d, x = tx + i * w; g.beginPath(); g.moveTo(x + w * .1, 14); g.lineTo(x + w * .9, 14); g.lineTo(x + w / 2, 54); g.fill(); }
    g.fillStyle = '#7d7f86'; g.fillRect(tx - 6, ty - 6, n * c + 12, n * c + 12);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = st.cells[y * n + x]; g.fillStyle = v === 255 ? '#18191e' : `rgb(${RGB[v]})`; g.beginPath(); g.arc(tx + (x + .5) * c, ty + (y + .5) * c, c * .42, 0, 6.2832); g.fill(); }
    g.strokeStyle = '#ff2e63'; g.lineWidth = 4; st.wrong.forEach(x => g.strokeRect(tx + x * c + 1, ty - 3, c - 2, n * c + 6));
    if (st.flash > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(.6, st.flash * 2)})`; g.fillRect(tx - 6, ty - 6, n * c + 12, n * c + 12); }
    const msg = { fill: 'Dispensers drop balls into the shuttle, bottom row up.', check: st.wrong.size ? 'Camera found wrong balls. Ringed columns get redone.' : 'Camera checks all 100 balls.', fix: 'Ringed columns are emptied and refilled.', carry: 'Shuttle rides the rail to its band.', drop: 'The block falls onto the block below it.', done: 'Picture finished.' }[stage] || '';
    $('mtext').textContent = msg;
  }
}
let raf = 0;
function loop() {
  if (raf || !build.on) return;
  build.last = performance.now();
  const f = now => {
    raf = 0; if (!build.on) return;
    const dt = Math.min(.1, (now - build.last) / 1000); build.last = now;
    const sim = build.sim, done = sim.done();
    if (build.playing && !done) { sim.animate = build.speed <= 40; const total = dt * build.speed, step = sim.animate ? 1 / 120 : 2;
      for (let t = 0; t < total; t += step) build.st.tick(sim, Math.min(step, total - t)); }
    if (sim.dirty || sim.falling.length || build.st.overlay) { sim.dirty = false; paint300(); draw(); }
    hud();
    if (build.playing && sim.done()) { build.playing = false; playLabel(); }
    if (build.playing && !done) raf = requestAnimationFrame(f);
  };
  raf = requestAnimationFrame(f);
}
estimates();

/* ---------- widget frame: the 60x80 scale model the iPhone widget shows ---------- */
function widgetFrame() { // the picture at up to 160 dots a side; the widget build shrinks it if many photos need the room
  const k = Math.min(1, 160 / Math.max(W, H)), ww = Math.round(W * k), wh = Math.round(H * k), c = document.createElement('canvas'); c.width = ww; c.height = wh; const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(prepared300(), 0, 0, ww, wh);
  const r = Pipe.run(g.getImageData(0, 0, ww, wh).data, ww, wh, opts());
  const pc = document.createElement('canvas'); pc.width = 24; pc.height = 24; const pg = pc.getContext('2d'); pg.drawImage(prepared300(), 0, 0, 24, 24);
  const px = pg.getImageData(0, 0, 24, 24).data; let o = ''; for (let i = 0; i < px.length; i += 4) o += [px[i], px[i + 1], px[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('');
  return { name: srcName.replace(/[^\w ]/g, '').slice(0, 20) || 'photo', w: ww, h: wh, d: Array.from(r.idx).join(''), o }; // o: the original photo at 24x24, for the widget's preview
}
$('copyw').onclick = async () => {
  if (!srcCanvas) return;
  const f = widgetFrame(), text = f.name + ':' + f.w + 'x' + f.h + ':' + f.d + ':' + f.o;
  try { await navigator.clipboard.writeText(text); toast('Widget frame copied. Paste it to Claude to add this photo to the widget.'); } catch (e) { toast("Copy isn't allowed here."); }
};
function prepared300() { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(prepared(), 0, 0); return c; }

/* ---------- saved for the phone: each photo you load is kept in this page's database, where Claude reads it to build the widget ---------- */
let cloud = null, phoneTimer = 0;
(async () => { try { cloud = window.claude && await window.claude.use('db'); } catch (e) { cloud = null; } phoneUI(); })();
async function phoneUI() {
  const el = $('phoneNote'); if (!cloud) { el.textContent = "This view can't save for the phone. Open the page on claude.ai while signed in."; $('savePhone').hidden = true; return; }
  $('savePhone').hidden = false;
  try { const snap = await cloud.collection('frames').get(); const names = snap.docs.map(d => d.data().name);
    el.textContent = names.length ? 'Saved for your phone: ' + names.length + (names.length > 1 ? ' photos (' : ' photo (') + names.slice(0, 6).join(', ') + (names.length > 6 ? ', …' : '') + ').' : 'No photos saved for your phone yet.';
  } catch (e) { el.textContent = 'Saved photos could not be read just now.'; }
}
async function saveForPhone(quiet) {
  if (!cloud || !srcCanvas) return;
  const f = widgetFrame(), id = (f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photo') + '-' + W + 'x' + H;
  try { await cloud.doc('frames/' + id).set({ ...f, screen: W + 'x' + H, at: Date.now() }); if (!quiet) toast('Saved for your phone. Ask Claude to update the widget.'); phoneUI(); }
  catch (e) { if (!quiet) toast("It didn't save: " + (e && e.message ? e.message : 'try again')); }
}
function autoSave() { if (srcCanvas) { clearTimeout(phoneTimer); phoneTimer = setTimeout(() => saveForPhone(true), 2500); } } // your own photos save by themselves
$('savePhone').onclick = () => saveForPhone(false);

/* ---------- screen size ---------- */
const PRESETS = [[300, 300, 'Square 300×300'], [400, 400, 'Square 400×400'], [100, 100, 'Small 100×100'], [300, 400, 'Portrait 300×400'], [400, 300, 'Wide 400×300']];
$('sizes').innerHTML = PRESETS.map(([w, h, n]) => `<button data-w="${w}" data-h="${h}">${n}</button>`).join('');
function sizeUI() { [...$('sizes').children].forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.w === W && +b.dataset.h === H))); $('sw').value = W; $('sh').value = H;
  for (const el of document.querySelectorAll('.dims')) el.textContent = W + '×' + H; $('view').setAttribute('aria-label', `Simulated ${W} by ${H} pixel display`); }
function setSize(w, h, keepFrame) {
  w = clampSize(w); h = clampSize(h); const same = w === W && h === H; W = w; H = h; S.w = w; S.h = h; store(); sizeUI(); if (same) return;
  img300.width = W; img300.height = H; frame = new Uint8Array(W * H);
  const rates = build.sim.rates; build.sim = new Anim.Sim(W, H); Object.assign(build.sim.rates, rates); build.view = new Uint8Array(W * H); build.started = false; build.playing = false;
  if (build.on) restart(); estimates(); fit(); if (!keepFrame) process();
}
$('sizes').onclick = e => { const b = e.target.closest('button'); if (b) setSize(+b.dataset.w, +b.dataset.h); };
$('sizeform').onsubmit = e => { e.preventDefault(); setSize($('sw').value, $('sh').value); };
sizeUI();

/* ---------- start ---------- */
resize(); emptyUI(true);
openDB().then(async d => { db = d; renderGallery(); if (await randomPhoto(false)) emptyUI(false); });
setMode(true); playLabel(); // opens in Build mode; the build starts when you press Start build
}
