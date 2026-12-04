# Raayo for Android

Native Kotlin + Jetpack Compose app for Raayo (package `com.raayo.app`).

- **Landing:** the crystal-ball artwork develops on screen as halftone print; live price lines, odds and Yes/No readings float inside the glass behind the hands; device-tilt parallax; word-by-word headline; Google and phone sign-in.
- **Sign-in:** phone OTP and Google, through Supabase Auth's REST API (publishable key only). Tokens are encrypted with an Android Keystore key and excluded from backups.
- **App:** Home (India's Pulse, ticker, closing soon, events, trending), Explore (categories, events timeline), Search, market detail (chart, outcomes, rules, official sources, hold-to-confirm predictions with a live server quote and 2% slippage guard), Portfolio (balance, open/settled positions, activity), Bookmarks, Watchlist, Propose a market, My markets, Review queue (reviewers), How Raayo works.

## Live vs preview

The app reads its connection settings at build time from `raayo.properties` (git-ignored) or `-P` flags:

```properties
raayo.apiUrl=https://api.example.com
raayo.supabaseUrl=https://YOUR-PROJECT.supabase.co
raayo.supabasePublishableKey=sb_publishable_...
```

With no `raayo.apiUrl` the app runs as a clearly labelled **preview**: bundled sample markets, a local 1,000-point ledger using the same LMSR_V1 pricing as the server, and the phone code `123456` (the screen says no SMS is sent). Nothing leaves the device.

For live sign-in, in the Supabase dashboard: enable the Phone provider with an SMS provider, enable Google, and add `raayo://auth/callback` to the allowed redirect URLs. The API accepts accounts with a confirmed email or a confirmed phone.

## Run against a local backend

From `services/api`, start the disposable dev stack (embedded Postgres, the API, and a stand-in for Supabase Auth, seeded with markets and simulated trading history):

```bash
npm run dev:stack
```

Then build the app against it and install on the emulator:

```bash
cp raayo.properties.dev-stack raayo.properties
./gradlew installDebug
```

Phone code is `123456`; `+91 99999 99999` is a reviewer. "Continue with Google" signs in a dev account. Ctrl-C deletes the whole stack. Delete `raayo.properties` to go back to preview mode.

## Build

Requires JDK 17 and the Android SDK.

```bash
./gradlew testDebugUnitTest   # LMSR parity with the server
./gradlew assembleDebug
./gradlew bundleRelease       # needs a signing config before Play upload
```

Points are virtual and have no cash value; there are no deposits, withdrawals or payments.
