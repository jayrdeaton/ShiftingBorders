# Development notes

`npm run verify` runs the lint and typecheck. There are no tests yet.

## Data

- `npm run data:build` runs `build-borders.mjs` (the countries, `data/borders.json`), `build-states.mjs` (the states and provinces in
  them, `data/states.json`), `build-facts.mjs` for each (`data/facts.json`, `data/state-facts.json`), `build-flags.mjs`
  (`data/flags.json`, needs `cwebp`) and `pack.mjs`, which makes the app's files from them, `assets/borders.db`,
  `assets/lines.db`, `public/territories.json`, `public/states.json` and `public/flags.json`, and `docs/flags.md`, the flags' credits. `npm run data:pack` runs the last alone.
- `npm run data:shore`, which `data:build` ends with, makes the shore, `assets/shore.db` and `public/shore.json`, from
  OpenStreetMap's land. It's under the ODbL, so no border data goes in those two files, and none of the shore in the others.
- Downloads are kept in `.tiles`, `.cliopatria`, `.basemaps`, `.facts`, `.land` and `.shore`. `node scripts/build-borders.mjs --no-gpl` builds
  without historical-basemaps, the GPL-3.0 source; its credit in `SettingsDialog.tsx` would go as well.
- An outline finds its Wikidata item by OpenHistoricalMap's own tag, Cliopatria's id, or the English Wikipedia article of its name.
  Where that article is about something else of the same name (the state of Iowa, not the Iowa people), `scripts/articles.mjs` gives
  the right one, or none. Items that aren't a state or a people (battles, languages) are refused. Wikidata's API turns away more
  than a few requests at once, so labels come from its query service.
- The short histories are the openings of English Wikipedia's articles, cut to whole sentences by `scripts/history.mjs`. A country that's
  still there gets its first sentence and then its history since about 1500. The first fetch takes about six minutes, since Wikipedia
  makes a build wait between asks, and one that's stopped carries on where it was.
- `node scripts/coverage.mjs` measures the share of land with a border. It reads the countries' outlines from How Big?, a project
  next to this folder, or from a GeoJSON file given to it.
- The states are OpenHistoricalMap's levels 3 and 4, without the church's provinces, claims and disputes, or one that's a whole
  country again. They get facts only by OpenHistoricalMap's own Wikidata tag, never by name alone: there's a San José in Costa Rica and
  one in Uruguay. An outline without the tag, as Texas' are since 2000, has the facts of the one of its name in that place that ends as it
  starts, or starts as it ends. One with years between them doesn't: an Inca province isn't the department of Peru with its name now.
- Languages and religions are those Wikidata gives for the whole place, not for a part of it, and the ones it prefers where it does. Past
  four, they're the first three and "and 9 more". `LANGUAGES` and `FAITHS` in `build-facts.mjs` correct the few it has wrong: without them
  the United States has no English.
- OpenHistoricalMap often dates an outline by the year alone, so one ending in 1537 and the next starting in it were both drawn all
  that year, and the color went dark. `handOver` in `scripts/tiles.mjs` ends the first as the next starts, and leaves out an outline
  mapped twice.
- Some land is mapped as a place of its own and as part of a larger one: the Aden Protectorate was in the British Raj too, and lit up
  with it in another color. `scripts/overlaps.mjs` gives it to the smaller and cuts it out of the larger, which so has more outlines,
  each with its own size. The drawer dates a border's change only if it's in 2% of the place or more. It took the land two places held
  at once from up to 6% to under 0.5% (2026-12-27).
- The years the timeline highlights for a picked place, which its buttons jump along, are when the spot changed hands (as in
  History) and when its holder's borders changed. The second are worked out by `data:pack`
  (`scripts/changes.mjs`) on a grid of land cells: a year counts once 2% of the place's land differs from the last one that did.
  The script loads the app's own `src/search.ts` and `src/facts.ts`, so both always mean the same place and outline.
- Why a border changed is OpenHistoricalMap's own note on the outline that came or went then (`start_event` and `end_event`), kept in
  `data/reasons.json` by `scripts/build-reasons.mjs`. `src/reasons.ts` takes one only from the very outline, never a neighbor's, so
  about two thirds of the changes have one, few before 1650. "Around" is for years with more than one. Mistakes are put right in
  `CORRECTIONS` in `scripts/reasons.mjs`, then `node scripts/build-reasons.mjs && npm run data:pack`, and best of all on
  OpenHistoricalMap itself.
- Antarctica is no one's. OpenHistoricalMap has only some of the claims to it, as ordinary land, so `placed` in `scripts/tiles.mjs`
  leaves out whatever lies wholly south of 60 degrees south, for the countries and the states (2026-12-28).
- A place keeps the color it has in `data/borders.json` when that's built again, and only a new name is given one.
- Adding OpenHistoricalMap's other levels or finer tiles, or all of Cliopatria, to the countries was measured to add a point at most.
- The Bantu peoples and the Khoisan are on historical-basemaps' map of 1500 but not its later ones, so Africa has more on it in
  1500 than in 1600.
- OpenHistoricalMap's tiles leave out license tags, so they were looked up for these outlines and their lines on 2026-12-23
  (CREDITS.md), and for the states on 2026-12-26. Look again after building from newer tiles. Three outlines have terms that don't
  go with GPL-3.0 and are left out (`OTHER_TERMS` in `scripts/build-states.mjs`).

## The map

The borders of every year are vector tiles in one file (PMTiles, zooms 0 to 3, named `.db` as Metro takes that ending as an asset),
and a year is a filter on their dates. The app used to hand the map each year's outlines as GeoJSON, about 4.3 MB of text a year,
and held every outline itself: on an iPhone 12, iOS closed it for using over 2 GB (2026-12-23). Now the app holds the names, dates
and facts, and the outlines once, packed, to tell what was tapped (`src/tapped.ts`).

- `src/aging.ts` has the old map's look: how brown, how much paper on the land and the sea, the glow round the globe, and the year
  it's gone by.
- The white line round a picked place is the map's own shore along the sea and its borders on land (`src/shoreline.ts`), as the
  borders are only good to about 5 km and some take in the sea a country claims. Both come in short numbered pieces, and the app
  works out which are the place's when it's picked: a piece of shore is if the place holds the land just inside it. In 2020 all but
  348 of 133,000 pieces had an owner (2026-12-27). A border by the sea that no other place shown shares is a rough coast, and is
  left out. The numbering in `scripts/pack.mjs` and `src/shoreline.ts` has to match (`STRETCH`).
- MapLibre doesn't take a change of `source-layer` on a layer it has, so the countries' lines and the states' have a layer each.
- The states are drawn from `STATES_ZOOM` (`src/useCamera.ts`) in, and only the tiles of zoom 3 have them. A tap with them showing
  opens the state, with a link to its country. `public/states.json` is read the first time the map gets that near.
- The map stops at `NEAREST_ZOOM` (`src/useCamera.ts`), as past it the screen can be all one color. The fit button fits a place's
  largest part and those about it (`extentOf` in `src/tapped.ts`), so not Alaska with the rest of the United States, and a second press every part but the specks.
  It pulses if any of those is out of view once the map has settled on a place just picked.
- The search (`src/search.ts`) knows the names in the data, and the short, native, former and later ones in `src/otherNames.ts`, so
  "USSR" finds the Soviet Union and "Persia" finds Iran too. Those name places as the data does, so check them after its names change.
  Nazi Germany and the Weimar Republic aren't there: the data has one German Reich, from 1871 to 1944. Outlines of one
  name are one place if they share their facts, or are near each other and never on the map at once (two Punjabs, two San Josés).
  A place opened from it is picked out over any other at that spot, as about 2% of the countries' outlines and 5% of the states' have a smaller
  one on top of their name's point, or the point just outside them (2026-12-26). Opening all 5,098 places from 1500, 1914 and 2026 each picked
  out the right one.
- Every layer over the map is in the tiles, the old paper too: MapLibre Native puts the app's own GeoJSON layers over all of them,
  the names with them.
- A new year has MapLibre make the shapes of every tile in sight again, which costs about ten times what looking through all the
  dates does (so tiles split by era wouldn't help). While the map is moving, Play takes the years a few at a time at the same pace
  (`MOVING_STEP_MS` in `src/App.tsx`), the layers for what's picked are hidden with nothing picked, and the closed drawer isn't
  made again each year.
- `@rific/map` covers the South Pole with ice, the last strip of it over the water, where the land's old paper doesn't reach. So
  `pole-paper` lays that paper on the strip too, or the pole has a white disc on it in the early years.
- Outlines over the 180th meridian are cut in two there, and `hideSeam` in `scripts/pack.mjs` moves the cut out of sight, or it
  was drawn as a border through Russia's far east and Fiji (119 outlines, 2026-12-26).
- The coast line (`COAST` in `src/BorderMap.tsx`) is under @rific/map's open sea, which hides a ring round the North Pole where the
  map's sea stops. It costs Play nothing (54.8 frames a second with it, 55.4 without, on the web slowed 6 times, 2026-12-26).
- The names lie on the globe (`FLAT` in `src/BorderMap.tsx`), so its edge cuts them off. Facing the screen, those going round it
  showed through from the far side until MapLibre's next look for them, about three times a second, and its fade after that.
- The hidden `lettering` layer works round a maplibre-gl bug that left an old year's names up.

## The MapLibre patch

`@rific/map` ships the patch to `@maplibre/maplibre-react-native` (since 0.9.0, 2026-12-26), and `postinstall` applies it from
there. Change it in that package, never here. 0.9.0's also keeps an iPhone's globe the same size over the poles, where it used to
swell past about 70 degrees. That's native code, so it needs a new build of iOS and Android: no over-the-air update from here on
reaches a build made before it (fingerprints then: iOS `10e838fe`, Android `d5ce389d`).

Checked on the web only, both poles on the globe. Not yet on a simulator or a phone.

## On the iOS simulator

`npx expo prebuild -p ios` (from a shell with a UTF-8 `LANG`), then `npm run ios`. `scripts/swap-ios-js.sh` puts new JavaScript
into a build kept in `.derived` without building the native code again.

Measured 2026-12-24 on an iPhone 18 Pro simulator with a Release build, playing from 1502 to 1979 in about a minute on a busy Mac:

- Memory: 157 MB at launch, 188 MB at most.
- About 43 frames a second in a recording of the first seconds, the longest gap 0.13 s.
- In headless Chrome, 1700 to 1800: 60 frames a second, no frame over 17 ms.

Measured again the same day with the histories and the new timeline, playing from 1500 for 10 seconds on a very busy Mac: 186 MB at
most, about 36 frames a second, the longest gap 0.1 s, and 3 to 4 seconds from launch to the globe. Chrome was still at 60.

Measured 2026-12-26, dragging the map while it plays, before and after the three changes above:

- Headless Chrome slowed 10 times, zoomed in to the states: 9 frames a second, then 22 (52 dragging without playing). Playing
  without dragging hardly changed, 10 then 11.
- The simulator: MapLibre's workers were busy 52 to 58% of the time, then 23 to 30%.

On a phone: see below.

## On the Android emulator

`npx expo prebuild -p android`, then in `android/` `./gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a`, and install
`app/build/outputs/apk/release/app-release.apk` with adb. Set up 2026-12-24 and tried on a Pixel 9 emulator: tapping a place, Back,
Settings, Muted, Flat, Play, and leaving the app and returning.

- The maplibre-react-native patch also draws the map again on a new surface.
- Android showed MapLibre's own beige until the map had drawn, so the map comes out of black (`DAWN_MS` in `src/BorderMap.tsx`).
- MapLibre asks for location permissions the app doesn't use, so `app.json` blocks them.
- Memory: 261 to 283 MB through Play from 1914. The emulator was too slow to judge speed or launch time.

## On an Android phone

Measured 2026-12-27 on an LG Stylo 6 (Android 10, 3 GB, 1080x2460), with a local release build under its own app id
(`com.infinitetoken.ShiftingBorders.perf`), its JavaScript from just after 1.3.0 (`a3daf61`).

**The globe was missing from the second launch on**, fixed the same day. With updates on, as in a store build, it was there on the
first launch and black on all four after it. `useTiles` downloaded the three tile files and then looked each up again with
`Asset.fromModule`, which hands back a new, empty asset each time when the app runs from its own bundle, so `tiles` stayed null.
Now each is looked up once and kept: there on four launches of four. The table was measured with that fix.

| What                                     | Map frames a second, 2026-12-27 | 2026-12-28 |
| ---------------------------------------- | ------------------------------- | ---------- |
| Spinning the globe                       | 13 to 15                        | 35 to 38   |
| Spinning, zoomed in by one or two levels | 9 to 14                         | 19 to 26   |
| Playing                                  | 5 to 6                          | 25 to 30   |
| Playing while spinning                   | 5 to 6                          | 28 to 30   |

What made the difference on 2026-12-28, spinning in 1914 from 15 frames a second:

- Each border is in the tiles once, with the years it's anyone's (`borders` and `state_borders`, made by `bordersOf` in
  `scripts/pack.mjs`), where both neighbors' outlines used to be drawn over each other. With plain corners in place of rounded ones
  and the names sorted by size in five steps rather than each by its own, 21. MapLibre Native draws each step of a tile's names
  apart, and with every size a step of its own that was over half its thread's work in a frame. With no sorting at all, small places
  near a tile's edge took the room of large ones in the next: Isle of Man for the United Kingdom.
- The graphics chip was then the limit, 65 to 80 ms behind. The map is drawn at two pixels a point at most on Android and stretched
  to fit (`DRAWN` in `src/BorderMap.tsx`; the Stylo has 2.6), 38. Sizes and zooms on the map have to be given in its terms. In some 35
  screenshots since, one, from a trial of it, had most of the screen white. It hasn't been seen again.
- The old paper's layers are hidden from 1960 on. MapLibre Native draws a layer with no opacity all the same: 22 in 2000, and 25
  without.
- Playing was held up by the borders' tiles, made again for each year, and by about 88 ms of rendering a year in JavaScript. The
  buttons over the map are no longer rendered for each year, and finding who's there looks at each outline once.

- The stars (`SpaceStars` in `@rific/map`) froze the UI for up to 3.9 s at launch and 4.0 s on the first pick: each star layer had
  a mask the size of the screen, which Android 10 draws on the CPU. The package now leaves out the stars behind the globe instead,
  since 0.9.1. With it, the worst UI frame over four launches was 0.5 to 0.75 s, and 0.35 to 0.4 s on the pick.
  Since 0.9.4 (2026-12-29) the map itself paints them, once, behind the globe, so they no longer fade out while it moves. Not
  measured here yet. That's native code too, and the fingerprint doesn't change with it: an update sent over the air to an
  Android build made before it is taken, and has no stars.
- The JavaScript was blocked for about 1.9 s soon after launch, to unpack the borders and gather the places. That's now done a few
  milliseconds at a time while nothing else is going on (`src/steps.ts`), ready about 6 s after launch, and the shore a second later.
  A tap before then finishes what's left first, up to about a second.
- A tap took 0.5 to 0.6 s to find its place (`holdersOf`) and now takes 11 to 36 ms: it skips the borders wholly north, south or
  west of it, and knows which places each border is of.
- The first white line blocked the JavaScript for another 1.6 to 1.8 s. It's now worked out in steps of 60 ms, and shows in 0.2 s
  for Austria-Hungary and 2 s for the Russian Empire, the most work of any. While playing, a year's line is finished before the
  latest year's is started, so for a place that big it can be some 3 s behind.
- Memory: 688 MB after a pick, a zoom in and some playing.

## Icon

Austria-Hungary in 1914 on old-map paper, split by the slider from the same outline as today's countries on the app's map.
`node scripts/icon.mjs` draws every version into `assets/images` (iOS light, dark and tinted, Android's layers, the favicon) and a
preview, `icon-ideas/final-sheet.png`. It borrows tools from HexFleet, Pixelated and How Big?, next to this folder. A new icon
needs `npx expo prebuild` and a new build.

## Builds and updates

EAS project `@jayrdeaton/shifting-borders`, set up as How Big?'s is, for iOS and Android. `jrd ship build development` builds on this
Mac for a registered iPhone and saves the `.ipa` to `~/Downloads/Builds`; `preview` and `production` build in the EAS cloud.
`jrd ship update <profile>` publishes an over-the-air update, which reaches only builds with the same native fingerprint.
`npm run verify` (lint and typecheck; there are no tests yet) runs first each time.

## Asking for a rating

`@rific/review-prompt` asks for a store rating after three good moments, three days after the first launch, once a version and 120 days
apart (`src/reviewPrompt.ts`). There's nothing to win here, so a good moment is a place whose drawer was open for 20 seconds and then
closed, or Play reaching today over a hundred years or more. The search, Settings or another place opening holds it back. It's never
behind a button, never asks a question first (Google Play doesn't allow one) and does nothing on the web. The count stays on the device.
`expo-store-review` is native, so it only comes with a new build. Added 2026-12-30, before the first store build, and not seen in one yet.

## The website

On Vercel, project `shiftingborders` on the Infinite Token team, deployed by hand (a push deploys nothing):

```bash
npx vercel@latest build --prod --yes --scope infinite-token
npx vercel@latest deploy --prebuilt --prod --yes --scope infinite-token
```

`public/index.html` has the page's title, description and link preview (`public/preview.jpg`).

## The stores

[`store/google-play.md`](../store/google-play.md) has Google Play's listing, answers and steps, and [`store/README.md`](../store/README.md)
TestFlight's. The App Store waits for historical-basemaps' author to allow it: Apple's terms add limits the GPL doesn't, and only the
author can make an exception for that data. `public/privacy.html` is the privacy policy, at `/privacy` on the website. Keep it true when
something new leaves the device.
