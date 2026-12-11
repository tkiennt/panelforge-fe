import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type MediaListener = (event: MediaQueryListEvent) => void;

const mockPrefersDark = (initial: boolean) => {
  const listeners = new Set<MediaListener>();
  const query = {
    matches: initial,
    addEventListener: (_: string, fn: MediaListener) => listeners.add(fn),
    removeEventListener: (_: string, fn: MediaListener) => listeners.delete(fn),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return (matches: boolean) => {
    query.matches = matches;
    listeners.forEach((fn) => fn({ matches } as MediaQueryListEvent));
  };
};

const loadHook = async (flag: 'true' | 'false') => {
  vi.stubEnv('VITE_ENABLE_DARK_MODE', flag);
  vi.resetModules();
  return (await import('./useColorMode')).useColorMode;
};

describe('useColorMode', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('defaults to light and sets data-theme on <html>', async () => {
    mockPrefersDark(true);
    const useColorMode = await loadHook('true');
    const { result } = renderHook(() => useColorMode());

    expect(result.current.colorMode).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('stores the choice and applies dark', async () => {
    mockPrefersDark(false);
    const useColorMode = await loadHook('true');
    const { result } = renderHook(() => useColorMode());

    act(() => result.current.setColorMode('dark'));

    expect(localStorage.getItem('pf.color-mode')).toBe('dark');
    expect(result.current.resolvedColorMode).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('follows the OS preference in system mode', async () => {
    const setPrefersDark = mockPrefersDark(false);
    localStorage.setItem('pf.color-mode', 'system');
    const useColorMode = await loadHook('true');
    const { result } = renderHook(() => useColorMode());

    expect(document.documentElement.dataset.theme).toBe('light');
    act(() => setPrefersDark(true));
    expect(result.current.resolvedColorMode).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps two hook instances in sync', async () => {
    mockPrefersDark(false);
    const useColorMode = await loadHook('true');
    const first = renderHook(() => useColorMode());
    const second = renderHook(() => useColorMode());

    act(() => first.result.current.setColorMode('system'));

    expect(second.result.current.colorMode).toBe('system');
  });

  it('ignores a saved dark choice while the flag is off', async () => {
    mockPrefersDark(true);
    localStorage.setItem('pf.color-mode', 'dark');
    const useColorMode = await loadHook('false');
    const { result } = renderHook(() => useColorMode());

    expect(result.current.colorMode).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
