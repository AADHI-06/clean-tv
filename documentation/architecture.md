# Architecture

## Shape of the system

Two independent programs:

1. **`frontend/`** — the dashboard that runs on the display. A single-page
   React application with no server, no account and no cloud dependency.
2. **`laptop-manager/`** — a Python CLI used from a laptop to prepare
   configuration, manage a wallpaper library and (later) deploy to a device.

They share one contract: the JSON configuration described by
`config/schema.json`. Neither imports the other.

## Why a platform abstraction, and where the line sits

The dashboard is written as if the television does not exist. Every operation
that would touch hardware — launching an app, switching an HDMI input, setting
volume or brightness, returning to the Sony interface — is declared in
`src/adapters/types.ts` and implemented nowhere else.

Three rules fall out of that file and are worth stating plainly, because they
are what keeps a prototype from quietly lying:

* **No method returns `void`.** Every call resolves to an `AdapterResult`:
  `ok` (with a `simulated` flag), `unsupported` (naming the capability), or
  `error`. A component cannot show "done" without having been told so.
* **Capabilities are declared before use.** `adapter.capabilities` is a flat
  map of booleans. The UI disables a control whose capability is false and
  explains why; it never calls and hopes.
* **The placeholders declare nothing.** `GoogleTVAdapter` and
  `SonySmartTVAdapter` return `false` for every capability and `unsupported`
  for every method. They are documentation with a type signature attached, not
  half-finished integrations, and they cannot be selected by accident — the
  factory defaults to the mock adapter and only switches on an explicit build
  flag or `?platform=` override.

Calls that are not driven by a visible, already-gated control go through
`callIfCapable(adapter, capability, call)`, which returns `unsupported`
without invoking the method when the capability is false, and turns a thrown
exception into an `error` result.

The consequence for the UI is that "Netflix" and "HDMI 1" are visibly present
but honestly inert: selecting one shows a message naming what is missing.

## Data and where it lives

| Data | Store | Why |
|---|---|---|
| Settings | `localStorage`, one JSON blob | Small, synchronous, read once at boot |
| Wallpaper images | IndexedDB (`images`) | Blobs, potentially hundreds of MB |
| Wallpaper thumbnails | IndexedDB (`thumbs`) | 320px JPEGs for the gallery |
| Wallpaper metadata | IndexedDB (`wallpaperMeta`) | Indexed by collection |
| Collections | IndexedDB (`collections`) | Seeded once with the five defaults |
| App icons | IndexedDB (`icons`) | One blob per shortcut, replaced on change |
| Icon hashes | `localStorage` | Lets a sync skip icons that have not moved |
| Weather reading | `localStorage` | Last successful result, shown with its age |

### Memory policy

A 4K photograph is roughly 24 MB decoded. A library of fifty would exhaust a
television's renderer if they were all live. So:

* the slideshow holds **at most two** full-resolution images — the one on
  screen and the one fading out — each as an object URL that is revoked about
  a second after the transition ends;
* the management gallery reads **thumbnails only**, generated at import time
  with `createImageBitmap` and a canvas, and each thumbnail URL is revoked when
  its tile unmounts;
* imports are rejected above 25 MB, and `QuotaExceededError` is reported to
  the user rather than thrown away.

## Rendering for a television

* All sizing derives from one custom property, `--u`, defined as `0.0521vw`
  (≈1px at 1920 wide). A 4K panel renders the identical layout at double the
  pixels with no second stylesheet and no media queries. Verified at both
  1920×1080 and 3840×2160.
* Generous padding inside the safe area, because a TV may crop ~3% of each edge.
* Focus is the only affordance: a 3px white outline plus a slight scale. Hover
  styling is deliberately absent — there is no pointer.
* Transitions are opacity-only where possible, which is the cheapest thing a
  TV GPU can composite.

## Remote navigation

`src/services/navigation.ts` holds pure geometry; `src/hooks/useFocus.tsx`
holds the React plumbing. Splitting them means the navigation rules are unit
tested rather than judged by eye on a panel.

The picker works in two tiers:

1. **Aligned candidates** — anything overlapping the current element on the
   axis perpendicular to travel. Pressing Right along the footer stays in the
   footer, even when a shortcut tile above it is closer in raw distance.
2. **Cross-row fallback** — used only when tier 1 is empty, and only for
   targets more ahead than aside (at most 2:1 drift). This is what lets Up from
   the last footer button reach the tile row, while Right from the last tile in
   a row correctly does nothing.

Layers give dialogs a focus trap: pushing a layer records the current focus,
restricts navigation to that layer's elements, and restores focus on pop. Back
is dispatched to the innermost layer's handler. Remote Back arrives variously
as `Escape`, `Backspace`, `GoBack` or keyCode 10009/461, all mapped in one place.

## Exit flow

The "Return to Normal TV UI" path is deliberately slow:

1. Selecting the footer button opens a modal. Nothing has happened yet.
2. Focus lands on **Cancel**. Confirm needs a separate movement and a separate
   OK press, so one stray remote press cannot leave the dashboard.
3. Back dismisses the dialog and restores focus to the footer button.
4. Confirm calls `adapter.exitToOriginalUi()` and reports exactly what came
   back — including, in mock mode, that it was simulated.

Nothing in this path uninstalls anything or deletes configuration or wallpapers.

## Failure handling

* **Config** — `normaliseConfig` merges unknown input over the defaults field
  by field and returns a list of what it changed. It cannot throw. A corrupt
  file costs the user their settings, not their dashboard.
* **Missing image** — the slideshow skips forward and says so.
* **Weather** — a failure never blocks startup; the widget shows the last
  cached reading with its age, or hides itself when unconfigured.
* **Render crash** — an error boundary shows a readable screen with Retry and
  Restart, and states that wallpapers and settings are untouched. Nothing
  reloads automatically, so a crash on boot cannot loop; Restart happens only
  when pressed. The screen handles arrow keys itself (the focus provider is
  inside the boundary and gone once it trips), so both buttons are reachable
  from a remote.
* **Offline** — a service worker precaches the built shell, so a set that is
  unplugged from the network still starts. A published wallpaper library is
  deliberately *not* precached (it is imported into IndexedDB on request),
  and the cache name is derived from the build's bytes so each new build
  replaces the previous cache instead of accumulating old assets.

## App icons

No artwork is bundled and no logo address is hard-coded. Three sources feed a
tile, in this order:

1. `adapter.getAppIcon()` — the installed app's own icon, read from the
   television. Unimplemented until hardware exists, and declared `false`.
2. The published icon set — `icon_manager` resolves each linked shortcut from
   the site that owns it, exactly as a browser discovers a site icon (web app
   manifest, then `apple-touch-icon`, then `<link rel="icon">`, then
   `/favicon.ico`), records the resolved URL and the SHA-256, and publishes
   the files with a manifest. The dashboard compares hashes and downloads
   only what moved, at startup and every six hours.
3. A file the user sets by hand in Preferences.

Recording the hash rather than a timestamp is what makes a refresh cheap and
truthful: an unchanged icon costs one small JSON request, and a redesign is
detected even when the owner keeps the same URL. Re-resolving from the *site*
rather than the stored URL on each refresh is deliberate — a rebrand usually
moves the file as well as changing it.

The service worker treats `/icons/` and any `manifest.json` as network-first
for the same reason: cache-first would pin a television to whatever artwork
it happened to see first.

## Laptop manager

Mirrors the same discipline in Python:

* `device_manager/` — `OperationResult` with a `simulated` flag, capability
  sets, and a registry that **raises** for `google-tv`/`sony-smart-tv` rather
  than silently falling back to the mock.
* `wallpaper_manager/` — a folder-per-collection library; images are validated
  by magic bytes, not by extension, so a renamed file fails on the laptop
  rather than on the television.
* `backup_manager/` — a dependency-free validator for the subset of JSON Schema
  the config uses, plus `.ptvbak` archives. Nothing overwrites without
  `--overwrite`, and even then the previous file is kept alongside with a
  timestamp. Archive entries are flattened on restore, so a crafted archive
  cannot write outside the target directory.
