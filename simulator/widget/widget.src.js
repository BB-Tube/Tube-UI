// Ball display widget. One widget, placed up to 3 times: Large shows the screen, a Small set to "Shuttle" shows the
// 10x10 shuttle, a Small set to "Controls" has Start, Rush and Skip 10%. All placed copies share one state.
// A build runs by itself only after you press Start, slowly (about an hour and a half), and a finished picture stays.
// BUILT FILE: made by build.mjs from widget.src.js, ../anim.js (the simulator's shuttle, unchanged) and frames made
// by ../pipeline.js. Edit those, then run `npm run widget`.
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const P = (light, dark) => ({ light, dark }), LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const GROUND = P("#ECE9E3", "#26272C"), WELL = P("#DCD8D0", "#34363C"), INK = P("#1F2024", "#F1F2F5"), GRAY = P("#1F2024B3", "#F1F2F5B8"), ACCENT = P("#C8285E", "#FF7AA2"); // soft stone ground, pink marks
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const pill = (label, color, o) => HStack({ clip: "capsule", ...o }, t(label, o.font ?? 15, "semibold", { color }));
const main = (label, action, args, o = {}) => Button({ action, args, hidden: o.hidden }, pill(label, GROUND, { height: 40, padding: { horizontal: 16 }, background: INK, ...o, hidden: undefined }));
const round = (icon, label, action, args, o = {}) => Button({ action, args, hidden: o.hidden }, Icon(icon, { label, font: 17, color: GRAY, width: 32, height: 32, ...o, hidden: undefined }));
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: ACCENT, color: INK, lineGap: 3, padding: 4, ...FULL };

/*@ANIM*/

// Pictures made by the simulator's pipeline: k-means, 6 clusters, Floyd-Steinberg, stretched to fill.
// Each is a scale model of its screen (one dot here stands for 5x5 balls). Codes 0-7: black white red green blue cyan magenta yellow.
const PHOTOS = /*@FRAMES*/; // d: 2 codes per character (alphabet from "#", leaving out the backslash); o: the original photo, 24x24 hex
const unpack = p => { if (p.c) return p.c; const c = new Uint8Array(p.w * p.h);
  for (let j = 0; j < p.d.length; j++) { let v = p.d.charCodeAt(j) - 35; if (v > 56) v--; c[2 * j] = (v / 9) | 0; if (2 * j + 1 < c.length) c[2 * j + 1] = v % 9; }
  return (p.c = c); };
const COLORS = ["#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#00FFFF", "#FF00FF", "#FFFF00", "#808080"];
const BEZEL = "#7D7F86", SLOT = "#56585E", N = 10, MAXDOTS = 160;
const SHUTTLE = Anim.STRATEGIES.find(x => x.id === "shuttle");
const RATES = { dispense: 9, dispensers: 10, mistake: 0.1, camera: 1.5, travel: 3, emptyCol: 2 }; // 0.1% of balls: about one wrong ball every 10 blocks
const seeded = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };

// Run the simulator's shuttle until `steps` stages have ended, and keep the picture as it is at the end of the last one.
const CACHE = {};
function replay(photo, steps, run) {
  const key = photo + ":" + steps + ":" + run; if (CACHE[key]) return CACHE[key];
  const p = PHOTOS[photo], sim = new Anim.Sim(p.w, p.h);
  sim.goal.set(unpack(p));
  sim.animate = false; Object.assign(sim.rates, RATES); sim.rand = seeded(photo * 7919 + run * 104729 + 13); SHUTTLE.start(sim);
  let ended = 0, last = null, snap = null, guard = 0;
  const take = () => ({ stage: SHUTTLE.stage, i: SHUTTLE.i, blocks: SHUTTLE.order.length, now: sim.now.slice(), cells: SHUTTLE.shuttle.cells.slice(), wrong: [...SHUTTLE.shuttle.wrong],
    checked: SHUTTLE.shuttle.checked, carry: SHUTTLE.carry && { x: SHUTTLE.carry.x, y: SHUTTLE.carry.y }, fixed: SHUTTLE.fixed });
  if (steps === 0) snap = take();
  while (ended < steps && SHUTTLE.stage !== "done" && guard++ < 100000) {
    const before = SHUTTLE.stage; if (ended === steps - 1) last = take();
    SHUTTLE.tick(sim, 0.05);
    if (SHUTTLE.stage !== before) ended++;
  }
  const done = SHUTTLE.stage === "done"; // the last drop ends the build: show the finished picture, not the moment before it
  if (!snap) snap = ended >= steps && last && !done ? last : take();
  snap.done = done;
  snap.w = p.w; snap.h = p.h; snap.photo = photo;
  return (CACHE[key] = snap);
}
function stagesUntilDone(photo, run) { const k = "n" + photo + ":" + run; if (CACHE[k] != null) return CACHE[k];
  const p = PHOTOS[photo], sim = new Anim.Sim(p.w, p.h); sim.goal.set(unpack(p));
  sim.animate = false; Object.assign(sim.rates, RATES); sim.rand = seeded(photo * 7919 + run * 104729 + 13); SHUTTLE.start(sim);
  let n = 0, list = [], guard = 0; while (SHUTTLE.stage !== "done" && guard++ < 100000) { const b = SHUTTLE.stage; SHUTTLE.tick(sim, 0.05); if (SHUTTLE.stage !== b) { n++; list.push(b); } }
  return (CACHE[k] = list); }

const cols = list => list.length > 1 ? list.length + " columns" : "Column " + (list[0] + 1);
function words(v) { // [what just happened, what comes next, a short form for small]
  if (v.done) return ["Picture done", "All " + v.blocks + " blocks in", "Picture done"];
  const blk = "Block " + (v.i + 1) + " of " + v.blocks, o = SHUTTLE.order[v.i] || [0, 0], where = "band " + (o[0] + 1) + ", level " + (o[1] + 1);
  if (v.stage === "fill" && !v.cells.some(c => c !== 255)) return ["Shuttle empty", blk, "Shuttle empty"];
  return { fill: v.wrong.length ? [cols(v.wrong) + " refilled", "Next: camera", "Refilled"] : ["100 balls in", "Next: camera", "100 balls in"],
    check: v.wrong.length ? [cols(v.wrong) + " wrong", "Camera check", v.wrong.length + (v.wrong.length > 1 ? " wrong columns" : " wrong column")] : ["All 100 right", "Camera check", "All 100 right"],
    fix: [cols(v.wrong) + " emptied", "Next: refill", v.wrong.length > 1 ? "Columns emptied" : "Column emptied"],
    carry: ["On the rail", "To " + where, "On the rail"], drop: ["Dropped in", "Block " + (v.i + 1) + " placed", "Dropped in"] }[v.stage] || ["Working", blk, "Working"];
}
const filledBlocks = v => v.done ? v.blocks : v.i + (v.stage === "drop" ? 1 : 0);

// the screen: dots in a grey bezel, empty slots dark, the next block's slot outlined
function screen(v, w, radius = 6) {
  const step = Math.max(1, Math.ceil(Math.max(v.w, v.h) / MAXDOTS)), cw = Math.ceil(v.w / step), ch = Math.ceil(v.h / step);
  const pad = Math.max(3, Math.round(w * 0.025)), inner = w - pad * 2, cell = inner / cw, strips = [], drop = v.stage === "drop" && v.carry;
  const at = (x, y) => { if (drop && x >= v.carry.x && x < v.carry.x + N && y >= v.carry.y && y < v.carry.y + N) return v.cells[(y - v.carry.y) * N + x - v.carry.x];
    return v.now[y * v.w + x]; };
  const per = Math.max(1, Math.floor(2000 / cw));
  for (let r0 = 0; r0 < ch; r0 += per) { const data = [], rows = Math.min(per, ch - r0);
    for (let y = r0; y < r0 + rows; y++) for (let x = 0; x < cw; x++) { const c = at(x * step, y * step); data.push(c === 255 ? null : COLORS[c]); } // an empty slot is left blank over the dark slot colour; colours are the picture itself, not a state
    strips.push(Dots({ data, columns: cw, gap: 0, shape: "square", width: inner, height: cell * rows })); }
  const o = !v.done && SHUTTLE.order[v.stage === "drop" ? v.i + 1 : v.i];
  const slot = o && { x: o[0] * N / step * cell, y: (v.h - (o[1] + 1) * N) / step * cell, s: N / step * cell };
  return ZStack({ align: "topLeading", padding: pad, background: BEZEL, cornerRadius: radius, accentable: true, label: "Screen, " + filledBlocks(v) + " of " + v.blocks + " blocks in" },
    VStack({ spacing: 0, width: inner, height: cell * ch, background: SLOT }, strips),
    slot ? RoundedRectangle({ stroke: ACCENT, lineWidth: 2, radius: 2, width: slot.s + 2, height: slot.s + 2, offset: { x: slot.x - 1, y: slot.y - 1 } }) : null);
}
// the shuttle: 10x10 balls, wrong columns ringed after a camera check
function shuttle(v, d) {
  const cell = (d - 8) / N, show = v.stage !== "drop" && !v.done, rings = v.stage === "check" || v.stage === "fix" || (v.stage === "fill" && v.wrong.length) ? v.wrong : [];
  // padding (not offset) keeps the whole 10x10 tray inside its plate on every side
  return ZStack({ align: "topLeading", padding: 4, background: WELL, cornerRadius: 8, label: rings.length ? "Shuttle, " + cols(rings).toLowerCase() + " flagged" : "Shuttle" },
    Dots({ data: Array.from(v.cells, c => (show && c !== 255 ? COLORS[c] : 0)), columns: N, gap: 0.18, shape: "circle", empty: { color: INK, opacity: 0.14 }, width: d - 8, height: d - 8 }),
    rings.map(x => RoundedRectangle({ stroke: ACCENT, lineWidth: 2, radius: 4, width: cell + 2, height: d - 6, offset: { x: x * cell - 1, y: -1 } })));
}
function original(photo, d) { // the photo itself, not the ball version
  const o = PHOTOS[photo].o; if (!o) return ZStack({ width: d, height: d, background: WELL, cornerRadius: 6, label: "Picture " + PHOTOS[photo].name }, Icon("image", { font: 20, color: GRAY }));
  const data = []; for (let i = 0; i < o.length; i += 6) data.push("#" + o.slice(i, i + 6));
  return Dots({ data, columns: 24, gap: 0, shape: "square", width: d, height: d, cornerRadius: 6, label: "Picture " + PHOTOS[photo].name }); }

// Time drives the build: once started it moves on by itself, one stage every `stageMs`, until the picture is done.
const ph = s => ((s.photo % PHOTOS.length) + PHOTOS.length) % PHOTOS.length;
const listOf = s => stagesUntilDone(ph(s), s.run);
const stageMs = (s, total) => Math.min(600000, Math.max(3000, 5400000 / total)) / (s.rush ? 12 : 1); // slow: about 90 minutes; rush: about 7
const stepsAt = (s, now) => { const total = listOf(s).length; return s.running ? Math.min(total, s.base + Math.max(0, Math.floor((now - s.t0) / stageMs(s, total)))) : Math.min(total, s.base); };
const viewOf = ctx => { const s = ctx.state, n = stepsAt(s, ctx.now), v = replay(ph(s), n, s.run); v.idle = !s.running && n === 0; v.paused = !s.running && n > 0 && !v.done; return v; };
const startLabel = (v, tight) => v.done ? (tight ? "Next" : "Next picture") : v.idle ? "Start" : v.paused ? "Resume" : "Pause";
const startButton = (v, o = {}) => main(startLabel(v, o.tight), "start", undefined, { ...o, tight: undefined });
const rushButton = (s, v, o = {}) => Button({ action: "rush", hidden: v.done || o.hidden }, pill(s.rush ? "Slow" : "Rush", INK, { font: 13, height: 32, padding: { horizontal: 10 }, background: WELL, border: s.rush ? { color: ACCENT, width: 2 } : undefined, ...o, hidden: undefined }));
const skipButton = (v, o = {}) => Button({ action: "skip", hidden: v.done || o.hidden }, pill("+10%", INK, { font: 13, height: 32, padding: { horizontal: 10 }, background: WELL, ...o, hidden: undefined }));
const rushIcon = (s, v, d = 36) => Button({ action: "rush", hidden: v.done }, Icon("fast-forward", { label: s.rush ? "Rush is on, tap for slow" : "Rush", style: s.rush ? "fill" : undefined, font: 17, color: s.rush ? ACCENT : INK, width: d, height: d, background: WELL, clip: "circle", border: s.rush ? { color: ACCENT, width: 2 } : undefined }));
const skipIcon = (v, d = 36) => Button({ action: "skip", hidden: v.done }, Icon("skip-forward", { label: "Skip ahead 10%", font: 17, color: INK, width: d, height: d, background: WELL, clip: "circle" }));
const statusOf = (v, short) => v.idle ? "Ready to build" : v.paused ? "Paused" : short;

widget = {
  layout: 2,
  initialState: { photo: 0, base: 0, t0: 0, running: false, rush: false, run: 0 },
  refreshMinutes: 5,
  async load() {}, // nothing to fetch: a reload only draws the build as far as the clock has taken it
  settings: { option: { title: "Small widget shows", type: "list", choices: ["Shuttle", "Controls"], default: "Shuttle" } },
  leftOut: { small: ["rush", "skip"], large: ["rush", "skip"] },
  actions: {
    start(ctx) { const s = ctx.state, total = listOf(s).length, n = stepsAt(s, ctx.now);
      if (n >= total) { // the next picture: one of your photos at random, never the same one twice in a row
        let p = Math.floor(Math.random() * PHOTOS.length); if (PHOTOS.length > 1 && p === ph(s)) p = (p + 1 + Math.floor(Math.random() * (PHOTOS.length - 1))) % PHOTOS.length;
        Object.assign(s, { photo: p, base: 0, t0: ctx.now, running: true, run: (s.run + 1) % 1000 }); }
      else if (s.running) Object.assign(s, { base: n, running: false });
      else Object.assign(s, { base: n, t0: ctx.now, running: true }); },
    rush(ctx) { const s = ctx.state; s.base = stepsAt(s, ctx.now); s.t0 = ctx.now; s.rush = !s.rush; },
    skip(ctx) { const s = ctx.state, list = listOf(s), n = stepsAt(s, ctx.now), blocks = list.filter(x => x === "drop").length;
      let need = Math.ceil(blocks / 10), k = n; while (k < list.length && need > 0) { if (list[k] === "drop") need--; k++; }
      s.base = k; s.t0 = ctx.now; },
  },
  timeline(ctx) { // future pictures of a running build; the screen is heavy, so it gets few and the rest comes at each reload
    const s = ctx.state; if (!s.running) return [];
    const total = listOf(s).length, n = stepsAt(s, ctx.now); if (n >= total) return [];
    const ms = stageMs(s, total), end = s.t0 + (total - s.base) * ms, p = PHOTOS[ph(s)];
    const cost = ctx.family === "small" ? 4000 : p.w * p.h * 11 + 8000, count = Math.min(48, Math.floor(360000 / cost) - 1);
    if (count < 1) return []; // a big screen has room for one picture only: it moves on at each reload
    const gap = Math.max(ms, 60000, (end - ctx.now) / count), out = [];
    for (let at = ctx.now + gap; at < end && out.length < count - 1; at += gap) out.push({ at: Math.round(at), state: {} });
    out.push({ at: Math.round(end + 1000), state: {} }); return out; },
  render(ctx) {
    const s = ctx.state, f = ctx.family, W = ctx.width, H = ctx.height, w = W - 40, h = H - 40, v = viewOf(ctx), [line1, line2, short0] = words(v), short = statusOf(v, short0), pi = ph(s);
    const count = t(filledBlocks(v) + " of " + v.blocks + " blocks", 15, "semibold", { contentTransition: "numericText", minScale: 0.87 });
    if (f === "small" && settingsOf(ctx).option === "Controls") { // the controls drive every other copy; the photo beside them is the original, not the balls
      return VStack({ ...ROOT, spacing: 6 },
        HStack({ spacing: 10, height: 40, ...LEFT }, original(pi, 40), t(filledBlocks(v) + "/" + v.blocks, 17, "semibold", { contentTransition: "numericText", minScale: 0.8, ...LEFT })),
        HStack({ height: 36, margin: { horizontal: -4 } }, startButton(v, { height: 36, maxWidth: "infinity" })),
        HStack({ spacing: 8, height: 32, margin: { horizontal: -4, bottom: -4 } }, rushButton(s, v, { maxWidth: "infinity" }), skipButton(v, { maxWidth: "infinity" })));
    }
    if (f === "small") { // just the shuttle; a tap starts, pauses, or brings the next picture
      const d = h - 18 - 6;
      return VStack({ ...ROOT, spacing: 6 }, t(short, 15, "semibold", { ...LEFT, minScale: 0.87, height: 18 }),
        Button({ action: "start" }, HStack({ height: d, ...LEFT, frameAlign: "center" }, shuttle(v, d)))); }
    const bar = (o = {}, d = 36) => HStack({ spacing: 8, height: d, ...o, tight: undefined }, startButton(v, { height: d, maxWidth: "infinity", tight: o.tight, padding: o.tight ? { horizontal: 8 } : undefined }), rushIcon(s, v, d), skipIcon(v, d));
    if (f === "medium") { const sw = Math.min(h, h * v.w / v.h, 140), d = h - 36 - 8;
      return HStack({ ...ROOT, spacing: 12 }, screen(v, sw),
        VStack({ spacing: 8, ...FULL }, HStack({ spacing: 10, height: d, ...LEFT }, shuttle(v, d),
            VStack({ align: "leading", spacing: 8, ...FULL, frameAlign: "topLeading" }, t(filledBlocks(v) + "/" + v.blocks, 15, "semibold", { contentTransition: "numericText", minScale: 0.8 }), second(short, 13, { lineLimit: 2 }))),
          bar({ margin: { trailing: -4, bottom: -4 }, tight: true }))); }
    const fitW = (bw, bh) => Math.min(bw, bh * v.w / v.h);
    if (f === "large") { // just the screen, almost to the edges; a tap starts, pauses, or brings the next picture
      const sw = fitW(W - 40, H - 64);
      return VStack({ ...ROOT, fullBleed: true, padding: { top: 20, bottom: 20 }, spacing: 6, frameAlign: "top" }, Button({ action: "start" }, screen(v, sw, "concentric")),
        second(filledBlocks(v) + " of " + v.blocks + " blocks · " + short, 13, { height: 18, minScale: 0.8, width: sw, textAlign: "center", contentTransition: "numericText" })); }
    if (f === "extraWide") { const cw = (w - 32) / 2, sw = fitW(cw, h);
      return HStack({ ...ROOT, spacing: 32 }, VStack({ width: cw, maxHeight: "infinity", frameAlign: "top" }, screen(v, sw)),
        VStack({ align: "leading", spacing: 12, width: cw, maxHeight: "infinity", frameAlign: "topLeading" }, count,
          HStack({ spacing: 16 }, shuttle(v, 136), VStack({ align: "leading", spacing: 6, ...LEFT }, t(v.idle || v.paused ? short : line1, 15, "semibold", { lineLimit: 3 }), second(line2, 15, { lineLimit: 2 }))),
          Spacer({ minLength: 0 }), bar())); }
    // extraLarge: the screen across the top, the original photo and the shuttle under it, the controls at the bottom
    const sw = fitW(w + 8, 300), d = 104;
    return VStack({ ...ROOT, spacing: 16 }, HStack({ ...LEFT, margin: { horizontal: -4 }, frameAlign: "center" }, screen(v, sw)),
      HStack({ spacing: 16, height: d, ...LEFT }, shuttle(v, d),
        VStack({ align: "leading", spacing: 12, ...FULL, frameAlign: "topLeading" }, HStack({ spacing: 10, ...LEFT }, original(pi, 44), count),
          t(v.idle || v.paused ? short : line1, 15, "semibold", { minScale: 0.8 }), second(line2, 13, { minScale: 0.8 }))),
      Spacer({ minLength: 0 }), bar({ margin: { horizontal: -4, bottom: -4 } }, 40));
  },
  extraWide: ctx => widget.render(ctx),
};
