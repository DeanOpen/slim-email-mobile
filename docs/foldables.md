# Foldables

The app knows three things: which screen it is on (`outer`, `inner`, or `single` when there is no other or it can't be
told), how it is folded (`flat`, `book`, `tabletop`), and where the fold is. The native plugin in `plugins/window-fold`
reports facts, `src/layout/screen.ts` decides what they mean, `src/layout/layout.ts` places the panes.

**Nothing here has run on a device or an emulator yet.** There is no `src-tauri` in this repository, so the plugin has
not been compiled either.

## Which screen

| What the system reports | Screen |
|---|---|
| A fold or hinge inside the window | inner |
| Nothing yet: the first answer hasn't come | single |
| The window is not on the device's own display (desktop mode, monitor) | single |
| The hinge itself says closed / open (iOS) | outer / inner |
| No fold, but one was seen before on a screen of the same proportions (split screen beside the fold) | inner |
| No fold, one was seen before on a screen of other proportions | outer |
| No hinge | single |
| A hinge, no fold, and the window fills its screen | outer |
| Anything else, like split screen before a fold was ever seen | single |

No model names, and never the width alone. `single` is always safe: the layout then follows the window size.

## What each one gets

- **Outer:** one pane and the bottom bar, whatever it measures. Under 360 px the bar drops the label of the selected tab.
- **Inner, flat, fold from top to bottom:** list and email side by side from 600 px, meeting at the fold. When a side bar
  would leave the list under 300 px (below 760 px), the bottom bar is used instead, so the list gets its whole half; half
  open, that bar stays on its own side of the hinge. People can drag
  the divider away from it, or turn this off in Settings, Layout, "When unfolded".
- **Inner, flat, fold across** (flip phones): follows the window size, so one pane on a phone.
- **Half open:** as before, split around the hinge or controls on the lower half.
- Pane widths are remembered for each screen.
- The open email and the composer are state, not places: panes stay mounted and only move, so text, cursor and scroll
  position stay.

## Android

`WindowInfoTracker.windowLayoutInfo`, collected while the activity is started, gives the `FoldingFeature`s. Bounds are
turned into CSS px from the corner of the web view. The hinge is `PackageManager.FEATURE_SENSOR_HINGE_ANGLE` (API 30),
and only counts when the device has the window extensions, since without them no fold is ever reported. From extension
version 9 the plugin asks for the current state directly, because the last one collected can still be about the other
screen right after a fold.

### When `src-tauri` is made

1. `src-tauri/Cargo.toml`: `tauri-plugin-window-fold = { path = "../plugins/window-fold" }`
2. `src-tauri/src/lib.rs`: `.plugin(tauri_plugin_window_fold::init())`
3. The capability of the main window: `"window-fold:default"`
4. `AndroidManifest.xml`, on the main activity. Tauri's own list lacks `density`, `navigation`, `touchscreen`,
   `colorMode` and `layoutDirection`; without them a fold or a move to a monitor restarts the activity and loses the draft:

```xml
<activity
    android:name=".MainActivity"
    android:resizeableActivity="true"
    android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|density|keyboard|keyboardHidden|navigation|touchscreen|colorMode|uiMode|locale|layoutDirection"
```

Leave out `android:screenOrientation`, `minAspectRatio` and `maxAspectRatio`: they letterbox the app on the inner screen.

5. Copy `icons/android/*` into `src-tauri/gen/android/app/src/main/res/`, and `icons/ios/AppIcon.appiconset` over the one
   in the iOS project. Set the name to "Slim Email".

## iOS

Apple has a public API for iPhone Duo since iOS 27.1, so the plugin uses it instead of the window size:

- `UIView.reservedRegions(kind: .division, options: .includeInactive)` gives the fold in the view's own points. It is
  active when partly folded and inactive when flat. Panes are placed by this.
- `UIHingeInteraction` tells closed from open. Apple says not to use it for layout, so it only settles which screen is on.

It needs Xcode 27.1 or later to build. Older iOS versions and other devices report `single` and follow the window size.

## Try on real devices

Fold (book style), Flip (clamshell) and, for iOS, an iPhone Duo or its simulator:

1. Start on each screen, and fold or unfold while the app is starting.
2. Unfold with an email open: it shows beside the list, same scroll position. Fold: the same email.
3. Fold and unfold while typing, with the keyboard up: text, cursor and focus stay.
4. Half open both ways, then flat again. Where is the line between the panes compared with the fold?
5. Turn it on both screens, open, half open and closed.
6. Split screen with the app on either side of the fold and across it, then a small pop-up window, on both screens.
7. Desktop mode and a monitor, with the phone open and closed, plugging in while an email is being written.
8. Change display size and font size in system settings while the app runs.
9. Fold while the app is in the background, then come back.
10. Flip: the cover screen, if the system allows the app there. Does it report the device's own display? If it doesn't,
    the app says `single`, which looks the same at that size.
11. Drag the divider on the inner screen, fold, unfold: still there. Turn "List and email side by side" off and on.
12. Battery saver and "continue on cover screen" settings.
13. An older foldable without window extensions: it should behave like a normal phone and tablet.
