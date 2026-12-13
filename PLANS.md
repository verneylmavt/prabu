# PRABU responsive redesign

Make screening easy to start, show residents what is due today, and let staff review records without losing their place. Keep the Indonesian wording, light and dark palettes, institutional branding, clinical logic, and role permissions. Use synthetic data for testing.

## Stages and checks

- [x] Establish the shared navigation, typography, controls, and focus styles. Check keyboard use, theme persistence, and narrow headers in `site-theme.spec.ts`.
- [x] Prioritize screening on the home page. Check all four shortcuts, education links, account access, and recovery in the public, access, and recovery suites.
- [x] Keep one question per step and provide the in-app guide. Check question 8, sign-in handoff, consent, direct guide links, and return to the original form.
- [x] Adapt Beranda to screening and treatment status. Check same-day visits, dose recording and reload, contact history, and the seven-column calendar in both workspaces.
- [x] Preserve Kader and Petugas context in the queue, list, and expanded record. Check access limits, unsaved changes, and the return to the original row.
- [x] Verify both themes at 320, 390, 768, 1280, and 1440 px. Run lint, type checking, a production build, the Chromium suite, and focused desktop Chromium, mobile WebKit, and desktop Firefox checks. Review the diff.

## Verification

The original Chromium suite passed 65 tests at `d207169`. Screenshots and local databases stay outside version control.

- `npm run lint`, `npm run typecheck`, and `npm run build` passed.
- `npm run test:e2e` passed 72 tests with the Pixel 7 profile.
- `npm run test:browsers` passed 15 critical workflows per browser, 45 checks total. Mobile profiles used browser emulation.
- The local production build passed 360 layout checks across 20 views in both themes. Chromium covered widths of 320, 390, 768, 1280, and 1440 px. WebKit covered 320 and 390 px. Firefox covered 768 and 1280 px.
- Automated accessibility scans in Chromium at 390 and 1280 px reported no violations across those views. Additional browser checks included keyboard focus, draft recovery, and the handoff between Warga, Petugas, and Kader in separate sessions.
