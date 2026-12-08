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
  const [screen, setScreen] = useState<Screen>('dashboard');

  return (
    <>
      {(!adapter.isReal || config.showMockBanner) && <DevBanner platformName={adapter.displayName} />}
      {screen === 'dashboard' && (
        <Dashboard onOpenWallpapers={() => setScreen('wallpapers')} onOpenPreferences={() => setScreen('preferences')} />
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
