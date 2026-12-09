# Testing on the laptop before the TVs

Everything here runs against the mock device: device actions say
"Simulated … Nothing was sent to a TV" and the amber banner stays on screen.
That is expected. The aim is to confirm the dashboard itself before it goes
near a television.

## 1. Build and serve

Windows PowerShell, from `personal-tv`:

```powershell
cd frontend
npm ci
npm run build
npm run preview -- --port 4173
```

Open <http://localhost:4173>. Use the production build (`preview`), not
`npm run dev`: only the build has the service worker and the ES2019 output the
TV will get. Requires Node 20 or newer.

To test on 4K, open the browser's device toolbar (F12, then Ctrl+Shift+M) and
set 3840 × 2160. Everything should scale; nothing should be cut off.

## 2. Keys

The keyboard stands in for the remote:

| Remote | Keyboard |
|---|---|
| D-pad | Arrow keys |
| OK | Enter or Space |
| Back | Escape or Backspace |

Do the whole pass with the keyboard only. If something can only be reached
with the mouse, that is a bug: a TV has no mouse.

## 3. Checklist

**Dashboard**
- [ ] Arrows move focus across the tiles and down to the corner buttons; focus is always visible.
- [ ] OK on a tile shows a "Simulated" notice and does nothing else.
- [ ] Back on the dashboard shows the "Use Return to Normal TV UI" hint and does not leave.
- [ ] "Return to Normal TV UI" opens a confirm dialog; focus stays inside it; Back cancels.
- [ ] The clock and date ("Wednesday 9th December") are correct.
- [ ] The corner buttons show their label when focused (wallpaper, previous, next bottom-left; return to TV bottom-right).

**Wallpapers**: the repo ships no images, so use your own.
- [ ] Change / Add Wallpaper → add a few JPG or PNG files; they appear and the background changes.
- [ ] Next / Previous change the wallpaper; Move to another collection works; Delete asks first.
- [ ] Shuffle, Fill/Fit and the interval buttons on this screen take effect.
- [ ] Add a non-image or a very large file: it is refused with a message, not a crash.

**Screensaver**
- [ ] Preferences → "Starts after" → 2 min (the shortest). Leave the keyboard and mouse alone; it starts.
- [ ] Any key wakes it, and focus is back on the tile you left. The key does not also act on the dashboard.

**Preferences**
- [ ] Clock format, date, position and size; screensaver on/off and dimming; weather units.
- [ ] Export configuration, change something, then Import the file: the change is undone.
- [ ] Reload the page: settings survive.

**Weather** (optional; needs internet). There is no location picker on the dashboard, so set one from the browser console (F12), then reload:
```js
localStorage.setItem('personal-tv:config:v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('personal-tv:config:v1') ?? '{}'), weather: { enabled: true, locationName: 'Chennai', latitude: 13.08, longitude: 80.27, units: 'metric', refreshMinutes: 30 } }))
```
- [ ] A reading appears. Turn off Wi-Fi and reload: the dashboard still loads, and weather shows the last reading or nothing.

**Offline**
- [ ] With the build open once, stop the preview server and reload: the dashboard still loads from the service worker.

**Crash screen**
- [ ] Not reachable by hand; covered by tests.

**Start in screensaver**: not in the UI yet, so set it from the browser console:
```js
localStorage.setItem('personal-tv:config:v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('personal-tv:config:v1') ?? '{}'), startup: 'screensaver' }))
```
- [ ] Reload: it opens in the screensaver; a key wakes it. Going to Wallpapers and back does not restart it.

## 4. Laptop manager (mock)

From `personal-tv/laptop-manager` (use `python` on Windows):

```powershell
python main.py --help
python main.py config validate
python main.py wallpaper init
python main.py wallpaper import (Get-ChildItem C:\path\to\photos\*.jpg).FullName --collection nature
python main.py wallpaper publish
python main.py device detect
python main.py device sync
python main.py backup archive C:\temp\ptv.ptvbak --wallpapers ..\wallpapers\nature
```

After `wallpaper publish`, run `npm run build` again and reload: the published
images are imported on the next check. `device` commands only simulate; `sync`
and `push-config` are dry runs unless given `--apply`, and even then the mock
adapter changes nothing.

## 5. Before the TVs

Write down anything that failed above. Then, for each TV, collect the details
in `hardware_requirements.md`: the exact model, the Android TV / Google TV
version, and how the dashboard will be opened on it. The Sony and Google TV
adapters stay unsupported until those details exist.
