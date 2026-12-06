# Market text import V2.4 mobile workspace acceptance

Scope: opt-in workspace for AddMarketForm only. Existing parser, evidence,
selection, financial and persistence rules are unchanged. Desktop retains
the two-column review. No native package, database or release flag changes.

## Physical-device acceptance (not yet executed)

- iPhone Safari and installed PWA: open an empty import; opening must not summon
  the keyboard; tap the source field, paste a multiline notice, verify no
  automatic focus zoom and no horizontal displacement.
- At 320, 375, 390 and 430 CSS px widths, paste a long line/URL; review all
  candidates/evidence with no sideways scroll. At 390 px, rotate to landscape,
  open/close keyboard, and return to portrait.
- With keyboard open, edit, scroll and tap Analyze; keyboard dismisses, source
  collapses only after processing, review starts at top. During analysis,
  no apply/choice actions are enabled.
- Review basic fields, multiple markets, fee conflicts, receipt options,
  unsupported/administrative fields, and long-source focus. The bottom action
  stays visible in review, with home-indicator inset. Scroll independently
  through results without moving the background form.
- Reopen source, verify original text survives; modify it, verify previous
  results cannot apply; analyze again and apply only selected fields. Cancel
  preserves draft per existing lifecycle. No actual market creation until
  separate form submission.
- Verify manual pinch zoom and accessibility text size remain possible.
- Android Chrome/PWA and desktop Chrome/Safari: verify equivalent workflow,
  desktop side-by-side, no unintended layout changes elsewhere.

Automated tests cover viewport normalization, CSS/presentation contracts,
existing parser and form merge safety. They do not substitute for real
keyboard and installed-PWA acceptance.

## V2.4.1 follow-up

- On phone the analysis action is in a persistent safe-area footer, rather than below the text/notice. The desktop action remains inline; only one is visible per layout.
- Analyze with a keyboard open in portrait and landscape: primary action remains reachable; click repeatedly and verify a single analysis. Clear text and verify the action disables.
- Scroll to a lower review item, open the source without editing, return and verify the previous review position is restored. Reanalysis starts a new review from the top. An edited source blocks stale selection/application, even on desktop.
- Verify keyboard dismissal, rapid repeated analysis, and source/review toggling on a physical iPhone. These behaviors are not certified by the source-contract checks alone.
