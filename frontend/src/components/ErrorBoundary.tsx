import React from 'react';
import { mapKey } from '../services/navigation';
import styles from './ErrorBoundary.module.css';

interface Props {
  children: React.ReactNode;
  /** Clears volatile UI state and remounts; never touches stored data. */
  onReset?: () => void;
  /** Reloads the page. Injectable so the behaviour can be tested. */
  reload?: () => void;
}
interface State {
  error: Error | null;
  count: number;
}

/**
 * Crash recovery. A render failure drops to a readable screen with the
 * wallpaper library and configuration untouched. Nothing reloads on its own,
 * so a crash on boot cannot become a reload loop; Restart happens only when
 * the viewer asks for it.
 *
 * The focus provider lives *inside* this boundary and is gone once it trips,
 * so this screen handles the remote itself: arrows move between the two
 * buttons and OK presses the focused one.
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

  private retryButton = React.createRef<HTMLButtonElement>();
  private restartButton = React.createRef<HTMLButtonElement>();

  private retry = () => {
    this.props.onReset?.();
    this.setState((s) => ({ error: null, count: s.count + 1 }));
  };

  private reload = () => {
    // An explicit press is always honoured. (It used to be dropped silently
    // when pressed twice within a minute, which left the viewer stuck.)
    (this.props.reload ?? (() => window.location.reload()))();
  };

  private onKeyDown = (e: React.KeyboardEvent) => {
    const action = mapKey(e);
    if (action === 'left' || action === 'up') {
      e.preventDefault();
      this.retryButton.current?.focus();
    } else if (action === 'right' || action === 'down') {
      e.preventDefault();
      this.restartButton.current?.focus();
    }
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className={styles.root} onKeyDown={this.onKeyDown}>
        <div className={styles.card}>
          <h1 className={styles.title}>Personal TV hit a problem</h1>
          <p className={styles.body}>
            The dashboard stopped unexpectedly. Your wallpapers and settings are untouched.
          </p>
          <pre className={styles.detail}>{this.state.error.message}</pre>
          <div className={styles.actions}>
            <button ref={this.retryButton} className={styles.button} onClick={this.retry} autoFocus>
              Try again
            </button>
            <button ref={this.restartButton} className={styles.button} onClick={this.reload}>
              Restart dashboard
            </button>
          </div>
          <p className={styles.hint}>Press OK on the highlighted button, or use the TV remote to return to the Sony home screen.</p>
        </div>
      </div>
    );
  }
}
