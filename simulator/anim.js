/* Build animations: how balls get from the sorter into the screen.
   Each strategy is a plug-in object in STRATEGIES. To add one, copy a strategy,
   give it a new id, and push it into the list. The page builds its menu from this list.

   Strategy shape:
     id, name, blurb
     start(sim)            reset its own state; sim.goal holds the target frame
     tick(sim, dt)         advance by dt simulated seconds (may be large at high speed)
     estimate(sim)         seconds for a full build from empty, from the current rates
     shuttle               (optional) { cells: Uint8Array(100), wrong: Set, flash } for the shuttle panel
     overlay(sim)          (optional) list of things to draw over the screen: {kind:'rect'|'ball', ...}
     status                one line of text shown under the screen
*/
var Anim = (function () {
  var EMPTY = 255, G = 2400; // gravity in screen rows per second squared

  function Sim(w, h) {
    this.w = w; this.h = h;
    this.goal = new Uint8Array(w * h);
    this.now = new Uint8Array(w * h).fill(EMPTY);
    this.falling = [];              // balls in the air: {x, y, vy, row, c}
    this.t = 0; this.placed = 0; this.dirty = true;
    this.rates = { dispense: 9, dispensers: 1, mistake: 0.1, camera: 1.5, emptyCol: 2, travel: 3, move: 0.4 };
    this.animate = true;            // false at high speed: balls land at once
    this.rand = rng(1);
  }
  Sim.prototype.height = function (x) { // filled balls in column x, counted from the bottom
    var n = 0; for (var y = this.h - 1; y >= 0 && this.now[y * this.w + x] !== EMPTY; y--) n++; return n;
  };
  Sim.prototype.clearColumn = function (x) { for (var y = 0; y < this.h; y++) this.now[y * this.w + x] = EMPTY; this.dirty = true; };
  Sim.prototype.drop = function (x, row, c) { // one ball into column x, landing on 'row'
    if (!this.animate) { this.land(x, row, c); return; }
    this.falling.push({ x: x, y: -1, vy: 0, row: row, c: c });
  };
  Sim.prototype.land = function (x, row, c) { this.now[row * this.w + x] = c; this.placed++; this.dirty = true; };
  Sim.prototype.physics = function (dt) {
    var keep = [];
    for (var i = 0; i < this.falling.length; i++) {
      var b = this.falling[i]; b.vy += G * dt; b.y += b.vy * dt;
      if (b.y >= b.row) this.land(b.x, b.row, b.c); else keep.push(b);
    }
    this.falling = keep;
  };
  Sim.prototype.done = function () { for (var i = 0; i < this.goal.length; i++) if (this.now[i] !== this.goal[i]) return false; return this.falling.length === 0; };

  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  function wrongColor(sim, c) { var k = 1 + Math.floor(sim.rand() * 7); return (c + k) % 8; }

  /* 1. Column at a time: the ball tube's way. Find the nearest column that differs,
        empty it, then refill it bottom up from a single dispenser. */
  var column = {
    id: 'column', name: 'Column at a time',
    blurb: 'Like the ball tube: empty one column that is wrong, then refill it from the bottom, one ball at a time.',
    stages: [['move', 'Dispenser moves to the nearest wrong column'], ['empty', 'That column is emptied'], ['fill', 'Balls drop in one at a time and stack from the bottom']],
    start: function (sim) { this.col = -1; this.pos = 0; this.phase = 'pick'; this.wait = 0; this.status = 'Starting'; this.stage = 'move'; },
    tick: function (sim, dt) {
      var r = sim.rates;
      while (dt > 0) {
        if (this.wait > 0) { var u = Math.min(dt, this.wait); this.wait -= u; dt -= u; sim.t += u; sim.physics(u); if (this.wait > 0) return; continue; }
        if (this.phase === 'pick') {
          var best = -1, bd = 1e9;
          for (var x = 0; x < sim.w; x++) if (differs(sim, x)) { var d = Math.abs(x - this.pos); if (d < bd) { bd = d; best = x; } }
          if (best < 0) { if (!sim.falling.length) { this.status = 'Done'; this.stage = 'done'; return; } sim.physics(dt); sim.t += dt; return; }
          this.col = best; this.wait = r.move * Math.min(1, bd / 10) + (bd ? r.move : 0); this.pos = best;
          this.phase = sim.height(best) ? 'empty' : 'fill'; this.next = 0;
          this.status = 'Moving to column ' + (best + 1); this.stage = 'move';
        } else if (this.phase === 'empty') {
          sim.clearColumn(this.col); this.wait = r.emptyCol; this.phase = 'fill'; this.next = 0;
          this.status = 'Emptying column ' + (this.col + 1); this.stage = 'empty';
        } else if (this.phase === 'fill') {
          if (this.next >= sim.h) { this.phase = 'pick'; continue; }
          var row = sim.h - 1 - this.next;
          sim.drop(this.col, row, sim.goal[row * sim.w + this.col]); this.next++;
          this.wait = 1 / r.dispense;
          this.status = 'Filling column ' + (this.col + 1) + ': ' + this.next + ' of ' + sim.h; this.stage = 'fill';
        }
      }
    },
    estimate: function (sim) { var r = sim.rates; return sim.w * (sim.h / r.dispense + r.move * 1.1); },
    machine: function () { return { kind: 'carriage', x: this.pos, active: this.stage === 'fill' || this.stage === 'empty', target: this.col }; }
  };
  function differs(sim, x) { for (var y = 0; y < sim.h; y++) if (sim.now[y * sim.w + x] !== sim.goal[y * sim.w + x]) return true; return false; }

  /* 2. 10x10 shuttle: fill a 10x10 block off to the side, check it with a camera,
        fix wrong columns, then carry it over and drop all 100 balls at once. */
  var shuttle = {
    id: 'shuttle', name: '10×10 shuttle',
    blurb: 'Pre-fill a 10×10 shuttle, check it with the camera, empty and refill any wrong shuttle column, then drop all 100 balls as one block.',
    N: 10,
    stages: [['fill', 'Dispensers fill the 10×10 shuttle beside the screen'], ['check', 'Camera checks all 100 balls'], ['fix', 'Wrong shuttle columns are emptied and refilled'],
      ['carry', 'Shuttle rides the top rail to its band of 10 columns'], ['drop', 'All 100 balls drop as one block onto the block below']],
    start: function (sim) {
      var N = this.N; this.bands = Math.ceil(sim.w / N); this.levels = Math.ceil(sim.h / N);
      this.order = []; // bottom level first, left to right: gravity means a block needs the one below it
      for (var lv = 0; lv < this.levels; lv++) for (var b = 0; b < this.bands; b++) this.order.push([b, lv]);
      this.i = 0; this.phase = 'next'; this.wait = 0; this.status = 'Starting';
      this.shuttle = { cells: new Uint8Array(N * N).fill(EMPTY), wrong: new Set(), flash: 0, checked: false };
      this.fixed = 0; this.drops = 0; this.carry = null; this.stage = 'fill';
    },
    target: function (sim, b, lv, x, y) { // shuttle cell (x, y from top) -> goal colour
      var sx = b * this.N + x, sy = sim.h - (lv + 1) * this.N + y;
      return sx < sim.w && sy >= 0 ? sim.goal[sy * sim.w + sx] : EMPTY;
    },
    tick: function (sim, dt) {
      var r = sim.rates, N = this.N, S = this.shuttle;
      while (dt > 0) {
        if (this.wait > 0) {
          var u = Math.min(dt, this.wait); this.wait -= u; dt -= u; sim.t += u; sim.physics(u);
          if (this.carry) { var cy = this.carry; cy.el += u; var f = Math.min(1, cy.el / cy.T);
            if (f < 0.5) { cy.x = cy.sx + (cy.tx - cy.sx) * f / 0.5; cy.y = cy.sy; this.stage = 'carry'; }
            else { cy.x = cy.tx; cy.y = cy.sy + (cy.ty - cy.sy) * (f - 0.5) / 0.5; this.stage = 'drop'; } }
          S.flash = Math.max(0, S.flash - u);
          if (this.wait > 0) return; continue;
        }
        if (this.phase === 'next') {
          // skip blocks that already match (a repaint only redoes what changed)
          while (this.i < this.order.length && blockOk(this, sim, this.order[this.i])) this.i++;
          if (this.i >= this.order.length) { this.i = 0; while (this.i < this.order.length && blockOk(this, sim, this.order[this.i])) this.i++; } // the photo changed after a finish
          if (this.i >= this.order.length) { this.status = 'Done'; this.stage = 'done'; sim.physics(dt); sim.t += dt; return; }
          var o = this.order[this.i];
          if (blockFilled(this, sim, o)) { // wrong block already in place: empty the whole band above it first
            for (var x = 0; x < N; x++) if (o[0] * N + x < sim.w) sim.clearColumn(o[0] * N + x);
            this.wait = r.emptyCol; this.status = 'Emptying band ' + (o[0] + 1); this.i = 0; continue;
          }
          S.cells.fill(EMPTY); S.wrong.clear(); S.checked = false; this.fill = 0; this.phase = 'fill'; this.stage = 'fill';
        } else if (this.phase === 'fill') {
          // dispensers work in parallel, one shuttle column each
          var o2 = this.order[this.i], d = Math.max(1, Math.min(N, r.dispensers));
          var todo = []; for (var cx = 0; cx < N; cx++) for (var cy = N - 1; cy >= 0; cy--) if (S.cells[cy * N + cx] === EMPTY) { todo.push([cx, cy]); break; }
          if (!todo.length) { this.phase = 'check'; continue; }
          for (var k = 0; k < Math.min(d, todo.length); k++) {
            var c = todo[k], want = this.target(sim, o2[0], o2[1], c[0], c[1]);
            var got = want !== EMPTY && sim.rand() * 100 < r.mistake ? wrongColor(sim, want) : want;
            S.cells[c[1] * N + c[0]] = got === EMPTY ? 0 : got;
          }
          this.wait = 1 / r.dispense;
          var filled = 0; for (var q = 0; q < N * N; q++) if (S.cells[q] !== EMPTY) filled++;
          this.status = 'Filling shuttle for block ' + (this.i + 1) + ' of ' + this.order.length + ': ' + filled + ' of 100';
        } else if (this.phase === 'check') {
          var o3 = this.order[this.i]; S.wrong.clear();
          for (var x3 = 0; x3 < N; x3++) for (var y3 = 0; y3 < N; y3++) {
            var w3 = this.target(sim, o3[0], o3[1], x3, y3); if (w3 !== EMPTY && S.cells[y3 * N + x3] !== w3) S.wrong.add(x3);
          }
          S.flash = 0.35; S.checked = true; this.wait = r.camera; this.stage = 'check';
          if (S.wrong.size) { this.phase = 'fix'; this.status = 'Camera found ' + S.wrong.size + ' wrong column' + (S.wrong.size > 1 ? 's' : ''); }
          else { this.phase = 'send'; this.status = 'Camera check passed'; }
        } else if (this.phase === 'fix') {
          S.wrong.forEach(function (x) { for (var y = 0; y < N; y++) S.cells[y * N + x] = EMPTY; });
          this.fixed += S.wrong.size; S.checked = false; this.stage = 'fix';
          this.wait = r.emptyCol; this.phase = 'fill';
          this.status = 'Emptying shuttle column' + (S.wrong.size > 1 ? 's ' : ' ') + Array.from(S.wrong).map(function (x) { return x + 1; }).join(', ');
        } else if (this.phase === 'send') {
          var o4 = this.order[this.i], top = sim.h - (o4[1] + 1) * N;
          var st = this.staging(sim);
          this.carry = { b: o4[0], sx: st.x, sy: st.y, x: st.x, y: st.y, tx: o4[0] * N, ty: top, el: 0, T: r.travel }; this.stage = 'carry';
          this.wait = r.travel; this.phase = 'land'; this.status = 'Carrying block ' + (this.i + 1) + ' to band ' + (o4[0] + 1) + ', level ' + (o4[1] + 1);
        } else if (this.phase === 'land') {
          var o5 = this.order[this.i];
          for (var x5 = 0; x5 < N; x5++) for (var y5 = 0; y5 < N; y5++) {
            var sx = o5[0] * N + x5, sy = sim.h - (o5[1] + 1) * N + y5;
            if (sx < sim.w && sy >= 0) sim.land(sx, sy, S.cells[y5 * N + x5]);
          }
          S.cells.fill(EMPTY); S.wrong.clear(); this.carry = null; this.drops++; this.i++; this.phase = 'next';
        }
      }
    },
    overlay: function (sim) {
      if (!this.carry) return [];
      var N = this.N, S = this.shuttle;
      return [{ kind: 'block', x: this.carry.x, y: this.carry.y, w: N, h: N, cells: S.cells }];
    },
    staging: function (sim) { return { x: sim.w + 6, y: -this.N - 8 }; }, // where the shuttle is filled: above and to the right of the screen
    machine: function (sim) {
      var o = this.order && this.order[this.i], N = this.N;
      return { kind: 'shuttle', stage: this.staging(sim), carrying: !!this.carry, dispensers: Math.max(1, Math.min(N, sim.rates.dispensers)),
        target: o ? { x: o[0] * N, y: sim.h - (o[1] + 1) * N, w: N, h: N, band: o[0] + 1, level: o[1] + 1 } : null };
    },
    estimate: function (sim) {
      var r = sim.rates, N = this.N, blocks = Math.ceil(sim.w / N) * Math.ceil(sim.h / N), d = Math.max(1, Math.min(N, r.dispensers));
      var p = r.mistake / 100, q = 1 - Math.pow(1 - p, N); // chance a shuttle column has a wrong ball
      var fill = Math.ceil(N / d) * N / r.dispense;
      var redo = N * q / (1 - q || 1e-9);                     // expected columns refilled per block
      var rounds = 1 - Math.pow(1 - q, N);                    // chance at least one fix round is needed
      var perBlock = fill + r.camera + r.travel + rounds * (r.emptyCol + r.camera) + redo * N / (r.dispense * Math.min(d, Math.max(1, redo)));
      return blocks * perBlock;
    }
  };
  function blockOk(s, sim, o) {
    for (var x = 0; x < s.N; x++) for (var y = 0; y < s.N; y++) {
      var sx = o[0] * s.N + x, sy = sim.h - (o[1] + 1) * s.N + y;
      if (sx < sim.w && sy >= 0 && sim.now[sy * sim.w + sx] !== sim.goal[sy * sim.w + sx]) return false;
    }
    return true;
  }
  function blockFilled(s, sim, o) { var sx = o[0] * s.N, sy = sim.h - (o[1] + 1) * s.N + s.N - 1; return sim.now[sy * sim.w + sx] !== EMPTY; }

  /* 3. Instant: no machine, just shows the picture. */
  var instant = {
    id: 'instant', name: 'Instant', blurb: 'No machine: the picture appears at once.',
    stages: [], start: function () { this.status = 'Done'; this.stage = 'done'; },
    tick: function (sim) { sim.now.set(sim.goal); sim.falling = []; sim.dirty = true; },
    estimate: function () { return 0; }
  };

  return { Sim: Sim, EMPTY: EMPTY, STRATEGIES: [column, shuttle, instant] };
})();
if (typeof module !== 'undefined') module.exports = Anim;
