import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { aiImageDraftsService, type AiVersionGraphDto } from '@/services/aiImageDrafts.service';
import { artworkService } from '@/services/artwork.service';
import { assignmentService } from '@/services/assignment.service';
import { AiVersionGraphModal } from './AiVersionGraphModal';

const MOCK_GRAPH: AiVersionGraphDto = {
  panelId: 'pan-1',
  pageId: 'pg-1',
  stages: [
    {
      stageId: 'stg-pencil',
      name: 'Pencil',
      stageOrder: 1,
      aiImageTool: 'TextToImage',
      aiPixelsInFinal: false,
      approvedPriorVersionId: null,
      currentVersionId: 'ver-p1',
      versions: [
        {
          kind: 'Version',
          id: 'ver-p1',
          versionNumber: 1,
          source: 'Manual',
          sha256: 'sha-pencil-001',
          byUserId: 'u-artist',
          createdAt: '2026-12-03T08:00:00Z',
          isCurrent: true,
        },
      ],
      drafts: [],
    },
    {
      stageId: 'stg-ink',
      name: 'Ink',
      stageOrder: 2,
      aiImageTool: 'LineArt',
      aiPixelsInFinal: true,
      approvedPriorVersionId: 'ver-p1',
      currentVersionId: 'ver-ink1',
      versions: [
        {
          kind: 'Version',
          id: 'ver-ink1',
          versionNumber: 2,
          source: 'AiDraft',
          sha256: 'sha-same-999',
          byUserId: 'u-artist',
          createdAt: '2026-12-03T09:00:00Z',
          isCurrent: true,
          sourceDraftId: 'draft-ink1',
        },
      ],
      drafts: [
        {
          kind: 'Draft',
          id: 'draft-ink1',
          source: 'AiDraft',
          tool: 'LineArt',
          status: 'Used',
          sha256: 'sha-same-999',
          byUserId: 'u-artist',
          createdAt: '2026-12-03T08:50:00Z',
          isCurrent: false,
          usedAssetReferenceId: 'ver-ink1',
          inputAssetReferenceId: 'ver-p1',
        },
      ],
    },
  ],
  references: [],
};

describe('AiVersionGraphModal (TASK-425.20)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(aiImageDraftsService, 'getPanelVersionGraph').mockResolvedValue(MOCK_GRAPH);
    vi.spyOn(artworkService, 'getArtworkAccessLink').mockResolvedValue({
      url: '/api/artworks/signed.png',
    } as any);
    vi.spyOn(aiImageDraftsService, 'fetchDraftImageBlobUrl').mockResolvedValue('blob:draft-img');
  });

  it('renders parallel manual/AI lanes, detects identical SHA-256, and overlays prior approved stage in one click', async () => {
    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        panelLabel='Trang 1 · #1'
        nameById={{ 'u-artist': 'Minh Họa' }}
      />,
    );

    expect(await screen.findByTestId('graph-stage-stg-pencil')).toBeInTheDocument();
    expect(screen.getByTestId('graph-stage-stg-ink')).toBeInTheDocument();
    expect(screen.getByTestId('graph-version-ver-ink1')).toBeInTheDocument();
    expect(screen.getByTestId('graph-draft-draft-ink1')).toBeInTheDocument();

    // Chọn Bản A = ver-ink1 và Bản B = draft-ink1 (cùng SHA-256)
    fireEvent.change(screen.getByTestId('ai-compare-select-a'), {
      target: { value: 'Version:ver-ink1' },
    });
    fireEvent.change(screen.getByTestId('ai-compare-select-b'), {
      target: { value: 'Draft:draft-ink1' },
    });
    expect(await screen.findByTestId('compare-same-sha256')).toBeInTheDocument();

    // Bấm "Chồng lên bản đã duyệt bước trước" trên bước Ink -> chuyển sang chế độ overlay với A=ver-p1, B=ver-ink1
    fireEvent.click(screen.getByTestId('graph-overlay-prior-stg-ink'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-compare-mode-overlay')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect((screen.getByTestId('ai-compare-select-a') as HTMLSelectElement).value).toBe(
        'Version:ver-p1',
      );
      expect((screen.getByTestId('ai-compare-select-b') as HTMLSelectElement).value).toBe(
        'Version:ver-ink1',
      );
    });
  });

  it('ghi rõ ảnh cả trang hay ảnh khung, cắt đúng khung và dịch công đoạn, trạng thái', async () => {
    const [pencil, ink] = MOCK_GRAPH.stages;
    vi.spyOn(aiImageDraftsService, 'getPanelVersionGraph').mockResolvedValue({
      ...MOCK_GRAPH,
      panelNumber: 1,
      boundingBox: '{"unit":"px","x":48,"y":48,"width":1104,"height":540}',
      pageWidthPx: 1200,
      pageHeightPx: 1800,
      stages: [
        pencil,
        {
          ...ink,
          versions: [{ ...ink.versions[0], isWholePage: true }],
          drafts: [ink.drafts[0], { ...ink.drafts[0], id: 'draft-page', isWholePage: true }],
        },
      ],
    });
    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
      />,
    );

    expect(await screen.findByTestId('graph-version-ver-p1')).toHaveTextContent('Khung #1 · v1');
    expect(screen.getByTestId('graph-version-ver-ink1')).toHaveTextContent('Cả trang · v2');
    // Nháp khung và nháp cả trang đếm riêng
    expect(screen.getByTestId('graph-draft-draft-ink1')).toHaveTextContent('Khung #1 · AI #1');
    expect(screen.getByTestId('graph-draft-draft-page')).toHaveTextContent('Cả trang · AI #1');
    expect(screen.getByTestId('graph-draft-draft-page')).toHaveTextContent('Đã dùng');
    expect(screen.getByTestId('graph-stage-stg-pencil')).toHaveTextContent('Phác thảo');
    await waitFor(() =>
      expect(
        screen.getByTestId('graph-thumb-Version:ver-ink1').querySelector('svg[role=img]'),
      ).toHaveAttribute('viewBox', '48 48 1104 540'),
    );
    expect(
      screen.getByTestId('graph-thumb-Version:ver-p1').querySelector('svg[role=img]'),
    ).toBeNull();
  });

  it('switches cleanly to slider comparison mode', async () => {
    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
      />,
    );

    await screen.findByTestId('ai-compare-panel');
    fireEvent.click(screen.getByTestId('ai-compare-mode-slider'));
    expect(await screen.findByTestId('ai-compare-slider')).toBeInTheDocument();
  });

  it('shows both compare images once slow requests finish (no stuck "loading" spinner)', async () => {
    // Ảnh về chậm như mạng thật: trước đây effect chạy lại khi bật cờ "đang tải" nên bỏ mất kết quả, quay mãi
    const later = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 30));
    vi.spyOn(aiImageDraftsService, 'fetchDraftImageBlobUrl').mockImplementation(() =>
      later('blob:draft-img'),
    );
    vi.spyOn(artworkService, 'getArtworkAccessLink').mockImplementation(
      () => later({ url: '/api/artworks/signed.png' }) as any,
    );
    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
      />,
    );

    const sideBySide = await screen.findByTestId('ai-compare-side-by-side');
    await waitFor(() => expect(sideBySide.querySelectorAll('img')).toHaveLength(2));
    expect(sideBySide.querySelector('img[src="blob:draft-img"]')).not.toBeNull();

    // Thẻ nào cũng có ảnh thu nhỏ; bấm vào thì bản đó thành Bản B
    const thumb = screen.getByTestId('graph-thumb-Version:ver-p1');
    await waitFor(() => expect(thumb.querySelector('img')).not.toBeNull());
    fireEvent.click(thumb);
    expect((screen.getByTestId('ai-compare-select-b') as HTMLSelectElement).value).toBe(
      'Version:ver-p1',
    );
  });

  it('renders AiDownload ("Dựa trên AI #1") and declined download ("từng tải AI #1") badges (TASK-425.39)', async () => {
    vi.spyOn(aiImageDraftsService, 'getPanelVersionGraph').mockResolvedValueOnce({
      ...MOCK_GRAPH,
      stages: [
        {
          ...MOCK_GRAPH.stages[1],
          versions: [
            {
              kind: 'Version',
              id: 'ver-dl-1',
              versionNumber: 3,
              source: 'AiDownload',
              sha256: 'sha-dl-1',
              byUserId: 'u-artist',
              createdAt: '2026-12-03T09:10:00Z',
              isCurrent: false,
              aiDownloadDraftIds: ['draft-ink1'],
              aiDownloadDeclined: false,
            },
            {
              kind: 'Version',
              id: 'ver-declined-1',
              versionNumber: 4,
              source: 'Manual',
              sha256: 'sha-manual-4',
              byUserId: 'u-artist',
              createdAt: '2026-12-03T09:20:00Z',
              isCurrent: true,
              aiDownloadDraftIds: ['draft-ink1'],
              aiDownloadDeclined: true,
            },
          ],
        },
      ],
    });

    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
      />,
    );

    expect(await screen.findByTestId('graph-version-ai-download-ver-dl-1')).toHaveTextContent(
      'Dựa trên AI #1',
    );
    expect(screen.getByTestId('graph-version-ai-declined-ver-declined-1')).toHaveTextContent(
      'từng tải AI #1',
    );
  });

  it('allows Editor to clear AI mark on AiDownload version via clearPanelAiMarks (TASK-425.38 / BE 425.28)', async () => {
    vi.spyOn(aiImageDraftsService, 'getPanelVersionGraph').mockResolvedValue({
      panelId: 'pan-1',
      pageId: 'pg-1',
      references: [],
      stages: [
        {
          stageId: 'st-2',
          stageOrder: 2,
          name: 'Inking',
          aiImageTool: 'LineArt',
          aiPixelsInFinal: true,
          drafts: [
            {
              kind: 'Draft',
              id: 'draft-ink1',
              source: 'AiDraft',
              tool: 'LineArt',
              status: 'Ready',
              byUserId: 'u-artist',
              createdAt: '2026-12-03T09:00:00Z',
              isCurrent: false,
            },
          ],
          versions: [
            {
              kind: 'Version',
              id: 'ver-dl-1',
              versionNumber: 3,
              source: 'AiDownload',
              sha256: 'sha-dl-1',
              byUserId: 'u-artist',
              createdAt: '2026-12-03T09:10:00Z',
              isCurrent: true,
              aiDownloadDraftIds: ['draft-ink1'],
              aiDownloadDeclined: false,
            },
          ],
        },
      ],
    });
    const clearSpy = vi
      .spyOn(assignmentService, 'clearPanelAiMarks')
      .mockResolvedValue(['ver-dl-1']);
    const onCleared = vi.fn();

    render(
      <AiVersionGraphModal
        isOpen={true}
        onClose={vi.fn()}
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        canClearAiMarks={true}
        onAiMarkCleared={onCleared}
      />,
    );

    const clearBtn = await screen.findByTestId('graph-clear-ai-mark-ver-dl-1');
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(clearSpy).toHaveBeenCalledWith('ch-1', ['ver-dl-1']);
      expect(onCleared).toHaveBeenCalled();
    });
  });
});
