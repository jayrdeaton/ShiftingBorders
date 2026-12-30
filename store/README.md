# TestFlight and the App Store

**The App Store and outside testers wait for the map author.** Permission to ship historical-basemaps' data through Apple's stores was asked on 2026-12-26: https://github.com/aourednik/historical-basemaps/issues/115. Until there's a yes: no App Store release, no external TestFlight group and no public link. TestFlight's internal testing, with Jay as the only tester, is fine.

If it's a no, the Apple version has to leave that data out (1,593 of the 7,253 outlines, most of the world's peoples before 1800).

## Jay's steps for TestFlight, in order

1. **Release:** done 2026-12-29, 1.4.4, the same version as Google Play's.
2. **Create the app** in App Store Connect (Apps, the plus, New App): iOS, `Shifting Borders`, English (U.S.), bundle ID `com.infinitetoken.ShiftingBorders`, SKU `ShiftingBorders`, full access. App names are unique there, so it may be taken: ask before picking another, as the name is the same in every store.
3. **Build:** `jrd ship build production`, the same run as Android's.
4. **Upload:** `eas submit -p ios --profile production`, or the `.ipa` in Transporter.
5. **Internal testing:** TestFlight, Internal Testing, a group with Jay alone, and the build. No review, and no Beta App Review Information needed. Leave automatic distribution to any other group off. `app.json` already answers the encryption question.
6. **Install it** from the TestFlight app on the iPhone. A build lasts 90 days there.

## Before the App Store, later

- The author's yes on issue 115, kept with a link.
- The listing (`store.config.json`), iPhone and iPad screenshots, header and search art, a support page, App Privacy, the age rating and the review notes: none made yet.
- The privacy policy's link is in Settings (guideline 5.1.1(i)) since 2026-12-29.
