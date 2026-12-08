import {
  AdapterResult,
  CapabilityMap,
  DeviceInfo,
  LogicalAppId,
  NetworkStatus,
  PlatformAdapter,
  unsupported,
} from './types';

/**
 * Development adapter. Holds state in memory and marks every result
 * `simulated: true`. It never claims to have changed anything on a TV.
 */
export class MockPlatformAdapter implements PlatformAdapter {
  readonly id = 'mock';
  readonly displayName = 'Development (mock device)';
  readonly isReal = false;

  readonly capabilities: CapabilityMap = {
    launchApp: true,
    // There are no installed apps behind a mock device, and inventing an
    // icon would be exactly the kind of fake success this adapter must not
    // produce. Icons come from the user's own files until hardware exists.
    readAppIcon: false,
    switchHdmi: true,
    openSystemSettings: true,
    setVolume: true,
    readVolume: true,
    setBrightness: true,
    readBrightness: true,
    readNetworkStatus: true,
    sleepTimer: true,
    exitToOriginalUi: true,
    deviceInfo: true,
    startupIntegration: false,
  };

  private volume = 18;
  private brightness = 60;
  private sleepTimer: number | null = null;
  /** Observable log so the UI can show what a real device *would* receive. */
  readonly log: string[] = [];

  async init(): Promise<void> {
    /* nothing to connect to */
  }

  private ok<T>(value: T, entry: string): AdapterResult<T> {
    this.log.push(`${new Date().toISOString()} ${entry}`);
    if (this.log.length > 200) this.log.shift();
    return { status: 'ok', value, simulated: true };
  }

  async getDeviceInfo(): Promise<AdapterResult<DeviceInfo>> {
    return this.ok(
      {
        platformId: this.id,
        platformName: this.displayName,
        model: null,
        osVersion: null,
        simulated: true,
      },
      'getDeviceInfo()',
    );
  }

  async launchApp(appId: LogicalAppId): Promise<AdapterResult> {
    return this.ok(undefined, `launchApp(${appId})`);
  }

  async getAppIcon(_appId: LogicalAppId): Promise<AdapterResult<Blob>> {
    return unsupported('readAppIcon', this.displayName);
  }

  async switchHdmi(port: number): Promise<AdapterResult> {
    return this.ok(undefined, `switchHdmi(${port})`);
  }

  async openSystemSettings(): Promise<AdapterResult> {
    return this.ok(undefined, 'openSystemSettings()');
  }

  async getVolume(): Promise<AdapterResult<number>> {
    return this.ok(this.volume, 'getVolume()');
  }

  async setVolume(level: number): Promise<AdapterResult<number>> {
    this.volume = clamp(level, 0, 100);
    return this.ok(this.volume, `setVolume(${this.volume})`);
  }

  async getBrightness(): Promise<AdapterResult<number>> {
    return this.ok(this.brightness, 'getBrightness()');
  }

  async setBrightness(level: number): Promise<AdapterResult<number>> {
    this.brightness = clamp(level, 0, 100);
    return this.ok(this.brightness, `setBrightness(${this.brightness})`);
  }

  async getNetworkStatus(): Promise<AdapterResult<NetworkStatus>> {
    const online =
      typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    return this.ok(
      { online, transport: 'unknown', ssid: null },
      'getNetworkStatus()',
    );
  }

  async setSleepTimer(minutes: number | null): Promise<AdapterResult<number | null>> {
    this.sleepTimer = minutes === null ? null : clamp(minutes, 1, 480);
    return this.ok(this.sleepTimer, `setSleepTimer(${this.sleepTimer})`);
  }

  async exitToOriginalUi(): Promise<AdapterResult> {
    return this.ok(undefined, 'exitToOriginalUi()');
  }

  async getStartupIntegrationStatus(): Promise<
    AdapterResult<{ supported: boolean; enabled: boolean; note: string }>
  > {
    return this.ok(
      {
        supported: false,
        enabled: false,
        note:
          'Startup/launcher integration is never enabled automatically. It requires a verified TV model and explicit approval.',
      },
      'getStartupIntegrationStatus()',
    );
  }
}

function clamp(n: number, lo: number, hi: number): number {
  if (Number.isNaN(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}
