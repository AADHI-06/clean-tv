import { AlertTriangle, Info, XCircle } from 'lucide-react';
import { Notice } from '../hooks/useAppState';
import styles from './Notices.module.css';

const ICON = { info: Info, warn: AlertTriangle, error: XCircle };

export function Notices({ notices }: { notices: Notice[] }) {
  if (notices.length === 0) return null;
  return (
    <div className={styles.stack} role="status" aria-live="polite">
      {notices.map((n) => {
        const Icon = ICON[n.tone];
        return (
          <div key={n.id} className={`${styles.item} ${styles[n.tone]}`}>
            <Icon size="100%" className={styles.icon} strokeWidth={1.6} />
            <span>{n.text}</span>
          </div>
        );
      })}
    </div>
  );
}
