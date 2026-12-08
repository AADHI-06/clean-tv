import { describe, expect, it } from 'vitest';
import { createAdapter, GoogleTVAdapter, MockPlatformAdapter, SonySmartTVAdapter } from '../adapters';
import { PlatformAdapter } from '../adapters/types';

const placeholders: PlatformAdapter[] = [new GoogleTVAdapter(), new SonySmartTVAdapter()];

describe('mock adapter', () => {
  it('marks every success as simulated', async () => {
    const a = new MockPlatformAdapter();
    await a.init();
    for (const r of [
      await a.launchApp('netflix'),
      await a.switchHdmi(1),
      await a.openSystemSettings(),
      await a.exitToOriginalUi(),
      await a.setVolume(30),
    ]) {
      expect(r.status).toBe('ok');
      if (r.status === 'ok') expect(r.simulated).toBe(true);
    }
  });

  it('never reports itself as real hardware', () => {
    expect(new MockPlatformAdapter().isReal).toBe(false);
  });

  it('clamps volume and brightness', async () => {
    const a = new MockPlatformAdapter();
    const hi = await a.setVolume(1000);
    const lo = await a.setBrightness(-50);
    expect(hi.status === 'ok' && hi.value).toBe(100);
    expect(lo.status === 'ok' && lo.value).toBe(0);
  });

  it('refuses to supply an app icon, because it has none to give', async () => {
    const r = await new MockPlatformAdapter().getAppIcon('netflix');
    expect(r.status).toBe('unsupported');
  });

  it('refuses startup integration by default', async () => {
    const r = await new MockPlatformAdapter().getStartupIntegrationStatus();
    expect(r.status === 'ok' && r.value.supported).toBe(false);
  });

  it('logs what a real device would have been asked to do', async () => {
    const a = new MockPlatformAdapter();
    await a.switchHdmi(2);
    expect(a.log.join()).toContain('switchHdmi(2)');
  });
});

describe('device adapter placeholders', () => {
  it('declare no capabilities until hardware is verified', () => {
    for (const a of placeholders) {
      expect(a.isReal).toBe(false);
      expect(Object.values(a.capabilities).every((v) => v === false)).toBe(true);
    }
  });

  it('report unsupported rather than pretending to act', async () => {
    for (const a of placeholders) {
      for (const r of [
        await a.launchApp('youtube'),
        await a.switchHdmi(1),
        await a.exitToOriginalUi(),
        await a.setBrightness(50),
        await a.getDeviceInfo(),
        await a.getAppIcon('netflix'),
      ]) {
        expect(r.status).toBe('unsupported');
      }
    }
  });

  it('init does not throw without a device present', async () => {
    for (const a of placeholders) await expect(a.init()).resolves.toBeUndefined();
  });
});

describe('adapter selection', () => {
  it('defaults to the mock adapter', () => {
    expect(createAdapter().id).toBe('mock');
  });
  it('only selects a device adapter when asked explicitly', () => {
    expect(createAdapter('google-tv').id).toBe('google-tv');
    expect(createAdapter('sony-smart-tv').id).toBe('sony-smart-tv');
  });
});
