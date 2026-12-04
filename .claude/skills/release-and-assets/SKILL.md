---
name: release-and-assets
description: "Release and asset tooling of finances-app. Use before editing .github/workflows/android-apk-*.yml, .github/scripts/apply-release-signing.mjs, eas.json, Android signing secrets, demo/generate-demo-data.mjs or demo data, README screenshots in docs/screenshots (emulator capture), or regenerating logo / icon PNGs in assets/images."
---

# Android release CI, demo data, screenshots, logo assets

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Logo & icon assets
Logo = the "Courbe" concept: a rising chart line (points 16,66 → 37,50 → 53,58 → 80,24,
stroke 7, round caps) with a faint area-fill gradient beneath and a green endpoint dot
(r8, bg-colored ring). Colors: accent `#5B8DEF`, gain-green `#34D399`, dark gradient bg
`#16233D`→`#0B1322`. In-app version: `src/components/Logo.tsx`, used as the Synthèse
header title. `app.json` splash + adaptive-icon backgrounds are `#0F172A`.

To regenerate the PNG assets in `assets/images/` (icon, favicon, adaptive
foreground/background/monochrome, splash lockup): use **`@resvg/resvg-js`** (npm,
prebuilt binary, no root needed) to rasterize SVG → PNG. **ImageMagick
(`convert`/`magick`) is unusable here** — its internal MSVG renderer silently drops
stroked/open paths and gradients, only filled shapes survive; `rsvg-convert` needs
sudo, usually unavailable. The splash wordmark ("Fin" bold + "ances" regular) is baked
in via resvg's font option loading Liberation Sans
(`/usr/share/fonts/truetype/liberation/LiberationSans-{Regular,Bold}.ttf`).

## CI : build APK Android (`.github/workflows/`)
Two workflows publish a signed APK to the repo's GitHub Releases:
`android-apk-runner.yml` (prebuild + Gradle on the runner, needs the
`ANDROID_KEYSTORE_*` secrets, wired to `v*` tags **and** manual dispatch) and
`android-apk-eas.yml` (delegates to EAS Build, needs `EXPO_TOKEN`, manual only).
Only the runner one listens to tags — two workflows publishing to the same release
tag would clobber each other. Keep it that way if you add a third.

- Native dirs are **not** committed (CNG): `expo prebuild` runs in CI. The Expo
  template signs the `release` buildType with the **debug** keystore, so
  `.github/scripts/apply-release-signing.mjs` patches the generated
  `android/app/build.gradle` (adds a `release` signingConfig reading
  `ANDROID_KEYSTORE_*` from the env, switches the `release` buildType onto it).
  It is deliberately **fail-loud**: if the template's anchors move on an Expo
  bump, the job goes red instead of silently shipping a debug-signed APK. An
  `apksigner verify` step re-checks this before publishing.
- Workflow `run:` blocks execute under `bash -eo pipefail`. `[ test ] && assign`
  as a top-level statement **kills the step** when the test is false — use
  `if … then … fi`. This bit both workflows' prerelease flag once already.
- Of the signing secrets only `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`
  and `ANDROID_KEY_ALIAS` are required. `ANDROID_KEY_PASSWORD` falls back to the store
  password: keytool's default PKCS12 format rejects a distinct key password outright
  ("Different store and key passwords not supported for PKCS12 KeyStores"), so only a
  legacy JKS keystore ever needs it.
- `ANDROID_KEYSTORE_BASE64` must decode to a **Java keystore** (PKCS12/JKS), not a
  PEM — Gradle signs from a key container, not a bare key/cert pair. A dedicated step
  decodes and probes the keystore with `keytool` before the build so the four common
  mistakes (bad base64, PEM instead of keystore, wrong store password, missing alias)
  each get their own message instead of surfacing mid-Gradle.
- `eas.json`'s `preview` profile carries `android.buildType: apk` because a
  release asset must be directly installable; `production` still yields an AAB.
- Use `node_modules/.bin/expo` in CI too, matching the local convention (`AGENTS.md` › Verification workflow).

## Demo data & README screenshots (`demo/`, `docs/screenshots/`)
- `demo/generate-demo-data.mjs` writes `demo/demo-data.json` in the **backup format** (`AppData`
  of `store.ts`), imported via Paramètres → Sauvegarde → « Importer depuis un fichier ». It
  hand-writes entities, so **a change to `AppData` or to an entity type in `types.ts` must be
  mirrored there** (then regenerate) — nothing typechecks it.
- It simulates day by day instead of hard-coding figures: prices are a Brownian bridge between a
  start and a "current" price on a shared market factor; quantities / PRU come from the simulated
  buys; the current account is driven by the budget lines and the loans' annuities. Keep those
  links when editing (e.g. a new budget line must also move money in the simulation).
- Classification weights are **fractions (0..1)** in the app (as JustETF stores them); the script
  writes them in % for readability and divides on output. Writing % straight into the data shows
  2 549 % sectors in Diversification.
- Dates are relative to the generation day (`--today=` to pin): regenerate before new captures.
- Screenshots: release APK on the `Pixel_10` AVD (`expo prebuild -p android`, then
  `./gradlew assembleRelease -PreactNativeArchitectures=x86_64`, JDK = Android Studio's `jbr`;
  revert the `package.json` scripts prebuild rewrites, `/android` is gitignored), French via
  Paramètres → Langue, status bar via `adb shell am broadcast -a com.android.systemui.demo`,
  1080 px captures downscaled to 540 px wide. Pass `-s emulator-5554` to adb when a phone is
  also connected.
- **Don't swipe down at the top of the Synthèse**: pull-to-refresh replaces the demo prices by real
  ones. The property chart needs the INSEE index, which only a refresh downloads: refresh once,
  then re-import the demo file (import replaces `AppData` but keeps `houseIndex`).
- Gradle + the emulator together can exhaust RAM on this machine (the emulator gets killed): stop
  the Gradle daemon before capturing, start the emulator with `-memory 3072 -gpu
  swiftshader_indirect` under `systemd-run --user` so it outlives the shell.
