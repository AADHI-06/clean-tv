# Platform integration

Nothing in this document has been implemented. It describes what a real
adapter must satisfy, and what has to be known about the television first.

## The contract

A platform adapter implements `PlatformAdapter` (`frontend/src/adapters/types.ts`):

```ts
init(): Promise<void>
capabilities: CapabilityMap
getDeviceInfo(), launchApp(id), switchHdmi(port), openSystemSettings()
getVolume(), setVolume(level), getBrightness(), setBrightness(level)
getNetworkStatus(), setSleepTimer(minutes)
exitToOriginalUi()
getStartupIntegrationStatus()
```

Rules an implementation must hold to:

1. **Declare honestly.** A capability is `true` only when the operation has
   been confirmed to work on the specific model, not because documentation for
   a related model mentions it.
2. **Never fabricate a success.** Return `ok` only after the device confirms.
   If the transport is fire-and-forget with no acknowledgement, that is an
   `error` or an `unsupported`, not an `ok`.
3. **Mark simulation.** Any value not read from the device carries
   `simulated: true`.
4. **Never throw.** `init()` in particular must resolve even with no device.
5. **Leave the TV as it was.** No firmware, bootloader, recovery or system
   partition changes. No rooting. No removing or disabling system packages. No
   destructive ADB. No silent launcher replacement.

## Google TV

A web page in a browser sandbox cannot launch apps or switch inputs. A Google
TV build therefore needs a thin native host — a WebView or Trusted Web
Activity wrapper — exposing a JavaScript bridge that `GoogleTVAdapter` calls.
The placeholder already looks for a `PersonalTVHost` global and logs if one
appears, but enables nothing.

Before writing any of it:

- [ ] Exact model number and Google TV / Android TV version.
- [ ] Whether the set permits a sideloaded host app at all, and by what route.
- [ ] Package names or deep links for YouTube, Disney+ Hotstar, Netflix, Prime
      Video and Play Store **on that firmware** — these differ by region and build.
- [ ] Whether input switching is reachable from a non-system app. On many sets
      it is not: the relevant APIs are privileged or absent, and the honest
      answer may be to leave `switchHdmi` false and tell the user to use the
      remote's input button.
- [ ] Whether volume and brightness are reachable, and at what permission cost.
- [ ] A confirmed, reversible way back to the manufacturer launcher. This is
      the exit path and must be proven before anything ships.
- [ ] Whether the app can be a startup target at all, and what the recovery
      path is if the dashboard fails to start.

## Sony proprietary Smart TV

Sony's non-Android sets vary widely by year and region. Some expose a local
network control service; some do not; what that service offers differs per
model and firmware. None of it is assumed here.

Before writing any of it:

- [ ] Exact model number, region and firmware version.
- [ ] Whether the set can run a third-party web app at all. If it cannot, the
      correct outcome is to run the dashboard on an attached HDMI device
      instead of on the television — which is a perfectly good answer and
      changes nothing about the set.
- [ ] If a local control service is present: its auth model (pre-shared key,
      pairing) and the service/method list **as reported by that set**, not
      from documentation for another model.
- [ ] Whether app launch and input switching appear in that list.
- [ ] A confirmed, reversible way back to the manufacturer interface.

## Bringing an adapter up

1. Fill in `capabilities` as all-false. Implement `getDeviceInfo()` only.
2. Run the dashboard against it. Everything should refuse cleanly and the
   banner should still be visible. Fix anything that looks broken rather than
   merely disabled.
3. Enable one capability, implement it, and verify the result reflects reality
   — including the failure path, with the device unplugged or asleep.
4. Repeat. `exitToOriginalUi` should be implemented early, because it is the
   escape hatch for everything else.
5. Only once the set has been driven for a while by remote, with no crashes
   and a working exit, consider startup integration — and then only behind an
   explicit, documented, reversible opt-in.

## Python side

`laptop-manager/device_manager/registry.py` raises `NotImplementedError` for
`google-tv` and `sony-smart-tv`, with the reason attached. A new adapter
implements the `DeviceAdapter` protocol in `device_manager/base.py` — same
rules: declared capabilities, `OperationResult` everywhere, a `simulated`
flag, pre-flight storage checks before any copy, and no write that cannot be
undone.
