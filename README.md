# Personal TV

A minimalist, advertisement-free home screen for a television, plus a
laptop-side management tool.

This repository contains a **working, model-independent prototype**. It runs
today in any modern browser at 1080p or 4K. It does **not** yet talk to a
Sony television, because the TV models and operating system versions have not
been provided. Every device operation goes through a platform adapter, and the
only adapter implemented is a mock one that labels everything it does as
simulated.

---

## What works right now

| Area | State |
|---|---|
| Dashboard (greeting, clock, date, shortcuts, bottom navigation) | Working |
| Wallpaper engine (upload, delete, collections, slideshow, shuffle, pause, persistence) | Working |
| Add wallpapers from the laptop (publish a library, import it on the TV) | Working |
| App icons resolved from each app's own published source, kept in sync | Working |
| Wallpaper management screen | Working |
| Clock and date, 12/24-hour, position, size | Working |
| Quick settings panel | Working UI, device actions simulated |
| Weather widget | Working, optional, off until a location is set |
| Ambient screensaver | Working |
| Remote-control navigation (arrows, OK, Back) | Working |
| Two-step "Return to Normal TV UI" | Working, exit itself simulated |
| Configuration persistence, backup, restore | Working |
| Offline start | Working (service worker precaches the shell) |
| Crash recovery | Working |
| Laptop management tool | Working against a mock device |
| App launching, HDMI switching, volume, brightness, real exit | **Not implemented** — needs hardware |
| Reading an installed app's own icon from the platform | **Not implemented** — needs hardware |

A fuller breakdown is in [`documentation/hardware_requirements.md`](documentation/hardware_requirements.md).

## Safety position

The television is more important than any feature here. This project:

* never modifies firmware, the bootloader, recovery or system partitions;
* never roots a set, removes system packages or runs destructive ADB commands;
* never becomes the default launcher on its own;
* never reports a device action as successful unless it actually happened — in
  mock mode, every result is marked *simulated* in the UI and on the CLI;
* checks a declared capability before attempting anything, and says plainly
  when something is unsupported rather than faking it.

## Quick start

```bash
# Dashboard
cd frontend
npm install
npm run dev            # http://localhost:5173
npm test               # 145 unit tests
npm run build          # production build into frontend/dist

# Laptop manager (no third-party packages required)
cd ../laptop-manager
python3 main.py --help
python3 -m unittest discover -s tests   # 101 tests
```

Open the dashboard, choose **Change / Add Wallpaper**, and add a few images;
everything else works from the keyboard arrows, Enter and Escape, exactly as a
TV remote would drive it.

## Layout

```
personal-tv/
├── frontend/              React + TypeScript + Vite dashboard
│   ├── src/adapters/      platform abstraction (mock + two placeholders)
│   ├── src/services/      config, storage, playlist, weather, navigation, backup
│   ├── src/hooks/         clock, idle, focus/remote navigation, app state
│   ├── src/components/    presentational pieces
│   ├── src/screens/       dashboard, wallpaper manager, preferences
│   └── src/__tests__/     unit tests
├── laptop-manager/        Python CLI, device/wallpaper/backup managers
├── config/                default.json + schema.json
├── documentation/
└── tests/                 pointer to the two suites
```

## Documentation

* [architecture.md](documentation/architecture.md) — how the parts fit together and why
* [setup.md](documentation/setup.md) — getting it running
* [development.md](documentation/development.md) — conventions, testing, adding features
* [platform_integration.md](documentation/platform_integration.md) — what a real TV adapter has to do
* [deployment.md](documentation/deployment.md) — getting a build onto a device, safely
* [hardware_requirements.md](documentation/hardware_requirements.md) — what is still missing and why
* [audit-2026-12.md](documentation/audit-2026-12.md) — pre-deployment audit: findings, fixes, open items
* [laptop-testing.md](documentation/laptop-testing.md) — what to check on the laptop before the TVs

## Adding wallpapers from the laptop

Two routes, both working today:

```bash
# 1. curate a library on the laptop
cd laptop-manager
python3 main.py wallpaper init
python3 main.py wallpaper import ~/Pictures/*.jpg --collection nature
python3 main.py wallpaper publish          # -> frontend/public/wallpapers + manifest.json

# 2. rebuild, then on the TV: Change / Add Wallpaper -> "Import from laptop library"
cd ../frontend && npm run build
```

The import is idempotent — each image remembers the manifest entry it came
from, so running it again imports nothing and says so. The second route is
the plain file picker in **Add wallpaper**, which is the quicker option when
you are sitting at the laptop with the dashboard open in a browser.

## App icons

The project bundles **no brand artwork and no hard-coded logo URLs**. Instead
it resolves each app's icon from the address that app publishes it at, the
same way a browser finds a site's icon — so when the owner changes their
artwork, the next refresh carries the change through to the television.

```bash
cd laptop-manager
python3 main.py icon probe netflix.com                 # what does that site publish?
python3 main.py icon link netflix netflix.com          # take the best one
python3 main.py icon link youtube youtube.com
python3 main.py icon refresh --publish                 # re-check everything, publish what moved
cd ../frontend && npm run build
```

`probe` lists every icon a site offers, best first, so you can see what you
are about to take. `link` reads the site's web app manifest (then its
`apple-touch-icon` / `icon` tags, then `/favicon.ico`), downloads the best
one, and records the URL and its SHA-256. `refresh` re-resolves from the site
— following the file if a redesign also moves it — and rewrites only what
actually changed.

Keeping it current is one line in cron:

```cron
0 4 * * 1  cd /path/to/personal-tv/laptop-manager && python3 main.py icon refresh --publish
```

The dashboard re-reads the published manifest at startup and every six hours,
downloading only icons whose hash moved, so a redesign reaches the TV without
anyone touching it. There is a **Check for icon updates now** button in
*Settings → Dashboard preferences → App icons* as well.

Resolution order per tile: the installed app's own icon read from the TV
(once an adapter supports it) → the published icon → a file you set by hand →
a plain glyph.

Whether the terms of a site you point at cover the use you have in mind is
your call, which is why nothing is pre-linked.
