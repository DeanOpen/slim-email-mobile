# Slim Email for phones and tablets

The touch-first interface of Slim Email. It shares its data layer, stores, translations and UI kit with the desktop app, which is included as a submodule in `vendor/comail`.

This stage runs in a browser on built-in sample mail. There is no native shell yet.

## Run it

```sh
git submodule update --init
pnpm install
pnpm dev
```

Then open http://127.0.0.1:1430. Add `?fold=book` or `?fold=tabletop` to try a half-folded device.

## Layout

- `src/layout` picks the layout from the window size and the fold, never from the device name.
- `src/screens` holds the screens, `src/ui` the navigation, sheets and small parts.
- `src/kit` holds kit components adapted for touch. Everything else comes from the shared kit through `@kit`.
- `src/input` holds swipes, the back button and desktop shortcuts.

## Check it

```sh
pnpm test
pnpm typecheck
```

Licensed under the AGPL, see `LICENSE`.
