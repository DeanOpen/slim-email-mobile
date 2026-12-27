# Notifications

New mail from the person's own server on Android, straight or through a relay, and meeting reminders. How it works, why it is built this way and what
Google Play asks: [`docs/notifications-android.md`](../../docs/notifications-android.md).

| | |
|---|---|
| `android/` | the plugin. `Link.kt` decides, `Engine.kt` gives it time and network, `StreamService.kt` keeps it alive, `Notices.kt` shows |
| `android/src/google`, `nogoogle` | the only code that touches Google's libraries, and the same without them |
| `Relay.kt`, `Relays.kt`, `Letter.kt` | the way through a relay: its address, this phone's keys, opening what comes |
| `Reminders.kt` | meeting reminders, set by the phone itself |
| `src/`, `permissions/` | the bridge to the app. Used from `src/native/notifications.ts` only |
| `test-server.mjs` | a server that speaks the contract, for the emulator |
| `test-app/` | the plugin without Tauri, as an app of its own. Builds in a minute, needs no Rust |
| `test-emulator.mjs` | installs that app and goes through everything, a restart included |

## Tests

```sh
export ANDROID_HOME=…  JAVA_HOME=…            # Java 21
cd test-app && ./gradlew testDebugUnitTest assembleDebug && cd ..
node test-emulator.mjs emulator-5590           # an emulator nobody else is using, never a phone
```

## By hand

```sh
node test-server.mjs 8443
curl -k https://127.0.0.1:8443/control/mail?title=Bob\&body=Lunch   # also clear, test, silent, cut, stop, end, become, busy, status
adb shell am broadcast -n email.slim.notifications.test/email.slim.notifications.TestReceiver --es do server --es json "'{…}'"
adb logcat -s SlimNotifications SlimTest
```

Firebase itself needs a project and a relay, so it can't be tried here: `--es do push` hands over what it would bring.
The fields of `server` are those of `notify.setServer`. An emulator reaches this machine at `10.0.2.2`.
