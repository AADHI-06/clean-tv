import { useState } from 'react';
import { DevBanner } from './components/DevBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Notices } from './components/Notices';
import { AppStateProvider, useAppState } from './hooks/useAppState';
import { FocusProvider } from './hooks/useFocus';
import { Dashboard } from './screens/Dashboard';
import { Preferences } from './screens/Preferences';
import { WallpaperManager } from './screens/WallpaperManager';
import './styles/global.css';

type Screen = 'dashboard' | 'wallpapers' | 'preferences';

function Shell() {
  const { adapter, config, notices } = useAppState();
  const [screen, setScreenState] = useState<Screen>('dashboard');
  // `startup: "screensaver"` applies to the launch only: coming back to the
  // dashboard from another screen must not drop straight into the screensaver.
  const [launchScreensaver, setLaunchScreensaver] = useState(() => config.startup === 'screensaver');
  const setScreen = (next: Screen) => {
    setLaunchScreensaver(false);
    setScreenState(next);
  };

  return (
    <>
      {(!adapter.isReal || config.showMockBanner) && <DevBanner platformName={adapter.displayName} />}
      {screen === 'dashboard' && (
        <Dashboard
          onOpenWallpapers={() => setScreen('wallpapers')}
          onOpenPreferences={() => setScreen('preferences')}
          startInScreensaver={launchScreensaver}
        />
      )}
      {screen === 'wallpapers' && <WallpaperManager onBack={() => setScreen('dashboard')} />}
      {screen === 'preferences' && <Preferences onBack={() => setScreen('dashboard')} />}
      <Notices notices={notices} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppStateProvider>
        <FocusProvider>
          <Shell />
        </FocusProvider>
      </AppStateProvider>
    </ErrorBoundary>
  );
}
