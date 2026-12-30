#!/bin/sh
# Builds Ball Desktop.app with Apple's command line tools. No Xcode, no Apple account.
#   ./build.sh            builds into mac/build
#   ./build.sh --install  puts it in the Applications folder of your home folder and starts it
set -e
cd "$(dirname "$0")"
# Built and signed in a temporary folder: in one that iCloud syncs, macOS adds Finder info to the app, and codesign refuses that.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
app="$work/Ball Desktop.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos13.0" Sources/*.swift -o "$app/Contents/MacOS/BallDesktop"
cat ../simulator/pipeline.js > "$app/Contents/Resources/pipeline.js" # cat, not cp: leaves hidden attributes behind
cat Info.plist > "$app/Contents/Info.plist"
xattr -cr "$app"
codesign --force --sign - "$app"
if [ "$1" = "--install" ]; then to="$HOME/Applications"; else to="$PWD/build"; fi
mkdir -p "$to"
if [ "$1" = "--install" ]; then pkill -x BallDesktop && sleep 1 || true; fi
rm -rf "$to/Ball Desktop.app"
cp -R "$app" "$to/"
if [ "$1" = "--install" ]; then
  open "$to/Ball Desktop.app"
  echo "Installed and started. Look for the grid of dots in the menu bar."
else
  echo "Built $to/Ball Desktop.app"
fi
