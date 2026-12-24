#!/bin/sh
# Puts this JavaScript into the simulator build already in .derived, without building the native code again.
set -e
cd "$(dirname "$0")/.."
app=.derived/Build/Products/Release-iphonesimulator/BordersPrototype.app
out=.derived/js
mkdir -p "$out"
npx expo export:embed --platform ios --dev false --minify false --entry-file index.ts --bundle-output "$out/main.js" --assets-dest "$app"
node_modules/hermes-compiler/hermesc/osx-bin/hermesc -O -emit-binary -w -out "$app/main.jsbundle" "$out/main.js"
