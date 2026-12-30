import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render as rtlRender, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StartProductionModal } from './StartProductionModal';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { bibleService } from '@/services/bible.service';
import { scriptPoolService, type ScriptPoolDto } from '@/services/scriptPool.service';

vi.mock('@/shared/features/script-versions/ScriptVersionDiff', () => ({
  ScriptVersionDiff: ({ defaultFromId }: { defaultFromId?: string | null }) => (
    <div data-testid='script-version-diff-stub' data-from={defaultFromId ?? ''} />
  ),
}));

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    setBibleEntryCrowd: vi.fn().mockResolvedValue({ id: 'entry-2', isCrowd: true }),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptComments: vi.fn(),
    startProduction: vi.fn(),
    getChapterById: vi.fn().mockResolvedValue({ id: 'chap-1', targetReleaseDate: null }),
  },
}));

vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: {
    getChapterCast: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/scriptPool.service', () => ({
  scriptPoolService: { get: vi.fn() },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelById: vi.fn(),
  },
}));

const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

describe('StartProductionModal Component', () => {
  const defaultProps = {
    isOpen: true,
    workspaceId: 'ws-1',
    seriesId: 'series-1',
    chapterId: 'chap-1',
    chapterNumber: 1,
    chapterTitle: 'Khởi đầu',
    onClose: vi.fn(),
    onSuccess: vi.fn(),
    onShowToast: vi.fn(),
  };

  const mockPages = [
    { id: 'page-1', pageNumber: 1, chapterId: 'chap-1' } as any,
    { id: 'page-2', pageNumber: 2, chapterId: 'chap-1' } as any,
    { id: 'page-3', pageNumber: 3, chapterId: 'chap-1' } as any,
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      entries: [],
      submitGate: { isPassed: true, blockers: [] },
      gate: { isPassed: true, canStart: true, blockers: [] },
    } as any);

    vi.mocked(chapterService.getScriptComments).mockResolvedValue([]);
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue(mockPages);
    vi.mocked(scriptPoolService.get).mockRejectedValue(new Error('offline'));
  });

  it('Gate 1 (2026-12-09): không giao việc, chỉ gửi bản kịch bản đang xem và nhắc giao trên lưới', async () => {
    render(<StartProductionModal {...defaultProps} expectedSubmittedVersionId='ver-1' />);

    await waitFor(() => {
      expect(screen.getByTestId('gate1-bible-ready')).toBeInTheDocument();
      expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled();
    });
    expect(screen.getByTestId('gate1-assign-on-grid-note')).toHaveTextContent('3 trang');

    const result = { chapter: { id: 'chap-1', status: 'InProduction' } as any };
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce(result);
    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
        expectedSubmittedVersionId: 'ver-1',
      });
      expect(defaultProps.onSuccess).toHaveBeenCalledWith(result);
      expect(defaultProps.onClose).toHaveBeenCalled();
    });
  });

  it.each([
    ['góp ý', () => vi.mocked(chapterService.getScriptComments).mockRejectedValueOnce(new Error('x'))],
    ['nhân vật', () => vi.mocked(chapterCastService.getChapterCast).mockRejectedValueOnce(new Error('x'))],
    ['trang', () => vi.mocked(pageService.getPagesByChapter).mockRejectedValueOnce(new Error('x'))],
  ])('tải %s lỗi thì báo lỗi, khoá nút và Thử lại tải lại', async (_name, fail) => {
    fail();
    render(<StartProductionModal {...defaultProps} />);

    const alert = await screen.findByTestId('gate1-load-error');
    expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();

    fireEvent.click(within(alert).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).not.toBeDisabled());
    expect(screen.queryByTestId('gate1-load-error')).not.toBeInTheDocument();
  });

  it('chương chưa có trang thì khoá nút bắt đầu', async () => {
    vi.mocked(pageService.getPagesByChapter).mockResolvedValueOnce([]);
    render(<StartProductionModal {...defaultProps} />);

    await screen.findByText('Chương chưa có trang nào để sản xuất.');
    expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();
    expect(screen.queryByTestId('gate1-assign-on-grid-note')).not.toBeInTheDocument();
  });

  it('blocks submit and shows blocker list when Series Bible is not ready', async () => {
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValueOnce({
      chapterId: 'chap-1',
      entries: [],
      submitGate: { isPassed: false, blockers: [] },
      gate: {
        isPassed: false,
        canStart: false,
        blockers: [
          {
            bibleEntryId: 'entry-1',
            entryName: 'Nhân vật X',
            revisionId: null,
            reason: 'Chưa khoá Canon',
            sourceExplanation: 'Xuất hiện ở Trang 1',
          },
        ],
      },
    } as any);

    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId('gate1-bible-blockers')).toBeInTheDocument();
      expect(screen.getByText(/Nhân vật X/)).toBeInTheDocument();
      expect(screen.getByText(/Chưa khoá Canon/)).toBeInTheDocument();
    });

    const submitBtn = screen.getByTestId('gate1-submit-btn');
    expect(submitBtn).toBeDisabled();
  });

  it('displays soft open comments warning when there are unresolved comments', async () => {
    vi.mocked(chapterService.getScriptComments).mockResolvedValueOnce([
      { id: 'c-1', resolvedAt: null } as any,
      { id: 'c-2', resolvedAt: '2026-11-15T00:00:00Z' } as any,
    ]);

    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId('gate1-open-comments-warning')).toBeInTheDocument();
      expect(screen.getByText(/Còn 1 góp ý kịch bản chưa giải quyết/)).toBeInTheDocument();
    });
  });

  it('displays inline 409 conflict error and blockers if submission fails on server', async () => {
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled());

    const conflictErr: any = new Error('Lỗi xung đột khi bắt đầu sản xuất');
    conflictErr.status = 409;
    conflictErr.blockers = [
      {
        bibleEntryId: 'entry-2',
        entryName: 'Nhân vật Y',
        reason: 'Canon chưa khóa',
      },
    ];

    vi.mocked(chapterService.startProduction).mockRejectedValueOnce(conflictErr);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('gate1-submit-error')).toBeInTheDocument();
      expect(screen.getByText('Lỗi xung đột khi bắt đầu sản xuất')).toBeInTheDocument();
      expect(screen.getByText(/Nhân vật Y/)).toBeInTheDocument();
      expect(defaultProps.onShowToast).toHaveBeenCalledWith(
        'Lỗi xung đột khi bắt đầu sản xuất',
        '',
      );
    });

    // Q19 (chốt 2026-12-03): chỉ Writer đặt Quần chúng; Producer chỉ thấy nhắc chuyển cho Writer
    expect(screen.queryByTestId('gate1-quick-crowd-entry-2')).not.toBeInTheDocument();
    expect(screen.getByText('Writer gắn Bible hoặc đặt Quần chúng')).toBeInTheDocument();
    expect(bibleService.setBibleEntryCrowd).not.toHaveBeenCalled();
  });

  it('Q26: sends the viewed submitted version and on 409 SCRIPT_VERSION_OUTDATED shows the notice, reloads and does not auto-retry', async () => {
    const onVersionOutdated = vi.fn();
    render(
      <StartProductionModal
        {...defaultProps}
        expectedSubmittedVersionId='ver-1'
        onVersionOutdated={onVersionOutdated}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled());

    const outdatedErr: any = new Error('Writer đã nộp kịch bản mới');
    outdatedErr.status = 409;
    outdatedErr.code = 'SCRIPT_VERSION_OUTDATED';
    outdatedErr.details = {
      expectedSubmittedVersionId: 'ver-1',
      currentSubmittedVersionId: 'ver-2',
      currentVersionNumber: 2,
    };
    vi.mocked(chapterService.startProduction).mockRejectedValueOnce(outdatedErr);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('gate1-version-outdated')).toHaveTextContent('v2');
      expect(screen.getByTestId('script-version-diff-stub')).toHaveAttribute('data-from', 'ver-1');
      expect(onVersionOutdated).toHaveBeenCalledTimes(1);
    });
    expect(chapterService.startProduction).toHaveBeenCalledTimes(1);
    expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
      expectedSubmittedVersionId: 'ver-1',
    });
    expect(defaultProps.onSuccess).not.toHaveBeenCalled();
    expect(screen.queryByTestId('gate1-submit-error')).not.toBeInTheDocument();
  });

  it('D2: catches 409 SCRIPT_MANIFEST_OUTDATED distinctly, lists changed Bible entries with panel variants and Writer re-submit guidance, and keeps modal open', async () => {
    const onVersionOutdated = vi.fn();
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu',
      entities: [
        {
          bibleEntryId: 'entry-hero',
          code: 'HERO',
          name: 'Hero',
          category: 'Character',
          isStub: false,
          isCrowd: false,
          source: 'Speaker',
          bibleStatus: 'CanonLocked',
          chosenByWriter: false,
          boundRevision: {
            revisionId: 'rev-2',
            versionNumber: 2,
            variantLabel: 'Áo giáp',
            status: 'CanonLocked',
            isCanonLocked: true,
          },
          availableRevisions: [
            {
              revisionId: 'rev-1',
              versionNumber: 1,
              variantLabel: null,
              status: 'CanonLocked',
              isCanonLocked: true,
            },
            {
              revisionId: 'rev-2',
              versionNumber: 2,
              variantLabel: 'Áo giáp',
              status: 'CanonLocked',
              isCanonLocked: true,
            },
            {
              revisionId: 'rev-3',
              versionNumber: 3,
              variantLabel: 'Thương tích',
              status: 'CanonLocked',
              isCanonLocked: true,
            },
          ],
          panelRevisions: [
            {
              panelId: 'panel-2',
              pageNumber: 1,
              panelNumber: 2,
              revisionId: 'rev-3',
              versionNumber: 3,
              variantLabel: 'Thương tích',
              status: 'CanonLocked',
              isCanonLocked: true,
            },
          ],
          mentions: [],
        },
      ],
      submitGate: { canSubmit: true, blockers: [] },
      gate: { canStart: true, blockers: [] },
    } as any);
    vi.mocked(panelService.getPanelById).mockResolvedValue({
      id: 'panel-removed',
      pageId: 'page-2',
      panelNumber: 4,
    } as any);

    render(<StartProductionModal {...defaultProps} onVersionOutdated={onVersionOutdated} />);

    await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled());

    const manifestErr: any = new Error(
      'Series Bible của chương đã đổi sau khi Writer gửi duyệt (Hero).',
    );
    manifestErr.status = 409;
    manifestErr.code = 'SCRIPT_MANIFEST_OUTDATED';
    manifestErr.details = {
      scriptVersionId: 'ver-1',
      changes: [
        {
          bibleEntryId: 'entry-hero',
          entryName: 'Hero',
          panelId: null,
          submittedRevisionId: 'rev-1',
          currentRevisionId: 'rev-2',
        },
        {
          bibleEntryId: 'entry-hero',
          entryName: 'Hero',
          panelId: 'panel-2',
          submittedRevisionId: null,
          currentRevisionId: 'rev-3',
        },
        {
          bibleEntryId: 'entry-hero',
          entryName: 'Hero',
          panelId: 'panel-removed',
          submittedRevisionId: 'rev-1',
          currentRevisionId: null,
        },
      ],
    };
    vi.mocked(chapterService.startProduction).mockRejectedValueOnce(manifestErr);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      const alert = screen.getByTestId('gate1-manifest-outdated');
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent(/Writer cần gửi duyệt lại/i);
      const list = screen.getByTestId('gate1-manifest-outdated-list');
      expect(list).toHaveTextContent('Hero');
      expect(list).toHaveTextContent('Cấp chương');
      expect(list).toHaveTextContent('v1 → v2 (Áo giáp)');
      expect(list).toHaveTextContent('Trang 1 · Panel 2');
      expect(list).toHaveTextContent('Mới thêm (v3 (Thương tích))');
      expect(list).toHaveTextContent('Trang 2 · Panel 4');
      expect(list).toHaveTextContent('Đã gỡ (v1)');
    });

    expect(screen.queryByTestId('gate1-version-outdated')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gate1-bible-blockers')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gate1-submit-error')).not.toBeInTheDocument();
    expect(defaultProps.onClose).not.toHaveBeenCalled();
    expect(defaultProps.onSuccess).not.toHaveBeenCalled();
    expect(onVersionOutdated).not.toHaveBeenCalled();
    expect(chapterService.startProduction).toHaveBeenCalledTimes(1);
  });

  it('D2: renders fallback panel and version labels when lookup data is unavailable and clears alert on successful retry', async () => {
    vi.mocked(panelService.getPanelById).mockRejectedValue(new Error('not found'));

    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled());

    const manifestErr: any = new Error('Bible changed');
    manifestErr.status = 409;
    manifestErr.code = 'SCRIPT_MANIFEST_OUTDATED';
    manifestErr.details = {
      scriptVersionId: 'ver-1',
      changes: [
        {
          bibleEntryId: 'entry-sword',
          entryName: 'Thanh Kiếm Cổ',
          panelId: 'panel-unknown',
          submittedRevisionId: 'rev-old',
          currentRevisionId: 'rev-new',
        },
      ],
    };
    vi.mocked(chapterService.startProduction).mockRejectedValueOnce(manifestErr);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      const list = screen.getByTestId('gate1-manifest-outdated-list');
      expect(list).toHaveTextContent('Thanh Kiếm Cổ');
      expect(list).toHaveTextContent('Biến thể theo Panel');
      expect(list).toHaveTextContent('Đã đổi phiên bản');
    });
    expect(defaultProps.onClose).not.toHaveBeenCalled();
    expect(defaultProps.onSuccess).not.toHaveBeenCalled();

    // Retry succeeds after Writer re-submits
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce({
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
    });
    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('gate1-manifest-outdated')).not.toBeInTheDocument();
      expect(defaultProps.onSuccess).toHaveBeenCalledTimes(1);
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('cảnh báo Gate 1 từ Kho kịch bản (RDS-V11)', () => {
    const pool = (
      row: Partial<ScriptPoolDto['chapters'][number]>,
      crew = false,
    ): ScriptPoolDto => ({
      seriesId: 'series-1',
      reminderDays: 7,
      crewMissingArtist: crew,
      crewMissingLetterer: false,
      outsidePool: null,
      chapters: [
        {
          chapterId: 'chap-1',
          chapterNumber: 6,
          title: null,
          arcs: [],
          submittedAt: null,
          lastSubmittedVersionId: 'ver-1',
          lastSubmittedVersionNumber: 1,
          openCommentCount: 0,
          bibleLocked: 1,
          bibleTotal: 1,
          tier: 'Ready',
          failedChecks: [],
          outOfOrderChapterNumbers: [],
          pageCount: 3,
          targetPageCount: 20,
          pageCountOffTarget: false,
          gate1Warnings: [],
          ...row,
        },
      ],
    });

    it('lệch thứ tự: khoá nút tới khi có lý do rồi gửi kèm lý do', async () => {
      vi.mocked(scriptPoolService.get).mockResolvedValueOnce(
        pool({ outOfOrderChapterNumbers: [5, 5.5, 4, 3] }),
      );
      render(<StartProductionModal {...defaultProps} expectedSubmittedVersionId='ver-1' />);

      expect(await screen.findByTestId('gate1-out-of-order')).toHaveTextContent(
        'Chương 5, Chương 5.5 và 2 chương khác',
      );
      expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();
      fireEvent.change(screen.getByTestId('gate1-reason'), { target: { value: '  ' } });
      expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();
      fireEvent.change(screen.getByTestId('gate1-reason'), { target: { value: 'Ra mắt sớm' } });
      vi.mocked(chapterService.startProduction).mockResolvedValueOnce({ chapter: {} as any });
      fireEvent.click(screen.getByTestId('gate1-submit-btn'));

      await waitFor(() =>
        expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
          expectedSubmittedVersionId: 'ver-1',
          reason: 'Ra mắt sớm',
        }),
      );
    });

    it('cảnh báo Ê-kíp và số trang không chặn nút', async () => {
      vi.mocked(scriptPoolService.get).mockResolvedValueOnce(
        pool({ pageCountOffTarget: true }, true),
      );
      render(<StartProductionModal {...defaultProps} />);

      expect(await screen.findByTestId('gate1-page-count-warning')).toHaveTextContent(
        'Chương có 3 trang, mục tiêu 20 trang.',
      );
      expect(screen.getByTestId('gate1-crew-warning')).toBeInTheDocument();
      expect(screen.queryByTestId('gate1-out-of-order')).not.toBeInTheDocument();
      expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled();
    });

    it('400 VALIDATION_FAILED hiện ô lý do kèm lỗi', async () => {
      render(<StartProductionModal {...defaultProps} />);
      await waitFor(() => expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled());
      vi.mocked(chapterService.startProduction).mockRejectedValueOnce(
        Object.assign(new Error('x'), {
          code: 'VALIDATION_FAILED',
          details: { outOfOrderChapterNumbers: [2] },
        }),
      );
      fireEvent.click(screen.getByTestId('gate1-submit-btn'));

      expect(await screen.findByTestId('gate1-out-of-order')).toHaveTextContent('Chương 2');
      expect(screen.getByText(/Nhập lý do \(tối đa/)).toBeInTheDocument();
      expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();
      expect(defaultProps.onClose).not.toHaveBeenCalled();
    });
  });
});
