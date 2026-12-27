# Store review

What Apple and Google check that concerns this app, what the app does about it, and what is still open. Read against
the App Store guidelines of October 16, 2026 and Google Play's help pages, on December 27, 2026.

## Before the first submission

These stop a release, whatever else is ready.

1. **A test mailbox for the reviewer.** The app works with a mail account alone; a server of one's own is optional and adds
   background notifications and sending later while the app is closed. Reviewers get a mailbox that takes an app password.
2. **Google and Microsoft sign-in need client IDs in the build.** Without them Google takes an app password and Microsoft
   asks for an app ID of the person's own. Google also has to verify the app for full mail access (its restricted scopes).
3. **The privacy policy describes the desktop app.** It says "your computer" throughout and that the app checks GitHub
   for new versions. It has to cover phones, notifications and the keychain or keystore there, and say how to erase
   everything: Settings, Storage and backup. "Gemini", "OpenAI" and the other AI providers are only covered in general.
4. **The camera only reads the code of one's own server.** The app says so before the system asks. Typing the address
   works too.
5. **The words and links below need Dean's yes.**

## Links and addresses to confirm

All in `src/links.ts`. An empty one hides its row.

| What | Now | State |
|---|---|---|
| Privacy policy | https://slim.email/privacy/ | exists, desktop wording |
| Terms of use | https://slim.email/terms/ | exists, desktop wording |
| Support address | hello@deanoss.com | the contact on the website; also receives reported AI answers |
| Support page for the store listing | none | https://slim.email/support answers with the home page. Apple 1.5 wants a page with a way to reach us |
| Website, what's new, source code, report a problem | slim.email, GitHub | exist |

## What the rules ask

| Rule | In the app |
|---|---|
| Apple 2.1(a), full access for the reviewer; Play, sign-in details | "Try the demo" on the first screen, one tap, no network. Apple accepts a built-in demo in place of an account only with prior approval, so also give the reviewer a real test mailbox, or ask for that approval first |
| Apple 2.1(a), no placeholders | The connection to your own server is real. Sample mail shows only in the demo |
| Apple 5.1.1(i), privacy policy inside the app | First screen, and Settings, About |
| Apple 5.1.1(v) and Play, account deletion | The app has no accounts of its own. Removing a mail account, from the server too: Settings, Accounts. Everything on this device: Settings, Storage and backup, Erase everything |
| Same rule, open question | "Create a free account" leads to Emayler. Both stores count an app that sends people to a sign-up as creating accounts. If Emayler is ours in their eyes, it needs a way to delete that account; leaving only "Sign in" avoids the question |
| Apple 5.1.2(i), third-party AI | A sheet with the provider's name, what goes there and why, before the first text leaves. One gate for every command, `src/ai/gate.ts`. Withdraw in Settings, AI |
| Apple 5.1.2(i), no forced permissions | Notifications are asked for after the first account, with the reason, on a tap, and can be skipped |
| Play, foreground service `specialUse` | Holds the connection to the person's own server. Needs a declaration and a video, see `docs/notifications-android.md`. Only of use with a server |
| Play, battery exemption | Asked for on a tap, with the reason, during setup and in Settings. The app works without it. A reviewer may refuse it: the way out is in the same document |
| Apple 4.8, login services | Not needed: the exception for clients of mail services applies, and IMAP is there as another way in |
| Apple 5.2.1, trademarks | Sample mail uses invented names, checked by `test/demo.test.ts`. The marks of Google, Microsoft and Emayler only appear beside their sign-in |
| Play, AI-generated content | "Report this answer" under each answer of the assistant opens an email to support |
| Licences | Settings, About, Open source licences. `pnpm licences` makes the list from the JavaScript and Rust packages and `build/licences-android.json`. **Open:** seven of Google's libraries for the relay aren't free software and don't fit the AGPL-3.0, so builds leave them out, see `docs/notifications-android.md` |

## To fill in at the stores

- Apple privacy labels and Play's data safety form: the project collects nothing. Mail goes to the person's own
  server, from there to their provider, and to an AI provider they set up and agreed to.
- Only for a build with Google's libraries (`slimEmailGoogle=true`, off until its licence question is settled), Play's
  data safety form also needs the following, though the relay is off until someone picks it:
  - "Device or other IDs": collected, optional, for app functionality. Firebase's installation ID and token go to Google
    and to the relay ([what Firebase collects](https://firebase.google.com/docs/android/play-data-disclosure)).
  - "App info and performance", other: the versions of the app and of Firebase, which Google gathers by itself.
  - Emails: only encrypted for the person's own phone, so neither Google nor the relay can read them.
  - Encrypted in transit: yes. Deletion: turning the relay off tells Google to forget the ID and the token.
  - The privacy policy has to name Google and the relay, and that they see when a notification arrives.
- Apple: nothing changes until the iPhone has notifications.
- Encryption: the app only uses standard encryption (TLS). Answer the export question accordingly.
- Notes for the reviewer: "Tap Try the demo on the first screen. It works offline, sends nothing, and shows mail,
  search, calendar, scheduled sending, translation and summaries. Exit demo is at the top of every screen." Add the
  test mailbox, and say that AI features need a key of one's own outside the demo.
- Screenshots: take them from the demo, so no real name shows.

## The demo

`src/demo`. The flag is in the session, so closing the app ends it. The first script in `index.html` gives it storage
of its own and a policy that refuses everything from outside the app. `build/redirects.ts` puts `src/demo/backend.ts`
in place of the shared sample data, which is a file of its own and loads only in the demo, and replaces real names in
it while building (`src/demo/brands.ts`).
