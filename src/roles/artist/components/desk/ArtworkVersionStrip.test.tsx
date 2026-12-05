import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { artworkService } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { ArtworkVersionStrip } from './ArtworkVersionStrip';

vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    getArtworkAccessLink: vi.fn(),
    restoreArtworkVersion: vi.fn(),
  },
  resolveArtworkUrl: (url: string) => `https://cdn.example.com${url}`,
  toThumbnailUrl: (url: string) => `${url}?size=thumb`,
}));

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

  it('hiện nhãn "Dựa trên AI #n" và dấu nhỏ "từng tải AI #n" trên dải version Artist (TASK-425.39)', () => {
    const v1: AssetReferenceDto = {
      ...mkRef('ref-dl', 1),
      aiDownloadDraftIds: ['draft-1'],
      aiDownloadDeclined: false,
      hasAiLineage: true,
    };
    const v2: AssetReferenceDto = {
      ...mkRef('ref-declined', 2),
      aiDownloadDraftIds: ['draft-2'],
      aiDownloadDeclined: true,
      hasAiLineage: false,
    };

    render(
      <ArtworkVersionStrip
        chapterId='chap-1'
        versions={[v1, v2]}
        selectedPanelId='panel-1'
        panels={panels}
        canRestore={true}
        draftNumberById={{ 'draft-1': 1, 'draft-2': 2 }}
        onRestored={vi.fn()}
      />,
    );

    // Filmstrip: bản mới nhất (v2) đang chọn mặc định; nhãn AI hiện cho bản đang chọn.
    expect(screen.getByTestId('artwork-version-ai-declined-badge-ref-declined')).toHaveTextContent(
      'từng tải AI #2',
    );
    expect(screen.getByTestId('artwork-version-ai-mark-ref-dl')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artwork-version-item-ref-dl'));
    expect(screen.getByTestId('artwork-version-ai-badge-ref-dl')).toHaveTextContent(
      'Dựa trên AI #1',
    );
  });
});
