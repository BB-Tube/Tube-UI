# Ball Desktop for Mac

Turns the Mac's desktop background into the ball display: your photos build up block by block behind the icons.
Needs macOS 13 or newer.

## Install

Apple's command line tools do the building. Without them, run `xcode-select --install` once. No Xcode and no Apple account needed.

```sh
cd mac
./build.sh --install
```

A grid of dots appears in the menu bar: add photos, pause, set the speed and ball size, fill the screen, or turn on Open at Login.
To go back to your own background, choose Quit. To remove it, delete `Ball Desktop.app` from the Applications folder in your home folder.

## How it stays light

- No web page and no video. It wakes once per block (about every 25 to 50 seconds at the slow speed, depending on the photo's shape) and sleeps in between.
- macOS moves the block, at 30 frames per second at most, for 2 seconds or less.
- While windows cover the desktop, or the screen is off, it doesn't wake at all. The build runs on the clock and catches up when you look.
- In Low Power Mode, or with Reduce Motion on, blocks appear without the trip.
- The color picking runs once per picture, with the simulator's own `pipeline.js`.

## Files

| File | What it does |
| --- | --- |
| `Sources/Core.swift` | Grid, clock and picture. No screen needed, tested by `./test.sh`. |
| `Sources/Picture.swift` | Photo to ball colors. |
| `Sources/DesktopWindow.swift` | The window behind the icons, one per screen. |
| `Sources/main.swift` | Menu bar, photos and settings. |
