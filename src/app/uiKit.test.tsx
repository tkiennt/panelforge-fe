import { act, render } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDefaultSidebarTheme } from './sidebarTheme';
import { initUiKit, isReaderSitePath, UI_KIT_STORAGE_KEY } from './uiKit';
import { UiKitScope } from './UiKitScope';

const kit = () => document.documentElement.dataset.kit;

describe('UI kit scope', () => {
  beforeEach(() => {
    localStorage.setItem(UI_KIT_STORAGE_KEY, 'v3');
    initUiKit();
  });
  afterEach(() => {
    localStorage.removeItem(UI_KIT_STORAGE_KEY);
    initUiKit();
    delete document.documentElement.dataset.kit;
  });

  it.each(['/', '/login', '/catalog', '/catalog/read/c1', '/review/invite/t'])(
    'treats %s as the reader site',
    (path) => expect(isReaderSitePath(path)).toBe(true),
  );

  it.each(['/workspaces', '/my-work', '/admin', '/profile', '/catalogue'])(
    'treats %s as Studio',
    (path) => expect(isReaderSitePath(path)).toBe(false),
  );

  it('drops v3 on reader pages and restores it in Studio', () => {
    let navigate!: NavigateFunction;
    const Probe = () => {
      navigate = useNavigate();
      return null;
    };
    render(
      <MemoryRouter initialEntries={['/workspaces']}>
        <UiKitScope />
        <Probe />
      </MemoryRouter>,
    );
    expect(kit()).toBe('v3');
    expect(document.documentElement).toHaveAttribute('data-panel-ui');
    act(() => void navigate('/admin/users'));
    expect(document.documentElement).not.toHaveAttribute('data-panel-ui');
    act(() => void navigate('/catalog'));
    expect(kit()).toBeUndefined();
    expect(document.documentElement).not.toHaveAttribute('data-panel-ui');
    act(() => void navigate('/workspaces/w1'));
    expect(kit()).toBe('v3');
  });

  it('starts Studio in v3 when nothing was chosen', () => {
    localStorage.removeItem(UI_KIT_STORAGE_KEY);
    expect(initUiKit()).toBe('v3');
  });

  it('uses the white sidebar by default in v3', () => {
    expect(getDefaultSidebarTheme()).toBe('paper');
  });
});
