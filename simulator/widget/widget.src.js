// Ball display widget. One widget, placed up to 3 times: Large shows the screen, a Small set to "Shuttle" shows the
// 10x10 shuttle, a Small set to "Photo picker" picks the picture. All placed copies share one state.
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
const PHOTOS = /*@FRAMES*/;
const COLORS = ["#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#00FFFF", "#FF00FF", "#FFFF00", "#808080"];
const BEZEL = "#7D7F86", SLOT = "#56585E", N = 10, MAXDOTS = 60;
const SHUTTLE = Anim.STRATEGIES.find(x => x.id === "shuttle");
const RATES = { dispense: 9, dispensers: 10, mistake: 4, camera: 1.5, travel: 3, emptyCol: 2 };
const seeded = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };

// Run the simulator's shuttle until `steps` stages have ended, and keep the picture as it is at the end of the last one.
const CACHE = {};
function replay(photo, steps) {
  const key = photo + ":" + steps; if (CACHE[key]) return CACHE[key];
  const p = PHOTOS[photo], sim = new Anim.Sim(p.w, p.h);
  for (let i = 0; i < p.w * p.h; i++) sim.goal[i] = +p.d[i];
  sim.animate = false; Object.assign(sim.rates, RATES); sim.rand = seeded(photo * 7919 + 13); SHUTTLE.start(sim);
  let ended = 0, last = null, snap = null, guard = 0;
  const take = () => ({ stage: SHUTTLE.stage, i: SHUTTLE.i, blocks: SHUTTLE.order.length, now: sim.now.slice(), cells: SHUTTLE.shuttle.cells.slice(), wrong: [...SHUTTLE.shuttle.wrong],
    checked: SHUTTLE.shuttle.checked, carry: SHUTTLE.carry && { x: SHUTTLE.carry.x, y: SHUTTLE.carry.y }, fixed: SHUTTLE.fixed });
  if (steps === 0) snap = take();
  while (ended < steps && SHUTTLE.stage !== "done" && guard++ < 100000) {
    const before = SHUTTLE.stage; if (ended === steps - 1) last = take();
    SHUTTLE.tick(sim, 0.05);
    if (SHUTTLE.stage !== before) ended++;
  }
  if (!snap) snap = ended >= steps && last ? last : take();
  snap.done = snap.stage === "done" || (SHUTTLE.stage === "done" && ended < steps);
  snap.w = p.w; snap.h = p.h; snap.photo = photo;
  return (CACHE[key] = snap);
}
function stagesUntilDone(photo) { const k = "n" + photo; if (CACHE[k] != null) return CACHE[k];
  const p = PHOTOS[photo], sim = new Anim.Sim(p.w, p.h); for (let i = 0; i < p.w * p.h; i++) sim.goal[i] = +p.d[i];
  sim.animate = false; Object.assign(sim.rates, RATES); sim.rand = seeded(photo * 7919 + 13); SHUTTLE.start(sim);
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
function screen(v, w) {
  const step = Math.max(1, Math.ceil(Math.max(v.w, v.h) / MAXDOTS)), cw = Math.ceil(v.w / step), ch = Math.ceil(v.h / step);
  const pad = Math.max(3, Math.round(w * 0.025)), inner = w - pad * 2, cell = inner / cw, strips = [], drop = v.stage === "drop" && v.carry;
  const at = (x, y) => { if (drop && x >= v.carry.x && x < v.carry.x + N && y >= v.carry.y && y < v.carry.y + N) return v.cells[(y - v.carry.y) * N + x - v.carry.x];
    return v.now[y * v.w + x]; };
  for (let r0 = 0; r0 < ch; r0 += 20) { const data = [], rows = Math.min(20, ch - r0);
    for (let y = r0; y < r0 + rows; y++) for (let x = 0; x < cw; x++) { const c = at(x * step, y * step); data.push(c === 255 ? null : COLORS[c]); } // an empty slot is left blank over the dark slot colour; colours are the picture itself, not a state
    strips.push(Dots({ data, columns: cw, gap: 0, shape: "square", width: inner, height: cell * rows })); }
  const o = !v.done && SHUTTLE.order[v.stage === "drop" ? v.i + 1 : v.i];
  const slot = o && { x: o[0] * N / step * cell, y: (v.h - (o[1] + 1) * N) / step * cell, s: N / step * cell };
  return ZStack({ align: "topLeading", padding: pad, background: BEZEL, cornerRadius: 6, accentable: true, label: "Screen, " + filledBlocks(v) + " of " + v.blocks + " blocks in" },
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
function thumb(photo, h) { const p = PHOTOS[photo], step = Math.max(1, Math.ceil(Math.max(p.w, p.h) / 30)), cw = Math.ceil(p.w / step), ch = Math.ceil(p.h / step), data = [];
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) data.push(COLORS[+p.d[y * step * p.w + x * step]]);
  const w = h * cw / ch; return Dots({ data, columns: cw, gap: 0, shape: "square", width: w, height: h, cornerRadius: 4, border: { color: BEZEL, width: 2 }, label: "Picture " + p.name }); }

const viewOf = ctx => replay(ctx.state.photo % PHOTOS.length, ctx.state.steps);
const stepButton = (v, o = {}) => v.done ? main("Start over", "reset", undefined, o) : main("Step", "step", undefined, o);

widget = {
  layout: 2,
  initialState: { photo: 0, steps: 0 },
  settings: { option: { title: "Small widget shows", type: "list", choices: ["Shuttle", "Photo picker"], default: "Shuttle" } },
  leftOut: { small: ["dropBlock", "fillAll", "photo"], medium: ["photo", "fillAll", "dropBlock"] },
  actions: {
    step(ctx) { const s = ctx.state; if (s.steps < stagesUntilDone(s.photo % PHOTOS.length).length) s.steps++; },
    dropBlock(ctx) { const s = ctx.state, list = stagesUntilDone(s.photo % PHOTOS.length); let n = s.steps; while (n < list.length && list[n] !== "drop") n++; s.steps = Math.min(list.length, n + 1); },
    fillAll(ctx) { ctx.state.steps = stagesUntilDone(ctx.state.photo % PHOTOS.length).length; },
    reset(ctx) { ctx.state.steps = 0; },
    photo(ctx, args) { const s = ctx.state; s.photo = ((s.photo + (args?.by ?? 1)) % PHOTOS.length + PHOTOS.length) % PHOTOS.length; s.steps = 0; },
  },
  render(ctx) {
    const s = ctx.state, f = ctx.family, W = ctx.width, H = ctx.height, w = W - 40, h = H - 40, v = viewOf(ctx), [line1, line2, short] = words(v), p = PHOTOS[s.photo % PHOTOS.length];
    if (f === "small" && settingsOf(ctx).option === "Photo picker") {
      const th = h + 4 - 36 - 8 - 18 - 6;
      return VStack({ ...ROOT, spacing: 6 }, t(p.name, 15, "semibold", { ...LEFT, minScale: 0.87, height: 18 }),
        HStack({ spacing: 12, height: th, ...LEFT }, thumb(s.photo % PHOTOS.length, th),
          VStack({ align: "leading", spacing: 4, ...FULL, frameAlign: "topLeading" }, second("Picture", 13), t((s.photo % PHOTOS.length + 1) + " of " + PHOTOS.length, 15, "semibold"))),
        HStack({ spacing: 8, height: 36, margin: { horizontal: -4, bottom: -4 }, padding: { top: 2 } },
          main("Next", "photo", { by: 1 }, { height: 36, maxWidth: "infinity" }), round("caret-left", "Previous picture", "photo", { by: -1 }, { width: 36, height: 36 })));
    }
    if (f === "small") { const d = h + 4 - 36 - 8 - 18 - 6;
      return VStack({ ...ROOT, spacing: 6 }, t(short, 15, "semibold", { ...LEFT, minScale: 0.87, height: 18 }),
        HStack({ spacing: 10, height: d, ...LEFT }, shuttle(v, d), VStack({ align: "leading", spacing: 4, ...FULL, frameAlign: "topLeading" }, second("Block", 13), t(v.done ? "Done" : (v.i + 1) + "/" + v.blocks, 15, "semibold", { minScale: 0.87 }))),
        HStack({ height: 36, margin: { horizontal: -4, bottom: -4 }, padding: { top: 2 } }, stepButton(v, { height: 36, maxWidth: "infinity" }))); }
    if (f === "medium") { const sw = Math.min(h, h * v.w / v.h, 140), d = h - 36 - 8;
      return HStack({ ...ROOT, spacing: 12 }, screen(v, sw),
        VStack({ spacing: 8, ...FULL }, HStack({ spacing: 10, height: d, ...LEFT }, shuttle(v, d),
            VStack({ align: "leading", spacing: 4, ...FULL, frameAlign: "topLeading" }, t(line1, 13, "semibold", { lineLimit: 2 }), second(line2, 13, { lineLimit: 2 }))),
          HStack({ height: 36, margin: { trailing: -4, bottom: -4 } }, stepButton(v, { height: 36, maxWidth: "infinity" })))); }
    const side = bw => VStack({ align: "leading", spacing: 8, width: bw, maxHeight: "infinity", frameAlign: "topLeading" },
      second("Blocks in", 13), t(filledBlocks(v) + " of " + v.blocks, 15, "semibold", { contentTransition: "numericText" }), second(short, 13, { lineLimit: 3 }), Spacer({ minLength: 0 }),
      VStack({ spacing: 8, margin: { trailing: -4, bottom: -4 } },
        v.done ? round("arrow-counter-clockwise", "Start over", "reset", undefined, { width: 40, height: 40, color: GROUND, background: INK, clip: "circle" })
          : round("play", "Step the shuttle", "step", undefined, { width: 40, height: 40, color: GROUND, background: INK, clip: "circle" }),
        round("arrow-down", "Drop next block", "dropBlock", undefined, { hidden: v.done, width: 40, height: 40 }),
        round("fast-forward", "Fill the whole screen", "fillAll", undefined, { hidden: v.done, width: 40, height: 40 }),
        round("caret-right", "Next picture", "photo", { by: 1 }, { width: 40, height: 40 })));
    const fitW = (bw, bh) => Math.min(bw, bh * v.w / v.h);
    if (f === "large") { // the screen runs almost to the widget edges (16 pt), the controls sit in one row under it
      const row = 40, gap = 8, edge = 16, sw = fitW(W - 2 * edge, H - 2 * edge - row - gap);
      return ZStack({ ...ROOT, fullBleed: true, padding: 0 }, VStack({ spacing: gap, padding: { vertical: edge }, ...FULL },
        screen(v, sw),
        HStack({ spacing: 8, height: row, padding: { horizontal: 16 }, maxWidth: "infinity" },
          t(filledBlocks(v) + " of " + v.blocks + " blocks", 15, "semibold", { ...LEFT, padding: { leading: 4 }, contentTransition: "numericText", minScale: 0.87 }),
          v.done ? round("arrow-counter-clockwise", "Start over", "reset", undefined, { width: 40, height: 40, color: GROUND, background: INK, clip: "circle" })
            : round("play", "Step the shuttle", "step", undefined, { width: 40, height: 40, color: GROUND, background: INK, clip: "circle" }),
          round("arrow-down", "Drop next block", "dropBlock", undefined, { hidden: v.done, width: 40, height: 40 }),
          round("fast-forward", "Fill the whole screen", "fillAll", undefined, { hidden: v.done, width: 40, height: 40 }),
          round("caret-right", "Next picture", "photo", { by: 1 }, { width: 40, height: 40 })))); }
    if (f === "extraWide") { const cw = (w - 32) / 2, sw = fitW(cw - 90 - 12, h + 4);
      return HStack({ ...ROOT, spacing: 32 }, HStack({ spacing: 12, width: cw, maxHeight: "infinity" }, VStack({ width: cw - 102, maxHeight: "infinity", frameAlign: "top" }, screen(v, sw)), side(90)),
        VStack({ align: "leading", spacing: 12, width: cw, maxHeight: "infinity", frameAlign: "topLeading" }, t("Shuttle", 17, "semibold"),
          HStack({ spacing: 16 }, shuttle(v, 150), VStack({ align: "leading", spacing: 6, ...LEFT }, t(line1, 15, "semibold", { lineLimit: 3 }), second(line2, 15, { lineLimit: 2 }))),
          Spacer({ minLength: 0 }), stepButton(v, { maxWidth: "infinity" }))); }
    // extraLarge: the screen across the top, the shuttle and its words under it, the controls at the bottom
    const sw = fitW(w + 8, 300), d = 104;
    return VStack({ ...ROOT, spacing: 16 }, HStack({ ...LEFT, margin: { horizontal: -4 }, frameAlign: "center" }, screen(v, sw)),
      HStack({ spacing: 16, height: d, ...LEFT }, shuttle(v, d),
        VStack({ align: "leading", spacing: 8, ...FULL, frameAlign: "topLeading" }, VStack({ align: "leading", spacing: 2 }, second("Blocks in", 15), t(filledBlocks(v) + " of " + v.blocks, 17, "semibold", { contentTransition: "numericText" })), t(line1, 15, "semibold"), second(line2, 13))),
      Spacer({ minLength: 0 }),
      HStack({ spacing: 8, height: 40, margin: { horizontal: -4, bottom: -4 } }, stepButton(v, { maxWidth: "infinity" }),
        round("arrow-down", "Drop next block", "dropBlock", undefined, { hidden: v.done, width: 40, height: 40 }),
        round("fast-forward", "Fill the whole screen", "fillAll", undefined, { hidden: v.done, width: 40, height: 40 }),
        round("caret-right", "Next picture", "photo", { by: 1 }, { width: 40, height: 40 })));
  },
  extraWide: ctx => widget.render(ctx),
};
