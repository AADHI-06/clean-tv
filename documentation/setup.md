# Setup

## Requirements

* Node.js 20 or newer (developed on 22) and npm; Vitest 4 needs Node 20+
* Python 3.10 or newer (developed on 3.13) — standard library only

## Dashboard

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The dashboard starts with no wallpapers; the
background falls back to a dark gradient until you add some.

Useful commands:

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm test` | Unit tests (80) |
| `npm run test:watch` | Tests in watch mode |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build` | Production build into `dist/`, then injects the precache list into `dist/sw.js` |
| `npm run preview` | Serve the production build |

The service worker is only registered in a production build, so development
never serves stale assets.

## First run

1. Press the Down arrow to reach the footer, then Enter on **Change / Add Wallpaper**.
2. **Add wallpaper** → pick JPEG, PNG, WebP or AVIF files, up to 25 MB each.
3. Pick a collection on the left to restrict the slideshow to it.
4. Back (Escape) returns to the dashboard.

Everything is driven by arrows, Enter and Escape — the same four things a TV
remote sends. A mouse works but is never required.

## Adding wallpapers from the laptop

Beyond the file picker in **Add wallpaper**, a library curated on the laptop
can be handed to the dashboard wholesale:

```bash
cd laptop-manager
python3 main.py wallpaper init                                   # creates the five collections
python3 main.py wallpaper import ~/Pictures/*.jpg --collection nature
python3 main.py wallpaper scan                                   # what is in the library
python3 main.py wallpaper publish                                # copy into frontend/public/wallpapers
cd ../frontend && npm run build
```

`publish` writes a `manifest.json` next to the images. On the dashboard,
**Change / Add Wallpaper** then offers **Import from laptop library**, which
pulls each image into local storage one at a time. Re-running it imports
nothing already present. Publishing refuses to replace files already
published unless `--overwrite` is passed, and never deletes anything on its
own — files no longer in the library are listed for you to remove.

## App icons

No artwork and no logo URLs ship with this project. Icons are resolved from
the address each application publishes them at.

```bash
python3 main.py icon probe netflix.com            # list what that site offers
python3 main.py icon link netflix netflix.com     # link the tile and pull it now
python3 main.py icon list                         # what is linked, and when it last changed
python3 main.py icon refresh --publish            # re-check all sources, publish changes
```

Discovery order for a site: its web app manifest (`<link rel="manifest">`,
preferring a maskable icon, then the largest), then `apple-touch-icon`, then
`<link rel="icon">`, then `/favicon.ico`. Each download is checked for type
and size, and the SHA-256 is recorded so a later refresh can tell a redesign
from an unchanged file.

To keep the TV current without thinking about it:

```cron
0 4 * * 1  cd /path/to/personal-tv/laptop-manager && python3 main.py icon refresh --publish
```

The dashboard checks the published manifest at startup and every six hours.
*Settings → Dashboard preferences → App icons* also has a manual check, and a
**Set icon** button per tile for an image you supply yourself (PNG, WebP,
SVG, JPEG or ICO, up to 2 MB). Once a TV adapter can read an installed app's
icon, that takes precedence and nothing needs publishing at all.

## Weather

Off by default, and it stays off until it has coordinates, because an enabled
widget with no location has nothing truthful to show.

To switch it on, set a location in the configuration and import it, or edit
`config/default.json` before building:

```bash
cd laptop-manager
python3 main.py config set weather.latitude 12.97
python3 main.py config set weather.longitude 79.16
python3 main.py config set weather.locationName '"Vellore"'
python3 main.py config set weather.enabled true
python3 main.py backup export ~/personal-tv-config.json
```

Then, in the dashboard: **Settings → Dashboard preferences → Import
configuration**. No API key is needed; the widget uses Open-Meteo.

## Laptop manager

No installation and no third-party packages.

```bash
cd laptop-manager
python3 main.py --help
python3 main.py config validate
python3 main.py wallpaper init --library ../wallpapers
python3 main.py wallpaper import ~/Pictures/*.jpg --collection nature --library ../wallpapers
python3 main.py wallpaper scan --library ../wallpapers
python3 main.py backup archive ~/backup.ptvbak --wallpapers ../wallpapers/nature
python3 main.py device detect
```

Every `device` command prints a banner saying no television is contacted, and
every result line is prefixed `[SIMULATED]`, `[UNSUPPORTED]`, `[REFUSED]` or
`[ERROR]`.

## Running it on a screen today

Until a TV integration exists, the practical setup is a small computer
(a mini PC, a Raspberry Pi, a laptop) connected to an HDMI input, running the
built dashboard full-screen in a browser:

```bash
cd frontend && npm run build && npm run preview -- --host
# then, on the attached machine:
chromium --kiosk --app=http://<host>:4173
```

That changes nothing on the television itself — it is just another HDMI
source, and the TV's own interface stays exactly as it was.
