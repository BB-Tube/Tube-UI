// Runs the image pipeline off the main thread.
importScripts('pipeline.js');
onmessage = function (e) {
  var d = e.data, r = Pipe.run(new Uint8ClampedArray(d.buf), d.w, d.h, d.o);
  postMessage({ id: d.id, idx: r.idx.buffer, used: r.used, clusters: r.clusters, count: r.count }, [r.idx.buffer]);
};
