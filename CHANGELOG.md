# Changelog

## 1.2.0 - 2026-12-04

- Virtual-points prediction loop on the real API: 1,000-point welcome grant,
  LMSR_V1 pricing, server quotes, idempotent predictions with slippage
  protection, positions, activity history and a double-entry points ledger.
- Reviewer workflow: users propose markets on published events; a different
  reviewer approves, locks and resolves them with an evidence link. Winners
  receive one point per share; voided markets refund every participant.
- Browser sign-in (email and password via Supabase Auth), live balance,
  portfolio, bookmarks, watchlist, "Propose market", "My markets" and a review
  queue for moderators. Market pages show live probabilities and a trade panel.
- Replaced every emoji in the app with a consistent line-icon set.
- Points have no cash value. There are no deposits, withdrawals or payments.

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
