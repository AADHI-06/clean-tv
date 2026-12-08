import { GoogleTVAdapter } from './GoogleTVAdapter';
import { MockPlatformAdapter } from './MockPlatformAdapter';
import { SonySmartTVAdapter } from './SonySmartTVAdapter';
import { PlatformAdapter } from './types';

export * from './types';
export { MockPlatformAdapter, GoogleTVAdapter, SonySmartTVAdapter };

export type AdapterId = 'mock' | 'google-tv' | 'sony-smart-tv';

/**
 * Selects the adapter. Defaults to the mock adapter and only ever moves off
 * it when explicitly asked (build flag or ?platform= override), because
 * picking a device adapter by guesswork is exactly the failure mode the
 * safety policy forbids.
 */
export function createAdapter(id?: AdapterId): PlatformAdapter {
  const requested =
    id ??
    (readQueryOverride() as AdapterId | null) ??
    ((import.meta as any)?.env?.VITE_PLATFORM as AdapterId | undefined) ??
    'mock';

  switch (requested) {
    case 'google-tv':
      return new GoogleTVAdapter();
    case 'sony-smart-tv':
      return new SonySmartTVAdapter();
    case 'mock':
    default:
      return new MockPlatformAdapter();
  }
}

function readQueryOverride(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('platform');
  } catch {
    return null;
  }
}
