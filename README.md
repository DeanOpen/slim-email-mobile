# Slim Email for phones and tablets

The touch-first interface of Slim Email. It shares its data layer, stores, translations and UI kit with the desktop app, which is included as a submodule in `vendor/comail`.

On a phone it gets its mail from the person's own Slim Email server. The mail engine of the desktop app runs in it and keeps an encrypted copy, so reading, writing and sorting also work offline; changes go up once the server answers. In a browser, and behind "Try the demo", it shows sample mail.

## Run it

```sh
git submodule update --init
pnpm install
pnpm dev
```

Then open http://127.0.0.1:1430. Add `?fold=outer`, `inner`, `book` or `tabletop` to try the screens of a foldable; see `docs/foldables.md`.

`pnpm dev` always shows sample mail (`VITE_MOCK=1`), with a pretend server: no engine runs behind a browser.
The demo people see in the stores is described in `docs/store-review.md`.

## Layout

- `src/demo` is the sample mailbox behind "Try the demo"; `src/ai` asks before mail goes to an AI provider.
- `build/redirects.ts` puts this app's versions in front of three shared modules.
- `src/layout` picks the layout from the window size and the fold, never from the device name.
- `plugins/notifications` shows new mail from your own server on Android, straight from it. The way through a relay and Firebase is written but left out of builds. It also reminds of meetings. See `docs/notifications-android.md`.
- `plugins/window-fold` is the native part that reports folds, and going back with a swipe on iPhone.
- `src-tauri/src` runs the engine: `shell.rs` is its life on a phone (one for the whole process), `keys.rs` its secrets.
- `plugins/phone` is Android's Keystore and the iPhone's keychain, opening and sharing files, and the question for the home network.
- `src/screens` holds the screens, `src/ui` the navigation, sheets and small parts.
- `src/kit` holds kit components adapted for touch. Everything else comes from the shared kit through `@kit`.
- `src/input` holds swipes, the back button and desktop shortcuts.

## Build the apps

```sh
pnpm tauri android build --debug --apk --target aarch64
pnpm tauri ios build --debug --target aarch64-sim
```

## Release

Set the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, merge to `main`, then push a tag with the same version, like `v0.0.3`. GitHub checks it, builds a signed APK and AAB, and publishes them. Every change on `main` also leaves an unsigned test build for a week.

## Icons

`node scripts/icons.mjs <folder with the brand artwork>` makes everything in `icons/` and the PNGs in `public/`. It draws with Chrome.

## Check it

```sh
pnpm test
pnpm typecheck
```

Licensed under the AGPL, see `LICENSE`.

## Licence

[AGPL-3.0](LICENSE), like the desktop app. Three folders are not covered by it: `src/kit/liquid-tab-bar`, `src/kit/stretch-refresh` and `src/kit/undo-toast` contain Arc Pro source. It may be used here as part of this app, but not taken out and reused without [a licence of your own](https://uiarc.dev/license).
