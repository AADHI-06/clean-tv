import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createAdapter, PlatformAdapter } from '../adapters';
import { loadConfig, saveConfig } from '../services/config';
import { ICON_SYNC_INTERVAL_MS, readIconManifest, syncIcons } from '../services/iconFeed';
import { Playlist } from '../services/playlist';
import * as store from '../services/storage';
import { AppConfig, Collection, WallpaperMeta } from '../types';

export interface Notice {
  id: number;
  tone: 'info' | 'warn' | 'error';
  text: string;
}

interface AppStateValue {
  config: AppConfig;
  updateConfig: (patch: (c: AppConfig) => AppConfig) => void;
  replaceConfig: (c: AppConfig) => void;
  adapter: PlatformAdapter;

  collections: Collection[];
  wallpapers: WallpaperMeta[];
  currentWallpaper: WallpaperMeta | null;
  currentUrl: string | null;
  wallpaperError: string | null;
  storageReady: boolean;

  /** Shortcut id -> object URL of its icon. Empty when none is available. */
  iconUrls: Record<string, string>;
  refreshIcons: () => Promise<void>;
  /** Pulls any icon the publisher has changed. Returns a short summary. */
  syncPublishedIcons: (announce?: boolean) => Promise<string | null>;

  nextWallpaper: () => void;
  previousWallpaper: () => void;
  togglePause: () => void;
  refreshLibrary: () => Promise<void>;

  notices: Notice[];
  notify: (tone: Notice['tone'], text: string) => void;
  dismissNotice: (id: number) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const adapter = useMemo(() => createAdapter(), []);
  const initial = useMemo(() => loadConfig(), []);
  const [config, setConfig] = useState<AppConfig>(initial.config);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [wallpapers, setWallpapers] = useState<WallpaperMeta[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(initial.config.wallpaper.lastWallpaperId);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [iconUrls, setIconUrls] = useState<Record<string, string>>({});
  const iconUrlsRef = useRef<Record<string, string>>({});
  iconUrlsRef.current = iconUrls;
  const noticeSeq = useRef(1);

  const notify = useCallback((tone: Notice['tone'], text: string) => {
    const id = noticeSeq.current++;
    setNotices((n) => [...n.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 6000);
  }, []);
  const dismissNotice = useCallback((id: number) => setNotices((n) => n.filter((x) => x.id !== id)), []);

  const playlist = useRef<Playlist>(new Playlist([], initial.config.wallpaper.mode));
  /** Consecutive wallpapers found missing from storage. Bounds the skip-forward
   *  so a library whose images are all gone does not spin through IndexedDB. */
  const missingStreak = useRef(0);

  useEffect(() => {
    void adapter.init();
  }, [adapter]);

  useEffect(() => {
    if (initial.issues.length > 0) {
      notify('warn', `Configuration repaired: ${initial.issues[0]}`);
    }
  }, [initial.issues, notify]);

  // Persist config on every change. A failure is surfaced, not swallowed.
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    if (!saveConfig(config)) notify('error', 'Settings could not be saved to this device.');
  }, [config, notify]);

  const refreshLibrary = useCallback(async () => {
    try {
      const [cols, metas] = await Promise.all([store.ensureCollections(), store.listWallpapers()]);
      setCollections(cols);
      setWallpapers(metas);
      setStorageReady(true);
    } catch {
      setStorageReady(false);
      notify('error', 'Wallpaper storage is unavailable; the dashboard is running without a library.');
    }
  }, [notify]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  // Keep the playlist in step with the active collection and mode.
  const activeCollectionId = config.wallpaper.activeCollectionId;
  const visible = useMemo(
    () => (activeCollectionId ? wallpapers.filter((w) => w.collectionId === activeCollectionId) : wallpapers),
    [wallpapers, activeCollectionId],
  );

  useEffect(() => {
    playlist.current.setMode(config.wallpaper.mode);
  }, [config.wallpaper.mode]);

  useEffect(() => {
    missingStreak.current = 0;
    playlist.current.setItems(visible.map((w) => w.id));
    const wanted = currentId && visible.some((w) => w.id === currentId) ? currentId : playlist.current.currentId();
    if (wanted && wanted !== currentId) setCurrentId(wanted);
    if (wanted) playlist.current.jumpTo(wanted);
    if (!wanted) setCurrentId(null);
    // currentId intentionally omitted: this effect reacts to library changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Load the current image, release the previous object URL.
  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | null = null;
    if (!currentId) {
      setCurrentUrl(null);
      return;
    }
    (async () => {
      try {
        const loaded = await store.loadWallpaperUrl(currentId);
        if (cancelled) {
          loaded?.release();
          return;
        }
        if (!loaded) {
          missingStreak.current += 1;
          if (missingStreak.current >= Math.max(1, playlist.current.size())) {
            // Every wallpaper has been tried and none could be read: stop
            // here instead of cycling forever. The next library change or
            // rotation tick tries again.
            setWallpaperError('None of the stored wallpapers could be read.');
            setCurrentUrl(null);
            return;
          }
          setWallpaperError('This wallpaper is missing from storage and was skipped.');
          // Skip forward rather than sitting on a broken image.
          const next = playlist.current.next();
          if (next && next !== currentId) setCurrentId(next);
          else setCurrentUrl(null);
          return;
        }
        release = loaded.release;
        missingStreak.current = 0;
        setWallpaperError(null);
        setCurrentUrl(loaded.url);
      } catch {
        if (!cancelled) setWallpaperError('This wallpaper could not be read.');
      }
    })();
    return () => {
      cancelled = true;
      // Release one frame later so the outgoing image can finish fading.
      if (release) window.setTimeout(release, 1200);
    };
  }, [currentId]);

  // Remember the last wallpaper across restarts.
  useEffect(() => {
    if (!currentId || currentId === config.wallpaper.lastWallpaperId) return;
    setConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, lastWallpaperId: currentId } }));
  }, [currentId, config.wallpaper.lastWallpaperId]);

  /**
   * Resolves an icon per shortcut. The platform's own copy of the installed
   * app's icon wins when the adapter can read one; otherwise a file the user
   * supplied is used; otherwise the rail falls back to a generic glyph. No
   * artwork is bundled with the project and none is invented.
   */
  const refreshIcons = useCallback(async () => {
    const next: Record<string, string> = {};
    try {
      const stored = new Set(await store.listIconIds());
      for (const shortcut of config.shortcuts) {
        let blob: Blob | null = null;
        if (shortcut.kind === 'app' && shortcut.appId && adapter.capabilities.readAppIcon) {
          const res = await adapter.getAppIcon(shortcut.appId as never);
          if (res.status === 'ok') blob = res.value;
        }
        if (!blob && stored.has(shortcut.id)) blob = await store.getIconBlob(shortcut.id);
        if (blob) next[shortcut.id] = URL.createObjectURL(blob);
      }
    } catch {
      // An icon failure must never stop the dashboard from drawing.
    }
    const previous = iconUrlsRef.current;
    setIconUrls(next);
    window.setTimeout(() => Object.values(previous).forEach((u) => URL.revokeObjectURL(u)), 1000);
  }, [adapter, config.shortcuts]);

  useEffect(() => {
    void refreshIcons();
  }, [refreshIcons]);

  /**
   * Checks the published icon manifest and pulls anything whose hash moved.
   * This is what makes an application's own redesign reach the television.
   */
  const syncPublishedIcons = useCallback(
    async (announce = false): Promise<string | null> => {
      const res = await readIconManifest();
      if (res.status === 'absent') {
        if (announce) notify('info', 'No published icon set was found for this installation.');
        return null;
      }
      if (res.status === 'error') {
        if (announce) notify('warn', res.message);
        return null;
      }
      const summary = await syncIcons(res.manifest);
      if (summary.updated.length > 0) await refreshIcons();
      const text =
        summary.updated.length > 0
          ? `Updated ${summary.updated.length} icon${summary.updated.length === 1 ? '' : 's'}.`
          : 'Icons are already up to date.';
      if (announce || summary.updated.length > 0) {
        notify(summary.failed.length > 0 ? 'warn' : 'info', text);
        if (summary.failed.length > 0) notify('warn', summary.failed[0]);
      }
      return text;
    },
    [notify, refreshIcons],
  );

  // On boot, then rarely. Icons change seldom; a redesign is picked up at the
  // next check or whenever the user asks for one in Preferences.
  useEffect(() => {
    void syncPublishedIcons(false);
    const t = window.setInterval(() => void syncPublishedIcons(false), ICON_SYNC_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [syncPublishedIcons]);

  const nextWallpaper = useCallback(() => {
    const id = playlist.current.next();
    if (id) setCurrentId(id);
  }, []);
  const previousWallpaper = useCallback(() => {
    const id = playlist.current.previous();
    if (id) setCurrentId(id);
  }, []);

  // Rotation timer.
  const paused = config.wallpaper.paused;
  const intervalMinutes = config.wallpaper.intervalMinutes;
  useEffect(() => {
    if (paused || visible.length < 2) return;
    const ms = Math.max(1, intervalMinutes) * 60_000;
    const t = window.setInterval(() => nextWallpaper(), ms);
    return () => window.clearInterval(t);
  }, [paused, intervalMinutes, visible.length, nextWallpaper]);

  const updateConfig = useCallback((patch: (c: AppConfig) => AppConfig) => setConfig((c) => patch(c)), []);
  const replaceConfig = useCallback((c: AppConfig) => setConfig(c), []);
  const togglePause = useCallback(
    () => setConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, paused: !c.wallpaper.paused } })),
    [],
  );

  const currentWallpaper = useMemo(
    () => visible.find((w) => w.id === currentId) ?? null,
    [visible, currentId],
  );

  const value: AppStateValue = {
    config,
    updateConfig,
    replaceConfig,
    adapter,
    collections,
    wallpapers,
    currentWallpaper,
    currentUrl,
    wallpaperError,
    storageReady,
    iconUrls,
    refreshIcons,
    syncPublishedIcons,
    nextWallpaper,
    previousWallpaper,
    togglePause,
    refreshLibrary,
    notices,
    notify,
    dismissNotice,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside <AppStateProvider>');
  return ctx;
}
