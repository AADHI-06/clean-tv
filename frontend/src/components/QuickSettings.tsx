import { Monitor, Moon, Settings2, Sliders, Sun, Volume2, Wifi, WifiOff } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AdapterResult, CapabilityKey, PlatformAdapter } from '../adapters';
import { useBackHandler, useFocusContext } from '../hooks/useFocus';
import { FocusButton } from './FocusButton';
import styles from './QuickSettings.module.css';

const LAYER = 'quick-settings';

interface Props {
  adapter: PlatformAdapter;
  onClose: () => void;
  onOpenPreferences: () => void;
  notify: (tone: 'info' | 'warn' | 'error', text: string) => void;
}

interface Reading {
  volume: number | null;
  brightness: number | null;
  network: { online: boolean; transport: string | null } | null;
  simulated: boolean;
}

/**
 * Quick settings. Every control is gated on the adapter's declared
 * capability: an unsupported control is shown disabled with the reason, and
 * no slider ever implies it moved something it did not.
 */
export function QuickSettings({ adapter, onClose, onOpenPreferences, notify }: Props) {
  const { pushLayer, popLayer } = useFocusContext();
  const [reading, setReading] = useState<Reading>({ volume: null, brightness: null, network: null, simulated: !adapter.isReal });
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);

  useEffect(() => {
    pushLayer(LAYER, `${LAYER}:volume-down`);
    return () => popLayer(LAYER);
  }, [pushLayer, popLayer]);

  useBackHandler(LAYER, onClose);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [v, b, n] = await Promise.all([
        adapter.capabilities.readVolume ? adapter.getVolume() : null,
        adapter.capabilities.readBrightness ? adapter.getBrightness() : null,
        adapter.capabilities.readNetworkStatus ? adapter.getNetworkStatus() : null,
      ]);
      if (!alive) return;
      setReading({
        volume: v?.status === 'ok' ? v.value : null,
        brightness: b?.status === 'ok' ? b.value : null,
        network: n?.status === 'ok' ? { online: n.value.online, transport: n.value.transport } : null,
        simulated: !adapter.isReal,
      });
    })();
    return () => {
      alive = false;
    };
  }, [adapter]);

  const report = (result: AdapterResult<unknown>, action: string) => {
    if (result.status === 'ok') {
      notify('info', result.simulated ? `Simulated only: ${action} was not sent to a TV.` : `${action} applied.`);
      return true;
    }
    if (result.status === 'unsupported') notify('warn', result.message);
    else notify('error', `${action} failed: ${result.message}`);
    return false;
  };

  const step = async (kind: 'volume' | 'brightness', delta: number) => {
    const cap: CapabilityKey = kind === 'volume' ? 'setVolume' : 'setBrightness';
    if (!adapter.capabilities[cap]) {
      notify('warn', `${adapter.displayName} cannot change ${kind}.`);
      return;
    }
    const current = kind === 'volume' ? reading.volume : reading.brightness;
    const target = Math.min(100, Math.max(0, (current ?? 50) + delta));
    const res = kind === 'volume' ? await adapter.setVolume(target) : await adapter.setBrightness(target);
    if (res.status === 'ok') {
      setReading((r) => ({ ...r, [kind]: res.value } as Reading));
      if (res.simulated) notify('info', `Simulated ${kind}: ${res.value}%. Nothing was sent to a TV.`);
    } else {
      report(res, `Set ${kind}`);
    }
  };

  const setSleep = async (minutes: number | null) => {
    const res = await adapter.setSleepTimer(minutes);
    if (res.status === 'ok') {
      setSleepMinutes(res.value);
      notify('info', res.simulated
        ? `Simulated sleep timer ${res.value === null ? 'cleared' : `set to ${res.value} min`}; nothing was sent to a TV.`
        : `Sleep timer ${res.value === null ? 'cleared' : `set to ${res.value} min`}.`);
    } else {
      report(res, 'Sleep timer');
    }
  };

  return (
    <div className={styles.scrim} role="presentation">
      <section className={styles.panel} role="dialog" aria-modal="true" aria-label="Quick settings">
        <header className={styles.head}>
          <h2 className={styles.title}>Quick Settings</h2>
          {!adapter.isReal && <span className={styles.sim}>Simulated · {adapter.displayName}</span>}
        </header>

        <Row
          icon={<Volume2 size="100%" strokeWidth={1.5} />}
          label="Volume"
          value={reading.volume === null ? 'Not reported' : `${reading.volume}%`}
          supported={adapter.capabilities.setVolume}
          unsupportedNote="Volume control needs a verified TV integration."
          onDown={() => step('volume', -5)}
          onUp={() => step('volume', 5)}
          idPrefix={`${LAYER}:volume`}
        />

        <Row
          icon={reading.brightness !== null && reading.brightness < 40 ? <Moon size="100%" strokeWidth={1.5} /> : <Sun size="100%" strokeWidth={1.5} />}
          label="Brightness"
          value={reading.brightness === null ? 'Not reported' : `${reading.brightness}%`}
          supported={adapter.capabilities.setBrightness}
          unsupportedNote="Panel brightness is a TV-level setting and needs a verified integration."
          onDown={() => step('brightness', -5)}
          onUp={() => step('brightness', 5)}
          idPrefix={`${LAYER}:brightness`}
        />

        <div className={styles.row}>
          <span className={styles.rowIcon}>
            {reading.network?.online === false ? <WifiOff size="100%" strokeWidth={1.5} /> : <Wifi size="100%" strokeWidth={1.5} />}
          </span>
          <span className={styles.rowLabel}>Network</span>
          <span className={styles.rowValue}>
            {reading.network === null
              ? 'Not reported by this platform'
              : `${reading.network.online ? 'Online' : 'Offline'}${reading.network.transport && reading.network.transport !== 'unknown' ? ` · ${reading.network.transport}` : ''}`}
          </span>
        </div>

        <div className={styles.row}>
          <span className={styles.rowIcon}><Moon size="100%" strokeWidth={1.5} /></span>
          <span className={styles.rowLabel}>Sleep timer</span>
          <span className={styles.rowValue}>{sleepMinutes === null ? 'Off' : `${sleepMinutes} min`}</span>
          <div className={styles.rowActions}>
            {[30, 60, 90].map((m) => (
              <FocusButton key={m} id={`${LAYER}:sleep-${m}`} layer={LAYER} group="sleep" variant="ghost"
                disabled={!adapter.capabilities.sleepTimer} onSelect={() => setSleep(m)}>
                {m}m
              </FocusButton>
            ))}
            <FocusButton id={`${LAYER}:sleep-off`} layer={LAYER} group="sleep" variant="ghost"
              disabled={!adapter.capabilities.sleepTimer} onSelect={() => setSleep(null)}>
              Off
            </FocusButton>
          </div>
        </div>

        <div className={styles.footer}>
          <FocusButton
            id={`${LAYER}:display`}
            layer={LAYER}
            group="footer"
            variant="chip"
            disabled={!adapter.capabilities.openSystemSettings}
            onSelect={async () => report(await adapter.openSystemSettings(), 'Open display settings')}
          >
            <Monitor size={`calc(24 * var(--u))`} strokeWidth={1.5} /> Display settings
          </FocusButton>
          <FocusButton
            id={`${LAYER}:system`}
            layer={LAYER}
            group="footer"
            variant="chip"
            disabled={!adapter.capabilities.openSystemSettings}
            onSelect={async () => report(await adapter.openSystemSettings(), 'Open system settings')}
          >
            <Settings2 size={`calc(24 * var(--u))`} strokeWidth={1.5} /> System settings
          </FocusButton>
          <FocusButton id={`${LAYER}:prefs`} layer={LAYER} group="footer" variant="chip" onSelect={onOpenPreferences}>
            <Sliders size={`calc(24 * var(--u))`} strokeWidth={1.5} /> Dashboard preferences
          </FocusButton>
          <FocusButton id={`${LAYER}:close`} layer={LAYER} group="footer" variant="chip" onSelect={onClose}>
            Close
          </FocusButton>
        </div>
        {!adapter.capabilities.openSystemSettings && (
          <p className={styles.note}>
            System settings cannot be opened from the dashboard on this platform. Use the TV remote’s own settings button.
          </p>
        )}
      </section>
    </div>
  );
}

function Row(props: {
  icon: React.ReactNode;
  label: string;
  value: string;
  supported: boolean;
  unsupportedNote: string;
  onDown: () => void;
  onUp: () => void;
  idPrefix: string;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.rowIcon}>{props.icon}</span>
      <span className={styles.rowLabel}>{props.label}</span>
      <span className={styles.rowValue}>{props.supported ? props.value : props.unsupportedNote}</span>
      <div className={styles.rowActions}>
        <FocusButton id={`${props.idPrefix}-down`} layer={LAYER} group={props.label} variant="ghost" disabled={!props.supported} onSelect={props.onDown}>
          −
        </FocusButton>
        <FocusButton id={`${props.idPrefix}-up`} layer={LAYER} group={props.label} variant="ghost" disabled={!props.supported} onSelect={props.onUp}>
          +
        </FocusButton>
      </div>
    </div>
  );
}
