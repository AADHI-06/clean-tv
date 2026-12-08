import React from 'react';
import styles from './ErrorBoundary.module.css';

interface Props {
  children: React.ReactNode;
  /** Clears volatile UI state and remounts; never touches stored data. */
  onReset?: () => void;
}
interface State {
  error: Error | null;
  count: number;
}

const RELOAD_GUARD_KEY = 'personal-tv:crash-guard';

/**
 * Crash recovery. A render failure drops to a readable screen with the
 * wallpaper library and configuration untouched. Automatic reload happens at
 * most once per 60 s, so a crash-on-boot cannot become a reload loop.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, count: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('[PersonalTV] render failure', error, info.componentStack);
  }

  private canAutoReload(): boolean {
    try {
      const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');
      if (Date.now() - last < 60_000) return false;
      sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
      return true;
    } catch {
      return false;
    }
  }

  private retry = () => {
    this.props.onReset?.();
    this.setState((s) => ({ error: null, count: s.count + 1 }));
  };

  private reload = () => {
    if (this.canAutoReload()) window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className={styles.root}>
        <div className={styles.card}>
          <h1 className={styles.title}>Personal TV hit a problem</h1>
          <p className={styles.body}>
            The dashboard stopped unexpectedly. Your wallpapers and settings are untouched.
          </p>
          <pre className={styles.detail}>{this.state.error.message}</pre>
          <div className={styles.actions}>
            <button className={styles.button} onClick={this.retry} autoFocus>
              Try again
            </button>
            <button className={styles.button} onClick={this.reload}>
              Restart dashboard
            </button>
          </div>
          <p className={styles.hint}>Press OK on the highlighted button, or use the TV remote to return to the Sony home screen.</p>
        </div>
      </div>
    );
  }
}
