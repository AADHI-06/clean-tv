# What still needs the actual televisions

Everything in this list is blocked on information that can only come from the
physical sets. Nothing here is guessed at in code.

## Features that cannot work until a TV adapter exists

| Feature | Current behaviour | Needs |
|---|---|---|
| Launch YouTube / Disney+ Hotstar / Netflix / Prime Video / Play Store | Tile is shown; selecting it says the platform cannot launch apps yet | Package names or deep links on that firmware, and a host that can fire them |
| TV — HDMI 1 / CCTV — HDMI 2 | Tile is shown; selecting it says inputs cannot be switched yet | Confirmation that input switching is reachable from a non-system app, and how |
| App icons read from the installed apps themselves | Icons are resolved from each app's published web source and synced; tiles without one show a glyph | An adapter that can read an installed app's icon from the platform (`getAppIcon`) |
| Volume | Panel shows "Not reported"; buttons disabled | Device volume API or control service |
| Brightness | Panel shows "Not reported"; buttons disabled | Device brightness API |
| Wi-Fi / network detail | Shows only online/offline from the browser | Device network API for SSID and transport |
| Sleep timer | Buttons disabled | Device power API |
| Open system / display settings | Buttons disabled | An intent or equivalent that opens the TV's own settings |
| Return to Normal TV UI | Two-step dialog works; the exit itself is simulated | A confirmed, reversible route back to the manufacturer launcher |
| Start on power-on | Reported as unsupported; never enabled automatically | Whether the set permits it, and what the recovery path is if the dashboard fails to start |
| Install / update from the laptop | Mock device, dry runs only | A transport agreed with the specific model |

## Information required before Google TV work starts

1. Exact model number and Google TV / Android TV version.
2. Whether a sideloaded host app is permitted, and by what route.
3. Package names or deep links for each of the five apps, on that firmware.
4. Whether HDMI input switching is exposed to a non-system app.
5. Whether volume and brightness are reachable, and at what permission cost.
6. A confirmed, reversible way back to the manufacturer launcher.
7. Whether the app can be a startup target, and how to recover if it fails.

## Information required before Sony Smart TV work starts

1. Exact model number, region and firmware version.
2. Whether the set can run a third-party web app at all. If not, the dashboard
   runs on an attached HDMI device instead — which is a legitimate outcome.
3. Whether a local control service is present, and its auth model.
4. The service/method list as reported by that set.
5. Whether app launch and input switching appear in that list.
6. A confirmed, reversible way back to the manufacturer interface.

## Things that will not be done regardless of what the hardware allows

Rooting; firmware, bootloader, recovery or system-partition modification;
removing or disabling system packages; destructive ADB; automatic launcher
replacement; and any change to the television that cannot be undone.
