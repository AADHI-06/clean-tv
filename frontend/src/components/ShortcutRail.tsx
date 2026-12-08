import {
  Cctv,
  Clapperboard,
  MonitorPlay,
  PlayCircle,
  Settings as SettingsIcon,
  Store,
  Tv,
  Youtube,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AppShortcutConfig } from '../types';
import { FocusButton } from './FocusButton';
import styles from './ShortcutRail.module.css';

const ICONS: Record<string, LucideIcon> = {
  youtube: Youtube,
  'disney-hotstar': Clapperboard,
  netflix: MonitorPlay,
  'prime-video': PlayCircle,
  'play-store': Store,
  settings: SettingsIcon,
  'hdmi-1': Tv,
  'hdmi-2': Cctv,
};

interface Props {
  shortcuts: AppShortcutConfig[];
  onActivate: (s: AppShortcutConfig) => void;
  layer?: string;
  /** Shortcut id -> icon URL, when one is available. */
  iconUrls?: Record<string, string>;
}

export function ShortcutRail({ shortcuts, onActivate, layer, iconUrls = {} }: Props) {
  const visible = shortcuts.filter((s) => s.enabled);
  return (
    <nav className={styles.rail} aria-label="Shortcuts">
      {visible.map((s) => {
        const Icon = ICONS[s.id] ?? Tv;
        const iconUrl = iconUrls[s.id];
        return (
          <FocusButton
            key={s.id}
            id={`shortcut:${s.id}`}
            layer={layer}
            group="shortcuts"
            variant="tile"
            onSelect={() => onActivate(s)}
            ariaLabel={s.label}
          >
            <span className={styles.tile}>
              {iconUrl ? (
                <img src={iconUrl} alt="" className={styles.iconImg} draggable={false} />
              ) : (
                <Icon size="52%" strokeWidth={1.5} />
              )}
            </span>
            <span className={styles.label}>{s.label}</span>
          </FocusButton>
        );
      })}
    </nav>
  );
}
