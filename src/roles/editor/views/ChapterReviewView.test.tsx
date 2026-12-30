import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  render as renderUi,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ChapterReviewView } from './ChapterReviewView';
import type { ReviewTask } from '@/types';
import { pageService } from '@/services/page.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { bibleService } from '@/services/bible.service';
import { panelService } from '@/services/panel.service';
import { elementService } from '@/services/element.service';
import { workspaceService } from '@/services/workspace.service';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import { loadPreviousStageArtworks } from '@/shared/utils/stageArtworks';

const render = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getSeriesPipeline: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    getChangeRequests: vi.fn(),
    getConsistencyFindings: vi.fn(),
    triageConsistencyFinding: vi.fn(),
    getSubmissions: vi.fn(),
    getVisualConsistencyReport: vi.fn(),
    getStageTaskSubmissions: vi.fn(),
    approveStageTask: vi.fn(),
    requestStageTaskChanges: vi.fn(),
    reopenStageTask: vi.fn(),
    verifyChangeRequest: vi.fn(),
  },
  extractError: vi.fn((err: any) => err?.message || 'Có lỗi xảy ra'),
}));

vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    getArtworks: vi.fn(),
    getArtworkAccessLink: vi.fn(),
  },
  resolveArtworkUrl: vi.fn((url: string) => url),
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
  },
}));

vi.mock('@/services/element.service', () => ({
  elementService: {
    getPageSnapshot: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

vi.mock('@/shared/utils/compositePageRenderer', () => ({
  buildPageComposite: vi.fn(async () => ({
    dataUrl: 'data:image/png;base64,mockCompositeDataUrl',
    width: 800,
    height: 1200,
    placedPanels: [],
    placedElements: [],
  })),
}));

vi.mock('@/shared/utils/stageArtworks', () => ({
  loadPreviousStageArtworks: vi.fn(async () => []),
}));

let latestChapterChangeCallback: (() => void) | undefined;
vi.mock('@/shared/features/production-workspace/useChapterLiveUpdates', () => ({
  useChapterLiveUpdates: (_chapterId?: string | null, onChange?: () => void) => {
    latestChapterChangeCallback = onChange;
  },
}));

const mockAssignment: ReviewTask = {
  id: 'review-assign-1',
  chapterId: 'chap-1',
  seriesId: 'series-1',
  pageId: null,
  pipelineStageId: 'stage-review',
  stageName: 'Review',
  stageOrder: 7,
  assigneeUserId: 'editor-1',
  assignedRole: 'EDITOR',
  status: 'InProgress',
  brief: 'Duyệt chất lượng toàn chương',
};

const mockPages = [
  { id: 'page-1', chapterId: 'chap-1', pageNumber: 1, panelCount: 3, createdAt: '', updatedAt: '' },
  { id: 'page-2', chapterId: 'chap-1', pageNumber: 2, panelCount: 2, createdAt: '', updatedAt: '' },
];

const mockStages = [
  {
    id: 'stage-script',
    seriesId: 'series-1',
    name: 'Script',
    stageOrder: 1,
    entityType: 'Chapter',
    isActive: true,
  },
  {
    id: 'stage-storyboard',
    seriesId: 'series-1',
    name: 'Storyboard',
    stageOrder: 2,
    entityType: 'Page',
    isActive: true,
  },
  {
    id: 'stage-layout',
    seriesId: 'series-1',
    name: 'Layout',
    stageOrder: 3,
    entityType: 'Page',
    isActive: true,
  },
  {
    id: 'stage-ink',
    seriesId: 'series-1',
    name: 'Ink',
    stageOrder: 4,
    entityType: 'Panel',
    isActive: true,
  },
  {
    id: 'stage-color',
    seriesId: 'series-1',
    name: 'Color',
    stageOrder: 5,
    entityType: 'Panel',
    isActive: true,
  },
  {
    id: 'stage-letter',
    seriesId: 'series-1',
    name: 'Letter',
    stageOrder: 6,
    entityType: 'Page',
    isActive: true,
  },
  {
    id: 'stage-review',
    seriesId: 'series-1',
    name: 'Review',
    stageOrder: 7,
    entityType: 'Chapter',
    isActive: true,
  },
];

const mockPanelsPage1 = [
  {
    id: 'panel-1',
    pageId: 'page-1',
    panelNumber: 1,
    boundingBox: '{"percentX":0,"percentY":0,"percentW":100,"percentH":50}',
  },
  {
    id: 'panel-2',
    pageId: 'page-1',
    panelNumber: 2,
    boundingBox: '{"percentX":0,"percentY":50,"percentW":100,"percentH":50}',
  },
];

describe('ChapterReviewView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latestChapterChangeCallback = undefined;
    vi.mocked(loadPreviousStageArtworks).mockResolvedValue([]);
    vi.mocked(buildPageComposite).mockResolvedValue({
      dataUrl: 'data:image/png;base64,mockCompositeDataUrl',
      failedImages: 0,
      mode: 'panels',
    });
    (pageService.getPagesByChapter as any).mockResolvedValue(mockPages);
    (pipelineService.getSeriesPipeline as any).mockResolvedValue({ stages: mockStages });
    (assignmentService.getTaskGrid as any).mockResolvedValue(null);
    (assignmentService.getChangeRequests as any).mockResolvedValue([]);
    (assignmentService.getConsistencyFindings as any).mockResolvedValue([]);
    (assignmentService.getStageTaskSubmissions as any).mockResolvedValue([]);
    (assignmentService.getVisualConsistencyReport as any).mockResolvedValue(null);
    (bibleService.getSeriesBible as any).mockResolvedValue({ entries: [] });
    (assignmentService.verifyChangeRequest as any).mockResolvedValue({});
    (artworkService.getArtworks as any).mockResolvedValue([]);
    (artworkService.getArtworkAccessLink as any).mockResolvedValue({
      url: '/assets/mock',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    });
    (panelService.getPanelsByPage as any).mockResolvedValue(mockPanelsPage1);
    (elementService.getPageSnapshot as any).mockResolvedValue({ elements: [] });
    (workspaceService.getMembers as any).mockResolvedValue([
      { userId: 'letterer-1', fullName: 'Lê Letterer', role: 'Artist' },
    ]);
  });

  it('renders page list and review tabs', async () => {
    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    // Wait for page to finish loading
    await waitFor(() => {
      expect(screen.getByTestId('page-item-page-1')).toBeInTheDocument();
      expect(screen.getByTestId('page-item-page-2')).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: 'Yêu cầu sửa' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Bảng kiểm 0/5' })).toBeInTheDocument();
  });

  it('allows switching active page', async () => {
    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('page-item-page-1')).toBeInTheDocument();
    });

    // Click Trang 2
    fireEvent.click(screen.getByTestId('page-item-page-2'));

    // Verify center header updates to Trang 2
    await waitFor(() => {
      expect(screen.getByText(/Trang 2 \/ 2/i)).toBeInTheDocument();
    });
  });

  it('shows checklist tab and allows toggling items', async () => {
    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('page-item-page-1')).toBeInTheDocument();
    });

    const checklistTabBtn = screen.getByRole('tab', { name: /Bảng kiểm/i });
    fireEvent.click(checklistTabBtn);

    await waitFor(() => {
      expect(screen.getByText(/Thoại đúng kịch bản/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Nhất quán nhân vật & Series Bible/i)).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: /Thoại đúng kịch bản/i });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it('reopens the approved lettering cell of the page when returning work', async () => {
    (assignmentService.getTaskGrid as any).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [
        {
          id: 'stage-letter',
          name: 'Letter',
          stageOrder: 6,
          allowedRole: 'Letterer',
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: [],
        },
        {
          id: 'stage-review',
          name: 'Review',
          stageOrder: 7,
          allowedRole: 'Editor',
          isApprovalGate: true,
          granularity: 'Chapter',
          isEnabled: true,
          prerequisiteStageIds: ['stage-letter'],
        },
      ],
      pages: [
        { id: 'page-1', pageNumber: 1 },
        { id: 'page-2', pageNumber: 2 },
      ],
      lots: [],
      tasks: [
        {
          id: 'grid-letter-p1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Approved',
          assigneeUserId: 'letterer-1',
          isInputOutdated: false,
          isStartable: false,
        },
        {
          id: 'review-assign-1',
          pipelineStageId: 'stage-review',
          pageId: null,
          status: 'InProgress',
          assigneeUserId: 'editor-1',
          isInputOutdated: false,
          isStartable: false,
        },
      ],
    });
    (assignmentService.reopenStageTask as any).mockResolvedValue({
      task: { id: 'grid-letter-p1', status: 'ReworkRequired' },
      outdatedTaskIds: [],
    });

    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Yêu cầu sửa trang 1/i)).toBeInTheDocument();
        expect(screen.getByTestId('btn-submit-return-work')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    fireEvent.change(screen.getByTestId('input-return-description'), {
      target: { value: 'Bóng thoại bị lệch ra ngoài mép khung' },
    });
    fireEvent.click(screen.getByTestId('btn-submit-return-work'));

    await waitFor(() => {
      expect(assignmentService.reopenStageTask).toHaveBeenCalledWith(
        'chap-1',
        'grid-letter-p1',
        'Bóng thoại bị lệch ra ngoài mép khung',
      );
    });
  });

  it('Gate 2 trên Lưới V3: dùng API approveStageTask / requestStageTaskChanges và refetch getTaskGrid sau khi duyệt', async () => {
    const getTaskGridMock = vi.fn().mockResolvedValue({
      chapterId: 'chap-1',
      stages: [
        {
          id: 'stage-ink',
          name: 'Ink',
          stageOrder: 3,
          track: 'A',
          allowedRole: 'Artist',
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: [],
        },
        {
          id: 'stage-color-off',
          name: 'Color',
          stageOrder: 4,
          track: 'A',
          allowedRole: 'Artist',
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: false,
          prerequisiteStageIds: [],
        },
        {
          id: 'stage-review',
          name: 'Review',
          stageOrder: 7,
          track: null,
          allowedRole: 'Editor',
          isApprovalGate: true,
          granularity: 'Chapter',
          isEnabled: true,
          prerequisiteStageIds: ['stage-ink'],
        },
      ],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      lots: [],
      tasks: [
        {
          id: 'grid-cell-ink-p1',
          pipelineStageId: 'stage-ink',
          currentSubmissionId: 'sub-ink-1',
          pageId: 'page-1',
          status: 'Submitted',
          lotId: 'lot-ink',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 'review-assign-1',
          pipelineStageId: 'stage-review',
          pageId: null,
          status: 'Submitted',
          lotId: 'lot-review',
          assigneeUserId: 'other-editor',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ],
    });
    const approveStageTaskMock = vi
      .fn()
      .mockResolvedValue({ id: 'grid-cell-ink-p1', status: 'Approved' });
    const requestStageTaskChangesMock = vi.fn().mockResolvedValue({
      id: 'grid-cell-ink-p1',
      status: 'ReworkRequired',
      lastDecisionComment: 'Nét mực khung 2 bị đứt nét',
    });

    vi.mocked(assignmentService.getTaskGrid).mockImplementation(getTaskGridMock);
    vi.mocked(assignmentService.approveStageTask).mockImplementation(approveStageTaskMock);
    vi.mocked(assignmentService.requestStageTaskChanges).mockImplementation(
      requestStageTaskChangesMock,
    );

    {
      render(
        <MemoryRouter>
          <ChapterReviewView
            assignment={mockAssignment}
            chapterId='chap-1'
            seriesId='series-1'
            effectiveWsId='ws-1'
            effectiveRole='EDITOR'
            currentUserId='editor-1'
          />
        </MemoryRouter>,
      );

      const gridPanel = await screen.findByTestId('gate2-grid-cells-panel');
      expect(gridPanel).toBeInTheDocument();
      // Không hiện công đoạn Color đang tắt
      expect(screen.queryByText(/Color/)).not.toBeInTheDocument();

      // 1) Duyệt ô gọi approveStageTask + refetch getTaskGrid
      fireEvent.click(screen.getByTestId('gate2-approve-cell-grid-cell-ink-p1'));
      await waitFor(() => {
        expect(approveStageTaskMock).toHaveBeenCalledWith(
          'chap-1',
          'grid-cell-ink-p1',
          'sub-ink-1',
          undefined,
        );
        expect(getTaskGridMock).toHaveBeenCalledTimes(2);
        expect(
          screen.getByTestId('gate2-request-changes-toggle-grid-cell-ink-p1'),
        ).not.toBeDisabled();
      });

      // 2) Q35 / BR-39: phải tự chọn khung và nhận xét từng khung; nhận xét chung không bắt buộc
      fireEvent.click(screen.getByTestId('gate2-request-changes-toggle-grid-cell-ink-p1'));
      const confirmBtn = screen.getByTestId('gate2-confirm-request-changes-grid-cell-ink-p1');
      expect(confirmBtn).toBeDisabled();
      expect(
        await screen.findByTestId('gate2-change-items-grid-cell-ink-p1-blocker'),
      ).toHaveTextContent('Chọn ít nhất một khung cần sửa.');

      fireEvent.click(
        within(screen.getByTestId('gate2-change-items-grid-cell-ink-p1-panel-panel-2')).getByRole(
          'checkbox',
        ),
      );
      expect(confirmBtn).toBeDisabled();
      fireEvent.change(screen.getByTestId('gate2-change-items-grid-cell-ink-p1-comment-panel-2'), {
        target: { value: 'Nét mực khung 2 bị đứt nét' },
      });
      expect(confirmBtn).not.toBeDisabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(requestStageTaskChangesMock).toHaveBeenCalledWith('chap-1', 'grid-cell-ink-p1', {
          items: [{ panelId: 'panel-2', layer: 'Artwork', comment: 'Nét mực khung 2 bị đứt nét' }],
          comment: null,
          reworkDueDate: expect.any(String),
        });
        expect(screen.getByTestId('gate2-cell-last-comment-grid-cell-ink-p1')).toHaveTextContent(
          'Nét mực khung 2 bị đứt nét',
        );
      });
      expect(getTaskGridMock).toHaveBeenCalledTimes(2);
    }
  });

  const pageReviewTaskGrid = {
    chapterId: 'chap-1',
    stages: [
      {
        id: 'stage-letter',
        name: 'Letter',
        stageOrder: 6,
        allowedRole: 'Letterer',
        isApprovalGate: true,
        granularity: 'Page',
        isEnabled: true,
        prerequisiteStageIds: [],
      },
      {
        id: 'stage-review',
        name: 'Review',
        stageOrder: 7,
        allowedRole: 'Editor',
        isApprovalGate: true,
        granularity: 'Chapter',
        isEnabled: true,
        prerequisiteStageIds: ['stage-letter'],
      },
    ],
    lots: [],
    tasks: [
      {
        id: 'page-task-1',
        pipelineStageId: 'stage-letter',
        pageId: 'page-1',
        status: 'Submitted',
        currentSubmissionId: 'sub-letter-1',
        assigneeUserId: 'letterer-1',
        isInputOutdated: false,
        isStartable: false,
      },
      {
        id: 'review-assign-1',
        pipelineStageId: 'stage-review',
        pageId: null,
        status: 'InProgress',
        assigneeUserId: 'editor-1',
        isInputOutdated: false,
        isStartable: false,
      },
    ],
  };

  const resolvedRequest = (id: string) => ({
    id,
    assignmentId: 'page-task-1',
    stageTaskId: 'page-task-1',
    chapterId: 'chap-1',
    responsibleUserId: 'letterer-1',
    createdByUserId: 'editor-1',
    description: `Phiếu sửa ${id}`,
    status: 'Resolved' as const,
    createdAt: '2026-10-17T00:00:00Z',
  });

  const renderPageReview = () =>
    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

  it('suggests page approval after the last change request is verified', async () => {
    const user = userEvent.setup();
    const request = resolvedRequest('cr-last');
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(pageReviewTaskGrid as any);
    vi.mocked(assignmentService.getChangeRequests)
      .mockResolvedValueOnce([request])
      .mockResolvedValue([{ ...request, status: 'Verified' }]);

    renderPageReview();
    await user.click(await screen.findByRole('button', { name: 'Xác minh đạt' }));

    const suggestion = await screen.findByTestId('page-approval-suggestion-page-1');
    expect(suggestion).toHaveTextContent('Đã xử lý hết phiếu sửa của trang 1. Duyệt trang này?');
    expect(within(suggestion).getByRole('button', { name: 'Duyệt trang' })).toBeInTheDocument();
  });

  it('does not suggest page approval while another change request remains open', async () => {
    const user = userEvent.setup();
    const verifiedRequest = resolvedRequest('cr-verified');
    const openRequest = resolvedRequest('cr-open');
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(pageReviewTaskGrid as any);
    vi.mocked(assignmentService.getChangeRequests)
      .mockResolvedValueOnce([verifiedRequest, openRequest])
      .mockResolvedValue([
        { ...verifiedRequest, status: 'Verified' },
        { ...openRequest, status: 'Open' },
      ]);

    renderPageReview();
    const verifyButtons = await screen.findAllByRole('button', { name: 'Xác minh đạt' });
    await user.click(verifyButtons[0]);

    await waitFor(() => expect(assignmentService.verifyChangeRequest).toHaveBeenCalledOnce());
    expect(screen.queryByTestId('page-approval-suggestion-page-1')).not.toBeInTheDocument();
  });

  it('approves the page once from the suggestion', async () => {
    const user = userEvent.setup();
    const request = resolvedRequest('cr-approve');
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(pageReviewTaskGrid as any);
    vi.mocked(assignmentService.getChangeRequests)
      .mockResolvedValueOnce([request])
      .mockResolvedValue([{ ...request, status: 'Verified' }]);
    vi.mocked(assignmentService.approveStageTask).mockResolvedValue({
      ...pageReviewTaskGrid.tasks[0],
      status: 'Approved',
    } as any);

    renderPageReview();
    await user.click(await screen.findByRole('button', { name: 'Xác minh đạt' }));
    const suggestion = await screen.findByTestId('page-approval-suggestion-page-1');
    await user.click(within(suggestion).getByRole('button', { name: 'Duyệt trang' }));

    await waitFor(() =>
      expect(assignmentService.approveStageTask).toHaveBeenCalledWith(
        'chap-1',
        'page-task-1',
        'sub-letter-1',
        undefined,
      ),
    );
    expect(assignmentService.approveStageTask).toHaveBeenCalledOnce();
  });

  it('Consistency tab (TASK-398): chỉ panel ảnh theo panelId, bắt buộc lý do Rejected bằng form nội tuyến và báo 409 tải lại', async () => {
    const imgFinding = {
      id: 'f-img-chap',
      chapterId: 'chap-1',
      ruleCode: 'IMAGE_INCONSISTENCY',
      severity: 'Warning',
      message: 'Đạo cụ thanh kiếm khác màu chuôi',
      panelId: 'panel-2',
      scriptLineId: null,
      status: 'Open',
      lastDetectedAt: '2026-11-30T08:00:00Z',
      createdAt: '2026-11-30T08:00:00Z',
    };
    const visualReport = {
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Chương 1',
      checkedAt: '2026-11-30T08:00:00Z',
      threshold: 0.75,
      totalEvaluated: 2,
      passedCount: 1,
      deviationCount: 1,
      openDeviationCount: 1,
      blockingDeviationCount: 0,
      deviations: [
        {
          findingId: 'f-img-chap',
          chapterId: 'chap-1',
          characterId: 'prop-sword',
          characterName: 'Kiếm Cổ',
          pageId: null,
          panelId: 'panel-2',
          panelNumber: null,
          similarityScore: 0.61,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Đạo cụ thanh kiếm khác màu chuôi',
          status: 'Open',
          detectedAt: '2026-11-30T08:00:00Z',
        },
      ],
    };
    const conflictErr: any = new Error(
      'Finding vừa được cập nhật bởi lượt kiểm khác hoặc người khác. Tải lại rồi quyết định lại.',
    );
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';

    (assignmentService.getConsistencyFindings as any).mockResolvedValue([imgFinding]);
    (assignmentService.getVisualConsistencyReport as any).mockResolvedValue(visualReport);
    (assignmentService.triageConsistencyFinding as any).mockRejectedValueOnce(conflictErr);

    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await screen.findByTestId('page-item-page-1');
    fireEvent.click(screen.getByRole('tab', { name: /Nhất quán/i }));

    // Finding ảnh và báo cáo hình ảnh đều trỏ đúng Khung 1.2 theo panelId
    const findingPanelBtn = await screen.findByTestId('finding-panel-f-img-chap');
    expect(findingPanelBtn).toHaveTextContent('Khung 1.2');
    expect(findingPanelBtn).toHaveAttribute('data-panel-id', 'panel-2');

    const visualPanelBtn = screen.getByTestId('visual-deviation-panel-f-img-chap');
    expect(visualPanelBtn).toHaveTextContent('Khung 1.2');
    expect(visualPanelBtn).toHaveAttribute('data-panel-id', 'panel-2');

    // Triage Rejected mở ô lý do nội tuyến (không gửi nếu rỗng)
    fireEvent.click(screen.getByTitle(/Bác bỏ/i));
    const reasonInput = screen.getByLabelText(/Lý do không phải lỗi/i);
    const submitBtn = screen.getByRole('button', { name: 'Không phải lỗi' });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(reasonInput, { target: { value: 'Ánh sáng phản chiếu' } });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() =>
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'chap-1',
        'f-img-chap',
        'Rejected',
        'Ánh sáng phản chiếu',
      ),
    );

    // 409 xmin → hiện cảnh báo và nút Tải lại
    expect(await screen.findByTestId('chapter-triage-conflict')).toHaveTextContent(
      /Tải lại rồi quyết định lại/i,
    );
    const beforeCalls = (assignmentService.getConsistencyFindings as any).mock.calls.length;
    fireEvent.click(screen.getByTestId('chapter-triage-reload-btn'));
    await waitFor(() =>
      expect(assignmentService.getConsistencyFindings).toHaveBeenCalledTimes(beforeCalls + 1),
    );
    // Cảnh báo chỉ gỡ sau khi tải lại xong, không phải ngay lúc gọi API.
    await waitFor(() =>
      expect(screen.queryByTestId('chapter-triage-conflict')).not.toBeInTheDocument(),
    );
  });

  it('mở trực tiếp tab Nhất quán qua ?tab=consistency và gắn nhãn Cũ – cần kiểm ảnh lại cho lỗi ảnh Stale (TASK-417)', async () => {
    (assignmentService.getConsistencyFindings as any).mockResolvedValue([
      {
        id: 'f-stale-vis',
        chapterId: 'chap-1',
        ruleCode: 'VISUAL_CHARACTER_DEVIATION',
        severity: 'Warning',
        message: 'Màu áo nhân vật lệch sheet v1',
        status: 'Stale',
        panelId: 'panel-2',
        lastDetectedAt: '2026-11-29T08:00:00Z',
        createdAt: '2026-11-29T08:00:00Z',
      },
    ]);
    (assignmentService.getVisualConsistencyReport as any).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Chương 1',
      checkedAt: '2026-11-29T08:00:00Z',
      threshold: 0.75,
      totalEvaluated: 1,
      passedCount: 0,
      deviationCount: 1,
      openDeviationCount: 0,
      blockingDeviationCount: 0,
      deviations: [
        {
          findingId: 'f-stale-vis',
          chapterId: 'chap-1',
          characterId: 'char-1',
          characterName: 'Kaito',
          pageId: 'page-1',
          pageNumber: 1,
          panelId: 'panel-2',
          panelNumber: 2,
          similarityScore: 0.65,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Thiết kế Kaito đã đổi sang v2',
          status: 'Stale',
          detectedAt: '2026-11-29T08:00:00Z',
        },
      ],
    });

    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/chapters/chap-1/review?tab=consistency']}
      >
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='ser-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
        />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('visual-deviation-stale-f-stale-vis')).toHaveTextContent(
      'Ảnh cũ',
    );
    expect(screen.getAllByText('Ảnh cũ').length).toBeGreaterThanOrEqual(2);
  });

  it('mục Vision hiện hai ảnh cho phát hiện mở, gập ảnh cũ tới khi mở và vẫn hiện ảnh đã chấm khi Bible lỗi', async () => {
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_chap, id) => ({
      url: `https://cdn.example/${id}.png`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));
    vi.mocked(bibleService.getSeriesBible).mockResolvedValueOnce({
      entries: [
        {
          id: 'char-1',
          isActive: true,
          referenceImageUrl: 'https://cdn.example/sheet-v1.png',
          effectiveRevision: { versionNumber: 1 },
        },
      ],
    } as any);
    (assignmentService.getVisualConsistencyReport as any).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Chương 1',
      checkedAt: '2026-12-25T08:00:00Z',
      threshold: 0.75,
      totalEvaluated: 2,
      passedCount: 0,
      deviationCount: 2,
      openDeviationCount: 1,
      blockingDeviationCount: 0,
      deviations: [
        {
          findingId: 'f-open-img',
          chapterId: 'chap-1',
          characterId: 'char-1',
          characterName: 'Mai',
          characterSheetVersion: 1,
          characterSheetImageUrl: null,
          pageId: 'page-1',
          pageNumber: 1,
          panelId: 'panel-1',
          panelNumber: 1,
          assetReferenceId: 'art-open',
          artworkUrl: null,
          similarityScore: 0.52,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Áo lệch màu',
          status: 'Open',
          detectedAt: '2026-12-25T08:00:00Z',
        },
        {
          findingId: 'f-stale-img',
          chapterId: 'chap-1',
          characterId: 'char-1',
          characterName: 'Mai',
          characterSheetVersion: 1,
          characterSheetImageUrl: null,
          pageId: 'page-1',
          pageNumber: 1,
          panelId: 'panel-2',
          panelNumber: 2,
          assetReferenceId: 'art-stale',
          artworkUrl: null,
          similarityScore: 0.4,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Ảnh cũ cần kiểm lại',
          status: 'Stale',
          detectedAt: '2026-12-25T07:00:00Z',
        },
      ],
    });

    const { unmount } = render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/chapters/chap-1/review?tab=consistency']}
      >
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='ser-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
        />
      </MemoryRouter>,
    );

    const openItem = await screen.findByTestId('visual-deviation-f-open-img');
    expect(await within(openItem).findByAltText('Character sheet')).toHaveAttribute(
      'src',
      'https://cdn.example/sheet-v1.png',
    );
    expect(await within(openItem).findByAltText('Bản vẽ')).toHaveAttribute(
      'src',
      'https://cdn.example/art-open.png',
    );

    const staleItem = screen.getByTestId('visual-deviation-f-stale-img');
    const details = staleItem.querySelector('details') as HTMLDetailsElement;
    expect(details).not.toHaveAttribute('open');
    expect(artworkService.getArtworkAccessLink).not.toHaveBeenCalledWith('chap-1', 'art-stale');
    expect(within(staleItem).queryByRole('img')).not.toBeInTheDocument();

    details.open = true;
    fireEvent(details, new Event('toggle'));

    expect(await within(staleItem).findByAltText('Character sheet')).toHaveAttribute(
      'src',
      'https://cdn.example/sheet-v1.png',
    );
    expect(await within(staleItem).findByAltText('Ảnh cũ đã chấm')).toHaveAttribute(
      'src',
      'https://cdn.example/art-stale.png',
    );
    expect(artworkService.getArtworkAccessLink).toHaveBeenCalledWith('chap-1', 'art-stale');

    unmount();

    vi.mocked(bibleService.getSeriesBible).mockRejectedValueOnce(new Error('Bible error'));
    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/chapters/chap-1/review?tab=consistency']}
      >
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='ser-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
        />
      </MemoryRouter>,
    );

    const fallbackOpenItem = await screen.findByTestId('visual-deviation-f-open-img');
    expect(await within(fallbackOpenItem).findByAltText('Bản vẽ')).toHaveAttribute(
      'src',
      'https://cdn.example/art-open.png',
    );
    expect(within(fallbackOpenItem).queryByAltText('Character sheet')).not.toBeInTheDocument();
  });

  const drawDraftRegion = async () => {
    const canvas = await screen.findByTestId('composite-page-canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 600,
      width: 400,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => {},
    });
    fireEvent.mouseDown(canvas, { clientX: 40, clientY: 60 });
    fireEvent.mouseMove(window, { clientX: 200, clientY: 300 });
    fireEvent.mouseUp(window);
    expect(await screen.findByRole('button', { name: 'Xoá vùng vẽ' })).toBeInTheDocument();
    expect(screen.getByText(/Vùng yêu cầu sửa/)).toBeInTheDocument();
  };

  it('preserves draftRegion and reloads composite when ChapterChanged refreshes the same page', async () => {
    vi.mocked(loadPreviousStageArtworks).mockResolvedValue([
      {
        id: 'art-1',
        chapterId: 'chap-1',
        pageId: 'page-1',
        pipelineStageId: 'stage-letter',
        versionNumber: 1,
        assetReferenceId: 'asset-1',
      } as any,
    ]);

    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await drawDraftRegion();
    expect(buildPageComposite).toHaveBeenCalledTimes(1);

    (pageService.getPagesByChapter as any).mockResolvedValueOnce(mockPages.map((p) => ({ ...p })));
    (pipelineService.getSeriesPipeline as any).mockResolvedValueOnce({
      stages: mockStages.map((s) => ({ ...s })),
    });

    act(() => {
      latestChapterChangeCallback?.();
    });

    await waitFor(() => {
      expect(buildPageComposite).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(/Vùng yêu cầu sửa/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xoá vùng vẽ' })).toBeInTheDocument();
  });

  it('clears draftRegion when switching to another page', async () => {
    vi.mocked(loadPreviousStageArtworks).mockResolvedValue([
      {
        id: 'art-1',
        chapterId: 'chap-1',
        pageId: 'page-1',
        pipelineStageId: 'stage-letter',
        versionNumber: 1,
        assetReferenceId: 'asset-1',
      } as any,
    ]);

    render(
      <MemoryRouter>
        <ChapterReviewView
          assignment={mockAssignment}
          chapterId='chap-1'
          seriesId='series-1'
          effectiveWsId='ws-1'
          effectiveRole='EDITOR'
          currentUserId='editor-1'
        />
      </MemoryRouter>,
    );

    await drawDraftRegion();

    fireEvent.click(screen.getByTestId('page-item-page-2'));

    await waitFor(() => {
      expect(screen.getByText(/Trang 2 \/ 2/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Xoá vùng vẽ' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Vùng yêu cầu sửa/)).not.toBeInTheDocument();
  });
});
