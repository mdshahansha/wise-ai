import { beforeEach, describe, expect, it, vi } from 'vitest';

function mockSystem(dark: boolean) {
  const listeners: (() => void)[] = [];
  const mq = { matches: dark, addEventListener: (_: string, cb: () => void) => listeners.push(cb), removeEventListener: vi.fn() };
  window.matchMedia = vi.fn().mockReturnValue(mq) as unknown as typeof window.matchMedia;
  return { mq, fire: () => listeners.forEach((l) => l()) };
}

describe('theme system', () => {
  beforeEach(() => { localStorage.clear(); vi.resetModules(); });

  it('light theme applies and persists', async () => {
    mockSystem(true);
    const { useThemeStore } = await import('../src/theme/themeStore');
    useThemeStore.getState().setPreference('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('flatmate.theme')).toBe('light');
  });

  it('dark theme applies and persists', async () => {
    mockSystem(false);
    const { useThemeStore } = await import('../src/theme/themeStore');
    useThemeStore.getState().setPreference('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('flatmate.theme')).toBe('dark');
  });

  it('system theme follows OS and live changes', async () => {
    const sys = mockSystem(true);
    const { useThemeStore, watchSystemTheme } = await import('../src/theme/themeStore');
    watchSystemTheme();
    useThemeStore.getState().setPreference('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    sys.mq.matches = false;
    sys.fire();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(useThemeStore.getState().resolved).toBe('light');
  });

  it('defaults to system when nothing stored or value is invalid', async () => {
    mockSystem(false);
    localStorage.setItem('flatmate.theme', 'purple');
    const { readPreference } = await import('../src/theme/themeStore');
    expect(readPreference()).toBe('system');
  });
});
