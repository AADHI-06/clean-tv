# Development notes

## Conventions

* TypeScript `strict`, including `noUnusedLocals` and `noUnusedParameters`.
* Logic that can be pure is pure and lives in `src/services/`. Anything with a
  DOM or React dependency lives in `src/hooks/` or `src/components/`. That
  split is why slideshow ordering and remote navigation are unit tested rather
  than checked by hand on a panel.
* CSS Modules per component; shared tokens in `src/styles/global.css`.
* Sizes are expressed as `calc(N * var(--u))`, never raw pixels, so 4K scales
  with no extra code.
* No component calls an adapter method without checking the matching
  capability first.

## Adding a device operation

1. Add the capability key and the method to `src/adapters/types.ts`.
2. Implement it in `MockPlatformAdapter` — returning `simulated: true`.
3. Leave the two device placeholders returning `unsupported`.
4. In the UI, gate the control on the capability and show the returned
   message when it is not `ok`.
5. Add a test asserting the placeholders still refuse it.

Step 5 is the one that matters: `adapters.test.ts` asserts that every
placeholder capability is `false`, so a half-finished integration cannot ship
by accident.

## Tests

```bash
cd frontend && npm test                               # 145 tests
cd laptop-manager && python3 -m unittest discover -s tests   # 101 tests
```

Covered: configuration defaults, repair and persistence; slideshow ordering in
both modes, including library edits mid-show; spatial navigation and remote key
mapping; backup build/parse/validation and refusal paths; weather success,
failure, timeout and cache; IndexedDB add/validate/move/delete and collection
rules; adapter honesty; clock formatting and greeting boundaries. On the Python
side: schema validation, archive round trips, overwrite protection, path
traversal, image sniffing, library import/export and mock device behaviour.

`src/__tests__/auditRegressions.test.tsx`, `auditOpenItems.test.tsx` and `auditLowPriority.test.tsx` render a few components with plain
`react-dom` in jsdom (crash screen, weather widget under StrictMode, the
screensaver wake path through `<App />`) — no testing library was added.
`scripts/build-sw.test.mjs` runs the service-worker build script against a
fake `dist/`, and `scripts/css-hairlines.test.mjs` checks that hairline borders scale with `--u`; both are plain JS because the frontend has no `@types/node` and Vitest does not load CSS.

What is *not* covered by automated tests: most React component rendering and
anything requiring hardware. The dashboard
was instead verified in a headless Chromium at 1920×1080 and 3840×2160 —
remote navigation, the exit dialog's focus trap and restoration, screensaver
activation and dismissal, weather failure with the API blocked, and an offline
cold start with the network disabled.

## Development mode

`createAdapter()` returns the mock adapter unless told otherwise. To exercise
a placeholder's refusal paths in the browser:

```
http://localhost:5173/?platform=google-tv
```

Everything will report unsupported. That is the correct behaviour, not a bug.

The amber banner across the top appears whenever the active adapter is not
real hardware, and cannot be dismissed from the dashboard.

## Things deliberately not done

* No state management library — the app has one provider and does not need one.
* No CSS framework — a television UI is a dozen components with unusual sizing
  rules, and a utility framework would fight the `--u` scaling.
* No router — three screens, switched by one piece of state.
* No analytics, telemetry or remote logging of any kind.
