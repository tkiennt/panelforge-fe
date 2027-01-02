import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { useMemo, useState } from 'react';
import { render, screen, waitFor, within, cleanup, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ScriptEditorView } from './ScriptEditorView';
import { ScreenplayFlowEditor } from '../../components/script/flow/ScreenplayFlowEditor';
import { FocusHeaderContext, type FocusHeaderConfig } from '@/app/focusHeaderContext';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';
import { scriptLineService } from '@/services/scriptLine.service';
import { chapterService } from '@/services/chapter.service';
import { bibleService } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { aiAgentsService } from '@/services/aiAgents.service';
import { useIsPersonalWorkspace } from '@/hooks/queries/useWorkspaces';

// Dải Arc/tuyến có test riêng (ScriptStoryStrip.test.tsx) và cần QueryClient.
vi.mock('./ScriptStoryStrip', () => ({ ScriptStoryStrip: () => null }));

vi.mock('@/hooks/queries/useWorkspaces', () => ({ useIsPersonalWorkspace: vi.fn(() => false) }));

vi.mock('@/services/page.service', () => ({
  pageService: {
    fetchPagesByChapter: vi.fn(),
    getPagesByChapter: vi.fn(),
    createPage: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
    createPanel: vi.fn(),
    assignPanelScriptLines: vi.fn(),
  },
}));

vi.mock('@/services/scriptLine.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/scriptLine.service')>()),
  scriptLineService: {
    getChapterScriptLines: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    getChapterById: vi.fn(),
    updateOutline: vi.fn(),
    getScriptVersions: vi.fn(),
    getScriptVersion: vi.fn().mockResolvedValue(null),
    getScriptWorkingCopy: vi.fn(),
    getScriptWorkingCopyDraft: vi.fn(),
    saveScriptWorkingCopy: vi.fn(),
    discardScriptWorkingCopy: vi.fn(),
    restoreScriptVersion: vi.fn(),
    saveChapterScript: vi.fn(),
    submitChapterScript: vi.fn(),
    getScriptComments: vi.fn(),
    resolveScriptComment: vi.fn(),
    closeScriptComment: vi.fn(),
    withdrawScriptComment: vi.fn(),
    recallScript: vi.fn(),
    createChapter: vi.fn(),
    deleteChapter: vi.fn(),
  },
}));

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
    createVariant: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    updateStoryArc: vi.fn(),
  },
}));

vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: {
    getChapterCast: vi.fn().mockResolvedValue({
      chapterId: 'chap-1',
      entries: [],
      submitGate: { isPassed: true, blockers: [] },
      gate: { isPassed: true, blockers: [] },
    }),
    setChapterCastRevision: vi.fn(),
    setBibleEntryCrowd: vi.fn(),
    defineBibleEntry: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    runConsistencyCheck: vi.fn(),
    getConsistencyFindings: vi.fn(),
    triageConsistencyFinding: vi.fn(),
    getChangeRequests: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

const mockChapters = [
  {
    id: 'chap-1',
    seriesId: 'se-1',
    chapterNumber: 1,
    title: 'Khởi đầu',
    versionVector: 5,
    status: 'InProduction' as const,
    pagesCount: 2,
    createdAt: '2026-10-01',
  },
];

const mockScriptLines = [
  {
    id: 'line-1',
    lineOrder: 1,
    speakerLabel: 'Akira',
    dialogueText: 'Họ đang di chuyển. Chuẩn bị đi!',
    panelId: null,
  },
  {
    id: 'line-2',
    lineOrder: 2,
    kind: 'Action' as const,
    stageDirection: 'Akira nhìn xuống đoàn xe',
    panelId: null,
  },
];

const mockBible = {
  id: 'b-1',
  seriesId: 'se-1',
  workspaceId: 'ws-1',
  name: 'Bible',
  version: 1,
  entries: [
    {
      id: 'char-1',
      seriesBibleId: 'b-1',
      category: 0, // Character
      code: 'AKIRA',
      name: 'Akira',
      description: 'Nhân vật chính 20 tuổi',
      detailsJson: '{}',
      priority: 1,
      strictCheck: true,
      isActive: true,
      createdAt: '2026-10-01',
    },
  ],
};

const renderView = (
  props: {
    workspaceRole?: string;
    currentUserId?: string;
    onShowToast?: (title: string, desc: string) => void;
  } = {},
) =>
  render(
    <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/script?chapterId=chap-1']}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/script'
          element={<ScriptEditorView workspaceRole='WRITER' {...props} />}
        />
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/production'
          element={<div>Production script tab</div>}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('ScriptEditorView (UC-06 Writer Script)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useIsPersonalWorkspace).mockReturnValue(false);
    vi.mocked(chapterService.getChapterById).mockReset();
    vi.mocked(chapterService.getScriptVersions).mockReset();
    vi.mocked(chapterService.getScriptWorkingCopy).mockReset();
    vi.mocked(chapterService.getScriptWorkingCopyDraft).mockReset();
    vi.mocked(chapterService.saveScriptWorkingCopy).mockReset();
    vi.mocked(chapterService.discardScriptWorkingCopy).mockReset();
    vi.mocked(chapterService.saveChapterScript).mockReset();
    vi.mocked(chapterService.getScriptWorkingCopyDraft).mockResolvedValue(null);
    vi.mocked(chapterService.saveScriptWorkingCopy).mockResolvedValue({
      baseVersionId: null,
      lineCount: 1,
      contentHash: 'wc-hash',
      updatedAt: '2026-11-28T17:15:00Z',
    });
    vi.mocked(chapterService.discardScriptWorkingCopy).mockResolvedValue(true);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: mockChapters,
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValue(mockChapters[0]);
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue([
      {
        id: 'page-1',
        chapterId: 'chap-1',
        pageNumber: 1,
        layoutFormat: 'Default',
        widthPx: 800,
        heightPx: 1200,
        dpi: 300,
        elementsCount: 1,
      },
    ]);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'page-1',
        panelNumber: 1,
        boundingBox: '{}',
        readingOrder: 1,
        createdAt: '2026-10-01',
      },
    ]);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue(mockBible as any);
    vi.mocked(scriptLineService.getChapterScriptLines).mockResolvedValue(mockScriptLines);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-1',
      workspaceId: 'ws-1',
      title: 'Neon Odyssey',
      storyArc: 'Hành trình vượt qua đêm đen Neo Tokyo.',
      readingDirection: 0,
      genre: 'Cyberpunk',
      format: 'Manga',
      chaptersCount: 1,
      createdAt: '2026-10-01',
      chapters: [],
    });
    vi.mocked(seriesService.updateStoryArc).mockResolvedValue({
      value: 'Story arc mới của series.',
    });
    vi.mocked(chapterService.updateOutline).mockResolvedValue({
      value: 'Outline mới của chương 1.',
    });
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([]);
    vi.mocked(chapterService.saveChapterScript).mockResolvedValue({
      revisionId: 'rev-1',
      versionNumber: 1,
      created: true,
      warnings: [],
    });
    vi.mocked(chapterService.submitChapterScript).mockResolvedValue({
      revisionId: 'rev-1',
      versionNumber: 1,
      created: true,
      warnings: [],
      chapter: mockChapters[0] as any,
    });
    vi.mocked(chapterService.getScriptComments).mockResolvedValue([]);
    vi.mocked(assignmentService.getConsistencyFindings).mockResolvedValue([]);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);
  });

  it('nạp và hiển thị danh sách Chapters, ScriptLines và Characters', async () => {
    const user = userEvent.setup();
    renderView();

    expect(await screen.findByText('Bàn viết kịch bản')).toBeInTheDocument();
    expect(await screen.findByText(/Họ đang di chuyển/)).toBeInTheDocument();
    expect(screen.getByText(/Akira nhìn xuống đoàn xe/)).toBeInTheDocument();
    expect(screen.getAllByText(/^AKIRA:?$/).length).toBeGreaterThan(0);
  });

  describe('COL-01: không gian viết riêng không có Gate 1', () => {
    const useScriptStatus = (scriptStatus: 'Draft' | 'InReview') => {
      const chapter = { ...mockChapters[0], status: 'PreProduction' as const, scriptStatus };
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
        items: [chapter],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.mocked(chapterService.getChapterById).mockResolvedValue(chapter);
    };

    it('Studio: Writer thấy nút Gửi duyệt', async () => {
      useScriptStatus('Draft');
      renderView();

      expect(await screen.findByTestId('script-submit-btn')).toHaveTextContent('Gửi duyệt');
      expect(useIsPersonalWorkspace).toHaveBeenCalledWith('ws-1');
    });

    it('Không gian riêng: ẩn Gửi duyệt ở bản thảo', async () => {
      vi.mocked(useIsPersonalWorkspace).mockReturnValue(true);
      useScriptStatus('Draft');
      renderView();

      await screen.findByText(/Họ đang di chuyển/);
      expect(screen.getByTestId('open-script-history-btn')).toBeInTheDocument();
      expect(screen.queryByTestId('script-submit-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('script-withdraw-btn')).not.toBeInTheDocument();
    });

    it('Không gian riêng: bản đã gửi vẫn rút được, không gửi lại được', async () => {
      vi.mocked(useIsPersonalWorkspace).mockReturnValue(true);
      useScriptStatus('InReview');
      renderView();

      expect(await screen.findByTestId('script-withdraw-btn')).toBeEnabled();
      expect(screen.queryByTestId('script-submit-btn')).not.toBeInTheDocument();
    });
  });

  it('formatChapterOption không làm lặp "Chương 1: Chương 1"', async () => {
    const { formatChapterOption } = await import('../../utils/chapterFormat');
    expect(formatChapterOption(1, 'Chương 1: Cơn Bão Deadline')).toBe('Chương 1: Cơn Bão Deadline');
    expect(formatChapterOption(1, 'Chương 1')).toBe('Chương 1');
    expect(formatChapterOption(1, 'chương 1 - Tiếng sấm')).toBe('Chương 1: Tiếng sấm');
    expect(formatChapterOption(2, 'Khởi đầu mới')).toBe('Chương 2: Khởi đầu mới');
    expect(formatChapterOption(3, null)).toBe('Chương 3');
    expect(formatChapterOption(3, '')).toBe('Chương 3');
  });

  it('cho phép mở Series Bible qua nút trên header', async () => {
    const user = userEvent.setup();
    renderView();

    const bibleBtn = await screen.findByTestId('rail-characters-btn');
    await user.click(bibleBtn);

    const drawer = await screen.findByTestId('script-right-bible-panel');
    expect(drawer).toBeInTheDocument();
  });

  it('tạo thời kỳ ở thẻ chương với chapter binding rồi tải lại cast', async () => {
    const user = userEvent.setup();
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu',
      entities: [
        {
          bibleEntryId: 'char-1',
          code: 'AKIRA',
          name: 'Akira',
          category: 'Character',
          isStub: false,
          isCrowd: false,
          source: 'Speaker',
          bibleStatus: 'Draft',
          boundRevision: {
            revisionId: 'rev-default',
            versionNumber: 1,
            variantLabel: 'Mặc định',
            status: 'CanonLocked',
            isCanonLocked: true,
          },
          chosenByWriter: false,
          panelRevisions: [],
          availableRevisions: [],
          mentions: [],
        },
      ],
      submitGate: { canSubmit: true, blockers: [] },
      gate: { canStart: true, blockers: [] },
    });
    vi.mocked(bibleService.createVariant).mockResolvedValue({
      id: 'rev-teen',
      bibleEntryId: 'char-1',
      versionNumber: 2,
      summary: '',
      snapshotJson: '{}',
      contentHash: 'hash',
      isInitialVersion: false,
      createdAt: '2026-12-04',
      stageName: 'Thiếu niên',
      reviewStatus: 'Draft',
    });

    renderView({ workspaceRole: 'WRITER' });
    await user.click(await screen.findByTestId('rail-characters-btn'));
    const drawer = await screen.findByTestId('script-right-bible-panel');
    await user.click(within(drawer).getByTestId('chapter-cast-entity-char-1'));
    await user.click(within(drawer).getByRole('button', { name: /Thời kỳ mới/ }));
    await user.type(within(drawer).getByLabelText(/Tên thời kỳ/), 'Thiếu niên');
    await user.type(within(drawer).getByLabelText('Mô tả'), 'Áo khoác ngắn');
    await user.click(
      within(within(drawer).getByTestId('new-era-form')).getByRole('button', { name: 'Lưu' }),
    );

    await waitFor(() =>
      expect(bibleService.createVariant).toHaveBeenCalledWith('se-1', 'char-1', {
        stageName: 'Thiếu niên',
        artistNotes: 'Áo khoác ngắn',
        description: 'Áo khoác ngắn',
        chapterId: 'chap-1',
        bindTo: 'chapter',
      }),
    );
    await waitFor(() => expect(chapterCastService.getChapterCast).toHaveBeenCalledTimes(2));
  });

  it('tạo thời kỳ theo Panel rồi đặt revision mới vào bản thảo chưa lưu', async () => {
    const user = userEvent.setup();
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu',
      entities: [
        {
          bibleEntryId: 'char-1',
          code: 'AKIRA',
          name: 'Akira',
          category: 'Character',
          isStub: false,
          isCrowd: false,
          source: 'Speaker',
          bibleStatus: 'Draft',
          chosenByWriter: false,
          panelRevisions: [],
          availableRevisions: [],
          mentions: [],
        },
      ],
      submitGate: { canSubmit: true, blockers: [] },
      gate: { canStart: true, blockers: [] },
    });
    vi.mocked(bibleService.createVariant).mockResolvedValue({
      id: 'rev-teen',
      bibleEntryId: 'char-1',
      versionNumber: 2,
      summary: '',
      snapshotJson: '{}',
      contentHash: 'hash',
      isInitialVersion: false,
      createdAt: '2026-12-04',
      stageName: 'Thiếu niên',
      reviewStatus: 'Draft',
    });

    renderView({ workspaceRole: 'WRITER' });
    await user.click(await screen.findByTestId('rail-characters-btn'));
    await user.click(await screen.findByRole('button', { name: 'Đặt theo khung' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('radio', { name: 'Akira' }));
    await user.click(within(dialog).getByRole('button', { name: /Thời kỳ mới/ }));
    await user.type(within(dialog).getByLabelText(/Tên thời kỳ/), 'Thiếu niên');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() =>
      expect(bibleService.createVariant).toHaveBeenCalledWith('se-1', 'char-1', {
        stageName: 'Thiếu niên',
        chapterId: 'chap-1',
        bindTo: 'panel',
      }),
    );
    await waitFor(() => {
      const panelNode = document.querySelector('[data-cast-revisions*="Thiếu niên"]');
      expect(panelNode).toBeInTheDocument();
    });
    expect(document.querySelector('[data-label*="Akira · Thiếu niên"]')).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
  });

  it('không cho phép Writer tạo chapter, chỉ Producer mới có quyền tạo và xoá chapter (Zero-Trust RBAC)', async () => {
    // 1. Khi vai trò là WRITER
    renderView({ workspaceRole: 'WRITER' });
    await screen.findByText(/Họ đang di chuyển/);
    // Nút xoá chapter không xuất hiện cho Writer
    expect(screen.queryByTestId('delete-current-chapter-btn')).not.toBeInTheDocument();

    // 2. Khi vai trò là PRODUCER
    cleanup();
    renderView({ workspaceRole: 'PRODUCER' });
    expect(await screen.findByText('Production script tab')).toBeInTheDocument();
  });

  it('hiển thị banner khi kịch bản đã đóng băng', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
      items: [
        {
          ...mockChapters[0],
          isScriptFrozen: true,
          scriptContentHash: '9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValueOnce({
      ...mockChapters[0],
      isScriptFrozen: true,
      scriptContentHash: '9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef',
    });

    renderView({ workspaceRole: 'PRODUCER' });
    expect(await screen.findByTestId('script-frozen-banner')).toBeInTheDocument();
  });

  it('bàn viết dựng sẵn paper-editor-sheet cho chương', async () => {
    renderView({ workspaceRole: 'WRITER' });
    await screen.findByText(/Họ đang di chuyển/);

    const sheet = await screen.findByTestId('paper-editor-sheet');
    expect(sheet).toBeInTheDocument();
  });

  it('hỗ trợ tạo mã tạm và lưu vào tempBibleCodes', async () => {
    const { getTempBibleCodes, saveTempBibleCode } = await import('@/shared/utils/tempBibleCodes');
    renderView({ workspaceRole: 'WRITER' });
    await screen.findByText(/Họ đang di chuyển/);

    saveTempBibleCode({
      code: 'CHR-LAM-DU',
      name: 'Lâm Du',
      category: 'Character',
      chapterNumber: 1,
    });

    const codes = getTempBibleCodes();
    expect(codes.some((c) => c.code === 'CHR-LAM-DU')).toBe(true);
  });

  it('Gộp banner: khi kịch bản đóng băng chỉ hiển thị 1 dải thông báo script-frozen-banner duy nhất', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
      items: [
        {
          ...mockChapters[0],
          isScriptFrozen: true,
          scriptContentHash: 'abc123hash',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValueOnce({
      ...mockChapters[0],
      isScriptFrozen: true,
      scriptContentHash: 'abc123hash',
    });

    renderView({ workspaceRole: 'WRITER' });
    await screen.findByText(/Họ đang di chuyển/);

    const topBanner = await screen.findByTestId('script-frozen-banner');
    expect(topBanner).toBeInTheDocument();
    expect(topBanner).toHaveTextContent('Rê chuột hoặc nhấn Ctrl+. để xem nhanh.');
    // RDS-V23: nhãn Sổ nhãn, không khẳng định đã giao việc khi task còn chưa giao.
    expect(topBanner).toHaveTextContent('Kịch bản đã khoá');
    expect(topBanner).toHaveTextContent(
      'Producer giao trang cho Artist, Letterer trong lưới việc.',
    );
    expect(topBanner).not.toHaveTextContent('Đã giao cho Artist');
  });

  it('SCR-14 / BR-11: xử lý 409 CONFLICT trên saveChapterScript hiện thông báo chuẩn, giữ thay đổi chưa lưu và không tự gửi lại', async () => {
    const user = userEvent.setup();
    const onShowToast = vi.fn();
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'rev-10',
        versionNumber: 10,
        message: 'v10',
        authorUserId: 'u-1',
        createdAt: '2026-10-01',
        lineCount: 1,
        contentHash: 'hash-10',
      },
    ]);

    const conflictErr = new Error('Xung đột phiên bản kịch bản');
    (conflictErr as any).status = 409;
    (conflictErr as any).code = 'STALE_DATA';
    vi.mocked(chapterService.saveChapterScript).mockRejectedValueOnce(conflictErr);

    renderView({ onShowToast });

    await screen.findByText('Bàn viết kịch bản');
    await screen.findByText(/Họ đang di chuyển/);

    // Chèn mẫu định dạng nhanh để tạo thay đổi chưa lưu
    await user.click(await screen.findByTestId('script-actions-trigger'));
    expect(screen.getByRole('button', { name: 'Thêm dòng kịch bản' })).toBeVisible();
    await user.click(screen.getByTestId('rail-ai-btn'));
    await user.click(await screen.findByTestId('quick-template-sfx'));

    expect(await screen.findByText(/Chưa lưu/)).toBeInTheDocument();

    // Bấm lưu (Ctrl+S) -> gặp 409
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
    });

    expect(chapterService.saveChapterScript).toHaveBeenCalledWith(
      'chap-1',
      expect.objectContaining({
        expectedRevisionId: 'rev-10',
      }),
    );

    const expectedMsg =
      'Kịch bản vừa được thay đổi (khôi phục / AI / người khác). Tải lại để xem bản mới nhất.';
    expect(onShowToast).toHaveBeenCalledWith(expectedMsg, '');
    expect(await screen.findByTestId('concurrency-error-banner')).toHaveTextContent(expectedMsg);

    // Không tự động gửi lại mù quáng
    expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);

    // expectedRevisionId không bị ghi đè mù quáng khi chưa tải lại
    vi.mocked(chapterService.saveChapterScript).mockRejectedValueOnce(conflictErr);
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => {
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(chapterService.saveChapterScript).mock.calls[1][1]).toEqual(
      expect.objectContaining({ expectedRevisionId: 'rev-10' }),
    );
  });

  it('BR-11 / quy tắc 9: khôi phục hoặc chấp nhận AI khi đang có chữ chưa lưu thì KHÔNG đè editor, chỉ hiện banner tải lại', async () => {
    const user = userEvent.setup();
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'rev-10',
        versionNumber: 10,
        message: 'v10',
        authorUserId: 'u-1',
        createdAt: '2026-10-01',
        lineCount: 1,
        contentHash: 'hash-10',
      },
    ]);

    renderView();
    await screen.findByText('Bàn viết kịch bản');
    await screen.findByText(/Họ đang di chuyển/);
    await user.click(await screen.findByTestId('script-actions-trigger'));
    await user.click(screen.getByTestId('rail-ai-btn'));
    await user.click(await screen.findByTestId('quick-template-sfx'));
    expect(await screen.findByText(/Chưa lưu/)).toBeInTheDocument();

    // BE vừa tạo rev-11 (khôi phục / AI ở nơi khác)
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue(null as any);
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'rev-11',
        versionNumber: 11,
        message: 'Chấp nhận đề xuất AI (Script)',
        authorUserId: 'u-1',
        createdAt: '2026-10-02',
        lineCount: 1,
        contentHash: 'hash-11',
      },
    ]);
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('panelforge:script-working-copy-changed', {
          detail: { chapterId: 'chap-1' },
        }),
      );
    });

    expect(await screen.findByTestId('concurrency-error-banner')).toHaveTextContent(
      'Kịch bản vừa được thay đổi (khôi phục / AI / người khác). Tải lại để xem bản mới nhất.',
    );
    expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();

    // Vẫn giữ expectedRevisionId cũ: lưu tiếp sẽ bị BE chặn 409 thay vì đè bản mới
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(chapterService.saveChapterScript).toHaveBeenCalled());
    expect(vi.mocked(chapterService.saveChapterScript).mock.calls.at(-1)![1]).toEqual(
      expect.objectContaining({ expectedRevisionId: 'rev-10' }),
    );
  });

  it('BR-08 / BR-11 (SCR-23): sau khi restoreScriptVersion thành công thì tải lại working copy, cập nhật expectedRevisionId và nội dung đang hiển thị', async () => {
    const user = userEvent.setup();
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'rev-10',
        versionNumber: 10,
        message: 'v10',
        authorUserId: 'u-1',
        createdAt: '2026-10-02T00:00:00Z',
        lineCount: 1,
        contentHash: 'hash-10',
      },
      {
        id: 'rev-9',
        versionNumber: 9,
        message: 'Bản gốc ban đầu',
        authorUserId: 'u-1',
        createdAt: '2026-10-01T00:00:00Z',
        lineCount: 1,
        contentHash: 'hash-9',
      },
    ]);

    renderView();
    await screen.findByText(/Họ đang di chuyển/);

    // Mở drawer lịch sử phiên bản
    await user.click(await screen.findByTestId('open-script-history-btn'));
    await user.click(await screen.findByRole('button', { name: 'v9' }));
    const restoreBtn = await screen.findByTestId('restore-script-version-rev-9');

    // Khi restore thành công: BE tạo ScriptVersion mới rev-11 và working copy đổi sang nội dung của rev-9
    vi.mocked(chapterService.restoreScriptVersion).mockResolvedValueOnce({
      revisionId: 'rev-11',
      versionNumber: 11,
      created: true,
      warnings: [],
    });
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValueOnce({
      contentHash: 'hash-11',
      lineCount: 1,
      rows: [
        {
          key: 'page:1',
          type: 'page',
          page: 1,
          panel: 0,
          text: '',
        },
        {
          key: 'panel:1.1',
          type: 'panel',
          page: 1,
          panel: 1,
          text: 'Toàn cảnh thành phố',
        },
        {
          key: 'line:line-1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Akira',
          text: 'Lời thoại đã khôi phục về bản gốc v1!',
        },
      ],
    });
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'rev-11',
        versionNumber: 11,
        message: 'Khôi phục về phiên bản 9',
        authorUserId: 'u-1',
        createdAt: '2026-10-03T00:00:00Z',
        lineCount: 1,
        contentHash: 'hash-11',
      },
    ]);

    await user.click(restoreBtn);

    await waitFor(() => {
      expect(chapterService.restoreScriptVersion).toHaveBeenCalledWith('chap-1', 'rev-9', 'rev-10');
    });
    await waitFor(() => {
      expect(chapterService.getScriptWorkingCopy).toHaveBeenCalledWith('chap-1');
    });

    // Nội dung đang hiển thị được cập nhật theo working copy vừa tải
    expect(await screen.findByText(/Lời thoại đã khôi phục về bản gốc v1!/)).toBeInTheDocument();

    // Lần lưu kế tiếp gửi đúng expectedRevisionId mới ('rev-11'), không còn giữ 'rev-10'
    vi.mocked(chapterService.saveChapterScript).mockResolvedValueOnce({
      revisionId: 'rev-12',
      versionNumber: 12,
      created: true,
      warnings: [],
    });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(chapterService.saveChapterScript).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({
          expectedRevisionId: 'rev-11',
        }),
      );
    });
  });

  it('BR-02 / BR-11: sau khi Accept đề xuất AI LineRewrite thì tải lại working copy và cập nhật expectedRevisionId', async () => {
    const kind = 'LineRewrite';
    vi.mocked(chapterService.getScriptVersions).mockResolvedValueOnce([
      {
        id: 'rev-10',
        versionNumber: 10,
        message: 'v10',
        authorUserId: 'u-1',
        createdAt: '2026-10-01T00:00:00Z',
        lineCount: 1,
        contentHash: 'hash-10',
      },
    ]);
    vi.spyOn(aiAgentsService, 'getChapterRevisions').mockResolvedValue([]);

    renderView();
    await screen.findByText(/Họ đang di chuyển/);

    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValueOnce({
      contentHash: `hash-ai-${kind}`,
      lineCount: 1,
      rows: [
        {
          key: 'line:line-1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Akira',
          text: `Nội dung mới từ AI ${kind}`,
        },
      ],
    });
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: `rev-ai-${kind}`,
        versionNumber: 11,
        message: `Chấp nhận đề xuất AI (${kind})`,
        authorUserId: 'u-1',
        createdAt: '2026-10-03T00:00:00Z',
        lineCount: 1,
        contentHash: `hash-ai-${kind}`,
      },
    ]);

    // Khi review Accept LineRewrite phát sự kiện đồng bộ working copy
    act(() => {
      window.dispatchEvent(
        new CustomEvent('panelforge:script-working-copy-changed', {
          detail: {
            chapterId: 'chap-1',
            source: 'ai-accept',
            kind: 'LineRewrite',
          },
        }),
      );
    });

    await waitFor(() => {
      expect(chapterService.getScriptWorkingCopy).toHaveBeenCalledWith('chap-1');
    });
    expect(await screen.findByText(new RegExp(`Nội dung mới từ AI ${kind}`))).toBeInTheDocument();

    vi.mocked(chapterService.saveChapterScript).mockResolvedValueOnce({
      revisionId: 'rev-12',
      versionNumber: 12,
      created: true,
      warnings: [],
    });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(chapterService.saveChapterScript).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({
          expectedRevisionId: `rev-ai-${kind}`,
        }),
      );
    });
  });

  it('SCR-14: hiển thị toast cảnh báo khi lưu kịch bản trả về warnings (lost refs / kept panels)', async () => {
    const onShowToast = vi.fn();
    vi.mocked(chapterService.saveChapterScript).mockResolvedValueOnce({
      revisionId: 'rev-11',
      versionNumber: 11,
      created: true,
      warnings: ['Trang 2 đã có artwork nên được giữ lại dù không còn trong kịch bản.'],
    });

    renderView({ onShowToast });
    await screen.findByText('Bàn viết kịch bản');
    await screen.findByText(/Họ đang di chuyển/);

    fireEvent.click(await screen.findByTestId('script-actions-trigger'));
    const saveBtn = await screen.findByTestId('flow-sheet-save-btn');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
    });

    expect(onShowToast).toHaveBeenCalledWith(
      'Cảnh báo tham chiếu Series Bible',
      'Trang 2 đã có artwork nên được giữ lại dù không còn trong kịch bản.',
    );
  });

  it('hiển thị link "Mở Bible" trên Gate 1 blocker banner (F#24)', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          ...mockChapters[0],
          status: 'PreProduction',
          isScriptFrozen: false,
          scriptStatus: 'InReview',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      entries: [],
      submitGate: { isPassed: true, blockers: [] },
      gate: {
        isPassed: false,
        canStart: false,
        blockers: [{ entryName: 'Hero Sword', reason: 'Chưa khoá Canon' } as any],
      },
    } as any);

    renderView();

    expect(await screen.findByTestId('start-blocked-banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Bible' })).toBeInTheDocument();
  });

  describe('AI Copilot viết lại dòng thoại (writer.rewrite)', () => {
    it('Writer bấm "Viết lại bằng AI" gọi runCopilot(writer.rewrite, lineId), hiện SuggestionCard và tải lại sau Accept', async () => {
      const user = userEvent.setup();
      const lineSuggestion = {
        id: 'sug-rw-1',
        runId: 'run-rw-1',
        stepId: 'step-rw-1',
        chapterId: 'chap-1',
        kind: 'LineRewrite' as const,
        status: 'Pending' as const,
        summary: 'Viết lại thoại theo giọng nhân vật',
        payload: {
          schemaVersion: 1,
          runId: 'run-rw-1',
          chapterId: 'chap-1',
          task: 'writer.rewrite',
          sourceScriptLineId: 'line-1',
          originalText: 'Họ đang di chuyển. Chuẩn bị đi!',
          suggestedText: 'Đoàn xe chuyển bánh rồi. Sẵn sàng ngay!',
          reason: 'Sắc gọn theo tính cách Akira',
        },
        payloadHash: 'hash-rw-1234',
        baseChapterVersion: 5,
        bibleRevisionIds: [],
        hasBlockingFindings: false,
        createdAt: '2026-11-18T10:00:00Z',
        decisions: [],
        canDecide: true,
        canAccept: true,
      };
      const runCopilotSpy = vi
        .spyOn(aiAgentsService, 'runCopilot')
        .mockResolvedValueOnce(lineSuggestion);
      const reviewSpy = vi.spyOn(aiAgentsService, 'review').mockResolvedValueOnce({
        suggestionId: 'sug-rw-1',
        status: 'Accepted',
        decisionId: 'dec-rw-1',
        resultRevisionId: 'rev-rw-1',
        chapterVersion: 6,
      });

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      const rewriteBtn = await screen.findByRole('button', { name: /Viết lại bằng AI/i });
      await user.click(rewriteBtn);

      expect(runCopilotSpy).toHaveBeenCalledWith('se-1', {
        task: 'writer.rewrite',
        lineId: 'line-1',
      });
      expect(await screen.findByText('Đề xuất Viết lại / Rút gọn thoại')).toBeInTheDocument();

      vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValueOnce({
        contentHash: 'hash-after-rw',
        lineCount: 1,
        rows: [
          {
            key: 'line:line-1',
            type: 'Dialogue',
            page: 1,
            panel: 1,
            label: 'Akira',
            text: 'Đoàn xe chuyển bánh rồi. Sẵn sàng ngay!',
          },
        ],
      });

      await user.click(screen.getByRole('button', { name: /Accept \(cập nhật dòng thoại\)/ }));

      expect(reviewSpy).toHaveBeenCalledWith('se-1', 'sug-rw-1', 'accept', {
        chapterVersion: 5,
      });
      expect(await screen.findByText(/Đoàn xe chuyển bánh rồi/)).toBeInTheDocument();
    });

    it('ẩn nút "Viết lại bằng AI" khi kịch bản Frozen hoặc người dùng không phải Writer', async () => {
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
        items: [{ ...mockChapters[0], isScriptFrozen: true, scriptStatus: 'Frozen' }],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.mocked(chapterService.getChapterById).mockResolvedValueOnce({
        ...mockChapters[0],
        isScriptFrozen: true,
        scriptStatus: 'Frozen',
      });

      const frozenRender = renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);
      expect(screen.queryByRole('button', { name: /Viết lại bằng AI/i })).not.toBeInTheDocument();
      frozenRender.unmount();

      renderView({ workspaceRole: 'PRODUCER' });
      await screen.findByText('Production script tab');
      expect(screen.queryByRole('button', { name: /Viết lại bằng AI/i })).not.toBeInTheDocument();
    });

    it('hiển thị nguyên văn message lỗi 403 và 409 từ Backend khi gọi Viết lại bằng AI', async () => {
      const user = userEvent.setup();
      const { AiApiError } = await import('@/services/aiAgents.service');
      const runCopilotSpy = vi
        .spyOn(aiAgentsService, 'runCopilot')
        .mockRejectedValueOnce(
          new AiApiError('Bạn chưa được phân công viết chương này.', 'FORBIDDEN', 403),
        )
        .mockRejectedValueOnce(
          new AiApiError('Kịch bản chương này đã đóng băng (Frozen).', 'CONFLICT', 409),
        );

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByRole('button', { name: /Viết lại bằng AI/i }));
      expect(
        await screen.findByText('Bạn chưa được phân công viết chương này.'),
      ).toBeInTheDocument();

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByRole('button', { name: /Viết lại bằng AI/i }));
      expect(runCopilotSpy).toHaveBeenCalledTimes(2);
      expect(
        (await screen.findAllByText('Kịch bản chương này đã đóng băng (Frozen).')).length,
      ).toBeGreaterThanOrEqual(1);
    }, 15000);

    it('Accept LineRewrite trả 409 do Series Bible đổi (TASK-397): hiện đúng thông điệp và nút Chạy lại AI', async () => {
      const user = userEvent.setup();
      const { AiApiError } = await import('@/services/aiAgents.service');
      const lineSuggestion = {
        id: 'sug-rw-bible',
        runId: 'run-rw-bible',
        stepId: 'step-rw-bible',
        chapterId: 'chap-1',
        kind: 'LineRewrite' as const,
        status: 'Pending' as const,
        summary: 'Viết gọn hơn',
        payload: {
          task: 'writer.rewrite',
          lineId: 'line-1',
          originalText: 'Họ đang di chuyển',
          suggestedText: 'Họ đang tới gần!',
          reason: 'Nhịp nhanh hơn',
        },
        payloadHash: 'hash1234567890',
        baseChapterVersion: 5,
        bibleRevisionIds: [],
        hasBlockingFindings: false,
        createdAt: '2026-11-30T08:00:00Z',
        decisions: [],
        canDecide: true,
        canAccept: true,
      };
      const bibleChangedMsg =
        'Series Bible đã đổi sau khi AI chạy (Kael). Chạy lại AI để đề xuất dựa trên Bible hiện tại.';
      const runCopilotSpy = vi
        .spyOn(aiAgentsService, 'runCopilot')
        .mockResolvedValueOnce(lineSuggestion)
        .mockResolvedValueOnce({ ...lineSuggestion, id: 'sug-rw-bible-2' });
      vi.spyOn(aiAgentsService, 'review').mockRejectedValueOnce(
        new AiApiError(bibleChangedMsg, 'CONFLICT', 409),
      );

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByRole('button', { name: /Viết lại bằng AI/i }));
      await screen.findByText('Đề xuất Viết lại / Rút gọn thoại');

      await user.click(screen.getByRole('button', { name: /Accept/i }));
      expect(await screen.findByTestId('copilot-ai-error')).toHaveTextContent(bibleChangedMsg);

      const rerunBtn = await screen.findByTestId('copilot-rerun-ai-btn');
      await user.click(rerunBtn);
      await waitFor(() => expect(runCopilotSpy).toHaveBeenCalledTimes(2));
    }, 15000);
  });

  describe('TASK-357 / TASK-358: Mẫu nhanh định dạng & AI Copilot sinh dòng tiếp theo', () => {
    it('Mẫu nhanh chèn khung trống sạch, không chứa câu thoại mẫu cứng (Kael/SHAKIIIIN!!) hay nhãn Beta giả AI', async () => {
      const user = userEvent.setup();
      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      const triggerBtn = screen.getByTestId('rail-ai-btn');
      expect(triggerBtn).toHaveTextContent('Mẫu & AI');
      await user.click(triggerBtn);

      expect(screen.queryByText('Beta')).not.toBeInTheDocument();
      expect(screen.queryByText(/GỢI Ý NHANH THEO NGỮ CẢNH/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Kael/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/SHAKIIIIN/i)).not.toBeInTheDocument();

      await user.click(await screen.findByTestId('quick-template-dialogue'));

      expect(await screen.findByText(/Chưa lưu/)).toBeInTheDocument();
      const sheet = screen.getByTestId('paper-editor-sheet');
      expect(sheet.textContent).not.toMatch(/Kael|Cổng đã đồng bộ|SHAKIIIIN/);
    });

    it('ẩn huy hiệu AI trên nút nổi khi ScreenplayFlowEditor không nhận callback AI thật', async () => {
      const user = userEvent.setup();
      render(
        <ScreenplayFlowEditor
          chapterId='chap-standalone'
          scriptLines={mockScriptLines as any}
          pages={[]}
          panels={[]}
          canEditScript={true}
          isChapterLocked={false}
          onSave={vi.fn()}
        />,
      );

      await user.click(await screen.findByTestId('script-actions-trigger'));
      const triggerBtn = screen.getByTestId('rail-ai-btn');
      expect(triggerBtn).toHaveTextContent('Mẫu nhanh');
      expect(within(triggerBtn).queryByText('AI')).not.toBeInTheDocument();

      await user.click(triggerBtn);
      expect(await screen.findByTestId('quick-template-dialogue')).toBeInTheDocument();
      expect(screen.queryByTestId('ai-next-line-Dialogue')).not.toBeInTheDocument();
    });

    it('nối nút "Viết nháp kịch bản" và "Phân khung bằng AI" mở AiAssistPanel thật cho chương đang mở', async () => {
      const user = userEvent.setup();
      vi.spyOn(aiAgentsService, 'getWorkflowAvailability').mockResolvedValue({
        enabled: true,
        canRunScript: true,
        canRunStoryboard: true,
        reasons: [],
      } as any);
      vi.spyOn(aiAgentsService, 'getSuggestions').mockResolvedValue([]);

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByTestId('open-ai-draft-btn'));
      expect(await screen.findByText('AI · Viết nháp')).toBeInTheDocument();

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByTestId('open-ai-storyboard-btn'));
      expect(await screen.findByText('AI · Phân khung')).toBeInTheDocument();
    });

    it('"Yêu cầu sửa" đề xuất dòng tiếp theo: ghi quyết định kèm lý do rồi chạy lại AI với revisionOfSuggestionId (BR-02)', async () => {
      const user = userEvent.setup();
      const base = {
        runId: 'run-rc-1',
        stepId: 'step-rc-1',
        chapterId: 'chap-1',
        kind: 'ScriptLineInsert' as const,
        status: 'Pending' as const,
        summary: 'Gợi ý 1 dòng Sfx tiếp theo',
        payloadHash: 'hash-rc',
        baseChapterVersion: 5,
        bibleRevisionIds: [],
        hasBlockingFindings: false,
        createdAt: '2026-11-25T08:00:00Z',
        decisions: [],
        canDecide: true,
        canAccept: true,
      };
      const payload = (text: string) => ({
        schemaVersion: 1,
        runId: 'run-rc-1',
        chapterId: 'chap-1',
        afterLineId: 'line-1',
        kind: 'Sfx' as const,
        speaker: null,
        text,
        reason: 'r',
        allowedSpeakers: ['Akira'],
      });
      const runNextLineSpy = vi
        .spyOn(aiAgentsService, 'runNextLine')
        .mockResolvedValueOnce({ ...base, id: 'sug-rc-1', payload: payload('ĐỒNG!') } as any)
        .mockResolvedValueOnce({ ...base, id: 'sug-rc-2', payload: payload('KENG! KENG!') } as any);
      vi.spyOn(aiAgentsService, 'review').mockResolvedValueOnce({
        suggestionId: 'sug-rc-1',
        status: 'ChangesRequested',
        decisionId: 'dec-rc-1',
        resultRevisionId: null,
        chapterVersion: 5,
      } as any);

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);
      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByTestId('ai-next-line-Sfx'));
      expect((await screen.findAllByText(/ĐỒNG!/)).length).toBeGreaterThanOrEqual(1);

      await user.click(screen.getByRole('button', { name: 'Yêu cầu sửa' }));
      await user.type(
        screen.getByPlaceholderText('Lý do yêu cầu sửa (bắt buộc)'),
        'Tiếng hai thanh kiếm va nhau',
      );
      await user.click(screen.getByRole('button', { name: 'Yêu cầu sửa' }));

      await waitFor(() =>
        expect(runNextLineSpy).toHaveBeenLastCalledWith('se-1', {
          chapterId: 'chap-1',
          kind: 'Sfx',
          afterLineId: 'line-1',
          revisionOfSuggestionId: 'sug-rc-1',
        }),
      );
      expect((await screen.findAllByText(/KENG! KENG!/)).length).toBeGreaterThanOrEqual(1);
    });

    it('bấm gợi ý dòng tiếp theo gọi POST copilot/next-line, hiện SuggestionCard chờ Accept/Reject (BR-02) và tải lại sau Accept', async () => {
      const user = userEvent.setup();
      const nextLineSuggestion = {
        id: 'sug-nl-1',
        runId: 'run-nl-1',
        stepId: 'step-nl-1',
        chapterId: 'chap-1',
        kind: 'ScriptLineInsert' as const,
        status: 'Pending' as const,
        summary: 'Gợi ý 1 dòng Sfx tiếp theo',
        payload: {
          schemaVersion: 1,
          runId: 'run-nl-1',
          chapterId: 'chap-1',
          afterLineId: null,
          kind: 'Sfx' as const,
          speaker: null,
          text: 'VÙÙÙ—RẦM!',
          reason: 'Tiếng gió mưa quất mạnh trên mái nhà Neo Tokyo',
          allowedSpeakers: ['Akira'],
        },
        payloadHash: 'hash-nl-1234',
        baseChapterVersion: 5,
        bibleRevisionIds: [],
        hasBlockingFindings: false,
        createdAt: '2026-11-25T08:00:00Z',
        decisions: [],
        canDecide: true,
        canAccept: true,
      };
      const runNextLineSpy = vi
        .spyOn(aiAgentsService, 'runNextLine')
        .mockResolvedValueOnce(nextLineSuggestion);
      const reviewSpy = vi.spyOn(aiAgentsService, 'review').mockResolvedValueOnce({
        suggestionId: 'sug-nl-1',
        status: 'Accepted',
        decisionId: 'dec-nl-1',
        resultRevisionId: 'rev-nl-1',
        chapterVersion: 6,
      });

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByTestId('ai-next-line-Sfx'));

      expect(runNextLineSpy).toHaveBeenCalledWith('se-1', {
        chapterId: 'chap-1',
        kind: 'Sfx',
        afterLineId: null,
      });

      expect(await screen.findByText('Đề xuất Dòng kịch bản mới')).toBeInTheDocument();
      expect(screen.getAllByText(/VÙÙÙ—RẦM!/).length).toBeGreaterThanOrEqual(1);

      vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValueOnce({
        contentHash: 'hash-after-nl',
        lineCount: 2,
        rows: [
          {
            key: 'line:line-1',
            type: 'Dialogue',
            page: 1,
            panel: 1,
            label: 'Akira',
            text: 'Họ đang di chuyển. Chuẩn bị đi!',
          },
          {
            key: 'line:line-3',
            type: 'Sfx',
            page: 1,
            panel: 1,
            text: 'VÙÙÙ—RẦM!',
          },
        ],
      });

      await user.click(screen.getByRole('button', { name: /Accept \(chèn dòng mới\)/ }));

      expect(reviewSpy).toHaveBeenCalledWith('se-1', 'sug-nl-1', 'accept', {
        chapterVersion: 5,
      });
      await waitFor(() => {
        expect(chapterService.getScriptWorkingCopy).toHaveBeenCalledWith('chap-1');
      });
    });

    it('hiển thị banner chặn xóa khi lưu trả về 409 CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE', async () => {
      const user = userEvent.setup();
      vi.mocked(chapterService.saveChapterScript).mockRejectedValueOnce(
        Object.assign(
          new Error('Không thể xóa Trang 1 trong giai đoạn sản xuất vì đã có bản vẽ.'),
          {
            status: 409,
            code: 'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE',
            details: { blockedPageIds: ['page-1'], blockedPanelIds: [] },
          },
        ),
      );

      renderView({ workspaceRole: 'WRITER' });
      await user.click(await screen.findByTestId('script-actions-trigger'));
      const saveBtn = await screen.findByTestId('flow-sheet-save-btn');
      await user.click(saveBtn);

      const banner = await screen.findByTestId('delete-blocked-banner');
      expect(banner).toHaveTextContent(/không xoá được/i);
    });
  });

  describe('D9c (TASK-383): Tự động lưu nháp (debounce), khôi phục bản nháp và xử lý 409', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('AC #1 / BR-01: tự lưu nháp sau 4 giây khi có thay đổi (không gọi khi chưa sửa) và hiện trạng thái "Đã tự lưu lúc …"', async () => {
      vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
        {
          id: 'rev-10',
          versionNumber: 10,
          message: 'v10',
          authorUserId: 'u-1',
          createdAt: '2026-10-01',
          lineCount: 2,
          contentHash: 'hash-10',
        },
      ]);
      vi.mocked(chapterService.saveScriptWorkingCopy).mockResolvedValueOnce({
        baseVersionId: 'rev-10',
        lineCount: 2,
        contentHash: 'hash-draft-1',
        updatedAt: '2026-11-28T10:35:00Z',
      });

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      vi.useFakeTimers();

      // Không sửa gì -> không gọi tự lưu
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();

      // Tạo thay đổi chưa lưu qua mẫu nhanh SFX
      fireEvent.click(screen.getByTestId('script-actions-trigger'));
      fireEvent.click(screen.getByTestId('rail-ai-btn'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      fireEvent.click(screen.getByTestId('quick-template-sfx'));
      expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();

      // Sau 2 giây chưa gọi (debounce 4s)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();

      // Đủ 4 giây -> gọi PUT working-copy, KHÔNG gọi PUT script tạo phiên bản (BR-01)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);
      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({
          baseVersionId: 'rev-10',
          pages: expect.any(Array),
        }),
      );
      expect(chapterService.saveChapterScript).not.toHaveBeenCalled();

      const statusBadge = screen.getByTestId('script-autosave-status');
      expect(statusBadge).toHaveTextContent(/Đã tự lưu lúc \d{2}:\d{2}/);
      // Bản nháp chưa là phiên bản chính thức nên vẫn giữ huy hiệu Chưa lưu
      expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
    });

    it('BR-07: Producer (không phải Writer) không tải nháp để khôi phục và không tự lưu', async () => {
      vi.mocked(chapterService.getScriptWorkingCopyDraft).mockResolvedValueOnce({
        baseVersionId: 'rev-10',
        isBaseOutdated: false,
        writerUserId: 'writer-1',
        lineCount: 1,
        updatedAt: '2026-11-28T10:35:00Z',
        pages: [],
      });

      renderView({ workspaceRole: 'PRODUCER' });
      await screen.findByText('Production script tab');
      expect(scriptLineService.getChapterScriptLines).not.toHaveBeenCalled();

      expect(chapterService.getScriptWorkingCopyDraft).not.toHaveBeenCalled();
      expect(screen.queryByTestId('script-draft-recovery-banner')).not.toBeInTheDocument();
    });

    it('AC #2: mở chương có nháp isBaseOutdated hiện cảnh báo bản cũ; bấm "Khôi phục bản nháp" nạp pages vào editor', async () => {
      const user = userEvent.setup();
      vi.mocked(chapterService.getScriptWorkingCopyDraft).mockResolvedValueOnce({
        baseVersionId: 'rev-old',
        isBaseOutdated: true,
        writerUserId: 'writer-1',
        lineCount: 1,
        updatedAt: '2026-11-28T09:20:00Z',
        pages: [
          {
            id: 'page-1',
            number: 1,
            panels: [
              {
                id: 'panel-1',
                number: 1,
                direction: 'Cận cảnh Akira dưới mưa',
                lines: [
                  {
                    id: 'line-draft-1',
                    kind: 1, // Dialogue
                    speakerLabel: 'AKIRA',
                    text: 'Lời thoại từ bản nháp tự lưu!',
                    refs: null,
                  },
                ],
              },
            ],
          },
        ],
      });

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      const banner = await screen.findByTestId('script-draft-recovery-banner');
      expect(banner).toBeInTheDocument();
      expect(screen.getByTestId('script-draft-outdated-warning')).toHaveTextContent(
        /phiên bản kịch bản cũ hơn/i,
      );
      // Chưa bấm khôi phục thì không tự đè nội dung máy chủ
      expect(screen.queryByText(/Lời thoại từ bản nháp tự lưu!/)).not.toBeInTheDocument();

      await user.click(screen.getByTestId('restore-script-draft-btn'));

      expect(await screen.findByText(/Lời thoại từ bản nháp tự lưu!/)).toBeInTheDocument();
      expect(screen.queryByTestId('script-draft-recovery-banner')).not.toBeInTheDocument();
      expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
      expect(screen.getByTestId('script-autosave-status')).toHaveTextContent(/Đã tự lưu lúc/);
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();
    });

    it('AC #2: bấm "Bỏ" gọi DELETE working-copy và ẩn banner khôi phục', async () => {
      const user = userEvent.setup();
      vi.mocked(chapterService.getScriptWorkingCopyDraft).mockResolvedValueOnce({
        baseVersionId: 'rev-10',
        isBaseOutdated: false,
        writerUserId: 'writer-1',
        lineCount: 1,
        updatedAt: '2026-11-28T09:20:00Z',
        pages: [],
      });

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      expect(await screen.findByTestId('script-draft-recovery-banner')).toBeInTheDocument();
      expect(screen.queryByTestId('script-draft-outdated-warning')).not.toBeInTheDocument();

      await user.click(screen.getByTestId('discard-script-draft-btn'));

      await waitFor(() => {
        expect(chapterService.discardScriptWorkingCopy).toHaveBeenCalledWith('chap-1');
      });
      expect(screen.queryByTestId('script-draft-recovery-banner')).not.toBeInTheDocument();
      expect(screen.getByText(/Họ đang di chuyển/)).toBeInTheDocument();
    });

    it('AC #3 / BR-11: 409 khi tự lưu ngừng tự lưu, hiện banner tải lại và vẫn giữ Lưu tay (Ctrl+S)', async () => {
      const conflictErr: any = new Error(
        'Writer khác đang có bản nháp tự lưu chưa lưu của chương này.',
      );
      conflictErr.status = 409;
      conflictErr.code = 'CONFLICT';
      vi.mocked(chapterService.saveScriptWorkingCopy).mockRejectedValueOnce(conflictErr);

      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      vi.useFakeTimers();

      fireEvent.click(screen.getByTestId('script-actions-trigger'));
      fireEvent.click(screen.getByTestId('rail-ai-btn'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      fireEvent.click(screen.getByTestId('quick-template-sfx'));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4100);
      });

      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('concurrency-error-banner')).toHaveTextContent(
        'Writer khác đang có bản nháp tự lưu chưa lưu của chương này.',
      );
      expect(screen.getByTestId('script-autosave-status')).toHaveTextContent('Đã tạm dừng tự lưu');

      // Sửa tiếp và chờ thêm 5s -> tự lưu đã dừng, KHÔNG gọi lại
      fireEvent.click(screen.getByTestId('script-actions-trigger'));
      fireEvent.click(screen.getByTestId('rail-ai-btn'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      fireEvent.click(screen.getByTestId('quick-template-action'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);

      // Lưu tay Ctrl+S vẫn hoạt động như cũ
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await act(async () => {
        await Promise.resolve();
      });
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
    });

    it('AC #4: Gửi duyệt gặp 409 UNSAVED_SCRIPT_DRAFT gợi ý Lưu trước và nút Lưu ngay gọi saveChapterScript', async () => {
      const user = userEvent.setup();
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const draftChapter = {
        ...mockChapters[0],
        status: 'PreProduction' as const,
        scriptStatus: 'Draft' as const,
        targetReleaseDate: '2026-12-27',
      };
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
        items: [draftChapter],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.mocked(chapterService.getChapterById).mockResolvedValue(draftChapter);

      const unsavedDraftErr: any = new Error('Còn bản nháp tự lưu chưa lưu thành phiên bản.');
      unsavedDraftErr.status = 409;
      unsavedDraftErr.code = 'UNSAVED_SCRIPT_DRAFT';
      vi.mocked(chapterService.submitChapterScript).mockRejectedValueOnce(unsavedDraftErr);

      const FocusHeaderHost: React.FC = () => {
        const [config, setConfig] = useState<FocusHeaderConfig | null>(null);
        const headerCtx = useMemo(
          () => ({ isInsideFocusLayout: true, setHeaderConfig: setConfig }),
          [],
        );
        return (
          <FocusHeaderContext.Provider value={headerCtx}>
            <div data-testid='test-header-script-status'>{config?.chapterMeta}</div>
            <div data-testid='test-header-series-path'>{config?.seriesPath}</div>
            {config && !config.showScriptSuffix && (
              <div data-testid='test-header-script-title'>{config.chapters?.[0]?.title}</div>
            )}
            <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/script?chapterId=chap-1']}>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/script'
                  element={<ScriptEditorView workspaceRole='WRITER' />}
                />
              </Routes>
            </MemoryRouter>
          </FocusHeaderContext.Provider>
        );
      };

      render(<FocusHeaderHost />);
      await screen.findByText(/Họ đang di chuyển/);

      const submitBtn = await screen.findByTestId('script-submit-btn');
      expect(screen.getByTestId('test-header-script-status')).toHaveTextContent(/27\/12/);
      expect(screen.getByTestId('script-status-badge')).toHaveTextContent('Đang viết');
      expect(screen.getByTestId('test-header-script-title')).not.toHaveTextContent('(Kịch bản)');
      // Spec V3 §13: Writer luôn quay lại Tổng quan series.
      expect(screen.getByTestId('test-header-series-path')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/overview',
      );
      expect(screen.queryByRole('button', { name: 'Rút về bản thảo' })).not.toBeInTheDocument();
      await user.click(submitBtn);

      const banner = await screen.findByTestId('unsaved-draft-submit-banner');
      expect(banner).toHaveTextContent(/Lưu \(Ctrl\+S\)/i);
      expect(screen.queryByTestId('concurrency-error-banner')).not.toBeInTheDocument();

      // Bấm "Lưu ngay (Ctrl+S)" trên banner -> gọi saveChapterScript và xoá banner
      await user.click(screen.getByTestId('save-before-submit-btn'));
      await waitFor(() => {
        expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(screen.queryByTestId('unsaved-draft-submit-banner')).not.toBeInTheDocument();
      });
    });
  });

  describe('TASK-418: Lỗi nhất quán ngay trong màn soạn kịch bản', () => {
    const sampleFindings = [
      {
        id: 'f-warn',
        chapterId: 'chap-1',
        ruleCode: 'DIALOGUE_OVERFLOW',
        severity: 'Warning' as const,
        message: 'Thoại vượt quá 120 ký tự',
        evidence: 'Họ đang di chuyển...',
        scriptLineId: 'line-1',
        status: 'Open' as const,
        lastDetectedAt: '2026-11-30T08:00:00Z',
        createdAt: '2026-11-30T08:00:00Z',
      },
      {
        id: 'f-block',
        chapterId: 'chap-1',
        ruleCode: 'BANNED_PATTERN',
        severity: 'Blocking' as const,
        message: 'Phát hiện từ cấm trong lời thoại',
        evidence: 'đồ ngốc',
        scriptLineId: 'line-2',
        status: 'Confirmed' as const,
        triageNote: 'Cần đổi từ trước khi duyệt',
        lastDetectedAt: '2026-11-30T08:01:00Z',
        createdAt: '2026-11-30T08:01:00Z',
      },
      {
        id: 'f-stale',
        chapterId: 'chap-1',
        ruleCode: 'CHARACTER_DEATH',
        severity: 'Blocking' as const,
        message: 'Lỗi cũ do Bible đổi',
        status: 'Stale' as const,
        lastDetectedAt: '2026-11-29T08:00:00Z',
        createdAt: '2026-11-29T08:00:00Z',
      },
      {
        id: 'f-ignored',
        chapterId: 'chap-1',
        ruleCode: 'STYLE_NOTE',
        severity: 'Warning' as const,
        message: 'Editor đã bỏ qua',
        status: 'Ignored' as const,
        lastDetectedAt: '2026-11-29T08:00:00Z',
        createdAt: '2026-11-29T08:00:00Z',
      },
    ];

    it('tải findings khi mở chương, hiện badge đỏ khi có Blocking (không đếm Stale/Ignored), hiện gutter icon và drawer sắp xếp Blocking trước không có nút triage', async () => {
      vi.mocked(assignmentService.getConsistencyFindings).mockResolvedValue(sampleFindings);
      renderView();

      await screen.findByText(/Họ đang di chuyển/);

      const badge = await screen.findByTestId('toolbar-consistency-badge');
      expect(badge).toHaveAttribute('data-severity', 'blocking');
      expect(screen.getByTestId('toolbar-consistency-count')).toHaveTextContent('2');

      // Gutter icon theo scriptLineId
      await waitFor(() => {
        expect(screen.getByTestId('line-finding-gutter-line-1')).toBeInTheDocument();
        expect(screen.getByTestId('line-finding-gutter-line-2')).toBeInTheDocument();
      });

      // Mở drawer Nhất quán
      fireEvent.click(badge);
      const drawer = await screen.findByTestId('script-consistency-drawer');
      const openList = within(drawer).getByTestId('consistency-open-findings-list');
      const items = within(openList).getAllByRole('listitem');
      expect(items).toHaveLength(2);
      // Blocking phải đứng trước Warning
      expect(items[0]).toHaveAttribute('data-testid', 'consistency-finding-item-f-block');
      expect(items[0]).toHaveTextContent('Phát hiện từ cấm trong lời thoại');
      expect(items[0]).toHaveTextContent('đồ ngốc');
      expect(items[1]).toHaveAttribute('data-testid', 'consistency-finding-item-f-warn');

      // Không có nút triage (Confirm/Ignore/Reject) cho Writer
      expect(
        within(drawer).queryByRole('button', { name: /Bỏ qua|Xác nhận|Bác bỏ/i }),
      ).not.toBeInTheDocument();

      // Lỗi Stale & Ignored hiện mờ ở mục riêng
      const muted = within(drawer).getByTestId('consistency-muted-findings-section');
      expect(muted).toHaveTextContent('Lỗi cũ do Bible đổi');
      expect(muted).toHaveTextContent('Editor đã bỏ qua');

      // Bấm một lỗi -> nhảy tới dòng kịch bản và highlight
      fireEvent.click(within(drawer).getByTestId('consistency-finding-jump-f-block'));
      await waitFor(() => {
        const activeLine = document.querySelector('[data-finding-line-id="line-2"]');
        expect(activeLine).toHaveAttribute('data-finding-active', 'true');
      });
    });

    it('hiện badge vàng khi chỉ có lỗi Warning và bấm Kiểm lại gọi runConsistencyCheck rồi tải lại', async () => {
      vi.mocked(assignmentService.getConsistencyFindings)
        .mockResolvedValueOnce([sampleFindings[0]])
        .mockResolvedValueOnce([]);
      vi.mocked(assignmentService.runConsistencyCheck).mockResolvedValue({
        chapterId: 'chap-1',
        checkedAt: '2026-11-30T09:00:00Z',
        newCount: 0,
        openCount: 0,
        blockingOpenCount: 0,
        clearedCount: 1,
        findings: [],
      });

      renderView();
      await screen.findByText(/Họ đang di chuyển/);

      const badge = await screen.findByTestId('toolbar-consistency-badge');
      expect(badge).toHaveAttribute('data-severity', 'warning');
      expect(screen.getByTestId('toolbar-consistency-count')).toHaveTextContent('1');

      fireEvent.click(badge);
      const recheckBtn = await screen.findByTestId('consistency-recheck-btn');
      fireEvent.click(recheckBtn);

      await waitFor(() => {
        expect(assignmentService.runConsistencyCheck).toHaveBeenCalledWith('chap-1');
        expect(assignmentService.getConsistencyFindings).toHaveBeenCalledTimes(2);
      });
      await waitFor(() => {
        expect(screen.getByTestId('toolbar-consistency-badge')).toHaveAttribute(
          'data-severity',
          'clean',
        );
      });
    });

    it('tải lại findings sau khi lưu kịch bản (Ctrl+S)', async () => {
      vi.mocked(assignmentService.getConsistencyFindings).mockResolvedValue([sampleFindings[0]]);
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      await waitFor(() => {
        expect(assignmentService.getConsistencyFindings).toHaveBeenCalledTimes(1);
      });

      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await waitFor(() => {
        expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
        expect(assignmentService.getConsistencyFindings).toHaveBeenCalledTimes(2);
      });
    });

    it('TASK-436 (TC-F05-02): Writer đánh dấu dòng thoại là Flashback và lưu gửi narrationMode=Flashback; bị khoá khi kịch bản đóng băng', async () => {
      vi.mocked(assignmentService.getConsistencyFindings).mockResolvedValue([sampleFindings[1]]);
      renderView({ workspaceRole: 'WRITER' });
      await screen.findByText(/Họ đang di chuyển/);

      // Nhảy tới dòng có lỗi CHARACTER_AFTER_DEATH (line-2) để đặt con trỏ vào dòng kịch bản
      fireEvent.click(await screen.findByTestId('toolbar-consistency-badge'));
      const drawer = await screen.findByTestId('script-consistency-drawer');
      fireEvent.click(within(drawer).getByTestId('consistency-finding-jump-f-block'));

      const select = (await screen.findByTestId('line-narration-mode-select')) as HTMLSelectElement;
      await waitFor(() => expect(select).not.toBeDisabled());
      expect(select.value).toBe('Present');
      expect(select.innerHTML).toContain('Hồi tưởng');

      fireEvent.change(select, { target: { value: 'Flashback' } });
      await waitFor(() => expect(select.value).toBe('Flashback'));
      expect(screen.getByTestId('line-narration-badge')).toHaveAttribute(
        'data-narration-mode',
        'Flashback',
      );

      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await waitFor(() => expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1));
      const savedBody = vi.mocked(chapterService.saveChapterScript).mock.calls[0][1];
      const allLines =
        savedBody.pages?.flatMap((p) => p.panels?.flatMap((pn) => pn.lines ?? []) ?? []) ?? [];
      expect(allLines.some((l) => l.narrationMode === 'Flashback')).toBe(true);

      // Khi kịch bản đóng băng (BR-12), bộ chọn NarrationMode bị vô hiệu hoá
      cleanup();
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
        items: [{ ...mockChapters[0], isScriptFrozen: true, scriptContentHash: 'frozen-hash' }],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.mocked(chapterService.getChapterById).mockResolvedValueOnce({
        ...mockChapters[0],
        isScriptFrozen: true,
        scriptContentHash: 'frozen-hash',
      });
      renderView({ workspaceRole: 'WRITER' });
      await screen.findByTestId('script-frozen-banner');
      expect(screen.queryByTestId('line-narration-mode-select')).not.toBeInTheDocument();
    });
  });

  describe('TASK-74.5: báo đúng lỗi lưu kịch bản', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const addQuickTemplate = async (user: ReturnType<typeof userEvent.setup>, id: string) => {
      await user.click(await screen.findByTestId('script-actions-trigger'));
      await user.click(screen.getByTestId('rail-ai-btn'));
      await user.click(await screen.findByTestId(id));
    };

    const addQuickTemplateFake = async (id: string) => {
      fireEvent.click(screen.getByTestId('script-actions-trigger'));
      fireEvent.click(screen.getByTestId('rail-ai-btn'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      fireEvent.click(screen.getByTestId(id));
    };

    it('AC #1 / Gate 1: 409 do kịch bản đã khoá hiện lý do khoá, chuyển chỉ đọc, không hiện xung đột phiên bản', async () => {
      const onShowToast = vi.fn();
      const lockReason =
        'Kịch bản đã chốt ở Gate 1 (Producer bắt đầu sản xuất); không sửa được nữa.';
      const lockedErr: any = new Error(lockReason);
      lockedErr.status = 409;
      lockedErr.code = 'CONFLICT';
      vi.mocked(chapterService.saveChapterScript).mockRejectedValueOnce(lockedErr);

      renderView({ onShowToast });
      await screen.findByText(/Họ đang di chuyển/);
      vi.mocked(chapterService.getChapterById).mockResolvedValue({
        ...mockChapters[0],
        isScriptFrozen: true,
        scriptStatus: 'Frozen',
      } as any);

      fireEvent.keyDown(window, { key: 's', ctrlKey: true });

      expect(await screen.findByTestId('script-locked-reason-banner')).toHaveTextContent(
        lockReason,
      );
      expect(screen.queryByTestId('concurrency-error-banner')).not.toBeInTheDocument();
      expect(await screen.findByTestId('script-frozen-banner')).toBeInTheDocument();
      expect(onShowToast).toHaveBeenCalledWith('Kịch bản đã khoá', lockReason);
      expect(onShowToast).not.toHaveBeenCalledWith(
        'Kịch bản vừa được thay đổi (khôi phục / AI / người khác). Tải lại để xem bản mới nhất.',
        '',
      );
    });

    it('AC #1: 409 khi chương chưa khoá vẫn là xung đột phiên bản kèm nút tải lại', async () => {
      const conflictErr: any = new Error(
        'Kịch bản đã được lưu ở phiên bản khác kể từ lần bạn tải.',
      );
      conflictErr.status = 409;
      conflictErr.code = 'STALE_DATA';
      vi.mocked(chapterService.saveChapterScript).mockRejectedValueOnce(conflictErr);

      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });

      const banner = await screen.findByTestId('concurrency-error-banner');
      expect(within(banner).getByRole('button', { name: 'Tải bản mới nhất' })).toBeInTheDocument();
      expect(screen.queryByTestId('script-locked-reason-banner')).not.toBeInTheDocument();
    });

    it('AC #2: tải danh sách phiên bản lỗi thì báo lỗi có nút thử lại và không gửi lưu', async () => {
      const user = userEvent.setup();
      const onShowToast = vi.fn();
      vi.mocked(chapterService.getScriptVersions).mockRejectedValue(new Error('Mất kết nối'));

      renderView({ onShowToast });
      await screen.findByText(/Họ đang di chuyển/);

      const banner = await screen.findByTestId('script-versions-load-error-banner');
      expect(banner).toHaveTextContent('Mất kết nối');

      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await waitFor(() => {
        expect(onShowToast).toHaveBeenCalledWith(
          'Chưa lưu được kịch bản',
          'Chưa biết phiên bản hiện tại của kịch bản. Bấm Thử lại ở dải báo lỗi phía trên rồi lưu lại.',
        );
      });
      expect(chapterService.saveChapterScript).not.toHaveBeenCalled();

      vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
        {
          id: 'rev-10',
          versionNumber: 10,
          message: 'v10',
          authorUserId: 'u-1',
          createdAt: '2026-10-01',
          lineCount: 1,
          contentHash: 'hash-10',
        },
      ]);
      await user.click(screen.getByTestId('script-versions-retry-btn'));
      await waitFor(() => {
        expect(screen.queryByTestId('script-versions-load-error-banner')).not.toBeInTheDocument();
      });

      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await waitFor(() => {
        expect(chapterService.saveChapterScript).toHaveBeenCalledWith(
          'chap-1',
          expect.objectContaining({ expectedRevisionId: 'rev-10' }),
        );
      });
    });

    it('AC #2: chưa biết phiên bản thì không tự lưu nháp', async () => {
      vi.mocked(chapterService.getScriptVersions).mockRejectedValue(new Error('Mất kết nối'));

      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      await screen.findByTestId('script-versions-load-error-banner');

      vi.useFakeTimers();
      await addQuickTemplateFake('quick-template-sfx');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();
    });

    // Plan 43 A7: 403 đổi bàn viết sang chỉ đọc, nên badge tự lưu ẩn đi và banner chỉ đọc thay chỗ.
    it('AC #3: tự lưu lỗi 403 chuyển chỉ đọc, báo mất quyền và dừng tự lưu', async () => {
      const onShowToast = vi.fn();
      const err: any = new Error('Lỗi từ máy chủ');
      err.status = 403;
      err.code = 'FORBIDDEN';
      vi.mocked(chapterService.saveScriptWorkingCopy).mockRejectedValue(err);

      renderView({ onShowToast });
      await screen.findByText(/Họ đang di chuyển/);

      vi.useFakeTimers();
      await addQuickTemplateFake('quick-template-sfx');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4100);
      });

      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('read-only-banner')).toBeInTheDocument();
      expect(screen.queryByTestId('script-autosave-status')).not.toBeInTheDocument();
      expect(screen.getByText(/Họ đang di chuyển/)).toBeInTheDocument();
      expect(onShowToast).toHaveBeenCalledWith(
        'Chưa tự lưu được bản nháp',
        'Tự lưu bị từ chối: bạn không còn quyền sửa kịch bản này. Đã dừng tự lưu. Lỗi từ máy chủ',
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);
    });

    it.each([
      [400, 'VALIDATION', 'Chưa tự lưu được vì nội dung chưa hợp lệ. Sửa lại rồi lưu.'],
      [500, undefined, 'Chưa tự lưu được do lỗi máy chủ. Sẽ thử lại khi bạn sửa tiếp.'],
    ])(
      'AC #3: tự lưu lỗi %i hiện thông báo theo loại lỗi và giữ trạng thái chưa lưu',
      async (status, code, expected) => {
        const onShowToast = vi.fn();
        const err: any = new Error('Lỗi từ máy chủ');
        err.status = status;
        err.code = code;
        vi.mocked(chapterService.saveScriptWorkingCopy).mockRejectedValue(err);

        renderView({ onShowToast });
        await screen.findByText(/Họ đang di chuyển/);

        vi.useFakeTimers();
        await addQuickTemplateFake('quick-template-sfx');
        await act(async () => {
          await vi.advanceTimersByTimeAsync(4100);
        });

        expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1);
        const statusBadge = screen.getByTestId('script-autosave-status');
        expect(statusBadge).toHaveTextContent(expected);
        expect(statusBadge).not.toHaveTextContent(/Đã tự lưu lúc/);
        expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
        expect(onShowToast).toHaveBeenCalledWith(
          'Chưa tự lưu được bản nháp',
          `${expected} Lỗi từ máy chủ`,
        );

        await addQuickTemplateFake('quick-template-action');
        await act(async () => {
          await vi.advanceTimersByTimeAsync(4100);
        });
        expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(2);
      },
    );

    it('AC #4: chữ gõ trong lúc đang lưu giữ "Chưa lưu" rồi tự lưu tiếp bản mới', async () => {
      const user = userEvent.setup();
      let resolveFirst!: (v: any) => void;
      vi.mocked(chapterService.saveChapterScript)
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockResolvedValueOnce({
          revisionId: 'rev-2',
          versionNumber: 2,
          created: true,
          warnings: [],
        });

      renderView();
      await screen.findByText(/Họ đang di chuyển/);

      await addQuickTemplate(user, 'quick-template-sfx');
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      await waitFor(() => {
        expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
      });

      await addQuickTemplate(user, 'quick-template-action');
      vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
        {
          id: 'rev-1',
          versionNumber: 1,
          message: 'v1',
          authorUserId: 'u-1',
          createdAt: '2026-10-02',
          lineCount: 1,
          contentHash: 'hash-1',
        },
      ]);
      await act(async () => {
        resolveFirst({ revisionId: 'rev-1', versionNumber: 1, created: true, warnings: [] });
      });

      await waitFor(() => {
        expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(2);
      });
      expect(vi.mocked(chapterService.saveChapterScript).mock.calls[1][1]).toEqual(
        expect.objectContaining({ expectedRevisionId: 'rev-1' }),
      );
      await waitFor(() => {
        expect(screen.queryByText(/Chưa lưu/)).not.toBeInTheDocument();
      });
    }, 15000);

    it('AC #4: lưu xong mà không gõ thêm thì đánh dấu đã lưu, không lưu lại', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText(/Họ đang di chuyển/);

      await addQuickTemplate(user, 'quick-template-sfx');
      expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });

      await waitFor(() => {
        expect(screen.queryByText(/Chưa lưu/)).not.toBeInTheDocument();
      });
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
    }, 15000);
  });

  it('TASK-77.5: lists Gate 1 Bible blockers in submit confirmation while allowing submit', async () => {
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      entries: [],
      gate: {
        canStart: false,
        blockers: [{ entryId: 'e-1', entryName: 'Kaito', reason: 'Chưa khoá Canon' }],
      },
      submitGate: { canSubmit: true, blockers: [] },
    } as any);
    vi.mocked(chapterService.submitChapterScript).mockResolvedValue({
      revisionId: 'rev-sub-1',
    } as any);

    const headerRef: { current: FocusHeaderConfig | null } = { current: null };
    const HeaderHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const [config, setConfig] = useState<FocusHeaderConfig | null>(null);
      headerRef.current = config;
      const value = useMemo(() => ({ isInsideFocusLayout: true, setHeaderConfig: setConfig }), []);
      return <FocusHeaderContext.Provider value={value}>{children}</FocusHeaderContext.Provider>;
    };

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/script?chapterId=chap-1']}>
        <ConfirmProvider>
          <HeaderHost>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/script'
                element={<ScriptEditorView workspaceRole='WRITER' />}
              />
            </Routes>
          </HeaderHost>
        </ConfirmProvider>
      </MemoryRouter>,
    );

    await screen.findByText(/Họ đang di chuyển/);
    expect(await screen.findByTestId('start-blocked-banner')).not.toHaveTextContent(/duyệt Canon/i);
    await userEvent.click(await screen.findByTestId('script-submit-btn'));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Kaito: Chưa khoá Canon');
    await userEvent.click(within(dialog).getByRole('button', { name: /Gửi duyệt/i }));
    await waitFor(() => expect(chapterService.submitChapterScript).toHaveBeenCalled());
  }, 15000);
  it('RDS-V42: header "Rút về bản thảo" asks first; "Giữ lại" sends no request', async () => {
    const inReview = {
      ...mockChapters[0],
      status: 'PreProduction' as const,
      isScriptFrozen: false,
      scriptStatus: 'InReview' as const,
    };
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [inReview],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValue(inReview);
    vi.mocked(chapterService.recallScript).mockResolvedValue({} as any);

    const headerRef: { current: FocusHeaderConfig | null } = { current: null };
    const HeaderHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const [config, setConfig] = useState<FocusHeaderConfig | null>(null);
      headerRef.current = config;
      const value = useMemo(() => ({ isInsideFocusLayout: true, setHeaderConfig: setConfig }), []);
      return <FocusHeaderContext.Provider value={value}>{children}</FocusHeaderContext.Provider>;
    };
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/script?chapterId=chap-1']}>
        <ConfirmProvider>
          <HeaderHost>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/script'
                element={<ScriptEditorView workspaceRole='WRITER' />}
              />
            </Routes>
          </HeaderHost>
        </ConfirmProvider>
      </MemoryRouter>,
    );

    await screen.findByText(/Họ đang di chuyển/);
    // MK-5: nhãn nút luôn là "Gửi duyệt" kể cả khi đang InReview.
    expect(await screen.findByTestId('script-submit-btn')).toHaveTextContent('Gửi duyệt');

    await userEvent.click(screen.getByTestId('script-withdraw-btn'));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Rút Chương 1 về bản thảo?');
    expect(dialog).toHaveTextContent(
      'Producer chưa bắt đầu sản xuất được chương này cho tới khi bạn gửi duyệt lại.',
    );
    const keep = within(dialog).getByRole('button', { name: 'Giữ lại' });
    expect(keep).toHaveFocus();
    await userEvent.click(keep);
    expect(chapterService.recallScript).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('script-withdraw-btn'));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Rút về bản thảo' }));
    await waitFor(() => expect(chapterService.recallScript).toHaveBeenCalledWith('chap-1'));
  }, 15000);
  it('D3: "Xoá chương này" only shows on an empty PreProduction chapter the Writer created', async () => {
    const emptyChapter = {
      ...mockChapters[0],
      status: 'PreProduction' as const,
      pagesCount: 0,
      scriptStatus: 'Draft' as const,
      createdBy: 'u-1',
    };
    const useChapter = (chapter: typeof emptyChapter) => {
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
        items: [chapter],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.mocked(chapterService.getChapterById).mockResolvedValue(chapter);
    };
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue([]);
    vi.mocked(scriptLineService.getChapterScriptLines).mockResolvedValue([]);

    useChapter(emptyChapter);
    renderView({ workspaceRole: 'WRITER', currentUserId: 'u-1' });
    await userEvent.click(await screen.findByTestId('script-toolbar-more-btn'));
    expect(await screen.findByTestId('delete-current-chapter-btn')).toBeInTheDocument();
    cleanup();

    useChapter({ ...emptyChapter, createdBy: 'u-2' });
    renderView({ workspaceRole: 'WRITER', currentUserId: 'u-1' });
    await screen.findByTestId('open-script-history-btn');
    await waitFor(() => expect(scriptLineService.getChapterScriptLines).toHaveBeenCalledTimes(2));
    await userEvent.click(await screen.findByTestId('script-toolbar-more-btn'));
    expect(screen.queryByTestId('delete-current-chapter-btn')).not.toBeInTheDocument();
    cleanup();

    useChapter(emptyChapter);
    vi.mocked(scriptLineService.getChapterScriptLines).mockResolvedValue(mockScriptLines);
    renderView({ workspaceRole: 'WRITER', currentUserId: 'u-1' });
    await screen.findByText(/Họ đang di chuyển/);
    await userEvent.click(await screen.findByTestId('script-toolbar-more-btn'));
    expect(screen.queryByTestId('delete-current-chapter-btn')).not.toBeInTheDocument();
  }, 20000);
  it('Q21-V3: submit dialog lists undefined draft entries; "Quần chúng" removes one, submit stays enabled', async () => {
    const stub = (id: string, name: string, isCrowd = false) => ({
      bibleEntryId: id,
      code: id,
      name,
      category: 0,
      isStub: true,
      isCrowd,
      source: 'Speaker',
      bibleStatus: 'Draft',
      chosenByWriter: false,
      panelRevisions: [],
      availableRevisions: [],
      mentions: [],
    });
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      entities: [stub('e-1', 'Bà Tư'), stub('e-2', 'Lính gác', true)],
      gate: {
        canStart: false,
        blockers: [{ bibleEntryId: 'e-1', entryName: 'Bà Tư', reason: 'chờ định nghĩa' }],
      },
      submitGate: { canSubmit: true, blockers: [] },
    } as any);
    vi.mocked(chapterCastService.setBibleEntryCrowd).mockResolvedValue({} as any);

    const headerRef: { current: FocusHeaderConfig | null } = { current: null };
    const HeaderHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const [config, setConfig] = useState<FocusHeaderConfig | null>(null);
      headerRef.current = config;
      const value = useMemo(() => ({ isInsideFocusLayout: true, setHeaderConfig: setConfig }), []);
      return <FocusHeaderContext.Provider value={value}>{children}</FocusHeaderContext.Provider>;
    };
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/script?chapterId=chap-1']}>
        <ConfirmProvider>
          <HeaderHost>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/script'
                element={<ScriptEditorView workspaceRole='WRITER' />}
              />
            </Routes>
          </HeaderHost>
        </ConfirmProvider>
      </MemoryRouter>,
    );

    await screen.findByText(/Họ đang di chuyển/);
    await userEvent.click(await screen.findByTestId('script-submit-btn'));

    const list = await screen.findByTestId('submit-draft-entries');
    expect(list).toHaveTextContent('Producer chưa khoá được kịch bản');
    expect(list).toHaveTextContent('Bà Tư');
    expect(list).not.toHaveTextContent('Lính gác');
    const dialog = screen.getByTestId('confirm-modal');
    expect(dialog).not.toHaveTextContent('chờ định nghĩa');
    expect(within(dialog).getByTestId('confirm-accept-btn')).toBeEnabled();

    await userEvent.click(within(list).getByRole('button', { name: 'Quần chúng' }));
    await waitFor(() =>
      expect(chapterCastService.setBibleEntryCrowd).toHaveBeenCalledWith('se-1', 'e-1', true),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('submit-draft-entries')).not.toBeInTheDocument(),
    );
    expect(within(dialog).getByTestId('confirm-accept-btn')).toBeEnabled();
  }, 20000);

  describe('tải thiếu nội dung kịch bản thì không ghi đè (TASK-98.7)', () => {
    const calls = {
      trang: () => vi.mocked(pageService.fetchPagesByChapter),
      khung: () => vi.mocked(panelService.getPanelsByPage),
      'lời thoại': () => vi.mocked(scriptLineService.getChapterScriptLines),
    };
    const parts = Object.keys(calls) as (keyof typeof calls)[];
    const failOnce = (part: keyof typeof calls) =>
      calls[part]().mockRejectedValueOnce(new Error('503'));
    const ctrlS = () => fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    const editorBox = () => document.querySelector('.ProseMirror');
    const changedElsewhere = () =>
      act(async () => {
        window.dispatchEvent(
          new CustomEvent('panelforge:script-working-copy-changed', {
            detail: { chapterId: 'chap-1' },
          }),
        );
      });
    const insertSfx = async () => {
      await userEvent.click(screen.getByTestId('script-actions-trigger'));
      await userEvent.click(screen.getByTestId('rail-ai-btn'));
      await userEvent.click(await screen.findByTestId('quick-template-sfx'));
    };
    const expectNoWrites = () => {
      expect(chapterService.saveChapterScript).not.toHaveBeenCalled();
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();
      expect(chapterService.submitChapterScript).not.toHaveBeenCalled();
    };
    // The editor only sends back ids that are real GUIDs.
    const panelId = '11111111-1111-4111-8111-111111111111';
    const lineIds = [
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
    ];
    const sentPanels = () =>
      vi
        .mocked(chapterService.saveChapterScript)
        .mock.calls.at(-1)![1]
        .pages.flatMap((p) => p.panels);

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(chapterService.getScriptWorkingCopy).mockRejectedValue(new Error('404'));
    });

    it.each(parts)(
      '%s lỗi: báo lỗi, chặn mọi lệnh ghi, Thử lại thì lưu đủ',
      async (part) => {
        vi.mocked(chapterService.getChapterById).mockResolvedValue({
          ...mockChapters[0],
          status: 'PreProduction',
        } as any);
        calls.khung().mockResolvedValue([
          {
            id: panelId,
            pageId: 'page-1',
            panelNumber: 1,
            boundingBox: '{}',
            readingOrder: 1,
            createdAt: '2026-10-01',
          },
        ]);
        calls['lời thoại']().mockResolvedValue(
          mockScriptLines.map((line, i) => ({ ...line, id: lineIds[i], panelId })),
        );
        failOnce(part);
        const onShowToast = vi.fn();
        renderView({ onShowToast });

        expect(await screen.findByTestId('script-content-failed')).toBeInTheDocument();
        expect(editorBox()).toBeNull();
        ctrlS();
        expect(onShowToast).toHaveBeenCalledWith(
          expect.any(String),
          expect.stringContaining('Kịch bản chưa tải đủ'),
        );
        const submit = screen.queryByTestId('script-submit-btn');
        if (submit) fireEvent.click(submit);
        await act(() => new Promise((resolve) => setTimeout(resolve, 4300)));
        expectNoWrites();

        await userEvent.click(screen.getByTestId('script-content-retry-btn'));
        expect(await screen.findByText(/Họ đang di chuyển/)).toBeInTheDocument();
        expect(screen.queryByTestId('script-content-failed')).not.toBeInTheDocument();
        ctrlS();
        await waitFor(() => expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1));
        expect(sentPanels().map((p) => p.id)).toEqual([panelId]);
        expect(sentPanels().flatMap((p) => p.lines.map((l) => l.id))).toEqual(lineIds);
      },
      20000,
    );

    it('chương thật sự trống vẫn soạn và lưu được', async () => {
      calls.trang().mockResolvedValue([]);
      calls['lời thoại']().mockResolvedValue([]);
      renderView();

      await waitFor(() => expect(editorBox()).toHaveAttribute('contenteditable', 'true'));
      expect(screen.queryByTestId('script-content-failed')).not.toBeInTheDocument();
      ctrlS();
      await waitFor(() => expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1));
    });

    it.each(parts)('%s lỗi khi tải lại giữa phiên: giữ chữ cũ, khoá ghi', async (part) => {
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      failOnce(part);
      await changedElsewhere();

      expect(await screen.findByTestId('script-content-stale')).toBeInTheDocument();
      expect(screen.getByText(/Họ đang di chuyển/)).toBeInTheDocument();
      expect(editorBox()).toHaveAttribute('contenteditable', 'false');
      ctrlS();
      expectNoWrites();

      await userEvent.click(screen.getByTestId('script-content-retry-btn'));
      await waitFor(() =>
        expect(screen.queryByTestId('script-content-stale')).not.toBeInTheDocument(),
      );
      expect(editorBox()).toHaveAttribute('contenteditable', 'true');
    });

    it('tải lại bản mới nhất bị lỗi thì chữ đang gõ vẫn còn', async () => {
      render(
        <ConfirmProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/script?chapterId=chap-1']}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/script'
                element={<ScriptEditorView workspaceRole='WRITER' />}
              />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>,
      );
      await screen.findByText(/Họ đang di chuyển/);
      await insertSfx();
      const typed = editorBox()!.textContent;
      expect(typed).not.toBe('');
      await changedElsewhere();
      failOnce('trang');
      const banner = await screen.findByTestId('concurrency-error-banner');
      await userEvent.click(within(banner).getByRole('button', { name: 'Tải bản mới nhất' }));
      await userEvent.click(await screen.findByTestId('confirm-accept-btn'));

      expect(await screen.findByTestId('script-content-stale')).toBeInTheDocument();
      expect(editorBox()!.textContent).toBe(typed);
      expect(screen.getByText(/Chưa lưu/)).toBeInTheDocument();
    }, 20000);

    it('gõ trong lúc đang tải lại thì giữ chữ vừa gõ và mã phiên bản cũ', async () => {
      const version = (id: string) => ({ id, versionNumber: 1, contentHash: id }) as any;
      vi.mocked(chapterService.getScriptVersions).mockResolvedValue([version('rev-1')]);
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      let finish!: () => void;
      calls['lời thoại']().mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve([{ ...mockScriptLines[0], dialogueText: 'Bản của người khác' }]);
        }),
      );
      // Someone else saved and submitted: the chapter refresh also refetches the version list.
      vi.mocked(chapterService.getScriptVersions).mockResolvedValue([version('rev-2')]);
      vi.mocked(chapterService.getChapterById).mockResolvedValue({
        ...mockChapters[0],
        lastSubmittedVersionId: 'rev-2',
      } as any);
      await changedElsewhere();
      await insertSfx();
      const typed = editorBox()!.textContent;
      await act(async () => finish());

      expect(await screen.findByTestId('concurrency-error-banner')).toBeInTheDocument();
      expect(editorBox()!.textContent).toBe(typed);
      ctrlS();
      await waitFor(() => expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1));
      expect(vi.mocked(chapterService.saveChapterScript).mock.calls[0][1].expectedRevisionId).toBe(
        'rev-1',
      );
    }, 20000);

    it('chưa biết có bản nháp hay không thì không tự lưu; Thử lại thấy nháp thì hỏi khôi phục', async () => {
      vi.mocked(chapterService.getScriptWorkingCopyDraft)
        .mockRejectedValueOnce(new Error('503'))
        .mockResolvedValueOnce({
          baseVersionId: null,
          isBaseOutdated: false,
          writerUserId: 'writer-1',
          lineCount: 1,
          updatedAt: '2026-11-28T09:20:00Z',
          pages: [],
        });
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      await screen.findByTestId('script-draft-load-error-banner');
      await insertSfx();
      await act(() => new Promise((resolve) => setTimeout(resolve, 4300)));
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();

      await userEvent.click(screen.getByTestId('script-draft-retry-btn'));
      expect(await screen.findByTestId('script-draft-recovery-banner')).toBeInTheDocument();
      expect(screen.queryByTestId('script-draft-load-error-banner')).not.toBeInTheDocument();
      expect(chapterService.saveScriptWorkingCopy).not.toHaveBeenCalled();
    }, 20000);

    it('Thử lại thấy không có nháp thì tự lưu chạy tiếp', async () => {
      vi.mocked(chapterService.getScriptWorkingCopyDraft).mockRejectedValueOnce(new Error('503'));
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      await insertSfx();
      await userEvent.click(await screen.findByTestId('script-draft-retry-btn'));

      await waitFor(() => expect(chapterService.saveScriptWorkingCopy).toHaveBeenCalledTimes(1), {
        timeout: 8000,
      });
    }, 20000);

    it('lưu xong mà tải lại lỗi thì editor không quay về chữ cũ', async () => {
      renderView();
      await screen.findByText(/Họ đang di chuyển/);
      await insertSfx();
      const typed = editorBox()!.textContent;
      failOnce('lời thoại');
      ctrlS();

      expect(await screen.findByTestId('script-content-stale')).toBeInTheDocument();
      expect(chapterService.saveChapterScript).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByText(/Chưa lưu/)).not.toBeInTheDocument());
      expect(editorBox()!.textContent).toBe(typed);
    }, 20000);
  });
});
