import {
  AdapterResult,
  CapabilityMap,
  DeviceInfo,
  LogicalAppId,
  NetworkStatus,
  NO_CAPABILITIES,
  PlatformAdapter,
  unsupported,
} from './types';

/**
 * Google TV integration placeholder.
 *
 * INTENTIONALLY INERT. Every capability is false and every method reports
 * `unsupported`, because the target model and OS version have not been
 * verified. Nothing here guesses at an API.
 *
 * ── Integration notes for whoever wires this up ────────────────────────────
 * The web dashboard cannot launch apps or switch inputs from a browser
 * sandbox. A Google TV build needs a thin native host (e.g. a WebView or
 * Trusted Web Activity wrapper) that exposes a JS bridge. Fill in the
 * `bridge` lookup below once that host exists.
 *
 * Checklist before any of this is implemented:
 *   [ ] Exact model number and Android TV / Google TV OS version.
 *   [ ] Whether a sideloaded host app is permitted on the device.
 *   [ ] Package names or deep links for each app on that firmware.
 *   [ ] Whether input switching is exposed at all (on many sets it is not;
 *       the CEC/input APIs are privileged or absent).
 *   [ ] Whether a HOME intent to the manufacturer launcher is reachable —
 *       this is the exit path and must be confirmed before shipping.
 *
 * Explicitly out of scope: rooting, firmware changes, removing or disabling
 * system packages, ADB debloating, silently becoming the default launcher.
 */
export class GoogleTVAdapter implements PlatformAdapter {
  readonly id = 'google-tv';
  readonly displayName = 'Google TV (not yet integrated)';
  readonly isReal = false;

  /** Stays all-false until a verified native bridge reports otherwise. */
  readonly capabilities: CapabilityMap = { ...NO_CAPABILITIES };

  /** The native host would inject this. Absent in a plain browser. */
  private get bridge(): unknown {
    return (globalThis as Record<string, unknown>)['PersonalTVHost'] ?? null;
  }

  /** True only when a native host has injected itself. Never acted upon
   *  yet: capabilities stay false until the host contract is agreed. */
  private hostPresent = false;

  async init(): Promise<void> {
    // Deliberately does not probe the device. Probing requires a confirmed
    // host contract; guessing at one risks firing unintended intents. The
    // only thing recorded here is whether a host object exists at all.
    this.hostPresent = this.bridge !== null;
    if (this.hostPresent) {
      // eslint-disable-next-line no-console
      console.info(`[PersonalTV] A native host was detected for ${this.displayName}, but no capabilities are enabled until the integration is implemented and the TV model verified.`);
    }
  }

  private no<T = never>(cap: keyof CapabilityMap): AdapterResult<T> {
    return unsupported(cap, this.displayName) as AdapterResult<T>;
  }

  async getDeviceInfo(): Promise<AdapterResult<DeviceInfo>> {
    return this.no('deviceInfo');
  }
  async launchApp(_appId: LogicalAppId): Promise<AdapterResult> {
    return this.no('launchApp');
  }
  async getAppIcon(_appId: LogicalAppId): Promise<AdapterResult<Blob>> {
    return this.no('readAppIcon');
  }
  async switchHdmi(_port: number): Promise<AdapterResult> {
    return this.no('switchHdmi');
  }
  async openSystemSettings(): Promise<AdapterResult> {
    return this.no('openSystemSettings');
  }
  async getVolume(): Promise<AdapterResult<number>> {
    return this.no('readVolume');
  }
  async setVolume(_level: number): Promise<AdapterResult<number>> {
    return this.no('setVolume');
  }
  async getBrightness(): Promise<AdapterResult<number>> {
    return this.no('readBrightness');
  }
  async setBrightness(_level: number): Promise<AdapterResult<number>> {
    return this.no('setBrightness');
  }
  async getNetworkStatus(): Promise<AdapterResult<NetworkStatus>> {
    return this.no('readNetworkStatus');
  }
  async setSleepTimer(_m: number | null): Promise<AdapterResult<number | null>> {
    return this.no('sleepTimer');
  }
  async exitToOriginalUi(): Promise<AdapterResult> {
    return this.no('exitToOriginalUi');
  }
  async getStartupIntegrationStatus(): Promise<
    AdapterResult<{ supported: boolean; enabled: boolean; note: string }>
  > {
    return this.no('startupIntegration');
  }
}
