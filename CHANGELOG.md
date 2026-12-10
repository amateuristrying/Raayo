# Changelog

## 1.1.3 - 2026-12-10

- Add a download icon to the landing page navigation, visible on desktop and phones.
- Add a `/downloads` page (and `/download` redirect) with three options: the Android
  app as a direct APK download from the latest GitHub release, the iPhone app marked
  coming soon, and Raayo on the web.
- The Android download link (`src/lib/downloads.ts`) follows the newest `android-v*`
  release automatically.

## 1.1.2 - 2026-10-18

- Launch a colour wave every three seconds; each sweep lasts four seconds.
- Adjacent waves overlap for one second with soft fades and capped brightness.
- Preserve the immediate opening wave, dark theme, sphere physics and colours.

## 1.1.1 - 2026-10-18

- Returned the landing page to dark mode only and removed the sun/moon toggle.
- Previous saved light-mode preferences no longer affect the landing page.
- Start the blue/white colour wave on the first rendered frame, without waiting
  for the lighting fade. The existing wave speed and recurring animation remain.
- Keep GPU startup time and background-tab pauses from skipping the opening wave.
- Retain the transparent footer with floating white text.

## 1.1.0 - 2026-10-18

- Landing page defaults to light mode with a persistent sun/moon switch beside RAAYO.
- Light mode uses a true-white background; sphere materials, lighting and physics are unchanged.
- Footer text floats in white over the sphere scene without a white strip.
- Restored missing dependencies for the existing pinned Three.js and stats-gl renderer.
- Added Search with type filters, detail dialogs and connected-market entry points.
- Added persistent Watchlist and expanded Bookmarks to all registered demo markets.
- Completed Portfolio tabs for predictions, recent points activity and local market submissions.
- Wired discovery chips, category/entity cards and graph links into search.
- Removed unsupported calendar, AI, account and sidebar placeholder actions.
- Added meaningful featured-event filters, mobile navigation and responsive layouts.
- Added reduced-motion-aware GSAP scroll reveals and keyboard-accessible dialogs.
- Added in-app Learn and Changelog pages, demo-data labeling and finite-value guards.
- Documented backend gaps, centralized resolution and future oracle options in BACKEND_PLAN.md.
- Added browser regression tests for core flows, responsive routes and landing themes.
