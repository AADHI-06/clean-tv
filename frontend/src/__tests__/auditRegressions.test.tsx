/**
 * Regression tests for defects found in the December 2026 audit
 * (documentation/audit-2026-12.md). These render real components with
 * react-dom in jsdom; there is still no component-testing library, by design.
 */
import { act, StrictMode } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  callIfCapable,
  GoogleTVAdapter,
  MockPlatformAdapter,
  PlatformAdapter,
  SonySmartTVAdapter,
} from '../adapters';
import App from '../App';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { WeatherWidget } from '../components/WeatherWidget';
import { CONFIG_STORAGE_KEY, defaultConfig } from '../services/config';
import { WeatherConfig } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function mount(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(node));
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('callIfCapable (capability is checked before every device call)', () => {
  it('never invokes a placeholder adapter method', async () => {
    for (const adapter of [new GoogleTVAdapter(), new SonySmartTVAdapter()] as PlatformAdapter[]) {
      const call = vi.fn(() => adapter.exitToOriginalUi());
      const res = await callIfCapable(adapter, 'exitToOriginalUi', call);
      expect(call).not.toHaveBeenCalled();
      expect(res.status).toBe('unsupported');
    }
  });

  it('passes a declared capability through, still marked simulated on the mock', async () => {
    const mock = new MockPlatformAdapter();
    const res = await callIfCapable(mock, 'exitToOriginalUi', () => mock.exitToOriginalUi());
    expect(res).toEqual({ status: 'ok', value: undefined, simulated: true });
  });

  it('does not call an undeclared capability even on the mock', async () => {
    const mock = new MockPlatformAdapter();
    const spy = vi.spyOn(mock, 'getStartupIntegrationStatus');
    const res = await callIfCapable(mock, 'startupIntegration', () => mock.getStartupIntegrationStatus());
    expect(spy).not.toHaveBeenCalled();
    expect(res.status).toBe('unsupported');
  });

  it('turns a thrown adapter failure into an error result instead of rejecting', async () => {
    const mock = new MockPlatformAdapter();
    const res = await callIfCapable(mock, 'exitToOriginalUi', async () => {
      throw new Error('bridge went away');
    });
    expect(res).toMatchObject({ status: 'error', message: 'bridge went away' });
  });
});

describe('ErrorBoundary crash screen', () => {
  function Boom(): JSX.Element {
    throw new Error('render failed');
  }

  function buttons() {
    const [retry, restart] = Array.from(container.querySelectorAll('button'));
    return { retry, restart };
  }

  function press(key: string) {
    act(() => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
  }

  it('lets a remote reach Restart with the arrow keys', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount(
      <ErrorBoundary reload={() => {}}>
        <Boom />
      </ErrorBoundary>,
    );
    const { retry, restart } = buttons();
    expect(document.activeElement).toBe(retry);
    press('ArrowRight');
    expect(document.activeElement).toBe(restart);
    press('ArrowLeft');
    expect(document.activeElement).toBe(retry);
  });

  it('honours every Restart press, even twice in a minute', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    mount(
      <ErrorBoundary reload={reload}>
        <Boom />
      </ErrorBoundary>,
    );
    act(() => buttons().restart.click());
    act(() => buttons().restart.click());
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe('WeatherWidget under StrictMode', () => {
  it('shows the reading (it used to be discarded after the StrictMode remount)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ current: { temperature_2m: 21.4, weather_code: 0, is_day: 1 } }))),
    );
    const cfg: WeatherConfig = {
      enabled: true,
      locationName: 'Home',
      latitude: 10,
      longitude: 20,
      units: 'metric',
      refreshMinutes: 30,
    };
    mount(
      <StrictMode>
        <WeatherWidget config={cfg} />
      </StrictMode>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('21°C');
    expect(container.textContent).toContain('Home');
  });
});

describe('Screensaver wake', () => {
  it('consumes the waking key and returns focus to where it was', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const cfg = defaultConfig();
    cfg.screensaver.timeoutMinutes = 1;
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));

    mount(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    const target = container.querySelector<HTMLButtonElement>('[aria-label="Netflix"]')!;
    expect(target).not.toBeNull();
    act(() => target.focus());
    expect(target.getAttribute('data-focused')).toBe('true');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(container.querySelector('[aria-label="Screensaver"]')).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(container.querySelector('[aria-label="Screensaver"]')).toBeNull();
    // Back while waking did not also act on the dashboard.
    expect(container.textContent).not.toContain('Return to Normal TV UI” to leave');
    // Focus is back on the tile the viewer left, not the first tile.
    expect(container.querySelector('[aria-label="Netflix"]')!.getAttribute('data-focused')).toBe('true');
    expect(container.querySelector('[aria-label="YouTube"]')!.getAttribute('data-focused')).toBeNull();
  });
});
