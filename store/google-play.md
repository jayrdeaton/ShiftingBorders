# Google Play

Shifting Borders for Android ships through Google Play, from the Infinite Token organization developer account. The Android app is this repo's Expo app, package `com.infinitetoken.ShiftingBorders`, built by EAS as an app bundle (`.aab`); Google signs it for the store and EAS keeps the upload key. It isn't on Play yet.

Written 2026-12-29 from the app-store-prep skill's Google Play reference and AtlasTastic's and How Big?'s checklists.

The map author's permission (issue 115 on historical-basemaps) is for Apple's stores. Google Play needs none: the data is GPL-3.0, which allows an app like this one with its code public and the author credited. Keep it free, with no ads, as the author describes the license as non-commercial.

## Jay's steps, in order

1. **Put the privacy policy live:** done 2026-12-29, at https://shiftingborders.vercel.app/privacy.
2. **Release:** done 2026-12-29, 1.4.4, the first with the policy link, the full-page Settings and `plugins/withOptionalFeatures.js`. The same number goes to TestFlight.
3. **Create the app:** done 2026-12-29, [in Play Console](https://play.google.com/console/u/0/developers/7924039817925838495/app/4975287444652415163/app-dashboard): `Shifting Borders`, `com.infinitetoken.ShiftingBorders`, English (United States), App, Free. Automatic protection is off, as the app is GPL-3.0.
4. **App content, store listing and store settings:** done 2026-12-29 (all below), but for the phone screenshots (step 7). The countries and the internal testers are set too. Nothing has been sent for review.
5. **Build:** `jrd ship build production`. The first Android production build uses the upload key EAS already has from the 1.4.3 build.
6. **Upload the first bundle by hand:** Google's API can't make an app's first release. Start with Testing, Internal testing, for the "Testers" list (Jay alone), and try it on the Stylo: the globe there on the second launch, stars, playing while spinning, a pick and its three tabs, search, Settings and its Privacy Policy row, Back.
7. **Screenshots:** taken from that bundle (Graphics, below) and added to the store listing. Play won't send an app for review without at least two.
8. **Production:** the same bundle as a draft release, with the release notes and countries. Then Next, and send it in Publishing overview.
9. **After it's live:** the Play link in the README, on the website and on the other sites' cards (the site-alignment skill checks them).

**Before the first `eas submit`** (the next version's): add Shifting Borders on the `eas-submit` user's App permissions tab in Play Console, and pick its key with `eas credentials -p android`. `eas.json` sends it to Production as a draft.

## What Google asks of Shifting Borders

- **Target API level:** 36, Expo SDK 58's default.
- **Selling:** nothing, and no ads.
- **Accounts:** none, so no deletion page.
- **Permissions:** `app.json`'s `android.blockedPermissions` takes out what the app never uses: storage, `SYSTEM_ALERT_WINDOW`, and both location permissions, which MapLibre's library adds. What's left is the network and vibration, and neither needs a form. Check the finished bundle's own list before uploading.
- **Portrait screen optional:** `plugins/withOptionalFeatures.js`, the fleet's, so Chromebooks and tablets can install it. In `app.json` since 2026-12-29, for the next build of both platforms.
- **Big screens:** not a game, so no game category. Android turns the app with the device on screens 600dp and wider. Looked at on the web at 1280 x 800 on 2026-12-29: the globe fills the space over the drawer, whose timeline stays in the middle. Not tried on an Android tablet. No tablet screenshots for now.
- **Build memory:** no Skia, and MapLibre comes prebuilt, so nothing is set.
- **GPL-3.0:** the source and full credits are linked in Settings (Credits) and in the listing.

## Store listing (main store listing)

**App name** (30 at most, 16 used): `Shifting Borders`

**Short description** (80 at most):

> Watch the world's borders change on a globe, year by year, from 1500 to today.

**Full description** (4000 at most):

```
Watch the world's borders change, year by year, from 1500 to today. Drag the timeline or press Play, and empires grow, split and disappear on a real globe.

TAP ANY PLACE
• Who held it that year, how big it was, and its people, capital, ruler, government and languages, as far as they're known
• A short history from Wikipedia
• Everyone who has held that spot since 1500
• Its flag, for many places

FOLLOW THE CHANGES
• Pick a place and the timeline highlights when its borders moved
• Jump from one change to the next, or step a year at a time
• See why a border changed, where the sources say: a treaty, a war, an independence

FIND ANYTHING
• Search for any country, people, state or province by name, whatever year it's from
• Older and shorter names work too, like USSR or Siam
• Zoom in for the states and provinces inside the countries that have them

MAKE IT YOURS
• A globe or a flat map, in vivid or muted color
• The map ages: brown paper in 1500, brighter as the years go by
• Light and dark mode, and square miles or kilometers

ABOUT THE BORDERS
Over 7,000 dated outlines of states and peoples, and over 5,000 more of states and provinces, joined from OpenHistoricalMap, Cliopatria and historical-basemaps. Old borders were often vague or disputed, and each one here is one source's reading. Some are approximate, and the app says so. Found a mistake? You can report it from Settings.

Free, with no ads and no accounts. The map needs an internet connection.

Shifting Borders is open source (GPL-3.0): https://github.com/jayrdeaton/ShiftingBorders
```

**Release notes** for the first release (500 at most): `Shifting Borders' first release on Android.`

**Graphics** (in `store/screenshots/`, gitignored):

- **App icon:** `google-play/icon-512.png`, 512 x 512, 32-bit PNG, from `assets/images/icon-light.png`. Google rounds its corners itself.
- **Feature graphic:** `google-play/feature-graphic.png`, 1024 x 500, no alpha: the app's own globe split by the icon's handle, 1500 on the left and 2020 on the right. No words. Both are made by `node store/creative/build.mjs`, with `npm start` running.
- **Phone screenshots:** not taken yet. `store/screenshots.json` has the seven shots planned, with their captions and alt text. Take them from the production bundle on the `Pixel_9` emulator, so they show what ships (the app-store-prep skill's Google Play reference, "Or install the store bundle itself"), into `store/screenshots/raw/android/`, then `compose.mjs store/screenshots.json --devices android`. Read each picture against its caption and alt text.

## Store settings

- **App category:** Education.
- **Tags:** Education, Encyclopedia, Books & reference, Maps & navigation. Play has no geography or history tag.
- **Contact details:** email support@infinitetoken.com, website https://shiftingborders.vercel.app, no phone.
- **Countries and regions:** every one Play offers, 178 with "Rest of World" (Production, Countries / regions).
- **Internal testing:** the account's "Testers" list (Jay alone).

## App content

- **Privacy policy:** https://shiftingborders.vercel.app/privacy (`public/privacy.html`).
- **App access:** all functionality is available without special access.
- **Ads:** no.
- **Content rating** (IARC): submitted 2026-12-29 with these answers (Jay). Contact: Jay's Infinite Token email. Category: All Other App Types.
  - **Ratings:** ESRB Everyone 10+ (North America), PEGI 3 (Europe), USK 6 (Germany), All ages (Brazil), 3+ in Russia, South Korea and the rest of the world. Submit a new one if the app's text or features change these answers.
  - **Why it isn't "no violence":** the form asks about references to violence, not only pictures of it. Of the 12,123 short histories in the app, 778 mention a war and about 35 a genocide, massacre or torture (counted 2026-12-29).
  - **Violence:** yes, against humans, realistic, only **referred to**, never shown. No blood or gore. A realistic or historical war setting: yes. Innocent or defenseless people seriously hurt or killed: yes, without penalties (it's a history, not a game).
  - **No to:** fear, fierce sounds or dark overtones, sexuality, gambling, crude humor, sharing content, sharing location, age-restricted products, digital goods, cash rewards or crypto, a browser or search engine.
  - **Controlled substances:** yes, as the form asks about any reference: a few histories mention wine, tobacco, the Opium War or drug cartels in passing. Drugs, alcohol and tobacco, each **Reference** only, alcohol and tobacco **rarely**.
  - **Offensive language:** no. One history quotes Pennsylvania's 1681 charter on "the savage Natives".
  - **Online content:** no. The histories ship in the app, and links open in the browser.
  - **A news or educational product:** yes.
  - **Nazi symbols or propaganda unconstitutional in Germany** (not asked in this category's form): no. The three flags with a swastika were left out on 2026-12-29 (Jay; `LEFT_OUT` in `scripts/build-flags.mjs`), as Google's policy says even educational apps with Nazi content "may be blocked in certain countries". The names, borders, rulers and histories of those years are still there, as an encyclopedia has them. A new flag from those years has to be looked at before it ships.
  - **Eroding the Republic of Korea's national identity or distorting its history, advocating terrorism, realistic crimes** (not asked either): no to each (Jay, 2026-12-29).
- **Trader status:** the account is declared a trader. The optional link to the app's terms of service is blank: it has none, and its license is GPL-3.0.
- **Target audience:** 13 to 15, 16 to 17, and 18 and over (the fleet's), outside the Families policy. Play didn't ask whether the listing could appeal to children.
- **News, government, financial features, health:** no, no, none, none.
- **Advertising ID:** not used.
- **AI asset declaration:** left blank, as on AtlasTastic (Jay, 2026-12-28). The listing saved without it.

## Data safety

Saved 2026-12-29 with these answers.

| Data type | Collected or shared | Required | Purposes | Why |
| --- | --- | --- | --- | --- |
| Device or other IDs | Collected (Expo is a service provider, so not shared); not ephemeral | Required | App functionality, Analytics | expo-updates sends a random client ID made at install with every update check |
| App info and performance, Crash logs | Collected; not ephemeral | Required | Analytics | IDs of updates that failed to launch, and the launch error, sent back with the next check |

- **Does the app collect or share user data?** Yes (the two above).
- **Encrypted in transit?** Yes (HTTPS).
- **Can users request deletion?** Left blank, as the question is optional. The answer would be No: there are no accounts, and nothing ties the ID to a person.
- **Location:** not collected. OpenFreeMap sees the area of the map being drawn, never where the person is.
- **Mistake reports:** not declared. They open GitHub or the person's own mail app, and only they can send them.
