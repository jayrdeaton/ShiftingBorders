# Shifting Borders

An interactive globe of the world's borders from 1500 to today. Drag the slider or press Play and watch empires grow, split
and disappear. One React Native codebase, for iPhone, iPad, Android and the web.

**[Try it in your browser](https://shiftingborders.vercel.app)**

![The world in 1914](docs/1914.jpg)

| 1700                                                 | On a phone                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ![The world in 1700, in older colors](docs/1700.jpg) | <img src="docs/phone.jpg" alt="Austria-Hungary in 1914, its facts in the open drawer" width="260"> |

- **7,253 dated outlines** of states and peoples, joined from three open datasets.
- **Tap a place** and the drawer opens with who held it that year, in three tabs: stats (its size, people, capital, ruler,
  government, languages and money, as far as they're known), its short history from Wikipedia, and everyone who has held that spot
  since 1500.
- **Zoom in** and states and provinces appear inside the countries that have them: 5,140 more dated outlines. Tap one for its own
  facts, with its country a tap away.
- **Search** for any country, people, state or province by name, whatever year it's from, or by a common short or other one, such
  as USSR or Siam. The globe turns to it, and the timeline moves to the closest year it was on the map.
- **Zoom to fit** brings the place you picked into view, or the whole globe with none picked. Press it again for the parts of the place
  that are far off, like Alaska. It pulses when some of a place you pick is out of view.
- **The map ages.** It's an old one on brown paper in 1500, and its colors brighten as the years go by.
- **Play, or step a year at a time** either way. Bars over the slider show the years when the most borders changed.
- **Pick a place and the timeline highlights its changes**: when its land changed hands, and when the borders of whoever held it
  moved. The buttons then jump from one to the next, and holding one moves a year.
- **Why a border changed**: the drawer says it in a few words where OpenHistoricalMap does ("1848: Treaty of Guadalupe Hidalgo"), and
  History lists them all. Something wrong? "Report a mistake" in Settings opens an issue here or an email, with the place and year filled in.
- **Settings** for the app's color, playback speed, a globe or a flat map, vivid or muted, place names, light or dark, and square kilometers or miles.

Some borders are approximate: they fill land the best source leaves blank, and the drawer says so.

It's an early version: it runs on the web, on an iPhone and in the Android emulator, and isn't in a store.

## Run it

```bash
npm install
npm start
```

Then open http://localhost:8127. Drag the globe, scroll to zoom, and add `?year=1700` to open on a year.

## How it works

- **Expo and React Native** with [MapLibre](https://maplibre.org): MapLibre GL JS on the web, MapLibre Native's globe on iOS and Android, both
  behind [`@tastic/map`](https://github.com/jayrdeaton/React-Native-Game-Map).
- **The data pipeline** (`scripts/build-borders.mjs`, `scripts/fill.mjs`) joins the tiles' pieces back into whole outlines, then
  goes year by year to find the land still blank and cuts the next source to fit it, on several processor cores at once.
- **Every year is in one 5.1 MB file of map tiles** (`scripts/pack.mjs`), and the map shows a year by filtering on its dates. Nothing
  is sent to the map as the years go by, so Play keeps to 60 frames a second in a browser.
- **The facts** (`scripts/build-facts.mjs`) are matched ahead of time, so they work offline.

[docs/development.md](docs/development.md) has the measurements, the simulator, Android, the icon and the builds.

## Data

Each source is used only for land the ones before it leave blank:

1. **[OpenHistoricalMap](https://www.openhistoricalmap.org)**, 3,503 outlines: its country-level boundaries.
2. **[Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria)** (Seshat Global History Databank), 1,606 outlines:
   states only, traced from map images.
3. **[historical-basemaps](https://github.com/aourednik/historical-basemaps)**, 1,593 outlines: peoples as well as states, from one
   map for each of 14 years, shown until the next.

The share of the world's land with a border on it:

|                         | 1500 | 1600 | 1700 | 1800 | 1850 | 1900 | 1914 |
| ----------------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| OpenHistoricalMap alone | 20%  | 40%  | 63%  | 72%  | 78%  | 93%  | 97%  |
| and Cliopatria          | 35%  | 51%  | 68%  | 76%  | 82%  | 96%  | 99%  |
| and historical-basemaps | 82%  | 79%  | 80%  | 84%  | 86%  | 97%  | 100% |

The facts are [Wikidata](https://www.wikidata.org)'s, found for 5,858 of the outlines, with a short history from
Wikipedia for nearly all of those. The flags are [Wikimedia Commons](https://commons.wikimedia.org)',
[credited to their authors](docs/flags.md) where their licenses ask for it, and shown in the years Wikidata gives them. Sizes are
measured from the outlines, on land.

Where it falls short:

- Mostly blank still: the Sahara, Africa's interior between 1600 and 1850, and some of the Americas in 1500.
- Two sources can name one state differently ("Great Ming" and "Ming Dynasty"), so a filled part of it can look like another
  state.
- Some countries have their states in every year, some in a few and many not at all, as far as OpenHistoricalMap has them.
- Outlines are good to about 5 km, so they look rough zoomed in.
- Wikidata knows some states far better than others, and few of its facts are dated. A flag with no date is shown
  from when it was adopted if that's known, and else only from 1950, or in the last hundred years of a state that has ended.
- Nazi Germany's flags are left out, as some countries ban them. The drawer shows none for it from 1936
  to 1945, nor for the places that flew them.
- Old borders were often vague or disputed. Each of these is one source's reading.

`npm run data:build` makes all of it again from the sources. The first time takes several minutes, mostly waiting for Wikidata.

## License

[GPL-3.0](LICENSE), as the border data includes historical-basemaps, which is GPL-3.0. The other sources keep their own terms,
listed with everyone to credit in [CREDITS.md](CREDITS.md).
