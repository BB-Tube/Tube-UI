#!/bin/sh
# Tests the parts of the app that don't need a screen.
set -e
cd "$(dirname "$0")"
mkdir -p build
swiftc -swift-version 5 Sources/Core.swift Tests/main.swift -o build/tests
build/tests
