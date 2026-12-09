/**
 * Regression tests for the low-priority follow-up item R7 in
 * documentation/audit-2026-12.md. R9 is checked by scripts/css-hairlines.test.mjs
 * (Vitest does not load CSS); R8 and R10 are in the Python suite.
 */
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import App from '../App';
import { CONFIG_STORAGE_KEY, defaultConfig, normaliseConfig } from '../services/config';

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
  localStorage.clear();
});

const screensaver = () => container.querySelector('[aria-label="Screensaver"]');

async function settle(ms = 50) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function buttonWithText(text: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    (b.textContent ?? '').includes(text),
  );
  if (!found) throw new Error(`no button containing "${text}"`);
  return found;
}

describe('R7: startup "screensaver"', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  });

  function launchWith(startup: 'dashboard' | 'screensaver') {
    const cfg = defaultConfig();
    cfg.startup = startup;
    cfg.screensaver.timeoutMinutes = 10;
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    mount(<App />);
  }

  it('opens straight into the screensaver (it used to be ignored)', async () => {
    launchWith('screensaver');
    await settle();
    expect(screensaver()).not.toBeNull();
  });

  it('stays on the dashboard with the default "dashboard"', async () => {
    launchWith('dashboard');
    await settle();
    expect(screensaver()).toBeNull();
  });

  it('wakes on a key and then idles on the normal timeout', async () => {
    launchWith('screensaver');
    await settle();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settle();
    expect(screensaver()).toBeNull();

    await settle(9 * 60_000);
    expect(screensaver()).toBeNull();
    await settle(61_000);
    expect(screensaver()).not.toBeNull();
  });

  it('applies to launch only, not to coming back from another screen', async () => {
    launchWith('screensaver');
    await settle();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settle();

    act(() => buttonWithText('Change / Add Wallpaper').click());
    await settle();
    expect(container.querySelector('[aria-label="Netflix"]')).toBeNull();

    act(() => buttonWithText('Back to dashboard').click());
    await settle();
    expect(container.querySelector('[aria-label="Netflix"]')).not.toBeNull();
    expect(screensaver()).toBeNull();
  });

  it('does nothing when the screensaver is disabled', async () => {
    const cfg = defaultConfig();
    cfg.startup = 'screensaver';
    cfg.screensaver.enabled = false;
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    mount(<App />);
    await settle();
    expect(screensaver()).toBeNull();
  });
});

describe('R7: hdmiPort must be a whole number', () => {
  function withPort(port: unknown) {
    const cfg = defaultConfig() as unknown as Record<string, unknown>;
    cfg.shortcuts = [{ id: 'hdmi-1', label: 'HDMI', kind: 'hdmi', hdmiPort: port, enabled: true }];
    return normaliseConfig(cfg);
  }

  it('rounds 1.5 to 2 and says so (it used to pass 1.5 to the adapter)', () => {
    const { config, issues } = withPort(1.5);
    expect(config.shortcuts[0].hdmiPort).toBe(2);
    expect(issues.some((i) => i.includes('not a whole number'))).toBe(true);
  });

  it('keeps a whole number untouched', () => {
    const { config, issues } = withPort(3);
    expect(config.shortcuts[0].hdmiPort).toBe(3);
    expect(issues).toEqual([]);
  });

  it('still clamps to 1..8', () => {
    expect(withPort(8.7).config.shortcuts[0].hdmiPort).toBe(8);
    expect(withPort(0.2).config.shortcuts[0].hdmiPort).toBe(1);
  });
});
