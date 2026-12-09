# Tests

Tests live next to the code they cover rather than in this directory, so a
change and its test move together.

## Dashboard — `frontend/src/__tests__/` and `frontend/scripts/` (145 tests, Vitest)

```bash
cd frontend && npm test
```

| File | Covers |
|---|---|
| `config.test.ts` | Defaults as specified, repair of corrupt or partial input, clamping, shortcut validation, persistence, a storage backend that throws |
| `playlist.test.ts` | Sequential and shuffle ordering, wrap-around, reshuffle per pass, empty and single-item libraries, library edits mid-slideshow |
| `navigation.test.ts` | Spatial focus movement, row discipline, disabled items, remote key mapping including Tizen/webOS back codes |
| `backup.test.ts` | Build/parse round trip, rejection of foreign and future-version files, repair of a damaged config, filename format |
| `weather.test.ts` | Success, HTTP failure, network failure, malformed body, disabled/unconfigured short-circuit, unit selection, cache |
| `storage.test.ts` | Collection seeding and deletion rules, type and size validation, add/list/move/delete, missing wallpapers, app-icon storage and limits |
| `iconFeed.test.ts` | Icon manifest validation and path-escape rejection, absent/failed manifests, hash-based skip, re-download on a publisher change, recovery when a recorded hash has no stored icon, per-icon failure isolation |
| `sideload.test.ts` | Laptop library manifest validation, path-escape rejection, absent/failed manifests, idempotent import, per-image failure isolation, progress reporting |
| `adapters.test.ts` | Mock results always flagged simulated; placeholders declare no capabilities and refuse every call; factory defaults to mock |
| `clock.test.ts` | 12/24-hour formatting including midnight and noon, greeting boundaries |
| `auditRegressions.test.tsx`, `auditOpenItems.test.tsx`, `auditLowPriority.test.tsx` | Regressions from the December 2026 audit (see `documentation/audit-2026-12.md`) |
| `scripts/build-sw.test.mjs`, `scripts/css-hairlines.test.mjs` | Service-worker precache list and cache name; hairline borders scale with `--u` |

## Laptop manager — `laptop-manager/tests/` (103 tests, unittest)

```bash
cd laptop-manager && python3 -m unittest discover -s tests
```

| File | Covers |
|---|---|
| `test_backup.py` | Schema validation of the shipped default and of broken variants, archive contents, overwrite refusal and backup-before-replace, restore round trip, foreign zips, path traversal |
| `test_wallpapers.py` | Magic-byte sniffing vs extension, collection creation, scanning and skip reporting, import duplicate/oversize/non-image handling, export, publishing and manifest contents, overwrite refusal, stale-file reporting |
| `test_icon_resolver.py` | Site normalisation, manifest/link/favicon discovery order, plain logo preferred over maskable and monochrome, large pages read from their head, relative href resolution, broken manifests, content-type and size checks, candidate fallback, link/refresh/publish, redesign detection, a moved file, format change leaving one file, corrupt registry |
| `test_icons.py` | Icon import naming, SVG sniffing, unknown shortcut ids, size limits, overwrite behaviour leaving no stale extension, list and clear |
| `test_device.py` | Simulated flag on every result, refusal before connect, pre-flight storage refusal, dry-run default, honest `unsupported`, registry refusing unimplemented adapters |
| `test_audit_regressions.py` | Regressions from the December 2026 audit (see `documentation/audit-2026-12.md`) |

## Manual verification performed

In headless Chromium against the production build:

* dashboard at 1920×1080 and 3840×2160 (identical layout, type exactly doubled);
* remote-only navigation across the shortcut rail and footer;
* exit dialog — focus defaults to Cancel, Back dismisses, focus restored;
* screensaver activation on inactivity and dismissal on a key press;
* weather with the API blocked — dashboard unaffected, widget degrades;
* offline cold start with the network disabled — dashboard renders;
* publishing a three-image library from the CLI and importing it on the
  dashboard, then re-importing to confirm nothing is duplicated;
* setting a shortcut icon from a file and seeing it replace the glyph;
* a full icon round trip against a local site that publishes a web app
  manifest: probe, link, publish, build — the tile shows the published icon
  with no user action; then the source artwork is replaced, `icon refresh
  --publish` detects the new hash, and a browser profile that already held
  the old icon swaps to the new one on its next check.
