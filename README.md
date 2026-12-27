# Slim Email for phones and tablets

Slim Email for iPhone and Android, and the ones that fold. [slim.email](https://slim.email)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/unfold-dark.webp">
  <img src="docs/images/unfold-light.webp" alt="An iPhone Duo and a Galaxy Z Fold8 opening side by side: the email stays on the right half and the inbox comes into view on the left" width="100%">
</picture>

Open the phone and the email you were reading moves over beside your inbox. Close it and you're back to one screen, draft included.

- **iPhone Duo:** buttons run down the edge, under the clock, so mail gets the full height.
- **Galaxy Z Fold8 and Z Fold8 Ultra:** list and email meet at the fold. The wide screen adds a side bar.

> [!NOTE]
> **Version 0.0.3 still shows sample mail only.** The source here connects to a real mailbox, through your own Slim Email server. The next version brings it.

### Set it down half open

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/half-dark.webp">
  <img src="docs/images/half-light.webp" alt="A Galaxy Z Fold8 Ultra half open on a table, with the email upright and large buttons on the half that lies flat" width="70%">
</picture>

The email stands up in front of you. Reply, archive and snooze become large buttons on the half that lies flat.

### The same app on both

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phones-dark.webp">
  <img src="docs/images/phones-light.webp" alt="An iPhone showing the calendar beside an Android phone showing the inbox" width="60%">
</picture>

Tabs and New email sit at the bottom, where your thumb is. Swipe a row to archive or snooze it.

### Samsung DeX and full keyboard support

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.webp">
  <img src="docs/images/desk-light.webp" alt="Slim Email on a monitor through Samsung DeX, with a keyboard and the phone it runs on" width="80%">
</picture>

Connect a Galaxy to a monitor and the app spreads out: right-click menus, buttons on hover, and panes you can resize. Any phone, foldable or tablet with a keyboard gets the desktop app's shortcuts, and you can change them.

The touch-first interface shares its data layer, stores, translations and UI kit with the [desktop app](https://github.com/DeanOpen/slim-email), which is included as a submodule in `vendor/comail`.

On a phone the mail engine of the desktop app runs in it and keeps an encrypted copy, so reading, writing and sorting also work offline. It gets its mail straight from the mail provider, or through the person's own Slim Email server. The server is optional: with it, notifications and sending later also work while the app is closed, and all devices share their settings. In a browser, and behind "Try the demo", it shows sample mail.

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

iPhone is a trademark of Apple Inc. Galaxy, Galaxy Z Fold and Samsung DeX are trademarks of Samsung Electronics. The devices above are renders of our own; `render/` in the website's repository makes them.
