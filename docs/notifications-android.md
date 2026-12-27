# Notifications on Android

New mail is announced by the person's own server, over a connection the phone holds open. No Firebase, no Google
service, no other app. Whoever prefers it can have them through a relay and Firebase instead, see below. What the two sides say to each other is in the server's `docs/notifications.md`; this page is
about the phone: `plugins/notifications`. Rules read on December 27, 2026.

## How it works

- `StreamService` is a foreground service with one WebSocket per server. It works without the web view.
- It has a token of its own that only opens this stream. The token is encrypted with a key from the Android Keystore,
  in a file outside backups. The device's sign-in never reaches the service.
- Only https, no redirects. A server paired by code is accepted by that certificate alone, any other by Android's rules.
- `Link` decides when to connect, ping and give up. It has no clock or thread, so all of it is tested without a phone.
- The app makes the subscription (`src/state/subscription.ts`): after connecting, once a day, after an update, when an
  account is added, and whenever the service says it needs one. It proves the server first.
- A server that answers 409 `wrong_state` can't send notifications, as those on Cloudflare for now. Settings says so,
  the service doesn't start, and it isn't asked again until the app is opened anew.
- After 401 or 421 the service stops trying, says so in its notification, and the token isn't sent again.
- Below the service is a check every 15 minutes with Android's `JobScheduler`. It starts the service again, or takes
  what waits by itself when that isn't allowed. WorkManager uses the same scheduler and would add a library.
- There is no Archive, Mark read or Reply on the notification: the token can't do that, and it shouldn't.
- The demo never reaches any of this: `src/native/notifications.ts` refuses, and so does `subscription.ts`.

## The other way: a relay and Firebase

For people who want no connection held on the phone. Off until picked, in setup or in Settings, and hidden without
Google Play services or without the server's key (`ServerClient.key`).

- `Relays.join` asks the relay for its Firebase project, starts Firebase with it, gives the relay the token, and returns
  the sealed address and this phone's public key. The app sends those in one `PUT`, which replaces the old way.
  Until the server says yes the old way stays.
- No `google-services.json`. Firebase's automatic start, Analytics, data collection and delivery reports are off in the
  manifest. Before a relay is picked nothing of Firebase runs.
- `getToken` works with an app started at run time as long as it is the default one. Google is moving to installation
  ids and supports [both][fcm-tokens]; we use tokens, so `firebase_messaging_installation_id_enabled` must stay out.
- A message is one encrypted text. `Letter` opens it with a P-256 key made for each server: in the Android Keystore from
  Android 12, before that encrypted by a keystore key. What is shown and cleared is the same code as for the stream.
- `Recent` remembers a day: the same message can come twice, and "read elsewhere" can overtake its message.
- Another relay: the new one is asked first, then Google forgets the old token, then this device registers anew. Google
  also forgets the device when no server uses a relay any more.
- When Google changes the token while the app is closed, a notification asks to open it: only the app is signed in.
- When the relay or Google fails, Settings says what is wrong with "Go direct" beside it. It never changes by itself.
- No service, no permanent notification and no battery question for this way.
- **Off for now.** Builds leave Google's libraries out, and the choice never shows, until the licence question below is
  settled. A test build with them: `ORG_GRADLE_PROJECT_slimEmailGoogle=true` before `pnpm tauri android build`.

### Licences

Firebase itself is Apache 2.0. These seven, which it needs, are not free software. They come under the [Android SDK
terms][sdk-terms], which forbid changing and passing on what isn't open source (3.4):
`play-services-base`, `-basement`, `-tasks`, `-stats`, `-cloud-messaging`, `firebase-iid-interop`,
`firebase-measurement-connector`.

**They don't fit the AGPL-3.0**, which asks for the source of everything linked into the app under its own terms. Ways out:
an additional permission under section 7 from everyone who holds copyright in the app and the engine; a build without
them (F-Droid would need that one anyway); or a free client for Play services, as UnifiedPush [has one][up]. This isn't
legal advice. Until it is decided, no published build contains them:
the switch is off, and the release workflow sets it off too. Their own third-party notices would have to be
shown in the app too.

## Which mail this phone announces

Each phone has its own choice: like the other devices, important, everything, or chosen inbox tabs, and which accounts
(`src/screens/settings/phone.tsx`, also in the menu of an inbox tab). It travels as `scope` and `tabs` in the
subscription, and the server does the filtering. The phone keeps the copy it needs to renew. `notificationScope` stays
the setting of all devices and is only followed with "shared". When all chosen tabs are deleted, the server falls back to
"shared" and the app says so.

## Meeting reminders

They never come from a server. While the app is open it hands the timed meetings of the next 30 days to `Reminders`
(`src/state/reminders.ts`), again after every sync, change or deletion. The phone keeps them encrypted and sets one alarm
at a time, also after a restart, an update, or a change of the clock or time zone. They work with both ways, and
without a server. Rules as on the desktop: `meetingNotifyLeadMinutes`, nothing for whole days, cancelled or declined.

- The alarms are inexact, so no permission for exact ones is asked. Android may deliver a far one up to an hour late
  ([alarms][alarms]); in practice the delay grows with the wait, up to three quarters of it. So a far alarm is set early
  enough to be in time even when late, and the last one at most 3 minutes ahead.
- **How late:** about 2 minutes at most while the phone is in use or was put down recently. In deep sleep Android allows
  one such alarm about every 9 minutes, so up to about 10. More than 10 minutes after the start it isn't shown.
- **Limit:** a meeting added, moved or deleted elsewhere is only known once the app was opened and has synced.

## The service type: `specialUse`

| Type | Why not, or why |
|---|---|
| `remoteMessaging` | "Transfer text messages from one device to another", to go on with messaging on another device ([types][types]). Google Play's example is a web client linked to the phone, and its video has to show that ([Play][play-fgs]). Receiving mail from a server isn't that |
| `dataSync` | At most 6 hours in 24, and it may not start after boot since Android 15 ([types][types], [timeouts][timeout]) |
| `shortService` | About 3 minutes |
| `connectedDevice` | For accessories |
| `specialUse` | "Any valid foreground service use cases that aren't covered by the other types" ([types][types]). No time limit is documented, and it isn't among the types barred from starting after boot |

`specialUse` needs a reason in the manifest, which Google reviews. It is in the plugin's `AndroidManifest.xml`.

## Starting without being opened

- After a restart and after an update a foreground service may start from the broadcast ([exemptions][start]). The types
  barred after boot are camera, data sync, media playback, media projection, microphone and phone call ([changes][changes]).
- After being killed, Android restarts it (`START_STICKY`). Otherwise an app in the background may only start one when
  the person has turned off battery optimization for it ([exemptions][start]). Without that, the 15 minute check looks
  by itself until the app is opened.
- After "Force stop" nothing runs until the app is opened. That is Android's rule for every app.

## Sleeping phones

In Doze, Android suspends network access, ignores wake locks and puts off alarms and jobs, unless the person exempts
the app ([Doze][doze]). So setup and Settings explain it and then open Android's question. It is never asked without a tap,
and everything works without it, only later.

A ping has to wake the phone, so there are few: they start with what the server suggests and get rarer, up to 28
minutes, while the network takes it. Alarms use `setAndAllowWhileIdle`, which needs no permission for exact alarms.

## Android 17: servers at home

Apps built for Android 17 can't reach addresses in the home network until the person allows "nearby devices"
(`ACCESS_LOCAL_NETWORK`); a connection just times out ([local network][lan]). The plugin tells this apart, Settings
explains it and asks. **The rest of the app needs the same permission** to reach such a server, so pairing should ask
for it too, with `ask_local_network`. A server with a public address, or reached through a VPN, isn't affected.

## What Google Play will ask

1. **Foreground service declaration** (App content), for `specialUse` ([Play][play-fgs]): what it does, what happens to
   the person if it is put off or interrupted, and a link to a video. The video should show: connecting to a server,
   allowing notifications, the connection's notification, mail arriving with the app closed, and turning it off. None
   of the listed use cases fits, so it is typed in by hand.
2. The [policy][play-policy] wants a feature that is useful and part of what the app is for, started or noticed by the
   person, and that they can stop. That is why the notification has "Disconnect" and Settings has "Stay connected".
3. **Battery exemption** (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`). Play forbids asking directly unless the app's core
   function suffers. The published table accepts messaging apps that can't use FCM "because of technical dependency on
   another messaging service", or because Doze breaks their core function ([Doze][doze]). Email isn't named there.
   Our case: the server is the person's own, and reaching it straight needs no Google. **The relay weakens this:** a
   reviewer can now say that the app can use FCM. Leave the permission out if they do.
4. A store build without the server entry has no use for any of this. Leave the plugin out until the entry is on, or
   the reviewer sees permissions for something that isn't there.

**The risk:** a reviewer may answer that mail apps can use FCM. If the battery exemption is refused, take the permission
out of the manifest and open `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS` instead, which needs none. If `specialUse` is
refused, the 15 minute check still works without the service.

## Trying it

```sh
cd plugins/notifications/test-app
./gradlew testDebugUnitTest assembleDebug        # needs ANDROID_HOME and Java 21, no Rust
./gradlew compileDebugKotlin -PslimEmailGoogle=true   # the relay's part, which is left out otherwise
cd ../../..
node plugins/notifications/test-emulator.mjs emulator-5590
```

`test-server.mjs` speaks the contract and can cut, stop, go silent or become another server. `test-app` is the plugin
without Tauri, as an app of its own. The emulator test restarts the emulator, so give it one nobody else is using.

[types]: https://developer.android.com/develop/background-work/services/fgs/service-types
[timeout]: https://developer.android.com/develop/background-work/services/fgs/timeout
[start]: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
[changes]: https://developer.android.com/about/versions/15/behavior-changes-15
[doze]: https://developer.android.com/training/monitoring-device-state/doze-standby
[lan]: https://developer.android.com/privacy-and-security/local-network-permission
[play-fgs]: https://support.google.com/googleplay/android-developer/answer/13392821
[fcm-tokens]: https://firebase.google.com/docs/cloud-messaging/manage-tokens
[sdk-terms]: https://developer.android.com/studio/terms.html
[up]: https://unifiedpush.org/kdoc/embedded_fcm_distributor/
[alarms]: https://developer.android.com/develop/background-work/services/alarms
[play-policy]: https://support.google.com/googleplay/android-developer/answer/16559646
