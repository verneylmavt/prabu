# PRABU UI cleanup

Use the responsive redesign at `824ced8` as the baseline. Keep both palettes, clinical wording, consent, role permissions and existing data. Shorten the Indonesian interface copy and show secondary details on demand.

## Changes and checks

1. Give screening one primary link. Open each topic from the collapsed **Panduan warga** and check sign-in, recovery and keyboard access to icon buttons.
2. Show returning residents their history first. Verify empty and partial drafts, all 16 answers, consent, retry after a failed submission and the in-app guide.
3. Remove duplicate Beranda shortcuts. Check that today's doses, visits, schedule changes and missing doses remain visible with routine reminders closed. Display times such as **09.00 WIB** without changing stored times.
4. Keep staff search visible. Check filter state, compact **Biodata**, village scope, protected answers, unsaved edits and selection after returning from a record.
5. Run lint, type checking, the production build, the Chromium suite and the cross-browser suite. Check mobile and desktop layouts, keyboard focus, contrast and touch targets in both themes.

## Local verification

- `npm run lint`, `npm run typecheck` and `npm run build` passed.
- `npm run test:e2e` passed 77 tests. `npm run test:browsers` passed 20 workflows each in desktop Chromium, mobile WebKit and desktop Firefox.
- A follow-up check reproduced a calendar grid crossing its card border at 320 px. The shared calendar now widens its card. The staff calendar, resident calendar and screening history passed nine focused checks across the same three browsers.
- The production build passed 500 layout checks and 200 automated accessibility scans across 25 views in two themes. Chromium covered 320, 390, 768, 1024, 1280 and 1440 px. WebKit covered 320 and 390 px. Firefox covered 768 and 1280 px. Mobile checks used emulation.
- Separate browser sessions confirmed that the resident and Petugas see 16 answers and Kader sees the 14 permitted answers for the assigned village. In all three engines, retrying after a simulated failed submission kept the answers, optional note and consent.

# Previous responsive redesign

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
