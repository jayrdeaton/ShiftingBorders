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

`npm run data:build` makes `public/borders.json` (9.4 MB, 1.8 MB gzipped, one to three minutes) from three sources, each used
only for land the ones before it leave blank, year by year (`scripts/fill.mjs`):

1. **OpenHistoricalMap**, 3,524 dated outlines: its country-level (`admin_level` 2) boundary tiles at zoom 3, kept in `.tiles`.
2. **[Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria)** v0.2.2 (Seshat Global History Databank,
   [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), so the app has to credit it and say it was changed), 1,587
   outlines, kept in `.cliopatria`. States only, traced from map images.
3. **[historical-basemaps](https://github.com/aourednik/historical-basemaps)**, 1,585 outlines, kept in `.basemaps`. Peoples as
   well as states, from one map for each of 14 years, shown until the next.

historical-basemaps is GPL-3.0, which is why this app is too (License, below). `node scripts/build-borders.mjs --no-gpl` builds
without it; its credit in `App.tsx` would go as well.

The app draws the second and third dashed and paler, and says "Approximate borders" when one is tapped.

`node scripts/coverage.mjs` measures the share of land with a territory on it:

|                             | 1500 | 1600 | 1700 | 1800 | 1850 | 1900 | 1914 |
| --------------------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| OpenHistoricalMap alone     | 20%  |      | 63%  | 72%  | 78%  | 93%  | 97%  |
| and Cliopatria (`--no-gpl`) | 35%  | 51%  | 68%  | 76%  | 82%  | 96%  | 99%  |
| and historical-basemaps     | 82%  | 79%  | 80%  | 84%  | 86%  | 97%  | 100% |

What's still blank is mostly the Sahara and Africa's interior, and some of the Americas in 1500. The Bantu peoples and the
Khoisan are on historical-basemaps' map of 1500 but not its later ones, so Africa has more on it in 1500 than in 1600. Adding
OpenHistoricalMap's other levels or finer tiles, or all of Cliopatria, was measured to add a point at most.

- The two sources can name one state differently ("Great Ming" and "Ming Dynasty"), so a filled part of it can look like
  another state.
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

## License

[GPL-3.0](LICENSE), as `public/borders.json` has historical-basemaps' borders in it. The border data keeps its sources' own
terms too: Cliopatria's is CC BY 4.0, and OpenHistoricalMap's is CC0 but for objects tagged otherwise. All three were changed:
simplified, cut to the land the ones before them leave blank, and joined into one file.

Before anyone else gets the app (the App Store, TestFlight, a public site):

- Make this repository public and link to it from the app.
- For the App Store and TestFlight, ask historical-basemaps' author to allow it. Apple's terms add limits the GPL doesn't, and
  only the author can make an exception for that data.
