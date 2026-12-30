# 8-color pixel display simulator

Simulates a pixel display (300×300 square by default, any size from 10 to 600 a side) that shows only black, white, red, green, blue, cyan, magenta and yellow.
A photo goes through k-means color picking and dithering, then shows as a zoomable grid of cells.
Build mode shows how the balls get distributed into the screen: the top rail, the dispenser or the 10×10 shuttle with its camera, the path each block takes and where it lands, with slow motion, a stage-by-stage Next button and time estimates.
Any photo is stretched to fill the screen by default; crop to fill and fit with bars are options.

Plain HTML and JavaScript with no packages, so it runs the same on a computer, on a phone and as a Claude artifact.

## Run it on your Mac

```sh
git clone -b pixel-display-simulator https://github.com/BB-Tube/Tube-UI.git
cd Tube-UI/simulator
npm run dev
```

Open http://localhost:5180. The server also prints an address for your phone on the same Wi-Fi.
`npm test` runs the pipeline, animation, server and widget build tests. Node 18 or newer is all you need; there is nothing to install.

## Files

| File | What it does |
| --- | --- |
| `pipeline.js` | Resize, adjust, k-means in OKLab, map clusters to the 8 colors, dither (Floyd–Steinberg, Atkinson, ordered, none). No DOM, so it also runs in Node and in a Web Worker. |
| `anim.js` | Build animations as plug-ins: column at a time (the ball tube's loop), 10×10 shuttle with camera check, instant. |
| `app.js` | Page: photo picker, worker, zoom and pan view, build mode, gallery in IndexedDB, exports. |
| `samples.js` | Built-in sample pictures, all original drawings made in code. |
| `worker.js` | Runs the pipeline off the main thread. |
| `serve.mjs` | Tiny static server for `npm run dev`. |
| `test/run.mjs` | Pipeline and animation tests. |
| `test/tools.mjs` | Dev server and widget build tests. |
| `widget/` | iPhone widget source and its build step. |

## Add a build strategy

Copy one of the objects in `anim.js`, give it a new `id` and `name`, write `start(sim)`, `tick(sim, dt)` and `estimate(sim)`,
and add it to `STRATEGIES`. The menu and the time comparison pick it up by themselves.
`sim.goal` is the target frame, `sim.now` the screen (255 = empty), `sim.drop(x, row, color)` drops one ball and `sim.land(...)` places one at once.

## iPhone widget

`npm run widget` builds the iPhone widget into `widget/out/` from the simulator's own code:
`anim.js` goes in unchanged (the widget's shuttle is the simulator's shuttle) and `pipeline.js` makes its pictures,
stretched to fill a 300×300 screen. To add your own photo, press Copy widget frame in the simulator, save the line as
`widget/frames/<name>.txt`, and build again. The widget shows each picture as a scale model, one dot per 5×5 balls.

## Hardware export

The `.bin` export is width × height ÷ 2 bytes (45,000 for 300×300): 2 pixels per byte, high nibble first, rows top to bottom.
Codes: 0 black, 1 white, 2 red, 3 green, 4 blue, 5 cyan, 6 magenta, 7 yellow, 8 grey.
