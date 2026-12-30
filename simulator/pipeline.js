/* Pixel display pipeline: resize -> adjust -> k-means -> palette map -> dither.
   Plain JS, no DOM. Runs in a Web Worker on the phone and in Node for tests. */
var Pipe = (function () {
  // The display's 8 colors, index order is also the 4-bit code sent to hardware.
  var PALETTE = [
    { k: 'K', name: 'Black',   rgb: [0, 0, 0] },
    { k: 'W', name: 'White',   rgb: [255, 255, 255] },
    { k: 'R', name: 'Red',     rgb: [255, 0, 0] },
    { k: 'G', name: 'Green',   rgb: [0, 255, 0] },
    { k: 'B', name: 'Blue',    rgb: [0, 0, 255] },
    { k: 'C', name: 'Cyan',    rgb: [0, 255, 255] },
    { k: 'M', name: 'Magenta', rgb: [255, 0, 255] },
    { k: 'Y', name: 'Yellow',  rgb: [255, 255, 0] },
    { k: 'g', name: 'Grey',    rgb: [128, 128, 128] } // optional 9th, off by default
  ];

  var LUT = new Float32Array(256);
  for (var i = 0; i < 256; i++) { var c = i / 255; LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

  function oklab(r, g, b, out) { // linear rgb 0..1 -> OKLab
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[0] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    out[1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return out;
  }

  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

  // Brightness/contrast/saturation on sRGB bytes, in place.
  function adjust(rgba, o) {
    var br = (o.brightness || 0) * 2.55, ct = 1 + (o.contrast || 0) / 100, sat = 1 + (o.saturation || 0) / 100;
    if (!br && ct === 1 && sat === 1) return;
    for (var i = 0; i < rgba.length; i += 4) {
      var r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      var y = 0.299 * r + 0.587 * g + 0.114 * b;
      r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat;
      r = (r - 128) * ct + 128 + br; g = (g - 128) * ct + 128 + br; b = (b - 128) * ct + 128 + br;
      rgba[i] = r < 0 ? 0 : r > 255 ? 255 : r; rgba[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; rgba[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }

  // k-means++ in OKLab on a sample of pixels. Returns centroids (OKLab) and their pixel shares.
  function kmeans(lab, n, k, seed) {
    var rand = rng(seed || 7), step = Math.max(1, Math.floor(n / 24000)), m = Math.ceil(n / step);
    var S = new Float32Array(m * 3), j = 0;
    for (var p = 0; p < n; p += step) { S[j * 3] = lab[p * 3]; S[j * 3 + 1] = lab[p * 3 + 1]; S[j * 3 + 2] = lab[p * 3 + 2]; j++; }
    m = j;
    var C = new Float32Array(k * 3), D = new Float32Array(m).fill(1e9);
    var first = Math.floor(rand() * m); C.set(S.subarray(first * 3, first * 3 + 3), 0);
    for (var c = 1; c < k; c++) {
      var sum = 0;
      for (var q = 0; q < m; q++) {
        var dx = S[q * 3] - C[(c - 1) * 3], dy = S[q * 3 + 1] - C[(c - 1) * 3 + 1], dz = S[q * 3 + 2] - C[(c - 1) * 3 + 2];
        var d = dx * dx + dy * dy + dz * dz; if (d < D[q]) D[q] = d; sum += D[q];
      }
      var t = rand() * sum, pick = m - 1;
      for (q = 0; q < m; q++) { t -= D[q]; if (t <= 0) { pick = q; break; } }
      C.set(S.subarray(pick * 3, pick * 3 + 3), c * 3);
    }
    var A = new Uint8Array(m), cnt = new Float64Array(k), acc = new Float64Array(k * 3);
    for (var it = 0; it < 30; it++) {
      var moved = 0; cnt.fill(0); acc.fill(0);
      for (q = 0; q < m; q++) {
        var best = 0, bd = 1e9;
        for (c = 0; c < k; c++) {
          dx = S[q * 3] - C[c * 3]; dy = S[q * 3 + 1] - C[c * 3 + 1]; dz = S[q * 3 + 2] - C[c * 3 + 2];
          d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = c; }
        }
        if (A[q] !== best) moved++;
        A[q] = best; cnt[best]++; acc[best * 3] += S[q * 3]; acc[best * 3 + 1] += S[q * 3 + 1]; acc[best * 3 + 2] += S[q * 3 + 2];
      }
      for (c = 0; c < k; c++) if (cnt[c]) { C[c * 3] = acc[c * 3] / cnt[c]; C[c * 3 + 1] = acc[c * 3 + 1] / cnt[c]; C[c * 3 + 2] = acc[c * 3 + 2] / cnt[c]; }
      if (it > 2 && moved < m * 0.001) break;
    }
    var share = []; for (c = 0; c < k; c++) share.push(cnt[c] / m);
    return { centroids: C, share: share };
  }

  // Palette distance in OKLab, with chroma weighted so dull colours still find their hue.
  function dist(a, b, cw) { var dl = a[0] - b[0], da = a[1] - b[1], db = a[2] - b[2]; return dl * dl + cw * (da * da + db * db); }

  var BAYER8 = (function () {
    var b = [[0, 2], [3, 1]], n = 2;
    while (n < 8) { var nb = []; for (var y = 0; y < n * 2; y++) { nb.push([]); for (var x = 0; x < n * 2; x++) nb[y].push(4 * b[y % n][x % n] + [[0, 2], [3, 1]][(y / n) | 0][(x / n) | 0]); } b = nb; n *= 2; }
    return b.map(function (r) { return r.map(function (v) { return (v + 0.5) / 64 - 0.5; }); });
  })();

  var KERNELS = {
    fs: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
    atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]]
  };

  /* run(rgba, w, h, opts) -> { idx: Uint8Array(w*h) of palette indices, used: [palette idx], clusters: [...] }
     opts: enabled (array of palette idx allowed), mode 'kmeans'|'fixed', k, dither 'fs'|'atkinson'|'bayer'|'none',
           strength 0..1, chroma (weight), brightness, contrast, saturation, seed */
  function run(rgba, w, h, o) {
    o = o || {};
    var n = w * h, enabled = o.enabled || [0, 1, 2, 3, 4, 5, 6, 7], cw = o.chroma == null ? 2 : o.chroma;
    var px = new Uint8ClampedArray(rgba); adjust(px, o);
    var lin = new Float32Array(n * 3), lab = new Float32Array(n * 3), t = [0, 0, 0];
    for (var p = 0; p < n; p++) {
      var r = LUT[px[p * 4]], g = LUT[px[p * 4 + 1]], b = LUT[px[p * 4 + 2]];
      lin[p * 3] = r; lin[p * 3 + 1] = g; lin[p * 3 + 2] = b;
      oklab(r, g, b, t); lab[p * 3] = t[0]; lab[p * 3 + 1] = t[1]; lab[p * 3 + 2] = t[2];
    }
    var palLab = PALETTE.map(function (c) { return oklab(LUT[c.rgb[0]], LUT[c.rgb[1]], LUT[c.rgb[2]], [0, 0, 0]); });
    var palLin = PALETTE.map(function (c) { return [LUT[c.rgb[0]], LUT[c.rgb[1]], LUT[c.rgb[2]]]; });
    function nearest(l, set) { var best = set[0], bd = 1e9; for (var i = 0; i < set.length; i++) { var d = dist(l, palLab[set[i]], cw); if (d < bd) { bd = d; best = set[i]; } } return best; }

    var active = enabled.slice(), clusters = [], clusterOf = null;
    if (o.mode !== 'fixed') {
      var k = Math.max(2, Math.min(16, o.k || 6));
      var km = kmeans(lab, n, k, o.seed);
      var used = {};
      for (var c = 0; c < k; c++) {
        var cl = [km.centroids[c * 3], km.centroids[c * 3 + 1], km.centroids[c * 3 + 2]];
        var pi = nearest(cl, enabled); used[pi] = 1;
        clusters.push({ lab: cl, share: km.share[c], pal: pi });
      }
      active = enabled.filter(function (i) { return used[i]; });
      if (o.dither === 'none' || !o.strength) { // flat poster look: each pixel takes its cluster's colour
        clusterOf = new Uint8Array(n);
        for (p = 0; p < n; p++) {
          var bi = 0, bd = 1e9, L = [lab[p * 3], lab[p * 3 + 1], lab[p * 3 + 2]];
          for (c = 0; c < k; c++) { var d = dist(L, clusters[c].lab, 1); if (d < bd) { bd = d; bi = c; } }
          clusterOf[p] = bi;
        }
      }
    }

    var idx = new Uint8Array(n);
    if (clusterOf) { for (p = 0; p < n; p++) idx[p] = clusters[clusterOf[p]].pal; return done(); }

    var s = o.strength == null ? 1 : o.strength, mode = o.dither || 'fs';
    if (mode === 'none' || s === 0) {
      for (p = 0; p < n; p++) idx[p] = nearest([lab[p * 3], lab[p * 3 + 1], lab[p * 3 + 2]], active);
      return done();
    }
    if (mode === 'bayer') {
      // Threshold map spreads each channel by one palette step; nearest is picked in linear light
      // so a 50% grey comes out as half white, half black.
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        p = y * w + x; var bv = BAYER8[y & 7][x & 7] * s;
        var lr = lin[p * 3] + bv, lg = lin[p * 3 + 1] + bv, lb = lin[p * 3 + 2] + bv, best = active[0], bd = 1e9;
        for (var ai = 0; ai < active.length; ai++) {
          var pl = palLin[active[ai]], d0 = lr - pl[0], d1 = lg - pl[1], d2 = lb - pl[2], dd = d0 * d0 + d1 * d1 + d2 * d2;
          if (dd < bd) { bd = dd; best = active[ai]; }
        }
        idx[p] = best;
      }
      return done();
    }
    // Error diffusion (serpentine), error kept in linear light so brightness averages out right.
    var K = KERNELS[mode] || KERNELS.fs, e = lin;
    for (y = 0; y < h; y++) {
      var ltr = (y & 1) === 0;
      for (var xi = 0; xi < w; xi++) {
        x = ltr ? xi : w - 1 - xi; p = y * w + x;
        var R = clamp(e[p * 3]), G = clamp(e[p * 3 + 1]), B = clamp(e[p * 3 + 2]);
        oklab(R, G, B, t); var q = nearest(t, active); idx[p] = q;
        var er = (R - palLin[q][0]) * s, eg = (G - palLin[q][1]) * s, eb = (B - palLin[q][2]) * s;
        for (var kk = 0; kk < K.length; kk++) {
          var nx = x + (ltr ? K[kk][0] : -K[kk][0]), ny = y + K[kk][1];
          if (nx < 0 || nx >= w || ny >= h) continue;
          var np = (ny * w + nx) * 3, f = K[kk][2]; e[np] += er * f; e[np + 1] += eg * f; e[np + 2] += eb * f;
        }
      }
    }
    return done();

    function done() {
      var count = new Array(PALETTE.length).fill(0); for (var i = 0; i < n; i++) count[idx[i]]++;
      return { idx: idx, used: active, clusters: clusters, count: count };
    }
  }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // Pack 2 pixels per byte (high nibble first), row-major, for hardware.
  function pack4(idx) { var out = new Uint8Array(Math.ceil(idx.length / 2)); for (var i = 0; i < idx.length; i++) out[i >> 1] |= (i & 1) ? idx[i] : idx[i] << 4; return out; }

  return { PALETTE: PALETTE, run: run, pack4: pack4, kmeans: kmeans, oklab: oklab, adjust: adjust };
})();
if (typeof module !== 'undefined') module.exports = Pipe;
