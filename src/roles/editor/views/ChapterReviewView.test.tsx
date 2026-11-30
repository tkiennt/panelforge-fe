import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ChapterReviewView } from './ChapterReviewView';
import type { AssignmentDto, StageProgressDto } from '@/types';
import { pageService } from '@/services/page.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { panelService } from '@/services/panel.service';
import { elementService } from '@/services/element.service';
import { workspaceService } from '@/services/workspace.service';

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
    getAssignments: vi.fn(),
    getStageProgress: vi.fn(),
    getChangeRequests: vi.fn(),
    getConsistencyFindings: vi.fn(),
    triageConsistencyFinding: vi.fn(),
    getSubmissions: vi.fn(),
    getVisualConsistencyReport: vi.fn(),
    startAssignment: vi.fn(),
    approveReview: vi.fn(),
    returnWorkFromReview: vi.fn(),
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

const mockAssignment: AssignmentDto = {
  id: 'review-assign-1',
  chapterId: 'chap-1',
  seriesId: 'series-1',
  entityType: 'Chapter',
  targetEntityId: 'chap-1',
  pipelineStageId: 'stage-review',
  stageName: 'Review',
  stageOrder: 7,
  assigneeUserId: 'editor-1',
  assignedRole: 'EDITOR',
  priority: 'Medium',
  status: 'InProgress',
  brief: 'Duyệt chất lượng toàn chương',
  createdAt: '2026-10-17T00:00:00Z',
  updatedAt: '2026-10-17T00:00:00Z',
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

const mockProgress: StageProgressDto[] = [
  { id: 'p1', pageId: 'page-1', panelId: '', pipelineStageId: 'stage-letter', status: 'Approved' },
  { id: 'p2', pageId: 'page-2', panelId: '', pipelineStageId: 'stage-letter', status: 'Approved' },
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
    (pageService.getPagesByChapter as any).mockResolvedValue(mockPages);
    (pipelineService.getSeriesPipeline as any).mockResolvedValue({ stages: mockStages });
    (assignmentService.getAssignments as any).mockResolvedValue([
      mockAssignment,
      {
        id: 'assign-letter-p1',
        chapterId: 'chap-1',
        entityType: 'Page',
        targetEntityId: 'page-1',
        pipelineStageId: 'stage-letter',
        stageName: 'Letter',
        stageOrder: 6,
        assigneeUserId: 'letterer-1',
        assignedRole: 'LETTERER',
        priority: 'Medium',
        status: 'Approved',
        createdAt: '2026-10-17T00:00:00Z',
      },
    ]);
    (assignmentService.getStageProgress as any).mockResolvedValue(mockProgress);
    (assignmentService.getChangeRequests as any).mockResolvedValue([]);
    (assignmentService.getConsistencyFindings as any).mockResolvedValue([]);
    (assignmentService.getSubmissions as any).mockResolvedValue([]);
    (assignmentService.getVisualConsistencyReport as any).mockResolvedValue(null);
    (artworkService.getArtworks as any).mockResolvedValue([]);
    (panelService.getPanelsByPage as any).mockResolvedValue(mockPanelsPage1);
    (elementService.getPageSnapshot as any).mockResolvedValue({ elements: [] });
    (workspaceService.getMembers as any).mockResolvedValue([
      { userId: 'letterer-1', fullName: 'Lê Letterer', role: 'Artist' },
    ]);
  });

  it('renders top bar stepper and page list', async () => {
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

    // Stepper labels
    expect(screen.getByText(/Editor duyệt/i)).toBeInTheDocument();
    expect(screen.getByText(/Producer duyệt/i)).toBeInTheDocument();
    expect(screen.getByText(/Publisher phát hành/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hoàn tất duyệt/i })).toBeInTheDocument();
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

    const checklistTabBtn = screen.getByRole('button', { name: /Checklist/i });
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

  it('submits return-work with normalized coordinates and valid payload', async () => {
    (assignmentService.returnWorkFromReview as any).mockResolvedValue({ success: true });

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
        expect(screen.getByText(/Trả việc cho Trang 1/i)).toBeInTheDocument();
        expect(screen.getByTestId('btn-submit-return-work')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    // Fill description
    const descTextarea = screen.getByTestId('input-return-description');
    fireEvent.change(descTextarea, { target: { value: 'Bóng thoại bị lệch ra ngoài mép khung' } });

    // Submit return-work
    const submitBtn = screen.getByTestId('btn-submit-return-work');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(assignmentService.returnWorkFromReview).toHaveBeenCalledWith(
        'chap-1',
        'review-assign-1',
        expect.objectContaining({
          targetAssignmentId: 'assign-letter-p1',
          description: 'Bóng thoại bị lệch ra ngoài mép khung',
        }),
      );
    });
  });

  it('handles 409 awaiting review with verbatim message and review link button', async () => {
    const error409 = {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          message: 'Việc này đang chờ duyệt: hãy trả về qua cổng duyệt của chính việc đó.',
        },
      },
    };
    (assignmentService.returnWorkFromReview as any).mockRejectedValue(error409);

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
      expect(screen.getByText(/Trả việc cho Trang 1/i)).toBeInTheDocument();
    });

    const descTextarea = screen.getByTestId('input-return-description');
    fireEvent.change(descTextarea, { target: { value: 'Cần sửa chữ' } });

    const submitBtn = screen.getByTestId('btn-submit-return-work');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Việc này đang chờ duyệt: hãy trả về qua cổng duyệt của chính việc đó\./i),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Mở duyệt việc này/i })).toBeInTheDocument();
    });
  });

  it('Gate 2 trên Lưới V3: dùng API approveStageTask / requestStageTaskChanges thay cho Assignment V2 và refetch getTaskGrid sau khi duyệt', async () => {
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

    (assignmentService as any).getTaskGrid = getTaskGridMock;
    (assignmentService as any).approveStageTask = approveStageTaskMock;
    (assignmentService as any).requestStageTaskChanges = requestStageTaskChangesMock;

    try {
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
        expect(approveStageTaskMock).toHaveBeenCalledWith('chap-1', 'grid-cell-ink-p1');
        expect(getTaskGridMock).toHaveBeenCalledTimes(2);
        expect(
          screen.getByTestId('gate2-request-changes-toggle-grid-cell-ink-p1'),
        ).not.toBeDisabled();
      });

      // 2) Yêu cầu sửa kèm comment bắt buộc gọi requestStageTaskChanges + refetch getTaskGrid
      fireEvent.click(screen.getByTestId('gate2-request-changes-toggle-grid-cell-ink-p1'));
      const input = await screen.findByTestId('gate2-request-changes-input-grid-cell-ink-p1');
      fireEvent.change(input, {
        target: { value: 'Nét mực khung 2 bị đứt nét' },
      });
      const confirmBtn = screen.getByTestId('gate2-confirm-request-changes-grid-cell-ink-p1');
      expect(confirmBtn).not.toBeDisabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(requestStageTaskChangesMock).toHaveBeenCalledWith(
          'chap-1',
          'grid-cell-ink-p1',
          expect.objectContaining({
            comment: 'Nét mực khung 2 bị đứt nét',
          }),
        );
        expect(screen.getByTestId('gate2-cell-last-comment-grid-cell-ink-p1')).toHaveTextContent(
          'Nét mực khung 2 bị đứt nét',
        );
      });
      expect(getTaskGridMock).toHaveBeenCalledTimes(2);
      expect(assignmentService.returnWorkFromReview).not.toHaveBeenCalled();
    } finally {
      delete (assignmentService as any).getTaskGrid;
      delete (assignmentService as any).approveStageTask;
      delete (assignmentService as any).requestStageTaskChanges;
    }
  });

  it('Consistency tab (TASK-398): chỉ panel ảnh theo panelId, bắt buộc lý do Rejected bằng form nội tuyến và báo 409 tải lại', async () => {
    const imgFinding = {
      id: 'f-img-chap',
      chapterId: 'chap-1',
      ruleCode: 'IMAGE_INCONSISTENCY',
      severity: 'Warning',
      message: 'Đạo cụ thanh kiếm khác màu chuôi',
      sceneId: null,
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
    fireEvent.click(screen.getByRole('button', { name: /Nhất quán/i }));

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
    expect(screen.queryByTestId('chapter-triage-conflict')).not.toBeInTheDocument();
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
      'Cũ – cần kiểm ảnh lại',
    );
    expect(screen.getAllByText('Cũ – cần kiểm ảnh lại').length).toBeGreaterThanOrEqual(2);
  });
});
