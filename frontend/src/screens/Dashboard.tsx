import { ChevronLeft, ChevronRight, ImageIcon, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdapterResult, callIfCapable, LogicalAppId } from '../adapters';
import { Clock } from '../components/Clock';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FocusButton } from '../components/FocusButton';
import { QuickSettings } from '../components/QuickSettings';
import { Screensaver } from '../components/Screensaver';
import { ShortcutRail } from '../components/ShortcutRail';
import { WallpaperBackground } from '../components/WallpaperBackground';
import { WeatherWidget } from '../components/WeatherWidget';
import { useAppState } from '../hooks/useAppState';
import { ROOT_LAYER, useBackHandler, useFocusContext } from '../hooks/useFocus';
import { useIdle } from '../hooks/useIdle';
import { AppShortcutConfig } from '../types';
import styles from './Dashboard.module.css';

interface Props {
  onOpenWallpapers: () => void;
  onOpenPreferences: () => void;
  /** Open straight into the screensaver (config `startup: "screensaver"`, first launch only). */
  startInScreensaver?: boolean;
}

export function Dashboard({ onOpenWallpapers, onOpenPreferences, startInScreensaver = false }: Props) {
  const { config, adapter, currentUrl, notify, nextWallpaper, previousWallpaper, iconUrls } = useAppState();
  const [quickOpen, setQuickOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [exiting, setExiting] = useState(false);

  const overlayOpen = quickOpen || exitOpen;
  const { idle, wake } = useIdle(
    config.screensaver.timeoutMinutes * 60_000,
    config.screensaver.enabled && !overlayOpen,
    startInScreensaver,
  );

  // The screensaver unmounts the dashboard's controls, which drops focus.
  // Remember where it was and put it back on wake, so the viewer returns to
  // the tile they left rather than the first one on screen.
  const { focusId, focus } = useFocusContext();
  const resumeFocusId = useRef<string | null>(null);
  useEffect(() => {
    if (!idle && focusId) resumeFocusId.current = focusId;
  }, [idle, focusId]);
  useEffect(() => {
    if (idle || !resumeFocusId.current) return;
    focus(resumeFocusId.current);
  }, [idle, focus]);

  // Back on the dashboard itself does nothing destructive: it is not an exit.
  useBackHandler(ROOT_LAYER, () => notify('info', 'Use “Return to Normal TV UI” to leave Personal TV.'));

  const report = useCallback(
    (result: AdapterResult<unknown>, action: string) => {
      if (result.status === 'ok') {
        notify('info', result.simulated ? `Simulated: ${action}. Nothing was sent to a TV.` : `${action}.`);
      } else if (result.status === 'unsupported') {
        notify('warn', result.message);
      } else {
        notify('error', `${action} failed: ${result.message}`);
      }
    },
    [notify],
  );

  const activate = useCallback(
    async (s: AppShortcutConfig) => {
      if (s.kind === 'settings') {
        setQuickOpen(true);
        return;
      }
      if (s.kind === 'hdmi') {
        if (!adapter.capabilities.switchHdmi) {
          notify('warn', `${adapter.displayName} cannot switch inputs yet. Use the TV remote’s input button.`);
          return;
        }
        report(await adapter.switchHdmi(s.hdmiPort ?? 1), `Switch to ${s.label}`);
        return;
      }
      if (!adapter.capabilities.launchApp) {
        notify('warn', `${adapter.displayName} cannot launch apps yet. ${s.label} must be opened from the TV’s own home screen.`);
        return;
      }
      report(await adapter.launchApp(s.appId as LogicalAppId), `Launch ${s.label}`);
    },
    [adapter, notify, report],
  );

  const confirmExit = useCallback(async () => {
    setExiting(true);
    const res = await callIfCapable(adapter, 'exitToOriginalUi', () => adapter.exitToOriginalUi());
    setExiting(false);
    setExitOpen(false);
    if (res.status === 'ok' && res.simulated) {
      notify('info', 'Development mode: the exit was simulated. On a real TV this returns to the Sony interface.');
    } else if (res.status === 'ok') {
      notify('info', 'Returning to the Sony interface…');
    } else if (res.status === 'unsupported') {
      notify('warn', `${res.message} Use the TV remote’s Home button to leave Personal TV.`);
    } else {
      notify('error', `Could not return to the TV interface: ${res.message}`);
    }
  }, [adapter, notify]);

  if (idle && config.screensaver.enabled) {
    return <Screensaver config={config} url={currentUrl} onDismiss={wake} />;
  }

  const position = config.clock.position;
  const clock = (
    <Clock
      format={config.clock.format}
      showDate={config.clock.showDate}
      fontScale={config.clock.fontScale}
      align={position === 'top-right' ? 'right' : 'left'}
    />
  );
  const icon = { size: 'calc(30 * var(--u))', strokeWidth: 1.6 };

  return (
    <div className={styles.root}>
      <WallpaperBackground url={currentUrl} fit={config.wallpaper.fit} transition={config.wallpaper.transition} />

      {/* Clock in a corner if asked; weather takes the other top corner. */}
      {position !== 'center' && (
        <header className={position === 'top-left' ? styles.topLeft : styles.topRight}>{clock}</header>
      )}
      <div className={position === 'top-right' ? styles.topLeft : styles.topRight}>
        <WeatherWidget config={config.weather} />
      </div>

      <main className={styles.stage}>
        {position === 'center' && <header>{clock}</header>}
        <ShortcutRail shortcuts={config.shortcuts} onActivate={activate} iconUrls={iconUrls} />
      </main>

      <footer className={styles.bottomLeft}>
        <FocusButton id="nav:wallpapers" group="bottom" variant="ghost" className={styles.corner} ariaLabel="Change / Add Wallpaper" onSelect={onOpenWallpapers}>
          <ImageIcon {...icon} />
          <span className={styles.cornerLabel}>Change / Add Wallpaper</span>
        </FocusButton>
        <FocusButton id="nav:prev" group="bottom" variant="ghost" className={styles.corner} ariaLabel="Previous wallpaper" onSelect={previousWallpaper}>
          <ChevronLeft {...icon} />
          <span className={styles.cornerLabel}>Previous</span>
        </FocusButton>
        <FocusButton id="nav:next" group="bottom" variant="ghost" className={styles.corner} ariaLabel="Next wallpaper" onSelect={nextWallpaper}>
          <ChevronRight {...icon} />
          <span className={styles.cornerLabel}>Next</span>
        </FocusButton>
      </footer>
      <div className={styles.bottomRight}>
        <FocusButton id="nav:exit" group="bottom" variant="ghost" className={styles.corner} ariaLabel="Return to Normal TV UI" onSelect={() => setExitOpen(true)}>
          <Undo2 {...icon} />
          <span className={styles.cornerLabel}>Return to Normal TV UI</span>
        </FocusButton>
      </div>

      {quickOpen && <QuickSettings adapter={adapter} onClose={() => setQuickOpen(false)} onOpenPreferences={() => { setQuickOpen(false); onOpenPreferences(); }} notify={notify} />}

      {exitOpen && (
        <ConfirmDialog
          layer="exit-dialog"
          title="Leave Personal TV?"
          message="You are about to return to the original Sony TV interface."
          note={
            adapter.isReal
              ? undefined
              : 'Development mode: this will be simulated. Nothing is uninstalled and no wallpapers or settings are removed.'
          }
          cancelLabel="Cancel"
          confirmLabel="Confirm Exit"
          busy={exiting}
          onCancel={() => setExitOpen(false)}
          onConfirm={confirmExit}
        />
      )}
    </div>
  );
}
