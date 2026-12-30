#!/bin/sh
# Builds Ball Desktop.app with Apple's command line tools. No Xcode, no Apple account.
#   ./build.sh            builds into mac/build
#   ./build.sh --install  also puts it in your Applications folder and starts it
set -e
cd "$(dirname "$0")"
app="build/Ball Desktop.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos13.0" Sources/*.swift -o "$app/Contents/MacOS/BallDesktop"
cp ../simulator/pipeline.js "$app/Contents/Resources/"
cp Info.plist "$app/Contents/"
codesign --force --sign - "$app"
echo "Built $app"
if [ "$1" = "--install" ]; then
  mkdir -p "$HOME/Applications"
  pkill -x BallDesktop || true
  rm -rf "$HOME/Applications/Ball Desktop.app"
  cp -R "$app" "$HOME/Applications/"
  open "$HOME/Applications/Ball Desktop.app"
  echo "Installed and started. Look for the grid of dots in the menu bar."
fi
