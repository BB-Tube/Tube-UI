// Tests for the dev server and the widget build, run on a copy in a folder with spaces in its path. No packages needed.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
const tmp = mkdtempSync(join(tmpdir(), 'pixel sim ')), sim = join(tmp, 'my simulator'), framesDir = join(sim, 'widget', 'frames');
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok', name); };
const build = out => spawnSync(process.execPath, [join(sim, 'widget', 'build.mjs'), join(tmp, out), '--no-samples'], { encoding: 'utf8' });
const setFrames = count => { for (const f of readdirSync(framesDir)) if (f.endsWith('.txt')) rmSync(join(framesDir, f));
  for (let i = 0; i < count; i++) writeFileSync(join(framesDir, `p${i}.txt`), `p${i}:160x160:${'17'.repeat(12800)}:${'a'.repeat(3456)}`); };
const previews = out => (readFileSync(join(tmp, out, 'widget.js'), 'utf8').match(/"o":"a{3456}"/g) || []).length;
let server;
try {
  cpSync(fileURLToPath(new URL('..', import.meta.url)), sim, { recursive: true });
  const port = await new Promise(r => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  server = spawn(process.execPath, [join(sim, 'serve.mjs')], { env: { ...process.env, PORT: port } });
  await new Promise((res, rej) => { server.stdout.once('data', res); server.once('exit', () => rej(new Error('server did not start'))); });
  const status = async path => (await fetch(`http://127.0.0.1:${port}${path}`)).status;
  await ok('server survives missing files and bad addresses', async () => {
    assert.equal(await status('/favicon.ico'), 404); assert.equal(await status('/%E0%A4%A'), 400); assert.equal(await status('/'), 200);
  });
  await ok('widget keeps previews when the pictures fit', () => { setFrames(2); const r = build('few'); assert.equal(r.status, 0, r.stderr); assert.equal(previews('few'), 2); });
  await ok('widget says so when a picture is finished, and not before', () => { const code = readFileSync(join(tmp, 'few', 'widget.js'), 'utf8');
    const seen = JSON.parse(runInNewContext('var widget;' + code + `;{ const s = { photo: 0, base: 0, t0: 0, running: true, rush: false, run: 0 }, all = listOf(s).length;
      JSON.stringify([all - 1, all].map(base => { const v = viewOf({ state: { ...s, base, running: false }, now: 0 }); return [v.done, startLabel(v), words(v)[0], filledBlocks(v), v.blocks, v.now.includes(255)]; })) }`));
    assert.equal(seen[0][0], false); assert.deepEqual(seen[1].slice(0, 3), [true, 'Next picture', 'Picture done']); assert.equal(seen[1][3], seen[1][4]); assert.equal(seen[1][5], false); });
  await ok('widget drops previews to stay under 64 KB', () => { setFrames(15); const r = build('many'); assert.equal(r.status, 0, r.stderr);
    assert.ok(readFileSync(join(tmp, 'many', 'widget.js')).length < 65536); assert.equal(previews('many'), 0); assert.match(r.stderr, /previews/); });
  await ok('widget build fails clearly when the pictures cannot fit', () => { setFrames(80); const r = build('over'); assert.equal(r.status, 1); assert.match(r.stderr, /don't fit/); assert.ok(!existsSync(join(tmp, 'over'))); });
} finally { server?.kill(); rmSync(tmp, { recursive: true, force: true }); }
console.log(n + ' tests passed');
