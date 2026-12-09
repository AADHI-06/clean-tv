/**
 * Platform abstraction layer.
 *
 * Every operation that touches the television is declared here and nowhere
 * else. The dashboard never calls a device API directly.
 *
 * Two hard rules, enforced by the shape of these types:
 *  1. Nothing is attempted without first checking `capabilities`.
 *  2. No operation returns a bare `void`. Every call resolves to an
 *     `AdapterResult` that states what actually happened, so the UI can never
 *     report a success that did not occur.
 */

export type CapabilityKey =
  | 'launchApp'
  | 'readAppIcon'
  | 'switchHdmi'
  | 'openSystemSettings'
  | 'setVolume'
  | 'readVolume'
  | 'setBrightness'
  | 'readBrightness'
  | 'readNetworkStatus'
  | 'sleepTimer'
  | 'exitToOriginalUi'
  | 'deviceInfo'
  | 'startupIntegration';

export type CapabilityMap = Record<CapabilityKey, boolean>;

export type AdapterResult<T = void> =
  | { status: 'ok'; value: T; simulated: boolean }
  | { status: 'unsupported'; capability: CapabilityKey; message: string }
  | { status: 'error'; message: string; cause?: unknown };

export interface DeviceInfo {
  platformId: string;
  /** Human label shown in Settings. */
  platformName: string;
  model: string | null;
  osVersion: string | null;
  /** True when values are invented for development. */
  simulated: boolean;
}

export interface NetworkStatus {
  online: boolean;
  /** null when the platform cannot report the transport. */
  transport: 'wifi' | 'ethernet' | 'unknown' | null;
  ssid: string | null;
}

/**
 * Logical app ids. Mapping a logical id to a package name, intent or deep
 * link is the adapter's job, because it differs per platform and per model.
 */
export type LogicalAppId =
  | 'youtube'
  | 'disney-hotstar'
  | 'netflix'
  | 'prime-video'
  | 'play-store';

export interface PlatformAdapter {
  readonly id: string;
  readonly displayName: string;
  /**
   * True when this adapter talks to real hardware. False means every result
   * it returns is marked `simulated` and the UI must say so.
   */
  readonly isReal: boolean;

  /** Resolve once at startup; never throws. */
  init(): Promise<void>;
  readonly capabilities: CapabilityMap;

  getDeviceInfo(): Promise<AdapterResult<DeviceInfo>>;
  launchApp(appId: LogicalAppId): Promise<AdapterResult>;
  /**
   * The installed app's own icon, as the platform holds it. This is the only
   * route by which official artwork enters the dashboard automatically: the
   * project ships no brand assets, and no adapter fabricates one. Anything
   * else is supplied by the user from their own files.
   */
  getAppIcon(appId: LogicalAppId): Promise<AdapterResult<Blob>>;
  switchHdmi(port: number): Promise<AdapterResult>;
  openSystemSettings(): Promise<AdapterResult>;

  getVolume(): Promise<AdapterResult<number>>;
  setVolume(level: number): Promise<AdapterResult<number>>;
  getBrightness(): Promise<AdapterResult<number>>;
  setBrightness(level: number): Promise<AdapterResult<number>>;
  getNetworkStatus(): Promise<AdapterResult<NetworkStatus>>;
  setSleepTimer(minutes: number | null): Promise<AdapterResult<number | null>>;

  /** Returns to the manufacturer interface. Never uninstalls or deletes. */
  exitToOriginalUi(): Promise<AdapterResult>;

  /** Reports whether the dashboard can be registered as a startup target. */
  getStartupIntegrationStatus(): Promise<
    AdapterResult<{ supported: boolean; enabled: boolean; note: string }>
  >;
}

export function unsupported(
  capability: CapabilityKey,
  platformName: string,
): AdapterResult<never> {
  return {
    status: 'unsupported',
    capability,
    message: `${platformName} does not support "${capability}" yet.`,
  };
}

/**
 * Runs an adapter call only when its capability is declared, and turns a
 * thrown exception into an `error` result. Callers therefore get one of the
 * three honest outcomes in every case: the call is never attempted on an
 * adapter that has not declared it, and a crash inside an adapter cannot
 * leave the UI waiting on a promise that never settles cleanly.
 */
export async function callIfCapable<T>(
  adapter: Pick<PlatformAdapter, 'capabilities' | 'displayName'>,
  capability: CapabilityKey,
  call: () => Promise<AdapterResult<T>>,
): Promise<AdapterResult<T>> {
  if (!adapter.capabilities[capability]) return unsupported(capability, adapter.displayName);
  try {
    return await call();
  } catch (cause) {
    return {
      status: 'error',
      message: cause instanceof Error && cause.message ? cause.message : 'The platform reported an unexpected failure.',
      cause,
    };
  }
}

export const NO_CAPABILITIES: CapabilityMap = {
  launchApp: false,
  readAppIcon: false,
  switchHdmi: false,
  openSystemSettings: false,
  setVolume: false,
  readVolume: false,
  setBrightness: false,
  readBrightness: false,
  readNetworkStatus: false,
  sleepTimer: false,
  exitToOriginalUi: false,
  deviceInfo: false,
  startupIntegration: false,
};
