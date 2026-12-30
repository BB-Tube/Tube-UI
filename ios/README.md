# Ball display for iPhone

The simulator as an iPhone app. Everything runs on the phone, with no network and no account.
The app bundles the files in `../simulator`, so a change there is in the app at the next build.

## Put it on your iPhone

You need a Mac with Xcode (free in the App Store) and your Apple account. No paid developer account.

1. Open `ios/BallDisplay.xcodeproj` in Xcode.
2. Click the blue BallDisplay project, then the BallDisplay target, then Signing & Capabilities. Under Team, choose your Apple account (Add an Account the first time). If Xcode says the bundle identifier is taken, change it to anything unique.
3. Connect the iPhone by cable, trust the Mac, and pick the iPhone at the top of the Xcode window.
4. On the iPhone, turn on Settings > Privacy & Security > Developer Mode. It restarts.
5. Press Run in Xcode. The first time, allow yourself on the iPhone in Settings > General > VPN & Device Management.

With a free account the app stops opening after 7 days: press Run again. Your photos stay, unless you delete the app.

## Files

| File | What it does |
| --- | --- |
| `BallDisplayApp.swift` | Starts the app. |
| `SimulatorView.swift` | Shows the simulator and answers its messages: copy, and save through the share sheet. |
| `BundledFiles.swift` | Serves the simulator's files from the app. |
| `bridge.js` | The page's side of those messages. |

The link to the real display will go in `NativeBridge`, using the packed frame that the `.bin` export already makes.
