# Development notes

`npm run verify` runs the lint and typecheck. There are no tests yet.

## Data

- Downloads are kept in `.tiles`, `.cliopatria` and `.basemaps`. `node scripts/build-borders.mjs --no-gpl` builds without
  historical-basemaps, the GPL-3.0 source; its credit in `App.tsx` would go as well.
- `node scripts/coverage.mjs` measures the share of land with a border. It reads the countries' outlines from How Big?, a project
  next to this folder, or from a GeoJSON file given to it.
- Adding OpenHistoricalMap's other levels or finer tiles, or all of Cliopatria, was measured to add a point at most.
- The Bantu peoples and the Khoisan are on historical-basemaps' map of 1500 but not its later ones, so Africa has more on it in
  1500 than in 1600.
- OpenHistoricalMap's tiles leave out license tags, so they were looked up for these outlines and their lines on 2026-12-23
  (CREDITS.md). Look again after building from newer tiles.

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

## The website

On Vercel, project `shiftingborders` on the Infinite Token team, deployed by hand (a push deploys nothing):

```bash
npx vercel@latest build --prod --yes --scope infinite-token
npx vercel@latest deploy --prebuilt --prod --yes --scope infinite-token
```

`public/index.html` has the page's title, description and link preview (`public/preview.jpg`).

## Before a release

- For the App Store and TestFlight, ask historical-basemaps' author to allow it. Apple's terms add limits the GPL doesn't, and
  only the author can make an exception for that data.
