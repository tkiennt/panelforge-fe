import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { getThemeColors, readToken, useThemeColors } from './themeColors';

const root = document.documentElement;
const accent = '--studio-legacy-tangerine';

afterEach(() => {
  root.style.removeProperty(accent);
  delete root.dataset.theme;
  delete root.dataset.kit;
  document.getElementById('theme-colors-test')?.remove();
});

describe('theme colors', () => {
  it('reads trimmed root token values for imperative consumers', () => {
    root.style.setProperty(accent, '  orange  ');
    expect(readToken(accent)).toBe('orange');
    expect(getThemeColors().chartAccent).toBe('orange');
    expect(readToken('--studio-unknown')).toBe('');
  });

  it('updates subscribed consumers after root theme and kit changes', async () => {
    const stylesheet = document.createElement('style');
    stylesheet.id = 'theme-colors-test';
    stylesheet.textContent = `
      :root { ${accent}: orange; }
      :root[data-theme="dark"] { ${accent}: coral; }
      :root[data-theme="dark"][data-kit="probe"] { ${accent}: magenta; }
    `;
    document.head.appendChild(stylesheet);

    const first = renderHook(useThemeColors);
    const second = renderHook(useThemeColors);
    expect(first.result.current.chartAccent).toBe('orange');
    expect(second.result.current).toBe(first.result.current);

    await act(async () => {
      root.dataset.theme = 'dark';
    });
    expect(first.result.current.chartAccent).toBe('coral');
    expect(second.result.current).toBe(first.result.current);

    first.unmount();
    await act(async () => {
      root.dataset.kit = 'probe';
    });
    expect(second.result.current.chartAccent).toBe('magenta');
    expect(getThemeColors().chartAccent).toBe('magenta');
  });
});
