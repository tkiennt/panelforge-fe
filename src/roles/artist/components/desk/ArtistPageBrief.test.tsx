import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ChangeRequestDto } from '@/types/pipeline';
import { ArtistPageBrief, ArtistPageRequests } from './ArtistPageBrief';

const bible = (id: string, name: string, status?: string) => ({
  id,
  name,
  status,
  category: 'character' as const,
  tag: '',
  description: '',
  visualNotes: [],
});

describe('ArtistPageBrief', () => {
  it('shows only this page, panel by panel, with the Bible entries it names', () => {
    const onSelectPanel = vi.fn();
    const onOpenBible = vi.fn();
    render(
      <ArtistPageBrief
        pageId='pg-4'
        pageNumber={4}
        panels={[
          { id: 'pn-2', pageNumber: 4, panelNumber: 2 },
          { id: 'pn-1', pageNumber: 4, panelNumber: 1, direction: 'Toàn cảnh phố cổ' },
          { id: 'pn-9', pageNumber: 5, panelNumber: 1, direction: 'Trang khác' },
        ]}
        scriptLines={[
          {
            id: 'a',
            pageNumber: 4,
            panelNumber: 2,
            characterName: 'Lan',
            dialogueText: 'Chờ chút',
          },
          {
            id: 'b',
            pageNumber: 5,
            panelNumber: 1,
            characterName: 'Khang',
            dialogueText: 'Đi thôi',
          },
        ]}
        bibleEntities={[bible('e1', 'Lan', 'CanonLocked'), bible('e2', 'Khang')]}
        isScriptLocked
        selectedPanelId={null}
        onSelectPanel={onSelectPanel}
        onOpenBible={onOpenBible}
      />,
    );
    const panels = screen.getAllByTestId(/^page-brief-panel-/);
    expect(panels).toHaveLength(2);
    expect(panels[0]).toHaveTextContent('Khung 1Toàn cảnh phố cổ');
    expect(panels[1]).toHaveTextContent('Lan: Chờ chút');
    expect(screen.queryByText(/Đi thôi|Trang khác/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khang' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Khung 2' }));
    expect(onSelectPanel).toHaveBeenCalledWith('pn-2');
    fireEvent.click(screen.getByRole('button', { name: /Lan/ }));
    expect(onOpenBible).toHaveBeenCalled();
  });

  it('puts open change requests first and links to their place on the page', () => {
    const onLocate = vi.fn();
    const request = {
      id: 'cr-1',
      description: 'Lật lại hướng cầm đèn',
      createdAt: '2026-12-19T09:40:00Z',
      pageId: 'pg-4',
    } as ChangeRequestDto;
    const { rerender } = render(
      <ArtistPageRequests requests={[request]} onLocate={onLocate} onOpenAll={vi.fn()} />,
    );
    const box = within(screen.getByTestId('artist-page-requests'));
    expect(box.getByText('Lật lại hướng cầm đèn')).toBeInTheDocument();
    fireEvent.click(box.getByRole('button', { name: 'Xem vị trí' }));
    expect(onLocate).toHaveBeenCalledWith(request);

    rerender(<ArtistPageRequests requests={[]} onLocate={onLocate} onOpenAll={vi.fn()} />);
    expect(screen.queryByTestId('artist-page-requests')).not.toBeInTheDocument();
  });
});
