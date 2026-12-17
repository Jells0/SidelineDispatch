# Sideline Dispatch app (alpha)

The store version of Sideline Dispatch, built with Capacitor. It opens the live site
(sidelinedispatch.com) inside a native app, so every website update shows up in the app
right away with no new store release. Native features (push score alerts, etc.) are added
here on top.

- `capacitor.config.json` - app name, id (`com.sidelinedispatch.app`), which site it loads.
- `assets/` - the app icon and splash screen (icons for every size are generated from these).
- `www/index.html` - the "can't connect" screen shown if the phone is offline.
- The Android and iOS project folders are created fresh by the cloud build each time.

Android test build: GitHub > Actions > "App - Android build" > latest run > Artifacts.
