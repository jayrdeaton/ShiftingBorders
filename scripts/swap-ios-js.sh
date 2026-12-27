#!/bin/sh
# Puts this JavaScript into the simulator build already in .derived, without building the native code again.
set -e
cd "$(dirname "$0")/.."
app=.derived/Build/Products/Release-iphonesimulator/ShiftingBorders.app
out=.derived/js
mkdir -p "$out"
npx expo export:embed --platform ios --dev false --minify false --entry-file index.ts --bundle-output "$out/main.js" --assets-dest "$app"
node_modules/hermes-compiler/hermesc/osx-bin/hermesc -O -emit-binary -w -out "$app/main.jsbundle" "$out/main.js"
# The app finds the files that come with it by this list, which a new one has to be on.
node node_modules/expo-updates/utils/build/createUpdatesResources.js ios "$PWD" "$PWD/$app/EXUpdates.bundle" all index.ts production >/dev/null
