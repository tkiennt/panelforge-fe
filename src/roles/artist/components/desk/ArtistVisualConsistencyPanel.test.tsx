import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render as renderUi, screen, fireEvent, within } from '@testing-library/react';
import { artworkService } from '@/services/artwork.service';
import { ArtistVisualConsistencyPanel } from './ArtistVisualConsistencyPanel';
import type { ImageConsistencyResultDto, VisualDeviationDto } from '@/types/pipeline';

const render = (ui: React.ReactElement) => {
  const client = new QueryClient();
  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

const makeDeviation = (over: Partial<VisualDeviationDto> = {}): VisualDeviationDto => ({
  findingId: 'dev-1',
  chapterId: 'chap-1',
  characterId: 'char-1',
  characterName: 'Kaito',
  characterSheetVersion: 2,
  characterSheetImageUrl: 'https://cdn.example/sheet-kaito.png',
  pageId: 'page-1',
  pageNumber: 1,
  panelId: 'panel-1',
  panelNumber: 1,
  artworkUrl: 'https://cdn.example/panel-1.png',
  similarityScore: 0.62,
  threshold: 0.8,
  isDeviation: true,
  severity: 'Warning',
  message: 'Tóc và áo khoác lệch so với bản đã khoá',
  summaryReason: 'Màu tóc và kiểu áo khác thiết kế gốc',
  status: 'Open',
  triageNote: null,
  detectedAt: '2026-11-30T08:00:00Z',
  detailedDeviations: [
    { aspect: 'hair', description: 'Mái bị chẻ sai bên', regionHint: 'trên trán' },
    { aspect: 'outfit', description: 'Thiếu phù hiệu vai áo' },
  ],
  ...over,
});

describe('ArtistVisualConsistencyPanel (TASK-419 / TASK-420)', () => {
  const panels = [
    { id: 'panel-1', panelNumber: 1, readingOrder: 1 },
    { id: 'panel-2', panelNumber: 2, readingOrder: 2 },
  ];

  it('groups findings on replaced artwork under one closed disclosure', () => {
    render(
      <ArtistVisualConsistencyPanel
        deviations={['a', 'b'].map((findingId) => makeDeviation({ findingId }))}
        panels={panels}
        replacedFindingIds={new Set(['a', 'b'])}
      />,
    );
    const list = screen.getByTestId('artist-visual-deviations-list');
    expect(list.children).toHaveLength(1);
    const group = list.querySelector('details');
    expect(group).not.toHaveAttribute('open');
    expect(group?.querySelectorAll('[data-status]')).toHaveLength(2);
  });
  it('mở cảnh báo cũ thì tải và hiện đúng ảnh đã bị chấm', async () => {
    const preview = vi.fn();
    const access = vi.spyOn(artworkService, 'getArtworkAccessLink').mockResolvedValue({
      url: 'https://cdn.example/old.png',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    });
    render(
      <ArtistVisualConsistencyPanel
        deviations={[makeDeviation({ artworkUrl: null, assetReferenceId: 'old-1' })]}
        panels={panels}
        onPreviewArtwork={preview}
        replacedFindingIds={new Set(['dev-1'])}
      />,
    );
    expect(access).not.toHaveBeenCalled();
    const details = screen
      .getByTestId('artist-vision-deviation-dev-1')
      .querySelector('details') as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    expect(await screen.findByAltText('Ảnh cũ đã chấm')).toHaveAttribute(
      'src',
      'https://cdn.example/old.png',
    );
    expect(access).toHaveBeenCalledWith('chap-1', 'old-1');
    fireEvent.click(screen.getByAltText('Ảnh cũ đã chấm'));
    expect(preview).toHaveBeenCalledWith({
      imageUrl: 'https://cdn.example/old.png',
      title: 'Kaito — Ảnh cũ đã chấm',
    });
    access.mockRestore();
  });

  it('xếp Confirmed nổi bật trước Open, ẩn Ignored/Rejected, thu gọn Stale, so ảnh thiết kế vs ảnh panel và không có nút triage', () => {
    const deviations: VisualDeviationDto[] = [
      makeDeviation({ findingId: 'd-open', status: 'Open', panelId: 'panel-1', panelNumber: 1 }),
      makeDeviation({
        findingId: 'd-confirmed',
        status: 'Confirmed',
        panelId: 'panel-2',
        panelNumber: 2,
        characterName: 'Sora',
        triageNote: 'Sửa lại tóc mái và màu áo giúp anh nhé',
      }),
      makeDeviation({ findingId: 'd-stale', status: 'Stale', characterName: 'Hana' }),
      makeDeviation({ findingId: 'd-ignored', status: 'Ignored', characterName: 'HiddenIgnored' }),
      makeDeviation({
        findingId: 'd-rejected',
        status: 'Rejected',
        characterName: 'HiddenRejected',
      }),
    ];

    render(
      <ArtistVisualConsistencyPanel
        deviations={deviations}
        panels={panels}
        selfCheckLoading={false}
        selfCheckResult={null}
        selfCheckError={null}
      />,
    );

    const list = screen.getByTestId('artist-visual-deviations-list');
    const items = within(list).getAllByRole('listitem');
    // Chỉ có 3 item hiển thị (Confirmed, Open, Stale) — Ignored & Rejected bị ẩn
    expect(screen.queryByText('HiddenIgnored')).not.toBeInTheDocument();
    expect(screen.queryByText('HiddenRejected')).not.toBeInTheDocument();
    expect(
      list.querySelectorAll(':scope > li[data-testid^="artist-vision-deviation-"]'),
    ).toHaveLength(3);

    const cards = Array.from(
      list.querySelectorAll(':scope > li[data-testid^="artist-vision-deviation-"]'),
    );
    expect(cards[0]).toHaveAttribute('data-status', 'Confirmed');
    expect(cards[0].querySelector('details')).toHaveAttribute('open');
    expect(cards[1]).toHaveAttribute('data-status', 'Open');
    expect(cards[2]).toHaveAttribute('data-status', 'Stale');
    expect(cards[2].querySelector('details')).not.toHaveAttribute('open');
    expect(cards[2]).toHaveTextContent('Đã cũ');

    // Hiện ghi chú Editor, chi tiết theo aspect, điểm % và 2 ảnh so sánh
    expect(screen.getByTestId('artist-vision-triage-note-d-confirmed')).toHaveTextContent(
      'Sửa lại tóc mái và màu áo giúp anh nhé',
    );
    expect(items.length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Độ khớp 62%/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Tóc:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Trang phục:/).length).toBeGreaterThan(0);
    expect(screen.getAllByAltText('Thiết kế đã khoá').length).toBeGreaterThan(0);
    expect(screen.getAllByAltText('Ảnh khung tranh').length).toBeGreaterThan(0);

    // Không có nút triage cho Artist
    expect(
      screen.queryByRole('button', { name: /Bỏ qua|Xác nhận|Bác bỏ/i }),
    ).not.toBeInTheDocument();
  });

  it('hiển thị nút Tự kiểm thiết kế với cảnh báo tốn lượt AI, kết quả theo characters[] và lỗi 403', () => {
    const onSelfCheck = vi.fn();
    const result: ImageConsistencyResultDto = {
      panelId: 'panel-1',
      score: 0.71,
      threshold: 0.8,
      passed: false,
      skipped: false,
      summaryReason: 'Khung có 1 nhân vật lệch trang phục',
      deviations: [],
      characters: [
        {
          panelId: 'panel-1',
          characterId: 'char-1',
          characterName: 'Kaito',
          characterSheetVersion: 3,
          score: 0.91,
          threshold: 0.8,
          passed: true,
          skipped: false,
          deviations: [],
        },
        {
          panelId: 'panel-1',
          characterId: 'char-2',
          characterName: 'Sora',
          characterSheetVersion: 1,
          score: 0.65,
          threshold: 0.8,
          passed: false,
          skipped: false,
          summaryReason: 'Thiếu khăn quàng cổ',
          deviations: [{ aspect: 'accessory', description: 'Thiếu khăn quàng đỏ' }],
        },
      ],
    };

    const { rerender } = render(
      <ArtistVisualConsistencyPanel
        deviations={[]}
        panels={panels}
        selectedPanel={{ id: 'panel-1', panelNumber: 1 }}
        selfCheckLoading={false}
        selfCheckResult={null}
        selfCheckError={null}
        onSelfCheckPanel={onSelfCheck}
      />,
    );

    // Không tự chạy
    expect(onSelfCheck).not.toHaveBeenCalled();
    expect(screen.getByText(/Tốn 1 lượt AI/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artist-self-check-vision-btn'));
    expect(onSelfCheck).toHaveBeenCalledWith('panel-1');

    // Hiện kết quả characters[]
    rerender(
      <ArtistVisualConsistencyPanel
        deviations={[]}
        panels={panels}
        selectedPanel={{ id: 'panel-1', panelNumber: 1 }}
        selfCheckLoading={false}
        selfCheckResult={result}
        selfCheckError={null}
        onSelfCheckPanel={onSelfCheck}
      />,
    );

    const resBox = screen.getByTestId('artist-self-check-result');
    expect(within(resBox).getByTestId('artist-self-check-char-char-1')).toHaveTextContent(
      'Đạt thiết kế',
    );
    expect(within(resBox).getByTestId('artist-self-check-char-char-2')).toHaveTextContent(
      'Phát hiện lệch',
    );
    expect(resBox).toHaveTextContent('Phụ kiện:');
    expect(resBox).toHaveTextContent('Thiếu khăn quàng đỏ');

    // Hiện skipped + summaryReason
    rerender(
      <ArtistVisualConsistencyPanel
        deviations={[]}
        panels={panels}
        selectedPanel={{ id: 'panel-1', panelNumber: 1 }}
        selfCheckLoading={false}
        selfCheckResult={{
          panelId: 'panel-1',
          score: 0,
          threshold: 0.8,
          passed: true,
          skipped: true,
          summaryReason: 'Panel chưa gắn nhân vật nào có bản thiết kế đã khoá.',
          deviations: [],
        }}
        selfCheckError={null}
        onSelfCheckPanel={onSelfCheck}
      />,
    );
    expect(screen.getByTestId('artist-self-check-result')).toHaveTextContent('Bỏ qua');
    expect(screen.getByTestId('artist-self-check-result')).toHaveTextContent(
      'Panel chưa gắn nhân vật nào có bản thiết kế đã khoá.',
    );

    // Hiện lỗi 403 từ BE
    rerender(
      <ArtistVisualConsistencyPanel
        deviations={[]}
        panels={panels}
        selectedPanel={{ id: 'panel-1', panelNumber: 1 }}
        selfCheckLoading={false}
        selfCheckResult={null}
        selfCheckError='Chỉ Artist của series này mới tự kiểm ảnh panel được.'
        onSelfCheckPanel={onSelfCheck}
      />,
    );
    expect(screen.getByTestId('artist-self-check-error')).toHaveTextContent(
      'Chỉ Artist của series này mới tự kiểm ảnh panel được.',
    );
  });
});
