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
 * Sony proprietary Smart TV integration placeholder.
 *
 * INTENTIONALLY INERT. Sony's non-Android sets (Linux-based "Smart TV" and
 * older Opera-based firmware) differ widely by year and region. No API is
 * assumed here, and none is invented.
 *
 * ── Integration notes ─────────────────────────────────────────────────────
 * Some Sony sets expose a local network service (IP Control / REST, usually
 * on port 80 under /sony/*, gated by a pre-shared key or pairing) and some
 * do not. Availability, the exact service list and whether app launch or
 * input switching are included all depend on the model and firmware. All of
 * that has to be read off the actual set before a line of it is coded.
 *
 * Checklist before any of this is implemented:
 *   [ ] Exact model number, region, and firmware version.
 *   [ ] Whether the set can run a third-party web app at all, and how it is
 *       loaded (there may be no sideloading path, in which case the
 *       dashboard runs on an attached device instead of on the TV).
 *   [ ] Whether a local control service is present, and its auth model.
 *   [ ] The supported service/method list as reported BY THE SET, not from
 *       documentation for a different model.
 *   [ ] A confirmed, reversible way back to the manufacturer interface.
 *
 * Explicitly out of scope: firmware modification, bootloader or recovery
 * changes, removing system software, or any irreversible device change.
 */
export class SonySmartTVAdapter implements PlatformAdapter {
  readonly id = 'sony-smart-tv';
  readonly displayName = 'Sony Smart TV (not yet integrated)';
  readonly isReal = false;

  /** Stays all-false until a verified native bridge reports otherwise. */
  readonly capabilities: CapabilityMap = { ...NO_CAPABILITIES };

  /** The native host would inject this. Absent in a plain browser. */
  private get bridge(): unknown {
    return (globalThis as Record<string, unknown>)['PersonalTVSonyHost'] ?? null;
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
