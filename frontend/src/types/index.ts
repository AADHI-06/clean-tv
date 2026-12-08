/** Core domain types for Personal TV. */

export type SlideshowMode = 'sequential' | 'shuffle';
export type TransitionKind = 'fade' | 'none';
export type ClockFormat = '12h' | '24h';
export type ClockPosition = 'top-right' | 'top-left' | 'center';
export type ImageFit = 'fill' | 'fit';
export type StartupScreen = 'dashboard' | 'screensaver';

export interface WallpaperMeta {
  id: string;
  name: string;
  collectionId: string;
  mimeType: string;
  /** Bytes of the stored original. */
  size: number;
  width: number;
  height: number;
  addedAt: number;
  /** Set when the image came from a published laptop library, so the same
   *  file is not imported twice. Absent for images added by hand. */
  source?: string;
}

export interface Collection {
  id: string;
  name: string;
  /** Built-in collections cannot be deleted, only emptied. */
  builtIn: boolean;
}

export interface WeatherConfig {
  enabled: boolean;
  /** Free-form place name shown in the UI. */
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
  units: 'metric' | 'imperial';
  refreshMinutes: number;
}

export interface AppShortcutConfig {
  id: string;
  label: string;
  /** Logical kind resolved by the platform adapter. */
  kind: 'app' | 'hdmi' | 'settings';
  /** For kind==='app': a logical app id the adapter maps to a package/deep link. */
  appId?: string;
  /** For kind==='hdmi': 1-based HDMI port index. */
  hdmiPort?: number;
  enabled: boolean;
}

export interface AppConfig {
  version: number;
  wallpaper: {
    intervalMinutes: number;
    mode: SlideshowMode;
    transition: TransitionKind;
    fit: ImageFit;
    activeCollectionId: string | null;
    lastWallpaperId: string | null;
    paused: boolean;
  };
  clock: {
    format: ClockFormat;
    showDate: boolean;
    position: ClockPosition;
    fontScale: number; // 0.6 .. 2.0
  };
  weather: WeatherConfig;
  screensaver: {
    enabled: boolean;
    timeoutMinutes: number;
    dimOpacity: number; // 0..0.8
  };
  theme: 'dark';
  startup: StartupScreen;
  shortcuts: AppShortcutConfig[];
  greetingName: string | null;
  /** Developer/mock mode banner. Forced true while no real adapter is active. */
  showMockBanner: boolean;
}

export interface ConfigBackup {
  kind: 'personal-tv-backup';
  backupVersion: 1;
  createdAt: string;
  config: AppConfig;
  collections: Collection[];
  wallpaperMeta: WallpaperMeta[];
}
