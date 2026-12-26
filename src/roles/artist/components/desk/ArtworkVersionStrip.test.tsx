import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as renderUi, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { artworkService } from '@/services/artwork.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import type { AssetReferenceDto, PanelDto, VisualDeviationDto } from '@/types/pipeline';
import { ArtworkVersionStrip } from './ArtworkVersionStrip';

vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    getArtworkAccessLink: vi.fn(),
    restoreArtworkVersion: vi.fn(),
  },
  resolveArtworkUrl: (url: string) => `https://cdn.example.com${url}`,
  toThumbnailUrl: (url: string) => `${url}?size=thumb`,
}));

const render = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

const panels: PanelDto[] = [
  {
    id: 'panel-1',
    pageId: 'page-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{"x":0,"y":0,"width":600,"height":900}',
  } as PanelDto,
];

const mkRef = (
  id: string,
  versionNumber: number,
  panelId: string | null = 'panel-1',
): AssetReferenceDto => ({
  id,
  assetId: `asset-${versionNumber}`,
  chapterId: 'chap-1',
  pageId: 'page-1',
  panelId,
  pipelineStageId: 'stg-pencil',
  versionNumber,
  fileName: `panel1_v${versionNumber}.png`,
  contentType: 'image/png',
  sizeBytes: 1024,
  sha256: `sha-${versionNumber}`,
  reused: false,
  uploadedByUserId: 'u-1',
  createdAt: `2026-11-28T10:0${versionNumber}:00Z`,
});

describe('ArtworkVersionStrip (ART-16)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(assignmentService, 'getStageTaskSubmissions').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_c, refId) => ({
      url: `/api/assets/${refId}.png`,
      expiresAtUtc: '2026-11-28T12:00:00Z',
    }));
  });

  it('hiện dải phiên bản v1, v2, đánh dấu bản mới nhất và gọi restore trên bản cũ', async () => {
    const onRestored = vi.fn().mockResolvedValue(undefined);
    const onToast = vi.fn();
    const v1 = mkRef('ref-1', 1);
    const v2 = mkRef('ref-2', 2);
    const v3 = mkRef('ref-3', 3);
    vi.mocked(artworkService.restoreArtworkVersion).mockResolvedValueOnce(v3);

    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        versions={[v2, v1]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={true}
        onRestored={onRestored}
        onToast={onToast}
      />,
    );

    expect(screen.getByTestId('artwork-version-item-ref-1')).toHaveAttribute(
      'data-version-latest',
      'false',
    );
    expect(screen.getByTestId('artwork-version-item-ref-2')).toHaveAttribute(
      'data-version-latest',
      'true',
    );
    expect(screen.getByTestId('artwork-version-latest-badge-ref-2')).toBeInTheDocument();
    expect(screen.queryByTestId('artwork-version-restore-ref-2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    const restoreBtn = screen.getByTestId('artwork-version-restore-ref-1');
    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(artworkService.restoreArtworkVersion).toHaveBeenCalledWith('chap-1', 'ref-1');
      expect(onRestored).toHaveBeenCalledWith(v3);
    });
    expect(onToast).toHaveBeenCalledWith('success', expect.any(String), expect.any(String));
  });

  it('409 hiện thông báo lỗi (bản đang mới nhất hoặc trang đã duyệt) và nạp lại danh sách', async () => {
    const onRestored = vi.fn().mockResolvedValue(undefined);
    const v1 = mkRef('ref-1', 1);
    const v2 = mkRef('ref-2', 2);
    const conflictErr: any = new Error(
      'Trang đã được duyệt ở công đoạn này. Cần Editor/Producer mở lại trang trước khi khôi phục ảnh cũ.',
    );
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';
    vi.mocked(artworkService.restoreArtworkVersion).mockRejectedValueOnce(conflictErr);

    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        versions={[v1, v2]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={true}
        onRestored={onRestored}
      />,
    );

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    fireEvent.click(screen.getByTestId('artwork-version-restore-ref-1'));

    expect(await screen.findByTestId('artwork-version-conflict-alert')).toHaveTextContent(
      /Trang đã được duyệt/i,
    );
    expect(onRestored).toHaveBeenCalled();
  });

  it('403 ẩn/khóa nút khôi phục; khi canRestore=false thì không hiện nút khôi phục', async () => {
    const v1 = mkRef('ref-1', 1);
    const v2 = mkRef('ref-2', 2);
    const forbiddenErr: any = new Error('Chỉ người đang làm ô mới tải được artwork.');
    forbiddenErr.status = 403;
    forbiddenErr.code = 'FORBIDDEN';
    vi.mocked(artworkService.restoreArtworkVersion).mockRejectedValueOnce(forbiddenErr);

    const { rerender } = render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        versions={[v1, v2]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={true}
        onRestored={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    fireEvent.click(screen.getByTestId('artwork-version-restore-ref-1'));

    await waitFor(() => {
      expect(screen.queryByTestId('artwork-version-restore-ref-1')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('artwork-version-forbidden-hint')).toBeInTheDocument();

    rerender(
      <ArtworkVersionStrip
        chapterId='chap-2'
        versions={[v1, v2]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={false}
        isApprovedCell={true}
        onRestored={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('artwork-version-restore-ref-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('artwork-version-approved-hint')).toBeInTheDocument();
  });

  it('chỉ hiện nhãn Đầu vào cũ khi inputFreshness là Outdated và không khoá nút khôi phục', () => {
    const v1 = { ...mkRef('ref-1', 1), inputFreshness: 'Outdated' as const };
    const v2 = { ...mkRef('ref-2', 2), inputFreshness: 'Current' as const };

    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        versions={[v1, v2]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={true}
        onRestored={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('input-freshness-outdated-badge')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    expect(screen.getByTestId('input-freshness-outdated-badge')).toHaveTextContent('Đầu vào cũ');
    expect(screen.getByTestId('artwork-version-restore-ref-1')).not.toBeDisabled();
  });

  it('chỉ tải nguồn gốc khi mở phiên bản, rồi hiện người tải, lần nộp và cảnh báo của đúng bản đó', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      { userId: 'u-1', fullName: 'Lan Artist' },
      { userId: 'u-2', fullName: 'Minh Editor' },
    ] as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's-1',
        attemptNumber: 1,
        status: 'Rejected',
        submittedByUserId: 'u-1',
        submittedAt: '2026-11-28T11:00:00Z',
        artworkReferenceIds: ['ref-1'],
        decidedByUserId: 'u-2',
        decidedAt: '2026-11-28T12:00:00Z',
        decisionComment: 'Sửa bàn tay',
      },
    ]);
    const finding = {
      findingId: 'f-1',
      assetReferenceId: 'ref-1',
      panelId: 'panel-1',
      characterName: 'Mai',
      similarityScore: 0.4,
      threshold: 0.8,
      status: 'Open',
    } as VisualDeviationDto;

    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        workspaceId='ws-1'
        taskId='task-1'
        versions={[mkRef('ref-1', 1), mkRef('ref-2', 2)]}
        selectedPanelId='panel-1'
        panels={panels}
        replacedFindings={[finding]}
        canRestore={true}
        onRestored={vi.fn()}
      />,
    );
    expect(assignmentService.getStageTaskSubmissions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    const detail = within(screen.getByTestId('artwork-version-detail'));
    expect(await detail.findByText('Lan Artist')).toBeInTheDocument();
    expect(await detail.findByText('Bị trả về')).toBeInTheDocument();
    expect(detail.getByText('Sửa bàn tay')).toBeInTheDocument();
    expect(detail.getByText('Tệp tải lên')).toBeInTheDocument();
    expect(detail.getByTestId('artist-vision-deviation-f-1')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-2'));
    expect(screen.queryByTestId('artist-vision-deviation-f-1')).not.toBeInTheDocument();
    expect(screen.queryByText('Sửa bàn tay')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-2'));
    expect(screen.queryByTestId('artwork-version-detail')).not.toBeInTheDocument();
  });

  it('báo lỗi khi không tải được lịch sử nộp thay vì coi như chưa nộp', async () => {
    vi.mocked(assignmentService.getStageTaskSubmissions).mockRejectedValue(new Error('500'));
    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        taskId='task-1'
        versions={[mkRef('ref-1', 1)]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={false}
        onRestored={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('artwork-version-item-ref-1'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được lịch sử nộp');
  });
});
