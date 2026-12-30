import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { chapterService } from '@/services/chapter.service';
import { aiAgentsService } from '@/services/aiAgents.service';
import { pageService } from '@/services/page.service';
import { ChapterProvenanceModal } from './ChapterProvenanceModal';

vi.mock('@/services/chapter.service', () => ({
  chapterService: { getSnapshots: vi.fn(), getSnapshot: vi.fn() },
}));
vi.mock('@/services/aiAgents.service', () => ({
  aiAgentsService: {
    getProvenanceReport: vi.fn(),
    getRunHistory: vi.fn(),
  },
}));
vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
    getPageHistory: vi.fn(),
    comparePageVersions: vi.fn(),
    restorePageVersion: vi.fn(),
  },
}));

const snapshot = (n: number, isLatest: boolean) => ({
  id: `snap-${n}`,
  chapterId: 'c1',
  snapshotNumber: n,
  chapterVersion: n * 3,
  createdByUserId: 'u1',
  createdByName: 'Alex Producer',
  manifestHash: 'a'.repeat(64),
  isLatest,
  createdAt: '2026-10-17T03:00:00Z',
});

const open = (viewerRole: string) =>
  render(
    <ChapterProvenanceModal
      seriesId='s1'
      chapterId='c1'
      chapterNumber={1}
      chapterTitle='Đêm trăng máu'
      viewerRole={viewerRole}
      onClose={() => {}}
    />,
  );

describe('ChapterProvenanceModal (CF4)', () => {
  beforeEach(() => {
    vi.mocked(chapterService.getSnapshots).mockResolvedValue([
      snapshot(2, true),
      snapshot(1, false),
    ]);
    vi.mocked(chapterService.getSnapshot).mockImplementation(async (_c, id) => ({
      snapshot: snapshot(id === 'snap-2' ? 2 : 1, id === 'snap-2'),
      manifest: {
        chapterId: 'c1',
        chapterVersion: 6,
        pages: [
          {
            pageId: 'p1',
            pageNumber: 1,
            canvasStreamVersion: -1,
            artworkReferenceId: null,
            artworkSha256: null,
          },
        ],
        scriptRevisionIds: ['r1', 'r2'],
        bibleRevisionIds: ['b1'],
      },
      hashVerified: id === 'snap-2',
    }));
    vi.mocked(aiAgentsService.getRunHistory).mockResolvedValue({
      totalCount: 0,
      page: 1,
      pageSize: 50,
      items: [],
    });
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue([
      { id: 'p1', chapterId: 'c1', pageNumber: 1 } as any,
    ]);
    vi.mocked(pageService.getPageHistory).mockResolvedValue({
      pageId: 'p1',
      currentVersion: 2,
      page: 1,
      pageSize: 100,
      totalCount: 2,
      items: [
        {
          version: 2,
          eventType: 'ElementMoved',
          elementId: 'e1',
          actorUserId: 'u1',
          actorName: 'Artist Minh',
          occurredAtUtc: '2026-10-17T03:00:00Z',
          summary: 'Di chuyển bóng',
        },
        {
          version: 1,
          eventType: 'PageCreated',
          elementId: null,
          actorUserId: null,
          actorName: null,
          occurredAtUtc: '2026-10-17T02:00:00Z',
          summary: 'Tạo trang 1',
        },
      ],
    });
  });

  it('liệt kê bản duyệt mới nhất trước, đánh dấu bản hiện hành và kết quả kiểm hash', async () => {
    open('Producer');

    expect(await screen.findByText('Bản duyệt #2')).toBeInTheDocument();
    expect(screen.getByText('Hiện hành')).toBeInTheDocument();
    expect(await screen.findByText(/còn nguyên như lúc duyệt/)).toBeInTheDocument();
    expect(screen.getByText('Chưa có ảnh cả trang')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Bản duyệt #1'));
    expect(await screen.findByText(/hash manifest không khớp/)).toBeInTheDocument();
  });

  it('Publisher xem được tab Provenance chỉ đọc và không có nút khôi phục', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-10-17T04:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 0,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 1,
        aiOriginatedRevisions: 0,
        manualRevisions: 0,
        totalSnapshots: 1,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Revision',
          id: 'art-pub',
          timestamp: '2026-10-17T02:00:00Z',
          summary: 'v1 [Artwork] Pencil — Trang 1',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            versionNumber: 1,
            production: {
              stage: 'Pencil',
              pageNumber: 1,
              panelNumber: null,
              isSelected: true,
              aiSource: 'Unassessed',
            },
          },
        },
      ],
      edges: [],
      timeline: [],
    });
    open('Publisher');
    const reportTab = await screen.findByRole('tab', { name: 'Nguồn gốc' });
    await userEvent.click(reportTab);

    await waitFor(() =>
      expect(aiAgentsService.getProvenanceReport).toHaveBeenCalledWith('s1', 'c1'),
    );
    expect(await screen.findByTestId('artwork-provenance-row-art-pub')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Khôi phục/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Trang|Lịch sử trang|canvas/i }));
    expect(await screen.findByText('Tạo trang 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Khôi phục/i })).not.toBeInTheDocument();
  });

  it('Editor mở tab Provenance: thấy thống kê, truy vết và dòng thời gian', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-10-17T04:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 0,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 1,
        aiOriginatedRevisions: 0,
        manualRevisions: 1,
        totalSnapshots: 1,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Revision',
          id: 'v1',
          timestamp: '2026-10-17T01:00:00Z',
          summary: 'v1 [Script] Sửa tay',
          details: { origin: 'Human', createdBy: 'writer' },
        },
      ],
      edges: [],
      timeline: [
        {
          timestamp: '2026-10-17T01:00:00Z',
          eventType: 'RevisionCreated',
          summary: 'Revision v1 (người)',
          entityId: 'v1',
        },
      ],
    });
    open('Editor');

    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    await waitFor(() =>
      expect(aiAgentsService.getProvenanceReport).toHaveBeenCalledWith('s1', 'c1'),
    );
    expect(await screen.findByText('Do người viết/sửa')).toBeInTheDocument();
    expect(screen.getByText('Revision v1 (người)')).toBeInTheDocument();
  });

  it('báo lỗi BE (vd 403) thay vì để trống', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockRejectedValue(
      new Error('Chỉ Producer hoặc Editor của Workspace xem được Provenance Report.'),
    );
    open('Producer');

    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ Producer hoặc Editor');
  });

  it('truy vết có cả Artist (artwork), Letterer (chèn chữ) và Editor (nộp/duyệt), lọc được theo vai trò', async () => {
    const rev = (id: string, kind: string, role: string, summary: string, at: string) => ({
      nodeType: 'Revision',
      id,
      timestamp: at,
      summary,
      details: { kind, role, versionNumber: 1, origin: 'Human', createdBy: `${role} A` },
    });
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-10-17T04:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 0,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 1,
        aiOriginatedRevisions: 0,
        manualRevisions: 1,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        rev('s', 'Script', 'Writer', 'v1 [Script] Kịch bản', '2026-10-17T01:00:00Z'),
        rev('a', 'Artwork', 'Artist', 'v1 [Artwork] Artwork Ink — Trang 1', '2026-10-17T02:00:00Z'),
        rev(
          'l',
          'Lettering',
          'Letterer',
          'v1 [Lettering] Trang 1 · đặt bóng',
          '2026-10-17T03:00:00Z',
        ),
        rev('r', 'Review', 'Editor', 'v1 [Review] Nộp lần 1: trả về', '2026-10-17T04:00:00Z'),
      ],
      edges: [],
      timeline: [],
    } as any);
    open('Editor');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    const select = await screen.findByLabelText('Chọn revision để truy vết');
    expect(select.querySelectorAll('option')).toHaveLength(4);
    // Không còn thông báo "mới chỉ có Writer" khi đã có vai trò khác
    expect(screen.queryByText(/mới có phiên bản kịch bản/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Đặt chữ' }));
    expect(select.querySelectorAll('option')).toHaveLength(1);
    expect(select).toHaveTextContent('[Letterer]');
    expect(screen.getByText('Vai trò:').nextSibling).toHaveTextContent('Letterer');

    await userEvent.click(screen.getByRole('button', { name: 'Nộp & duyệt (Editor)' }));
    expect(select).toHaveTextContent('Nộp lần 1: trả về');
  });

  it('hiển thị chi tiết production và liên kết bản liền trước (previousVersion), timeline sự kiện mới', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-10-17T05:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 0,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 2,
        aiOriginatedRevisions: 0,
        manualRevisions: 2,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Revision',
          id: 'art-v1',
          timestamp: '2026-10-17T02:00:00Z',
          summary: 'v1 [Artwork] Artwork Ink — Trang 1: page1_ink_v1.png',
          details: {
            kind: 'Artwork',
            role: 'Artist',
            versionNumber: 1,
            origin: 'Human',
            createdBy: 'Artist Minh',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              fileName: 'page1_ink_v1.png',
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-v2',
          timestamp: '2026-10-17T03:00:00Z',
          summary: 'v2 [Artwork] Artwork Ink — Trang 1: page1_ink_v2.png',
          details: {
            kind: 'Artwork',
            role: 'Artist',
            versionNumber: 2,
            origin: 'Human',
            createdBy: 'Artist Minh',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              fileName: 'page1_ink_v2.png',
            },
          },
        },
      ],
      edges: [
        {
          fromId: 'art-v1',
          toId: 'art-v2',
          relationship: 'previousVersion',
        },
      ],
      timeline: [
        {
          timestamp: '2026-10-17T02:00:00Z',
          eventType: 'ArtworkUploaded',
          summary: 'Họa sĩ tải artwork v1',
          entityId: 'art-v1',
        },
        {
          timestamp: '2026-10-17T03:00:00Z',
          eventType: 'LetteringChanged',
          summary: 'Letterer sửa chữ',
          entityId: 'let-1',
        },
        {
          timestamp: '2026-10-17T04:00:00Z',
          eventType: 'WorkSubmitted',
          summary: 'Nộp công đoạn Ink',
          entityId: 'sub-1',
        },
        {
          timestamp: '2026-10-17T04:30:00Z',
          eventType: 'ReviewDecided',
          summary: 'Biên tập viên duyệt',
          entityId: 'rev-1',
        },
      ],
    } as any);

    open('Producer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    // art-v2 là mới nhất nên được chọn mặc định
    expect(await screen.findByText('Chi tiết thực hiện')).toBeInTheDocument();
    expect(screen.getByText('page1_ink_v2.png')).toBeInTheDocument();
    expect(screen.getByText('Ink')).toBeInTheDocument();
    expect(screen.getByText('Trang 1')).toBeInTheDocument();

    // Có liên kết bản liền trước art-v1
    const prevBtn = screen.getByRole('button', {
      name: 'v1 [Artwork] Artwork Ink — Trang 1: page1_ink_v1.png',
    });
    expect(prevBtn).toBeInTheDocument();

    // Bấm bản liền trước thì chuyển truy vết sang art-v1
    await userEvent.click(prevBtn);
    expect(screen.getByText('page1_ink_v1.png')).toBeInTheDocument();

    // Kiểm tra nhãn tiếng Việt cho các loại sự kiện timeline mới
    expect(screen.getByText('Artist tải artwork')).toBeInTheDocument();
    expect(screen.getByText('Letterer chỉnh sửa chữ')).toBeInTheDocument();
    expect(screen.getByText('Nộp công đoạn')).toBeInTheDocument();
    expect(screen.getByText('Editor thẩm định')).toBeInTheDocument();
  });

  it('TASK-432: Writer vẫn xem được tab Provenance; hiển thị nháp ảnh AI, chuỗi dependsOn, aiDownload, gỡ dấu AI, giữ nền AI và 3 KPI mới', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-06T10:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 2,
        acceptedSuggestions: 1,
        rejectedSuggestions: 1,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 2,
        aiOriginatedRevisions: 1,
        manualRevisions: 1,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        aiImageDrafts: 2,
        usedAiImageDrafts: 1,
        aiArtworkVersions: 1,
      },
      nodes: [
        {
          nodeType: 'Suggestion',
          id: 'draft-old',
          timestamp: '2026-12-06T08:00:00Z',
          summary: 'Nháp ảnh AI gốc #1',
          details: {
            kind: 'AiImage',
            status: 'Discarded',
            tool: 'TextToImage',
            provider: 'Gemini',
            model: 'imagen-3',
            seed: 42,
            prompt: 'Cyberpunk rain street draft 1',
            requestedBy: 'Artist Minh',
          },
        },
        {
          nodeType: 'Suggestion',
          id: 'draft-used',
          timestamp: '2026-12-06T08:30:00Z',
          summary: 'Nháp ảnh AI sinh lại #2',
          details: {
            kind: 'AiImage',
            status: 'Used',
            tool: 'FlatColor',
            purpose: 'Production',
            backgroundOnly: true,
            provider: 'Gemini',
            model: 'imagen-3-fast',
            seed: 9988,
            prompt: 'Neon night skyline background only',
            requestedBy: 'Artist Minh',
            decidedBy: 'Artist Minh',
            decidedAt: '2026-12-06T08:35:00Z',
            sha256: 'deadbeef1234567890abcdef',
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-from-draft',
          timestamp: '2026-12-06T09:00:00Z',
          summary: 'v2 [Artwork] FlatColor — Trang 1: panel1_ai.png',
          details: {
            kind: 'Artwork',
            role: 'Artist',
            versionNumber: 2,
            origin: 'AI',
            createdBy: 'Artist Minh',
            production: {
              stage: 'FlatColor',
              pageNumber: 1,
              fileName: 'panel1_ai.png',
              aiSource: 'AiDraft',
              sourceAiImageDraftId: 'draft-used',
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-after-download',
          timestamp: '2026-12-06T08:45:00Z',
          summary: 'v1 [Artwork] Ink — Trang 1: panel1_redraw.png',
          details: {
            kind: 'Artwork',
            role: 'Artist',
            versionNumber: 1,
            origin: 'Human',
            createdBy: 'Artist Minh',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              fileName: 'panel1_redraw.png',
              aiSource: 'AiDownload',
              aiDownloadDeclined: true,
              aiMarkClearedBy: 'Emma Editor',
              aiMarkClearedAt: '2026-12-06T09:10:00Z',
              aiBackgroundKept: true,
              aiBackgroundAnsweredBy: 'Artist Minh',
            },
          },
        },
      ],
      edges: [
        { fromId: 'draft-old', toId: 'draft-used', relationship: 'dependsOn' },
        { fromId: 'draft-used', toId: 'art-from-draft', relationship: 'originatedFrom' },
        { fromId: 'draft-old', toId: 'art-after-download', relationship: 'aiDownload' },
      ],
      timeline: [],
    });

    // Writer vẫn có quyền xem tab Provenance
    open('Writer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    // 3 số liệu mới xuất hiện trong KPI (Nháp ảnh AI xuất hiện ở cả KPI và nguồn AI = AiDraft)
    expect((await screen.findAllByText('Nháp ảnh AI')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Nháp ảnh đã dùng')).toBeInTheDocument();
    expect(screen.getByText('Artwork từ AI')).toBeInTheDocument();

    // Mặc định chọn art-from-draft (mới nhất): hiện chi tiết nháp ảnh AI thay vì manualRevisionNote
    expect(screen.getByTestId('ai-image-draft-details')).toBeInTheDocument();
    expect(screen.getByText('Neon night skyline background only')).toBeInTheDocument();
    expect(screen.getByText('9988')).toBeInTheDocument();
    expect(screen.getByText('Gemini • imagen-3-fast')).toBeInTheDocument();
    expect(screen.getByText('Chỉ nền AI')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nháp ảnh AI gốc #1/ })).toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/)).not.toBeInTheDocument();

    // Chuyển sang art-after-download: hiện cạnh aiDownload, gỡ dấu AI, giữ nền AI
    const select = screen.getByLabelText('Chọn revision để truy vết');
    await userEvent.selectOptions(select, 'art-after-download');
    expect(screen.getByTestId('ai-download-provenance')).toBeInTheDocument();
    expect(screen.getByText('Đã tải ảnh AI gốc')).toBeInTheDocument();
    expect(screen.getByText(/Emma Editor/)).toBeInTheDocument();
    expect(screen.getByText(/Có \(còn giữ nền AI\)/)).toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/)).not.toBeInTheDocument();

    // Lọc theo chip Nháp ảnh AI (Artist)
    await userEvent.click(screen.getByRole('button', { name: 'Nháp ảnh AI (Artist)' }));
    expect(select.querySelectorAll('option')).toHaveLength(2);
    expect(screen.getByText('Nháp ảnh AI sinh lại #2')).toBeInTheDocument();
  });

  it('hiển thị đủ 4 giá trị origin, AiBackground, nháp vá/cả trang và chọn dòng bảng chuyển truy vết', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T10:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 2,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 3,
        aiOriginatedRevisions: 1,
        manualRevisions: 0,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Suggestion',
          id: 'draft-patch',
          timestamp: '2026-12-10T08:00:00Z',
          summary: 'Nháp vá AI',
          details: {
            kind: 'AiImage',
            draftKind: 'Patch',
            patchPanelNumber: 4,
            provider: 'Gemini',
            model: 'imagen-3',
            pageNumber: 1,
          },
        },
        {
          nodeType: 'Suggestion',
          id: 'draft-page',
          timestamp: '2026-12-10T08:10:00Z',
          summary: 'Nháp cả trang',
          details: {
            kind: 'AiImage',
            draftKind: 'Page',
            provider: 'OpenAI',
            model: 'gpt-image-1',
            pageNumber: 2,
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-noai',
          timestamp: '2026-12-10T09:00:00Z',
          summary: 'v1 [Artwork] Pencil — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'NoAiDetected',
            production: {
              stage: 'Pencil',
              pageNumber: 1,
              panelNumber: null,
              isSelected: true,
              aiSource: 'NoAiDetected',
              inputFreshness: 'Outdated',
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-unassessed',
          timestamp: '2026-12-10T08:30:00Z',
          summary: 'v1 [Artwork] Ink — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'Unassessed',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              panelNumber: null,
              isSelected: true,
              aiSource: 'Unassessed',
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-bg',
          timestamp: '2026-12-10T08:20:00Z',
          summary: 'v1 [Artwork] Color — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'AI',
            production: {
              stage: 'Color',
              pageNumber: 1,
              patchPanelNumber: 4,
              isSelected: true,
              aiSource: 'AiBackground',
              sourceAiImageDraftId: 'draft-patch',
            },
          },
        },
      ],
      edges: [{ fromId: 'draft-patch', toId: 'art-bg', relationship: 'originatedFrom' }],
      timeline: [],
    });

    open('Producer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    // Mặc định chọn art-noai: không được ghi "thực hiện thủ công"
    expect(await screen.findByTestId('artwork-provenance-table-section')).toBeInTheDocument();
    expect(screen.getByText(/không thấy dấu AI trên bản ảnh này/i)).toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('input-freshness-outdated-badge')).toHaveTextContent('Đầu vào cũ');

    // Nhấp dòng art-unassessed: không được ghi "thực hiện thủ công"
    await userEvent.click(screen.getByTestId('artwork-provenance-row-art-unassessed'));
    expect(screen.getByText(/chưa được đối chiếu dấu AI/i)).toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/i)).not.toBeInTheDocument();

    // Nhấp dòng art-bg: thấy nhãn Giữ nền AI và Vá khung #4
    await userEvent.click(screen.getByTestId('artwork-provenance-row-art-bg'));
    expect(screen.getAllByText('Giữ nền AI').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Vá khung #4/).length).toBeGreaterThanOrEqual(1);

    // Chọn draft-page từ dropdown: thấy "Cả trang"
    const select = screen.getByLabelText('Chọn revision để truy vết');
    await userEvent.selectOptions(select, 'draft-page');
    expect(screen.getByTestId('ai-image-draft-details')).toHaveTextContent('Cả trang');
  });

  it('TASK-456.26 LỖI 5: bảng hiển thị nhãn đầu vào ngắn kèm title đầy đủ, ẩn model ở dòng NoAiDetected và giữ cuộn ngang', async () => {
    const fullSummary =
      'v1 [Artwork] Artwork Pencil — Trang 1: ai-draft-707cd5cf4c97... (dùng nguyên nháp ảnh AI)';
    const panelSummary = 'v2 [Artwork] Artwork Pencil — Trang 1 Khung 3: panel3.png';

    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T10:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 1,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 4,
        aiOriginatedRevisions: 1,
        manualRevisions: 0,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Revision',
          id: 'inp-page',
          timestamp: '2026-12-10T07:00:00Z',
          summary: fullSummary,
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            production: { stage: 'Pencil', pageNumber: 1, panelNumber: null, isSelected: false },
          },
        },
        {
          nodeType: 'Revision',
          id: 'inp-panel',
          timestamp: '2026-12-10T07:30:00Z',
          summary: panelSummary,
          details: {
            kind: 'Artwork',
            versionNumber: 2,
            production: { stage: 'Pencil', pageNumber: 1, panelNumber: 3, isSelected: false },
          },
        },
        {
          nodeType: 'Suggestion',
          id: 'draft-ai',
          timestamp: '2026-12-10T08:00:00Z',
          summary: 'Nháp ảnh AI',
          details: {
            kind: 'AiImage',
            draftKind: 'Page',
            provider: 'Gemini',
            model: 'imagen-3',
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-ai',
          timestamp: '2026-12-10T09:00:00Z',
          summary: 'v1 [Artwork] Ink — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'AI',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              isSelected: true,
              aiSource: 'AiDraft',
              sourceAiImageDraftId: 'draft-ai',
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-noai-dl',
          timestamp: '2026-12-10T09:30:00Z',
          summary: 'v1 [Artwork] Ink — Trang 2',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'NoAiDetected',
            production: {
              stage: 'Ink',
              pageNumber: 2,
              isSelected: true,
              aiSource: 'NoAiDetected',
            },
          },
        },
      ],
      edges: [
        { fromId: 'inp-page', toId: 'draft-ai', relationship: 'basedOn' },
        { fromId: 'inp-panel', toId: 'draft-ai', relationship: 'basedOn' },
        { fromId: 'draft-ai', toId: 'art-ai', relationship: 'originatedFrom' },
        { fromId: 'draft-ai', toId: 'art-noai-dl', relationship: 'aiDownload' },
      ],
      timeline: [],
    });

    open('Producer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    const aiRow = await screen.findByTestId('artwork-provenance-row-art-ai');
    const aiCells = within(aiRow).getAllByRole('cell');
    expect(aiCells[3]).toHaveTextContent('Gemini • imagen-3');
    expect(aiCells[3]).toHaveClass('min-w-[10rem]');
    expect(aiCells[4]).toHaveTextContent('Pencil v1');
    expect(aiCells[4]).toHaveTextContent('Pencil v2 · Khung #3');
    expect(aiCells[4]).not.toHaveTextContent('ai-draft-707cd5cf4c97');
    expect(within(aiCells[4]).getByTitle(fullSummary)).toBeInTheDocument();
    expect(within(aiCells[4]).getByTitle(panelSummary)).toBeInTheDocument();

    const noAiRow = screen.getByTestId('artwork-provenance-row-art-noai-dl');
    const noAiCells = within(noAiRow).getAllByRole('cell');
    expect(noAiCells[3]).toHaveTextContent('—');
    expect(noAiCells[3]).not.toHaveTextContent('Gemini');

    const region = screen.getByRole('region', {
      name: 'Nguồn gốc tranh theo trang',
    });
    expect(region).toHaveClass('overflow-x-auto');
  });

  it('TASK-456.26 LỖI 8: chỉ hiển thị một tiêu đề, một nút đóng ở đầu và nút Đóng ở chân modal', async () => {
    const onClose = vi.fn();
    render(
      <ChapterProvenanceModal
        seriesId='s1'
        chapterId='c1'
        chapterNumber={1}
        chapterTitle='Đêm trăng máu'
        viewerRole='Producer'
        onClose={onClose}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    expect(screen.getAllByText('Lịch sử & nguồn gốc nội dung')).toHaveLength(1);

    const header = dialog.querySelector('header');
    expect(header).not.toBeNull();
    expect(within(header!).getAllByRole('heading')).toHaveLength(1);
    expect(
      within(header!).getByRole('heading', { name: 'Lịch sử & nguồn gốc nội dung' }),
    ).toBeInTheDocument();
    expect(within(header!).getAllByRole('button', { name: 'Đóng' })).toHaveLength(1);
    expect(within(header!).getByText('Chương 1: Đêm trăng máu')).toBeInTheDocument();

    const describedBy = dialog.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Chương 1: Đêm trăng máu');

    const footer = dialog.querySelector('footer');
    expect(footer).not.toBeNull();
    const footerCloseBtn = within(footer!).getByRole('button', { name: 'Đóng' });
    await userEvent.click(footerCloseBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TASK-522: bảng & thống kê hiển thị AiCandidate là "Ứng viên AI (đã tải nháp)", không hiện model, giữ nguyên dòng AI thật', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-30T10:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 2,
        acceptedSuggestions: 1,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 2,
        aiOriginatedRevisions: 1,
        manualRevisions: 0,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        aiArtworkVersions: 1,
        aiCandidateArtworkVersions: 2,
      },
      nodes: [
        {
          nodeType: 'Suggestion',
          id: 'draft-cand',
          timestamp: '2026-12-30T08:00:00Z',
          summary: 'Nháp ảnh AI tải nháp #1',
          details: {
            kind: 'AiImage',
            draftKind: 'Page',
            provider: 'Gemini',
            model: 'imagen-3',
          },
        },
        {
          nodeType: 'Suggestion',
          id: 'draft-real',
          timestamp: '2026-12-30T07:30:00Z',
          summary: 'Nháp ảnh AI dùng thật #2',
          details: {
            kind: 'AiImage',
            draftKind: 'Page',
            provider: 'OpenAI',
            model: 'gpt-image-1',
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-cand',
          timestamp: '2026-12-30T09:00:00Z',
          summary: 'v2 [Artwork] Ink — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 2,
            origin: 'AiCandidate',
            evidenceLevel: 'System',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              isSelected: true,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'art-real',
          timestamp: '2026-12-30T08:30:00Z',
          summary: 'v1 [Artwork] Pencil — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'AI',
            evidenceLevel: 'EditorApproved',
            production: {
              stage: 'Pencil',
              pageNumber: 1,
              isSelected: true,
              aiSource: 'AiDraft',
              sourceAiImageDraftId: 'draft-real',
            },
          },
        },
      ],
      edges: [
        { fromId: 'draft-cand', toId: 'art-cand', relationship: 'aiDownload' },
        { fromId: 'draft-real', toId: 'art-real', relationship: 'originatedFrom' },
      ],
      timeline: [],
    });

    open('Producer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    const candStatLabel = await screen.findByText('Ảnh ứng viên AI');
    expect(candStatLabel.nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Artwork từ AI').nextElementSibling).toHaveTextContent('1');

    const candRow = screen.getByTestId('artwork-provenance-row-art-cand');
    const candCells = within(candRow).getAllByRole('cell');
    expect(candCells[2]).toHaveTextContent('Ứng viên AI (đã tải nháp)');
    expect(candCells[2]).not.toHaveTextContent('Tải PNG ảnh AI');
    expect(candCells[2]).not.toHaveTextContent('Từ đề xuất AI');
    expect(candCells[3]).toHaveTextContent('—');
    expect(candCells[3]).not.toHaveTextContent('Gemini');
    expect(candCells[3]).not.toHaveTextContent('imagen-3');

    const realRow = screen.getByTestId('artwork-provenance-row-art-real');
    const realCells = within(realRow).getAllByRole('cell');
    expect(realCells[2]).toHaveTextContent('Nháp ảnh AI');
    expect(realCells[3]).toHaveTextContent('OpenAI • gpt-image-1');
  });

  it('TASK-522: ẩn thống kê Ảnh ứng viên AI khi thiếu và ẩn cột Model khi chỉ có dòng AiCandidate', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-30T10:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 1,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 1,
        aiOriginatedRevisions: 0,
        manualRevisions: 0,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
      },
      nodes: [
        {
          nodeType: 'Suggestion',
          id: 'draft-cand-only',
          timestamp: '2026-12-30T08:00:00Z',
          summary: 'Nháp ảnh AI tải nháp',
          details: { kind: 'AiImage', provider: 'Gemini', model: 'imagen-3' },
        },
        {
          nodeType: 'Revision',
          id: 'art-cand-only',
          timestamp: '2026-12-30T09:00:00Z',
          summary: 'v1 [Artwork] Ink — Trang 1',
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            origin: 'AiCandidate',
            evidenceLevel: 'System',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              isSelected: true,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        },
      ],
      edges: [{ fromId: 'draft-cand-only', toId: 'art-cand-only', relationship: 'aiDownload' }],
      timeline: [],
    });

    open('Editor');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    const row = await screen.findByTestId('artwork-provenance-row-art-cand-only');
    expect(within(row).getAllByRole('cell')[2]).toHaveTextContent('Ứng viên AI (đã tải nháp)');
    expect(screen.queryByText('Ảnh ứng viên AI')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Model' })).not.toBeInTheDocument();
  });

  it('TASK-522: chi tiết AiCandidate hiện câu giải thích (kể cả khi nối draft/suggestion), đủ 3 mức bằng chứng và ẩn khi thiếu/lạ', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'c1',
      generatedAtUtc: '2026-12-30T11:00:00Z',
      stats: {
        totalRuns: 0,
        totalSteps: 0,
        totalSuggestions: 2,
        acceptedSuggestions: 0,
        rejectedSuggestions: 0,
        pendingSuggestions: 0,
        modifiedByHumanDecisions: 0,
        totalRevisions: 5,
        aiOriginatedRevisions: 0,
        manualRevisions: 1,
        totalSnapshots: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        aiCandidateArtworkVersions: 4,
      },
      nodes: [
        {
          nodeType: 'Suggestion',
          id: 'draft-linked',
          timestamp: '2026-12-30T06:00:00Z',
          summary: 'Nháp ảnh AI liên kết',
          details: { kind: 'AiImage', provider: 'Gemini', model: 'imagen-3' },
        },
        {
          nodeType: 'Suggestion',
          id: 'sug-linked',
          timestamp: '2026-12-30T06:10:00Z',
          summary: 'Đề xuất AI liên kết',
          details: { provider: 'OpenAI', model: 'gpt-4o' },
        },
        {
          nodeType: 'Revision',
          id: 'rev-cand-dl',
          timestamp: '2026-12-30T10:00:00Z',
          summary: 'v5 [Artwork] Ink — Trang 1 (tải nháp)',
          details: {
            kind: 'Artwork',
            versionNumber: 5,
            origin: 'AiCandidate',
            evidenceLevel: 'System',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              isSelected: true,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'rev-cand-draft',
          timestamp: '2026-12-30T09:00:00Z',
          summary: 'v4 [Artwork] Color — Trang 1 (nối nháp)',
          details: {
            kind: 'Artwork',
            versionNumber: 4,
            origin: 'AiCandidate',
            evidenceLevel: 'SelfDeclared',
            production: {
              stage: 'Color',
              pageNumber: 1,
              isSelected: false,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'rev-cand-plain',
          timestamp: '2026-12-30T08:00:00Z',
          summary: 'v3 [Artwork] Pencil — Trang 1 (không cạnh)',
          details: {
            kind: 'Artwork',
            versionNumber: 3,
            origin: 'AiCandidate',
            evidenceLevel: 'EditorApproved',
            production: {
              stage: 'Pencil',
              pageNumber: 1,
              isSelected: false,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        },
        {
          nodeType: 'Revision',
          id: 'rev-cand-unknown-ev',
          timestamp: '2026-12-30T07:30:00Z',
          summary: 'v2 [Artwork] Ink — Trang 2 (mức lạ)',
          details: {
            kind: 'Artwork',
            versionNumber: 2,
            origin: 'AiCandidate',
            evidenceLevel: 'UnknownLevel',
            production: { isSelected: false },
          },
        },
        {
          nodeType: 'Revision',
          id: 'rev-human-missing-ev',
          timestamp: '2026-12-30T07:00:00Z',
          summary: 'v1 [Script] Sửa tay không có mức bằng chứng',
          details: {
            kind: 'Script',
            versionNumber: 1,
            origin: 'Human',
          },
        },
      ],
      edges: [
        { fromId: 'draft-linked', toId: 'rev-cand-dl', relationship: 'aiDownload' },
        { fromId: 'draft-linked', toId: 'rev-cand-draft', relationship: 'originatedFrom' },
        { fromId: 'sug-linked', toId: 'rev-cand-unknown-ev', relationship: 'originatedFrom' },
      ],
      timeline: [],
    });

    open('Producer');
    await userEvent.click(await screen.findByRole('tab', { name: 'Nguồn gốc' }));

    const select = await screen.findByLabelText('Chọn revision để truy vết');

    // Mặc định chọn rev-cand-dl (System + aiDownload edge)
    expect(screen.getByTestId('ai-candidate-provenance')).toHaveTextContent(
      'Artist đã tải nháp AI trước khi tải ảnh này lên. Chưa đủ căn cứ để kết luận ảnh dùng AI.',
    );
    expect(screen.getByTestId('revision-evidence-level')).toHaveTextContent('Hệ thống ghi nhận');
    expect(screen.queryByText(/thực hiện thủ công/)).not.toBeInTheDocument();
    expect(screen.queryByText('Từ đề xuất AI')).not.toBeInTheDocument();
    expect(screen.queryByText('Tải PNG ảnh AI')).not.toBeInTheDocument();
    expect(screen.queryByText(/imagen-3/)).not.toBeInTheDocument();

    // rev-cand-draft: SelfDeclared + AiImage draft nối qua originatedFrom -> vẫn giải thích ứng viên, không khẳng định AI
    await userEvent.selectOptions(select, 'rev-cand-draft');
    expect(screen.getByTestId('ai-candidate-provenance')).toHaveTextContent(
      'Artist đã tải nháp AI trước khi tải ảnh này lên. Chưa đủ căn cứ để kết luận ảnh dùng AI.',
    );
    expect(screen.getByTestId('revision-evidence-level')).toHaveTextContent('Người vẽ tự khai');
    expect(screen.queryByTestId('ai-image-draft-details')).not.toBeInTheDocument();
    expect(screen.queryByText('Từ đề xuất AI')).not.toBeInTheDocument();
    expect(screen.queryByText(/imagen-3/)).not.toBeInTheDocument();
    expect(screen.queryByText(/thực hiện thủ công/)).not.toBeInTheDocument();

    // rev-cand-plain: EditorApproved + không có cạnh liên kết -> không rơi vào manualRevisionNote
    await userEvent.selectOptions(select, 'rev-cand-plain');
    expect(screen.getByTestId('ai-candidate-provenance')).toHaveTextContent(
      'Artist đã tải nháp AI trước khi tải ảnh này lên. Chưa đủ căn cứ để kết luận ảnh dùng AI.',
    );
    expect(screen.getByTestId('revision-evidence-level')).toHaveTextContent('Editor đã duyệt');
    expect(screen.queryByText(/thực hiện thủ công/)).not.toBeInTheDocument();

    // rev-cand-unknown-ev: evidenceLevel lạ + Suggestion nối qua originatedFrom -> ẩn mức bằng chứng, không khẳng định AI
    await userEvent.selectOptions(select, 'rev-cand-unknown-ev');
    expect(screen.getByTestId('ai-candidate-provenance')).toHaveTextContent(
      'Artist đã tải nháp AI trước khi tải ảnh này lên. Chưa đủ căn cứ để kết luận ảnh dùng AI.',
    );
    expect(screen.queryByTestId('revision-evidence-level')).not.toBeInTheDocument();
    expect(screen.queryByText('UnknownLevel')).not.toBeInTheDocument();
    expect(screen.queryByText('Đề xuất AI liên kết')).not.toBeInTheDocument();
    expect(screen.queryByText(/gpt-4o/)).not.toBeInTheDocument();

    // rev-human-missing-ev: thiếu evidenceLevel -> ẩn gọn
    await userEvent.selectOptions(select, 'rev-human-missing-ev');
    expect(screen.queryByTestId('revision-evidence-level')).not.toBeInTheDocument();
    expect(screen.queryByText('Mức bằng chứng:')).not.toBeInTheDocument();
  });
});
