# Shifting Borders

The world's borders from 1500 to today on `@tastic/map`'s globe, with a year slider. A prototype for the web and the iOS
simulator, to find out whether the data and the slider are good enough for an app. Not released, and never run on a real phone
or on Android.

```bash
npm start
```

Then open http://localhost:8127. `?year=1700` opens on a year. Drag the globe, scroll to zoom, tap a place for its name and
the dates its borders lasted.

## Data

`npm run data:build` makes `public/borders.json` from OpenHistoricalMap's country-level (`admin_level` 2) boundary tiles at
zoom 3, kept in `.tiles`: 3,524 dated outlines, 6.4 MB (1.2 MB gzipped).

`node scripts/coverage.mjs` measures the share of land with a territory on it: 20% in 1500, 63% in 1700, 72% in 1800, 78%
in 1850, 93% in 1900, 97% in 1914, 98 to 100% from 1920.

- The tiles leave out each object's license tag. OpenHistoricalMap is CC0 but for objects tagged otherwise, so a released
  app has to build from its planet file, which has the tags (and finer outlines).
- Outlines are good to about 5 km, so they look rough zoomed in.

## The slider

Each year hands the map that year's outlines alone. `?method=filter` gives it all of them once and filters by year instead:
it fell seconds behind a fast drag. `scripts/slider-check.js` compares the two and checks the map ends on the year shown.

## On the iOS simulator

`npx expo prebuild -p ios` (from a shell with a UTF-8 `LANG`), then `npm run ios`. `scripts/swap-ios-js.sh` puts new JavaScript
into a build kept in `.derived` without building the native code again. `EXPO_PUBLIC_CHECK=1` as the JavaScript is bundled adds
a Check button that times the slider, and a button to change method.

Measured 2026-12-23 on an iPhone 18 Pro simulator, on a very busy Mac, so slower than it should be:

|                                          | Swap (the default) | Filter    |
| ---------------------------------------- | ------------------ | --------- |
| JavaScript, median frame of a fast sweep | 46 ms              | 17 ms     |
| Map still changing after a 3 s drag ends | 0.03 s             | 0.07 s    |
| Blank globe at launch                    | about 0.5 s        | about 5 s |

An app should cut the borders into vector tiles beforehand and filter those, which ought to have the filter's smooth slider
without its slow launch (not tried).

## Icon

Austria-Hungary in 1914 on old-map paper, split by the slider from the same outline as today's countries on the app's map.
`node scripts/icon.mjs` draws every version into `assets/images` (iOS light, dark and tinted, Android's layers, the favicon) and a
preview, `icon-ideas/final-sheet.png`. It borrows tools from HexFleet, Pixelated and How Big?, next to this folder. A new icon
needs `npx expo prebuild -p ios` and a new build.

## Builds and updates

EAS project `@jayrdeaton/shifting-borders`, set up as How Big?'s is, for iOS alone so far. `jrd ship build development` builds on this
Mac for a registered iPhone and saves the `.ipa` to `~/Downloads/Builds`; `preview` and `production` build in the EAS cloud.
`jrd ship update <profile>` publishes an over-the-air update, which reaches only builds with the same native fingerprint.
`npm run verify` (lint and typecheck; there are no tests yet) runs first each time.
