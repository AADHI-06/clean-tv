# Deployment

## Status

There is no TV deployment procedure yet, and writing one before the hardware
is known would be guesswork. What follows is the part that is real today, plus
the gate that has to be passed before anything is installed on a television.

## Build

```bash
cd frontend
npm ci
npm run build       # -> frontend/dist
```

`dist/` is a static bundle: `index.html`, one JS file, one CSS file and
`sw.js`, which is rewritten at the end of the build with the real asset list
so the dashboard starts with no network. Serve it from any static host, or
open it from a local file path on a device that allows it.

Approximate size: 221 kB of JavaScript (69 kB gzipped) and 15 kB of CSS.

## Running it today, without touching the television

The safe arrangement, and the one to start with:

1. Attach a small computer to an HDMI input.
2. Serve or copy `dist/` onto it.
3. Launch a browser in kiosk mode full-screen.

```bash
chromium --kiosk --noerrdialogs --disable-translate --app=http://localhost:4173
```

The television sees an ordinary HDMI source. Its own interface, apps, settings
and remote behaviour are untouched, and unplugging the box restores exactly
what was there before. This is the recommended configuration until an adapter
exists and has been proven.

## Laptop manager

```bash
cd laptop-manager
python3 main.py wallpaper init --library ../wallpapers
python3 main.py wallpaper import ~/Pictures/*.jpg --collection nature --library ../wallpapers
python3 main.py config validate
python3 main.py backup archive ~/personal-tv-backup.ptvbak --wallpapers ../wallpapers/nature
```

Device commands run against the mock adapter and are dry runs unless `--apply`
is passed — and even with `--apply` the mock copies nothing anywhere:

```bash
python3 main.py device detect
python3 main.py device install ../frontend/dist          # dry run
python3 main.py device sync --library ../wallpapers      # dry run
python3 main.py device push-config                       # validates, then dry run
```

`push-config` refuses outright if the configuration fails schema validation,
so an invalid file cannot reach a device even once a real adapter exists.

## Gate before any TV installation

Every one of these must be answered before an install is attempted:

1. Exact model number and OS version, read off the set itself.
2. A documented, tested way to undo the installation.
3. Confirmed free storage, checked before copying — the mock adapter already
   refuses to proceed when a pre-flight check fails, and a real adapter must
   do the same.
4. A configuration backup taken and verified as restorable.
5. A confirmed route back to the manufacturer interface.
6. Explicit approval for each step that changes device state.

Launcher replacement is a separate decision, taken after the dashboard has run
for a while as an ordinary app, and never enabled automatically.

## Updates

Configuration and wallpapers survive an update: settings live in
`localStorage` under a versioned key, wallpapers in IndexedDB, and
`normaliseConfig` migrates an older or partial file field by field instead of
discarding it. A config written by a *newer* build is accepted, with the
unknown fields ignored and a note shown. Take a backup before updating anyway —
`Preferences → Export configuration`, or `main.py backup archive` for
configuration plus images.
