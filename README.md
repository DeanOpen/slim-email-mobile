# Slim Email for phones and tablets

The touch-first interface of Slim Email. It shares its data layer, stores, translations and UI kit with the desktop app, which is included as a submodule in `vendor/comail`.

This stage runs in a browser on built-in sample mail. There is no native shell yet.

## Run it

```sh
git submodule update --init
pnpm install
pnpm dev
```

Then open http://127.0.0.1:1430. Add `?fold=outer`, `inner`, `book` or `tabletop` to try the screens of a foldable; see `docs/foldables.md`.

## Layout

- `src/layout` picks the layout from the window size and the fold, never from the device name.
- `plugins/window-fold` is the native part that reports folds. It waits for the native shell.
- `src/screens` holds the screens, `src/ui` the navigation, sheets and small parts.
- `src/kit` holds kit components adapted for touch. Everything else comes from the shared kit through `@kit`.
- `src/input` holds swipes, the back button and desktop shortcuts.

## Icons

`node scripts/icons.mjs <folder with the brand artwork>` makes everything in `icons/` and the PNGs in `public/`. It draws with Chrome.

## Check it

```sh
pnpm test
pnpm typecheck
```

Licensed under the AGPL, see `LICENSE`.
