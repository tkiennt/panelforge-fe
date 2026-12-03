import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtistScriptReader } from './ArtistScriptReader';
import type { BibleEntityItem, ScriptLineItem } from './ArtistCanvaSidebar';

const lines: ScriptLineItem[] = [
  {
    id: 'line-action',
    pageNumber: 1,
    panelNumber: 1,
    panelId: 'panel-1',
    sceneId: 'scene-1',
    sceneTitle: 'Phân cảnh 1',
    sceneSlugline: 'NGOẠI · CỔNG THÀNH · SÁNG',
    stageDirection: 'Minh Triết bước qua cánh cổng phủ sương.',
  },
  {
    id: 'line-dialogue',
    pageNumber: 1,
    panelNumber: 1,
    panelId: 'panel-1',
    sceneId: 'scene-1',
    characterName: 'Minh Triết',
    characterColor: 'rgb(200, 80, 20)',
    dialogueText: 'Chúng ta đến rồi.',
  },
  {
    id: 'line-sfx',
    pageNumber: 2,
    panelNumber: 2,
    panelId: 'panel-2',
    narrationMode: 'SFX',
    dialogueText: 'ẦM!',
  },
];

const entities: BibleEntityItem[] = [
  {
    id: 'entity-1',
    name: 'Minh Triết',
    category: 'character',
    tag: 'Nhân vật',
    description: 'Nhân vật chính',
    visualNotes: ['Áo choàng xanh, tóc đen.'],
    imageUrl: '/model-sheet.png',
  },
];

describe('ArtistScriptReader', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  const renderReader = (
    overrides: Partial<React.ComponentProps<typeof ArtistScriptReader>> = {},
  ) => {
    const props: React.ComponentProps<typeof ArtistScriptReader> = {
      scriptLines: lines,
      activePageNumber: 1,
      bibleEntities: entities,
      selectedPanelId: null,
      selectedPanelNumber: null,
      artworkPanelKeys: new Set(['panel-1']),
      onSelectPanel: vi.fn(),
      width: 400,
      onWidthChange: vi.fn(),
      ...overrides,
    };
    render(<ArtistScriptReader {...props} />);
    return props;
  };

  it('shows the current page by default with panel status and mentioned entity names', () => {
    renderReader();
    expect(screen.getByTestId('canva-script-mode-current-page')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('script-panel-section-1-1')).toBeInTheDocument();
    expect(screen.queryByTestId('script-panel-section-2-2')).not.toBeInTheDocument();
    expect(screen.getByText('Đã có tranh')).toBeInTheDocument();
    expect(screen.getByText('Minh Triết', { selector: 'span[tabindex="0"]' })).toBeInTheDocument();
  });

  it('selects a panel and exposes the full chapter on demand', () => {
    const props = renderReader();
    fireEvent.click(screen.getByTestId('script-panel-section-1-1'));
    expect(props.onSelectPanel).toHaveBeenCalledWith(1, 1);
    fireEvent.click(screen.getByTestId('canva-script-mode-all'));
    expect(screen.getByTestId('script-panel-section-2-2')).toBeInTheDocument();
    expect(screen.getByText('ẦM!')).toBeInTheDocument();
  });

  it('highlights and scrolls the selected panel and supports keyboard resizing', () => {
    const onWidthChange = vi.fn();
    renderReader({ selectedPanelId: 'panel-1', selectedPanelNumber: 1, onWidthChange });
    expect(screen.getByTestId('script-panel-section-1-1')).toHaveAttribute('aria-current', 'true');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
    expect(onWidthChange).toHaveBeenCalledWith(416);
  });

  it('persists one of three comfortable font sizes', () => {
    renderReader();
    fireEvent.click(screen.getByTestId('canva-script-more'));
    fireEvent.click(screen.getByRole('button', { name: 'Tăng cỡ chữ' }));
    expect(localStorage.getItem('pf.artist.scriptReader.fontStep')).toBe('2');
    expect(screen.getByRole('button', { name: 'Tăng cỡ chữ' })).toBeDisabled();
  });

  it('reads a panel in script order without anything to expand', () => {
    renderReader({
      scriptLines: [
        { id: 'a', pageNumber: 1, panelNumber: 1, stageDirection: 'Kaito xuất hiện.' },
        {
          id: 'b',
          pageNumber: 1,
          panelNumber: 1,
          characterName: 'Kaito',
          dialogueText: 'Ta đến đây.',
        },
        { id: 'c', pageNumber: 1, panelNumber: 1, stageDirection: 'Akira rút kiếm.' },
      ],
    });
    const flow = screen.getByTestId('canva-script-manuscript-flow');
    expect(flow.querySelector('details')).toBeNull();
    expect(flow.textContent).toMatch(/Kaito xuất hiện\..*Ta đến đây\..*Akira rút kiếm\./);
  });

  it('shows panel directions and folds panels without script into one line', () => {
    renderReader({
      chapterPanels: [
        { id: 'panel-1', pageNumber: 1, panelNumber: 1 },
        { id: 'panel-2', pageNumber: 1, panelNumber: 2, direction: 'Toàn cảnh hoàng hôn' },
        { id: 'panel-3', pageNumber: 1, panelNumber: 3 },
        { id: 'panel-4', pageNumber: 1, panelNumber: 4 },
        { id: 'panel-6', pageNumber: 1, panelNumber: 6 },
      ],
    });
    expect(screen.getByText('Toàn cảnh hoàng hôn')).toBeInTheDocument();
    expect(screen.queryByTestId('script-panel-section-1-3')).not.toBeInTheDocument();
    expect(screen.getByTestId('script-blank-panels-1')).toHaveTextContent(
      'Khung 3–4, 6 chưa có kịch bản riêng.',
    );
  });
});
