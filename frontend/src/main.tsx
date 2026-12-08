import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');

// Last-resort guard: an exception outside React still leaves a readable
// screen rather than a black panel on a television.
window.addEventListener('error', (e) => console.error('[PersonalTV]', e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => console.error('[PersonalTV] unhandled rejection', e.reason));

// Offline shell. Registered only for a real http(s) origin and only in a
// production build, so development never serves stale assets.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[PersonalTV] offline shell unavailable', e));
  });
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
