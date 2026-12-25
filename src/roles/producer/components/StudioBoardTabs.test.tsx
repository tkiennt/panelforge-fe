import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { StudioBoardTabs, type StudioBoardTab } from './StudioBoardTabs';

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <output data-testid='location'>{`${pathname}${search}`}</output>;
};

const renderTabs = (url: string, value: StudioBoardTab = 'chapters') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[url]}>
        <StudioBoardTabs workspaceId='ws-1' value={value} />
        <LocationProbe />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('StudioBoardTabs', () => {
  const origScrollIntoView = HTMLElement.prototype.scrollIntoView;

  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  afterEach(() => {
    HTMLElement.prototype.scrollIntoView = origScrollIntoView;
  });

  it('renders four tabs in contract order and navigates to each view', () => {
    renderTabs('/workspaces/ws-1/board');

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((el) => el.getAttribute('data-testid'))).toEqual([
      'studio-board-tab-chapters',
      'studio-board-tab-tasks',
      'studio-board-tab-members',
      'studio-board-tab-schedule',
    ]);

    fireEvent.click(screen.getByTestId('studio-board-tab-members'));
    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/board?view=members');

    fireEvent.click(screen.getByTestId('studio-board-tab-tasks'));
    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/board?view=board');

    fireEvent.click(screen.getByTestId('studio-board-tab-chapters'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/board?view=chapters',
    );

    fireEvent.click(screen.getByTestId('studio-board-tab-schedule'));
    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/schedule');
  });

  it('carries ?series= along to all four views', () => {
    renderTabs('/workspaces/ws-1/board?series=s1');

    fireEvent.click(screen.getByTestId('studio-board-tab-chapters'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/board?view=chapters&series=s1',
    );

    fireEvent.click(screen.getByTestId('studio-board-tab-tasks'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/board?view=board&series=s1',
    );

    fireEvent.click(screen.getByTestId('studio-board-tab-members'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/board?view=members&series=s1',
    );

    fireEvent.click(screen.getByTestId('studio-board-tab-schedule'));
    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/schedule?series=s1');
  });

  it('scrolls the selected tab into view when scrollIntoView is available', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    renderTabs('/workspaces/ws-1/board?view=members', 'members');
    expect(scrollIntoView).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' });
  });
});
