import { FlaskConical } from 'lucide-react';
import styles from './DevBanner.module.css';

/**
 * Permanent, unmissable marker that no device operation is real. It is shown
 * whenever the active adapter is not talking to hardware, and it cannot be
 * dismissed from the dashboard.
 */
export function DevBanner({ platformName }: { platformName: string }) {
  return (
    <div className={styles.banner} role="note">
      <FlaskConical size="100%" className={styles.icon} strokeWidth={1.6} />
      <span>
        <strong>Development mode</strong> · {platformName} · device actions are simulated and change nothing on a TV
      </span>
    </div>
  );
}
