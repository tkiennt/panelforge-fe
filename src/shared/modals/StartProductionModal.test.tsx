import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { StartProductionModal } from './StartProductionModal';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { bibleService } from '@/services/bible.service';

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

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn().mockResolvedValue([
      {
        id: 'st-pencil',
        name: 'Pencil',
        slug: 'pencil',
        stageOrder: 1,
        allowedRole: 'Artist',
        isApprovalGate: false,
        isInitial: true,
        isTerminal: false,
      },
      {
        id: 'st-letter',
        name: 'Lettering',
        slug: 'lettering',
        stageOrder: 2,
        allowedRole: 'Letterer',
        isApprovalGate: false,
        isInitial: false,
        isTerminal: false,
      },
      {
        id: 'st-review',
        name: 'Review',
        slug: 'review',
        stageOrder: 3,
        allowedRole: 'Editor',
        isApprovalGate: true,
        isInitial: false,
        isTerminal: false,
      },
    ]),
  },
}));

const ARTIST_CHIP = 'gate1-person-artist-user-artist-1';
const pencilRange = (assigneeId: string, pageFrom: number, pageTo: number) =>
  expect.objectContaining({
    pipelineStageId: 'st-pencil',
    assigneeId,
    pageFrom,
    pageTo,
    dueDate: expect.any(String),
  });
const letterRange = (assigneeId: string, pageFrom: number, pageTo: number) =>
  expect.objectContaining({
    pipelineStageId: 'st-letter',
    assigneeId,
    pageFrom,
    pageTo,
    dueDate: expect.any(String),
  });

vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: {
    getChapterCast: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesMembers: vi.fn(),
    getSeriesById: vi.fn().mockResolvedValue({ id: 'series-1', defaultSplitMode: null }),
    getSeriesProgress: vi.fn().mockResolvedValue({
      workload: [{ userId: 'user-artist-1', open: 5, overdue: 0 }],
    }),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelById: vi.fn(),
  },
}));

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

  const mockMembers = [
    {
      userId: 'user-artist-1',
      fullName: 'Họa sĩ A',
      email: 'a@example.com',
      role: 'Artist',
    } as any,
    {
      userId: 'user-letterer-1',
      fullName: 'Thoát thoại B',
      email: 'b@example.com',
      role: 'Letterer',
    } as any,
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
    vi.mocked(workspaceService.getMembers).mockResolvedValue(mockMembers);
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue(
      mockMembers.map((m) => ({ userId: m.userId, seriesRole: m.role, status: 'Active' })) as any,
    );
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue(mockPages);
  });

  it('ASG-08: chỉ liệt kê người có vai trò trong series; Artist chỉ ở nhóm Artist, Letterer chỉ ở nhóm Letter', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      ...mockMembers.map((m) => ({ ...m, role: 'Member' })),
      { userId: 'outsider', fullName: 'Người ngoài', email: 'o@x.vn', role: 'Artist' } as any,
    ]);
    render(<StartProductionModal {...defaultProps} />);

    const artistGroup = await screen.findByTestId('gate1-group-artist');
    await waitFor(() => expect(artistGroup).toHaveTextContent('Họa sĩ A'));
    expect(artistGroup).not.toHaveTextContent('Thoát thoại B');
    expect(artistGroup).not.toHaveTextContent('Người ngoài');
    // A6: Artist cũng nhận được Letter
    expect(screen.getByTestId('gate1-group-st-letter')).toHaveTextContent('Họa sĩ A');
  });

  it('renders Gate 1 modal with ready Bible gate and enables submit when artist is selected', async () => {
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId('gate1-bible-ready')).toBeInTheDocument();
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });

    const submitBtn = screen.getByTestId('gate1-submit-btn');
    expect(submitBtn).toBeDisabled();

    // Select artist for whole chapter
    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

    expect(submitBtn).toBeEnabled();

    // Click submit
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce({
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
      lots: [],
    });

    fireEvent.click(submitBtn);

    await waitFor(() => {
      // A6: Letter mặc định giao Letterer của Series
      expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
        stageAssignments: [
          pencilRange('user-artist-1', 1, 3),
          letterRange('user-letterer-1', 1, 3),
        ],
        splitMode: 'ByPage',
      });
      expect(defaultProps.onSuccess).toHaveBeenCalled();
      expect(defaultProps.onClose).toHaveBeenCalled();
    });
  });

  it('Gate 1: chưa ai nhận công đoạn đầu thì nói rõ lý do nút tắt, chọn người thì xem trước và nút cập nhật theo', async () => {
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValueOnce([
      { userId: 'user-artist-1', seriesRole: 'Artist', status: 'Active' },
    ] as any);
    render(<StartProductionModal {...defaultProps} />);

    const chip = await screen.findByTestId(ARTIST_CHIP);
    const submitBtn = screen.getByTestId('gate1-submit-btn');
    expect(submitBtn).toBeDisabled();
    expect(screen.getByTestId('gate1-first-stage-missing')).toHaveTextContent('Pencil');
    // Nút đang tắt thì cảnh báo vàng không được hứa "vẫn bắt đầu được"
    expect(screen.getByTestId('gate1-unassigned-warning')).not.toHaveTextContent(
      'Vẫn bắt đầu được',
    );
    expect(screen.getByTestId('gate1-preview')).toHaveTextContent('Chưa giao');
    expect(screen.getByTestId('gate1-first-stage-only-hint')).toHaveTextContent(
      'Bây giờ chỉ giao Pencil',
    );

    fireEvent.click(chip);

    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(submitBtn).toBeEnabled();
    expect(screen.queryByTestId('gate1-first-stage-missing')).not.toBeInTheDocument();
    const pageRow = screen.getByTestId('gate1-preview').querySelectorAll('tbody tr')[0];
    // Pencil có người; Letter còn trống (Series chưa có Letterer) nên vẫn cảnh báo nhưng cho bắt đầu
    expect(pageRow).toHaveTextContent('Họa sĩ A');
    expect(screen.getByTestId('gate1-unassigned-warning')).toHaveTextContent('Vẫn bắt đầu được');
    expect(screen.getByTestId('gate1-unassigned-warning')).toHaveTextContent('Lettering');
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

    // Submit button must be disabled regardless of artist selection
    fireEvent.click(await screen.findByTestId(ARTIST_CHIP));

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

  it('validates overlapping page ranges in a group and displays inline conflict alert', async () => {
    render(<StartProductionModal {...defaultProps} />);

    fireEvent.click(await screen.findByTestId('gate1-person-st-letter-user-artist-1'));
    // Letterer 1-2, Artist 3 sau chia đều; kéo dải Artist về trang 2 thì chồng lấn
    fireEvent.change(screen.getByTestId('gate1-range-st-letter-1-from'), {
      target: { value: '2' },
    });

    await waitFor(() => {
      expect(screen.getByTestId('gate1-range-issue-st-letter')).toBeInTheDocument();
    });
    expect(screen.getByTestId('gate1-submit-btn')).toBeDisabled();
  });

  it('ASG-09: chia đều theo trang, cảnh báo trang chưa có người nhưng vẫn cho bắt đầu', async () => {
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce({
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
      lots: [],
    });
    render(<StartProductionModal {...defaultProps} />);

    fireEvent.click(await screen.findByTestId(ARTIST_CHIP));
    fireEvent.click(screen.getByTestId('gate1-person-st-letter-user-artist-1'));
    // 3 trang / 2 người = 2/1, người chọn trước nhận phần dư
    expect(screen.getByTestId('gate1-range-st-letter-0-to')).toHaveValue(2);
    expect(screen.getByTestId('gate1-person-summary')).toHaveTextContent(
      'Họa sĩ A: 3 trang, 4 ô mới, đang có 5 việc mở',
    );

    // Bỏ Letterer: Artist được chia lại cả 3 trang, sửa tay còn 1-2 thì trang 3 chỉ bị cảnh báo
    fireEvent.click(screen.getByTestId('gate1-person-st-letter-user-letterer-1'));
    fireEvent.change(screen.getByTestId('gate1-range-st-letter-0-to'), { target: { value: '2' } });
    expect(screen.getByTestId('gate1-unassigned-warning')).toHaveTextContent('3');
    expect(screen.getByTestId('gate1-submit-btn')).toBeEnabled();

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));
    await waitFor(() =>
      expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
        stageAssignments: [pencilRange('user-artist-1', 1, 3), letterRange('user-artist-1', 1, 2)],
        splitMode: 'ByPage',
      }),
    );
  });

  it('ASG-09: mode Theo công đoạn giao mỗi công đoạn một người cả chương', async () => {
    render(<StartProductionModal {...defaultProps} />);

    fireEvent.click(await screen.findByTestId('gate1-mode-byStage'));
    fireEvent.click(screen.getByTestId('gate1-person-st-pencil-user-artist-1'));
    fireEvent.click(screen.getByTestId('gate1-person-st-letter-user-artist-1'));

    // Chọn người khác thì thay người cũ, không cộng thêm
    expect(screen.getByTestId('gate1-person-st-letter-user-letterer-1')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByTestId('gate1-range-st-letter-0-to')).toHaveValue(3);
  });

  it('ASG-10: mở theo cách chia mặc định của Series và cho lưu cách chia khác làm mặc định', async () => {
    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      id: 'series-1',
      defaultSplitMode: 'ByStage',
    } as any);
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce({
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
      lots: [],
    });
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() =>
      expect(screen.getByTestId('gate1-mode-byStage')).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(screen.queryByTestId('gate1-save-default-mode')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('gate1-mode-combined'));
    fireEvent.click(screen.getByTestId('gate1-person-st-pencil-user-artist-1'));
    fireEvent.click(screen.getByTestId('gate1-save-default-mode'));
    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() =>
      expect(chapterService.startProduction).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({ splitMode: 'Combined', saveSplitModeAsSeriesDefault: true }),
      ),
    );
  });

  it('displays inline 409 conflict error and blockers if submission fails on server', async () => {
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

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

  it('forwards lots in StartChapterProductionResultDto to onSuccess and surfaces exact 409 message when page range is already assigned', async () => {
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

    const conflictRangeErr: any = new Error('Khoảng trang 1-3 đã được giao cho thành viên khác.');
    conflictRangeErr.status = 409;
    conflictRangeErr.code = 'CONFLICT';
    vi.mocked(chapterService.startProduction).mockRejectedValueOnce(conflictRangeErr);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(
        screen.getByText('Khoảng trang 1-3 đã được giao cho thành viên khác.'),
      ).toBeInTheDocument();
      expect(defaultProps.onShowToast).toHaveBeenCalledWith(
        'Khoảng trang 1-3 đã được giao cho thành viên khác.',
        '',
      );
    });

    const mockLotsResult = {
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
      lots: [
        {
          id: 'lot-1',
          chapterId: 'chap-1',
          pipelineStageId: 'st-pencil',
          assigneeUserId: 'user-artist-1',
          assignedRole: 'Artist',
          status: 'InProgress',
          isOverdue: false,
          taskCount: 3,
          approvedCount: 0,
          rowVersion: 1,
          createdAt: '2026-01-01T00:00:00Z',
          taskIds: ['t-1', 't-2', 't-3'],
        } as any,
      ],
    };
    vi.mocked(chapterService.startProduction).mockResolvedValueOnce(mockLotsResult);

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(defaultProps.onSuccess).toHaveBeenCalledWith(mockLotsResult);
    });
  });

  it('TASK-360 + ASG-10: "Chỉ giao công đoạn đầu" sends firstStageOnly and still the whole plan so R1 follows it', async () => {
    render(<StartProductionModal {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });

    const firstStageCheckbox = screen.getByTestId(
      'gate1-first-stage-only-checkbox',
    ) as HTMLInputElement;
    expect(firstStageCheckbox.checked).toBe(false);
    expect(screen.getByText(/vẫn lưu trong kế hoạch chương/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId(ARTIST_CHIP));
    fireEvent.click(firstStageCheckbox);
    expect(firstStageCheckbox.checked).toBe(true);

    vi.mocked(chapterService.startProduction).mockResolvedValueOnce({
      chapter: { id: 'chap-1', status: 'InProduction' } as any,
      lots: [],
    });

    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      // A7: BE chỉ tạo lô công đoạn đầu; Letter vẫn gửi để lưu vào kế hoạch cho R1 (ASG-10)
      expect(chapterService.startProduction).toHaveBeenCalledWith('chap-1', {
        stageAssignments: [
          pencilRange('user-artist-1', 1, 3),
          letterRange('user-letterer-1', 1, 3),
        ],
        splitMode: 'ByPage',
        firstStageOnly: true,
      });
    });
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

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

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
      stageAssignments: [pencilRange('user-artist-1', 1, 3), letterRange('user-letterer-1', 1, 3)],
      splitMode: 'ByPage',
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

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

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

    await waitFor(() => {
      expect(screen.getByTestId(ARTIST_CHIP)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId(ARTIST_CHIP));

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
      lots: [],
    });
    fireEvent.click(screen.getByTestId('gate1-submit-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('gate1-manifest-outdated')).not.toBeInTheDocument();
      expect(defaultProps.onSuccess).toHaveBeenCalledTimes(1);
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });
  });
});
