import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as renderUi, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { artworkService } from '@/services/artwork.service';
import type { VisualConsistencyReportDto, VisualDeviationDto } from '@/types/pipeline';
import { VisualChecksTab } from './VisualChecksTab';

vi.mock('@/services/artwork.service', () => ({
  artworkService: { getArtworkAccessLink: vi.fn() },
  resolveArtworkUrl: (url: string) => `http://api${url}`,
}));

const render = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

const makeDeviation = (over: Partial<VisualDeviationDto> = {}): VisualDeviationDto => ({
  findingId: 'vf-1',
  chapterId: 'c1',
  characterId: 'ch-1',
  characterName: 'Mai',
  characterSheetVersion: 1,
  characterSheetImageUrl: 'https://cdn.example/sheet-mai.png',
  pageId: 'p1',
  pageNumber: 1,
  panelId: 'pnl-1',
  panelNumber: 1,
  assetReferenceId: 'art-open-1',
  artworkUrl: null,
  similarityScore: 0.52,
  threshold: 0.75,
  isDeviation: true,
  severity: 'Warning',
  message: 'Màu áo lệch character sheet',
  status: 'Open',
  detectedAt: '2026-12-25T08:00:00Z',
  ...over,
});

const makeReport = (deviations: VisualDeviationDto[]): VisualConsistencyReportDto => ({
  chapterId: 'c1',
  chapterNumber: 1,
  chapterTitle: 'Vision Test',
  checkedAt: '2026-12-25T08:00:00Z',
  threshold: 0.75,
  totalEvaluated: deviations.length,
  passedCount: 0,
  deviationCount: deviations.length,
  openDeviationCount: deviations.filter((d) => d.status === 'Open').length,
  blockingDeviationCount: 0,
  deviations,
});

describe('VisualChecksTab', () => {
  const panels = [{ id: 'pnl-1', pageId: 'p1', panelNumber: 1, readingOrder: 1 }];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_chap, id) => ({
      url: `/assets/${id}`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));
  });

  it('hiện cả ảnh Character sheet và ảnh đã chấm cho phát hiện đang mở, bấm ảnh mở lightbox', async () => {
    const user = userEvent.setup();
    render(
      <VisualChecksTab
        report={makeReport([makeDeviation()])}
        pageId='p1'
        panels={panels}
        canTriage={true}
        busy={null}
        onRun={vi.fn()}
        onTriage={vi.fn()}
      />,
    );

    const sheetImg = await screen.findByAltText('Character sheet');
    const artworkImg = await screen.findByAltText('Bản vẽ');
    expect(sheetImg).toHaveAttribute('src', 'https://cdn.example/sheet-mai.png');
    expect(artworkImg).toHaveAttribute('src', 'http://api/assets/art-open-1');
    expect(artworkService.getArtworkAccessLink).toHaveBeenCalledWith('c1', 'art-open-1');

    await user.click(artworkImg);
    await waitFor(() => {
      expect(document.querySelector('.yarl__container')).toBeInTheDocument();
    });
  });

  it('gập phát hiện ảnh cũ và không gọi tải ảnh cho tới khi người dùng mở', async () => {
    render(
      <VisualChecksTab
        report={makeReport([
          makeDeviation({
            findingId: 'vf-stale-1',
            status: 'Stale',
            assetReferenceId: 'art-stale-1',
          }),
        ])}
        pageId='p1'
        panels={panels}
        canTriage={true}
        busy={null}
        onRun={vi.fn()}
        onTriage={vi.fn()}
      />,
    );

    const staleItem = screen.getByTestId('visual-stale-vf-stale-1');
    const details = staleItem.querySelector('details') as HTMLDetailsElement;
    expect(details).not.toHaveAttribute('open');
    expect(artworkService.getArtworkAccessLink).not.toHaveBeenCalled();
    expect(within(staleItem).queryByRole('img')).not.toBeInTheDocument();

    details.open = true;
    fireEvent(details, new Event('toggle'));

    expect(await within(staleItem).findByAltText('Character sheet')).toHaveAttribute(
      'src',
      'https://cdn.example/sheet-mai.png',
    );
    expect(await within(staleItem).findByAltText('Ảnh cũ đã chấm')).toHaveAttribute(
      'src',
      'http://api/assets/art-stale-1',
    );
    expect(artworkService.getArtworkAccessLink).toHaveBeenCalledWith('c1', 'art-stale-1');
  });

  it('ghi "Ảnh cũ đã chấm" cho độ lệch đang mở khi khung đã có bản mới hơn', async () => {
    const tab = (stageArtworks: { id: string; panelId: string; versionNumber: number }[]) => (
      <VisualChecksTab
        report={makeReport([makeDeviation({ panelId: 'pnl-1', assetReferenceId: 'art-v1' })])}
        pageId='p1'
        panels={panels}
        stageArtworks={stageArtworks}
        canTriage={true}
        busy={null}
        onRun={vi.fn()}
        onTriage={vi.fn()}
      />
    );
    const v1 = { id: 'art-v1', panelId: 'pnl-1', versionNumber: 1 };
    const { rerender } = render(tab([v1]));
    expect(await screen.findByAltText('Bản vẽ')).toBeInTheDocument();

    rerender(tab([v1, { id: 'art-v2', panelId: 'pnl-1', versionNumber: 2 }]));
    expect(await screen.findByAltText('Ảnh cũ đã chấm')).toBeInTheDocument();
  });

  it('giữ nguyên các nút phân loại và cảnh báo xung đột 409', async () => {
    const onReload = vi.fn();
    const user = userEvent.setup();
    render(
      <VisualChecksTab
        report={makeReport([makeDeviation()])}
        pageId='p1'
        panels={panels}
        canTriage={true}
        busy={null}
        triageConflict='Phát hiện vừa được cập nhật.'
        onReload={onReload}
        onRun={vi.fn()}
        onTriage={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Xác nhận lỗi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Không phải lỗi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bỏ qua' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cần làm rõ' })).toBeInTheDocument();
    expect(screen.getByTestId('visual-triage-conflict')).toHaveTextContent(
      'Phát hiện vừa được cập nhật.',
    );

    await user.click(screen.getByTestId('visual-triage-reload-btn'));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
