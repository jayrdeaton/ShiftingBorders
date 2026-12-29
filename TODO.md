# TODO

## Settings as a full page, once `@tastic/hud` 0.54.0 is out (2026-12-29)

Decided by Jay the same day: any app whose settings have to scroll in the dialog gets the full page ("the bar should be low"). Shifting Borders' rows make a 1210pt card and an iPhone 17 Pro shows 643. Update `@tastic/hud` to `^0.54.0`, and in `src/SettingsDialog.tsx`:

- hand `BaseSettingsDialog` `presentation='page'`;
- the page is on the theme's surface, not over the black space `Providers.tsx` has the status bar light for, so draw `{visible && <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />}` inside it, with `StatusBar` from `react-native` and `const { dark } = useAutoPaperTheme()` from `@rific/auto-paper`.

Typechecked and linted against the unreleased hud on 2026-12-29, and looked at on the web. The status bar wasn't seen on a device. The same release has `links` (an ABOUT section with More Games, Support and Privacy Policy): the privacy policy has to be reachable inside the app before the App Store (guideline 5.1.1(i)), so add it once this app has one.
