import { useRef, useState } from 'react';
import { callIfCapable } from '../adapters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FocusButton } from '../components/FocusButton';
import { useAppState } from '../hooks/useAppState';
import { ROOT_LAYER, useBackHandler, useFocusContext } from '../hooks/useFocus';
import { useEffect } from 'react';
import { readBlobText } from '../services/blobs';
import { backupFilename, buildBackup, downloadJson, parseBackup } from '../services/backup';
import { defaultConfig } from '../services/config';
import * as store from '../services/storage';
import styles from './Preferences.module.css';

const LAYER = 'preferences';

export function Preferences({ onBack }: { onBack: () => void }) {
  const { config, updateConfig, replaceConfig, collections, wallpapers, adapter, notify, refreshLibrary, iconUrls, refreshIcons, syncPublishedIcons } =
    useAppState();
  const { pushLayer, popLayer } = useFocusContext();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const iconInput = useRef<HTMLInputElement | null>(null);
  const [iconTarget, setIconTarget] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<ReturnType<typeof parseBackup> | null>(null);
  const [pendingReset, setPendingReset] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  /** Synchronous re-entry guard: a second OK can arrive before React re-renders the disabled button. */
  const importRunning = useRef(false);
  const [usage, setUsage] = useState<string>('—');
  const [startup, setStartup] = useState<string>('Checking…');

  useEffect(() => {
    pushLayer(LAYER, `${LAYER}:clock-format`);
    return () => popLayer(LAYER);
  }, [pushLayer, popLayer]);
  useBackHandler(LAYER, onBack);
  useBackHandler(ROOT_LAYER, onBack);

  useEffect(() => {
    void (async () => {
      const u = await store.estimateUsage();
      setUsage(
        u.usageBytes === null
          ? 'Not reported by this platform'
          : `${(u.usageBytes / 1048576).toFixed(1)} MB used${u.quotaBytes ? ` of ~${(u.quotaBytes / 1048576).toFixed(0)} MB available` : ''}`,
      );
      const s = await callIfCapable(adapter, 'startupIntegration', () => adapter.getStartupIntegrationStatus());
      setStartup(
        s.status === 'ok'
          ? s.value.note
          : 'Not available on this platform. The dashboard will not be set as the default home screen.',
      );
    })();
  }, [adapter, wallpapers.length]);

  const exportNow = () => {
    try {
      downloadJson(buildBackup(config, collections, wallpapers), backupFilename());
      notify('info', 'Backup exported. Wallpaper images are not included; export them from the laptop manager.');
    } catch {
      notify('error', 'The backup could not be exported.');
    }
  };

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readBlobText(file);
      const parsed = parseBackup(text);
      if (!parsed.ok) {
        notify('error', parsed.issues[0] ?? 'That file is not a valid backup.');
        return;
      }
      setPendingImport(parsed);
    } catch {
      notify('error', 'That file could not be read.');
    }
  };

  const applyImport = async () => {
    if (!pendingImport?.backup || importRunning.current) return;
    importRunning.current = true;
    setImportBusy(true);
    replaceConfig(pendingImport.backup.config);
    try {
      // Collections are additive: an import never deletes wallpapers already here.
      for (const c of pendingImport.backup.collections) {
        if (!collections.some((x) => x.id === c.id)) await store.putCollection(c);
      }
    } catch {
      notify('warn', 'Settings restored, but some collections could not be saved to this device.');
    }
    await refreshLibrary();
    const skipped = pendingImport.backup.wallpaperMeta.filter((m) => !wallpapers.some((w) => w.id === m.id)).length;
    notify(
      'info',
      skipped > 0
        ? `Settings restored. ${skipped} wallpaper record${skipped === 1 ? '' : 's'} in the backup have no image on this device.`
        : 'Settings restored.',
    );
    if (pendingImport.issues.length > 0) notify('warn', `Adjusted during import: ${pendingImport.issues[0]}`);
    setPendingImport(null);
    setImportBusy(false);
    importRunning.current = false;
  };

  const toggle = (label: string, id: string, value: string, onSelect: () => void, group: string) => (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <FocusButton id={`${LAYER}:${id}`} layer={LAYER} group={group} variant="chip" onSelect={onSelect}>
        {value}
      </FocusButton>
    </div>
  );

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>Dashboard Preferences</h1>
      <p className={styles.sub}>These settings belong to Personal TV. They never change anything on the television itself.</p>

      <div className={styles.columns}>
        <section className={styles.card}>
          <h2 className={styles.h2}>Clock</h2>
          {toggle('Format', 'clock-format', config.clock.format === '12h' ? '12-hour' : '24-hour', () =>
            updateConfig((c) => ({ ...c, clock: { ...c.clock, format: c.clock.format === '12h' ? '24h' : '12h' } })), 'clock')}
          {toggle('Date', 'clock-date', config.clock.showDate ? 'Shown' : 'Hidden', () =>
            updateConfig((c) => ({ ...c, clock: { ...c.clock, showDate: !c.clock.showDate } })), 'clock')}
          {toggle('Position', 'clock-position', config.clock.position, () =>
            updateConfig((c) => {
              const order = ['top-right', 'top-left', 'center'] as const;
              const next = order[(order.indexOf(c.clock.position) + 1) % order.length];
              return { ...c, clock: { ...c.clock, position: next } };
            }), 'clock')}
          {toggle('Size', 'clock-size', `${Math.round(config.clock.fontScale * 100)}%`, () =>
            updateConfig((c) => {
              const steps = [0.8, 1, 1.25, 1.5];
              const i = steps.findIndex((s) => Math.abs(s - c.clock.fontScale) < 0.01);
              return { ...c, clock: { ...c.clock, fontScale: steps[(i + 1) % steps.length] } };
            }), 'clock')}
        </section>

        <section className={styles.card}>
          <h2 className={styles.h2}>Screensaver</h2>
          {toggle('Screensaver', 'ss-enabled', config.screensaver.enabled ? 'On' : 'Off', () =>
            updateConfig((c) => ({ ...c, screensaver: { ...c.screensaver, enabled: !c.screensaver.enabled } })), 'ss')}
          {toggle('Starts after', 'ss-timeout', `${config.screensaver.timeoutMinutes} min`, () =>
            updateConfig((c) => {
              const steps = [2, 5, 10, 20, 30];
              const i = steps.indexOf(c.screensaver.timeoutMinutes);
              return { ...c, screensaver: { ...c.screensaver, timeoutMinutes: steps[(i + 1) % steps.length] } };
            }), 'ss')}
          {toggle('Dimming', 'ss-dim', `${Math.round(config.screensaver.dimOpacity * 100)}%`, () =>
            updateConfig((c) => {
              const steps = [0, 0.2, 0.35, 0.5, 0.7];
              const i = steps.findIndex((s) => Math.abs(s - c.screensaver.dimOpacity) < 0.01);
              return { ...c, screensaver: { ...c.screensaver, dimOpacity: steps[(i + 1) % steps.length] } };
            }), 'ss')}
        </section>

        <section className={styles.card}>
          <h2 className={styles.h2}>Weather</h2>
          <p className={styles.note}>
            {config.weather.latitude === null
              ? 'No location is configured, so the widget stays hidden. Set coordinates with the laptop manager, or import a configuration that contains them.'
              : `${config.weather.locationName ?? 'Location'} · ${config.weather.latitude.toFixed(2)}, ${config.weather.longitude?.toFixed(2)}`}
          </p>
          {toggle(
            'Widget',
            'weather-enabled',
            config.weather.enabled ? 'On' : 'Off',
            () => {
              if (config.weather.latitude === null) {
                notify('warn', 'Set a location before enabling the weather widget.');
                return;
              }
              updateConfig((c) => ({ ...c, weather: { ...c.weather, enabled: !c.weather.enabled } }));
            },
            'weather',
          )}
          {toggle('Units', 'weather-units', config.weather.units === 'metric' ? 'Celsius' : 'Fahrenheit', () =>
            updateConfig((c) => ({ ...c, weather: { ...c.weather, units: c.weather.units === 'metric' ? 'imperial' : 'metric' } })), 'weather')}
        </section>

        <section className={styles.card}>
          <h2 className={styles.h2}>Backup &amp; recovery</h2>
          <p className={styles.note}>Storage: {usage}</p>
          <div className={styles.actions}>
            <FocusButton id={`${LAYER}:export`} layer={LAYER} group="backup" variant="chip" onSelect={exportNow}>
              Export configuration
            </FocusButton>
            <FocusButton id={`${LAYER}:import`} layer={LAYER} group="backup" variant="chip" onSelect={() => fileInput.current?.click()}>
              Import configuration
            </FocusButton>
            <FocusButton id={`${LAYER}:reset`} layer={LAYER} group="backup" variant="ghost" onSelect={() => setPendingReset(true)}>
              Reset settings to defaults
            </FocusButton>
          </div>
        </section>

        <section className={styles.card}>
          <h2 className={styles.h2}>App icons</h2>
          <p className={styles.note}>
            No artwork ships with Personal TV. Each tile shows, in order of preference: the installed app&rsquo;s own icon
            read from the television, then an icon published for this installation by the laptop manager, then a file you
            set here, then a plain glyph.
          </p>
          <p className={styles.note}>
            Published icons are re-checked when the dashboard starts and every few hours after that, so a change at the
            source reaches this screen on its own. Reading icons from installed apps:{' '}
            {adapter.capabilities.readAppIcon ? 'supported' : 'not available on this platform yet'}.
          </p>
          <div className={styles.actions}>
            <FocusButton
              id={`${LAYER}:icon-sync`}
              layer={LAYER}
              group="icons"
              variant="chip"
              onSelect={() => void syncPublishedIcons(true)}
            >
              Check for icon updates now
            </FocusButton>
          </div>
          <div className={styles.iconList}>
            {config.shortcuts.map((s2) => (
              <div key={s2.id} className={styles.iconRow}>
                <span className={styles.iconPreview}>
                  {iconUrls[s2.id] ? <img src={iconUrls[s2.id]} alt="" className={styles.iconImg} /> : <span className={styles.iconNone}>—</span>}
                </span>
                <span className={styles.label}>{s2.label}</span>
                <FocusButton
                  id={`${LAYER}:icon-set-${s2.id}`}
                  layer={LAYER}
                  group="icons"
                  variant="ghost"
                  onSelect={() => {
                    setIconTarget(s2.id);
                    iconInput.current?.click();
                  }}
                >
                  {iconUrls[s2.id] ? 'Replace' : 'Set icon'}
                </FocusButton>
                {iconUrls[s2.id] && (
                  <FocusButton
                    id={`${LAYER}:icon-clear-${s2.id}`}
                    layer={LAYER}
                    group="icons"
                    variant="ghost"
                    onSelect={async () => {
                      await store.deleteIcon(s2.id);
                      await refreshIcons();
                      notify('info', `Removed the icon for ${s2.label}.`);
                    }}
                  >
                    Remove
                  </FocusButton>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className={styles.card}>
          <h2 className={styles.h2}>Platform</h2>
          <p className={styles.note}>
            Active adapter: <strong>{adapter.displayName}</strong>
            {!adapter.isReal && ' — every device action is simulated.'}
          </p>
          <p className={styles.note}>Startup integration: {startup}</p>
          <ul className={styles.caps}>
            {Object.entries(adapter.capabilities).map(([k, v]) => (
              <li key={k} className={v ? styles.capYes : styles.capNo}>
                {v ? '✓' : '✕'} {k}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className={styles.foot}>
        <FocusButton id={`${LAYER}:back`} layer={LAYER} group="foot" variant="chip" onSelect={onBack}>
          Back to dashboard
        </FocusButton>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void onImportFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <input
        ref={iconInput}
        type="file"
        accept={store.ACCEPTED_ICON_TYPES.join(',')}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !iconTarget) return;
          const res = await store.setIcon(iconTarget, file);
          if (!res.ok) notify('warn', res.error ?? 'That icon could not be saved.');
          else {
            await refreshIcons();
            notify('info', 'Icon updated.');
          }
          setIconTarget(null);
        }}
      />

      {pendingImport && (
        <ConfirmDialog
          layer="import-config"
          title="Replace current settings?"
          message={`This backup was created ${new Date(pendingImport.backup!.createdAt).toLocaleString()}. Your current settings will be replaced. Wallpaper images already on this device are kept.`}
          note={pendingImport.issues[0]}
          confirmLabel="Import"
          busy={importBusy}
          onCancel={() => setPendingImport(null)}
          onConfirm={applyImport}
        />
      )}

      {pendingReset && (
        <ConfirmDialog
          layer="reset-config"
          title="Reset settings?"
          message="Clock, screensaver, weather and slideshow settings return to their defaults. Your wallpapers are not deleted."
          confirmLabel="Reset"
          destructive
          onCancel={() => setPendingReset(false)}
          onConfirm={() => {
            replaceConfig(defaultConfig());
            setPendingReset(false);
            notify('info', 'Settings reset. Wallpapers were left untouched.');
          }}
        />
      )}
    </div>
  );
}
