import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { EditorDeskView } from './EditorDeskView';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService, type ChapterReadinessDto } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesService } from '@/services/series.service';
import type { SeriesReviewStatsDto, TaskGridDto, TaskGridReviewItemDto } from '@/types';

const defaultPipeline = {
  id: 'pipe-1',
  seriesId: 'series-001',
  stages: [
    {
      id: 'stg-pencil',
      name: 'Pencil',
      slug: 'pencil',
      stageOrder: 1,
      allowedRole: 'Artist',
      isApprovalGate: true,
      isInitial: true,
      isTerminal: false,
      isEnabled: true,
    },
    {
      id: 'stg-ink',
      name: 'Ink',
      slug: 'ink',
      stageOrder: 2,
      allowedRole: 'Artist',
      isApprovalGate: false,
      isInitial: false,
      isTerminal: false,
      isEnabled: true,
    },
    {
      id: 'stg-letter',
      name: 'Letter',
      slug: 'letter',
      stageOrder: 3,
      allowedRole: 'Letterer',
      track: 'B',
      isApprovalGate: true,
      isInitial: false,
      isTerminal: false,
      isEnabled: true,
    },
    {
      id: 'stg-approved',
      name: 'Approved',
      slug: 'approved',
      stageOrder: 5,
      allowedRole: 'Editor',
      isApprovalGate: false,
      isInitial: false,
      isTerminal: true,
      isEnabled: true,
    },
  ],
};

const makeGrid = (chapterId: string, tasks: TaskGridDto['tasks']): TaskGridDto => ({
  chapterId,
  stages: defaultPipeline.stages.map((s) => ({
    id: s.id,
    name: s.name,
    stageOrder: s.stageOrder,
    granularity: 'Page' as const,
    isApprovalGate: s.isApprovalGate,
    isEnabled: s.isEnabled,
    allowedRole: s.allowedRole,
    prerequisiteStageIds: [],
  })),
  pages: [
    { id: `${chapterId}-p1`, pageNumber: 1 },
    { id: `${chapterId}-p2`, pageNumber: 2 },
    { id: `${chapterId}-p3`, pageNumber: 3 },
  ],
  lots: [],
  tasks,
});

const makeReadiness = (
  chapterId: string,
  chapterNumber: number,
  chapterTitle: string,
  over: {
    chapterStatus: string;
    isHandedOff?: boolean;
    scriptStatus?: string;
    bibleRequired?: number;
    bibleReady?: number;
    totalPages?: number;
    completedPages?: number;
    pencilApproved?: number;
    letterApproved?: number;
  },
): ChapterReadinessDto => ({
  chapterId,
  seriesId: 'series-001',
  chapterNumber,
  chapterTitle,
  chapterStatus: over.chapterStatus,
  isHandedOff: Boolean(over.isHandedOff),
  status: over.chapterStatus === 'PreProduction' ? 'NOT_READY' : 'STARTED',
  canStartProduction: false,
  checks: [],
  blockers: [],
  warnings: [],
  summary: { required: 1, passed: 1, remaining: 0 },
  script: {
    scriptStatus: over.scriptStatus ?? 'Frozen',
    isScriptFrozen: (over.scriptStatus ?? 'Frozen') === 'Frozen',
    hasUnpushedDraftChanges: false,
    sceneCount: 1,
    pageCount: over.totalPages ?? 3,
    panelCount: 6,
    lineCount: 12,
    unresolvedCommentsCount: 0,
    openFindingsCount: 0,
  },
  bible: {
    requiredTotal: over.bibleRequired ?? 0,
    readyCount: over.bibleReady ?? 0,
    missingDefinitionCount: 0,
    missingArtCount: 0,
    pendingApprovalCount: 0,
    reworkCount: 0,
    crowdOptionalCount: 0,
    nonVisualReadyCount: 0,
    byCategory: [],
  },
  production: {
    totalTasks: (over.totalPages ?? 0) * 2,
    approvedTasks: (over.pencilApproved ?? 0) + (over.letterApproved ?? 0),
    submittedTasks: 0,
    inProgressTasks: 0,
    reworkTasks: 0,
    unassignedTasks: 0,
    overdueTasks: 0,
    taskProgressPercent: 0,
    totalPages: over.totalPages ?? 0,
    completedPages: over.completedPages ?? 0,
    pageProgressPercent: 0,
    totalPanels: 0,
    approvedPanels: 0,
    panelProgressPercent: 0,
    stages: [
      {
        stageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        totalTasks: over.totalPages ?? 0,
        approvedTasks: over.pencilApproved ?? 0,
        submittedTasks: 0,
        inProgressTasks: 0,
        reworkTasks: 0,
        unassignedTasks: 0,
      },
      {
        stageId: 'stg-letter',
        stageName: 'Letter',
        stageOrder: 3,
        totalTasks: over.totalPages ?? 0,
        approvedTasks: over.letterApproved ?? 0,
        submittedTasks: 0,
        inProgressTasks: 0,
        reworkTasks: 0,
        unassignedTasks: 0,
      },
    ],
  },
  evaluatedAt: '2026-11-29T00:00:00Z',
});

const defaultReviewStats: SeriesReviewStatsDto = {
  seriesId: 'series-001',
  generatedAt: '2026-11-29T00:00:00Z',
  avgReviewHours: 1.5,
  bible: {
    entries: 4,
    draft: 1,
    conceptSubmitted: 1,
    reworkRequired: 0,
    canonLocked: 2,
  },
  decisions: [
    { date: '2026-11-28T00:00:00Z', approved: 4, rejected: 1 },
    { date: '2026-11-29T00:00:00Z', approved: 2, rejected: 0 },
  ],
  chapters: [
    {
      chapterId: 'ch-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'InProduction',
      scriptStatus: 'Frozen',
      waitingReview: 1,
      inReview: 0,
      openChangeRequests: 0,
      resolvedChangeRequests: 2,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 3,
      rejected: 1,
      firstPassApproved: 3,
      tasksTotal: 6,
      tasksApproved: 4,
      tasksInProgress: 1,
      tasksRework: 0,
      tasksOverdue: 0,
    },
    {
      chapterId: 'ch-2',
      chapterNumber: 2,
      title: 'Nút thắt',
      status: 'PreProduction',
      scriptStatus: 'InReview',
      waitingReview: 0,
      inReview: 0,
      openChangeRequests: 0,
      resolvedChangeRequests: 0,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 0,
      rejected: 0,
      firstPassApproved: 0,
      tasksTotal: 0,
      tasksApproved: 0,
      tasksInProgress: 0,
      tasksRework: 0,
      tasksOverdue: 0,
    },
    {
      chapterId: 'ch-3',
      chapterNumber: 3,
      title: 'Đối đầu',
      status: 'InProduction',
      scriptStatus: 'Frozen',
      waitingReview: 1,
      inReview: 0,
      openChangeRequests: 1,
      resolvedChangeRequests: 0,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 1,
      blockingFindings: 1,
      approved: 1,
      rejected: 0,
      firstPassApproved: 1,
      tasksTotal: 4,
      tasksApproved: 2,
      tasksInProgress: 1,
      tasksRework: 1,
      tasksOverdue: 0,
    },
    {
      chapterId: 'ch-4',
      chapterNumber: 4,
      title: 'Chờ chốt',
      status: 'InProduction',
      scriptStatus: 'Frozen',
      waitingReview: 0,
      inReview: 0,
      openChangeRequests: 0,
      resolvedChangeRequests: 0,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 3,
      rejected: 0,
      firstPassApproved: 3,
      tasksTotal: 6,
      tasksApproved: 6,
      tasksInProgress: 0,
      tasksRework: 0,
      tasksOverdue: 0,
    },
  ],
};

const renderDesk = (initialEntry = '/workspaces/ws-1/series/series-001/editor/desk') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/editor/desk'
          element={<EditorDeskView workspaceRole='EDITOR' currentUserId='editor-1' />}
        />
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/script'
          element={<div data-testid='script-route-landing'>Script Selection</div>}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('EditorDeskView (TASK-394: 3 phase tabs Tiền kỳ / Sản xuất / Nghiệm thu + KPI tab switch)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 'series-001',
      title: 'Demo Duyệt Editor',
    } as never);
    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue(defaultPipeline as never);
    vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-001',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: [],
    });
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue(defaultReviewStats);
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
      items: [
        {
          id: 'ch-1',
          seriesId: 'series-001',
          chapterNumber: 1,
          title: 'Khởi đầu',
          status: 'InProduction',
          createdAt: '2026-11-20T00:00:00Z',
        },
        {
          id: 'ch-2',
          seriesId: 'series-001',
          chapterNumber: 2,
          title: 'Nút thắt',
          status: 'PreProduction',
          scriptStatus: 'InReview',
          scriptSubmittedAt: '2026-11-28T09:00:00Z',
          createdAt: '2026-11-22T00:00:00Z',
        },
        {
          id: 'ch-3',
          seriesId: 'series-001',
          chapterNumber: 3,
          title: 'Đối đầu',
          status: 'InProduction',
          createdAt: '2026-11-25T00:00:00Z',
        },
        {
          id: 'ch-4',
          seriesId: 'series-001',
          chapterNumber: 4,
          title: 'Chờ chốt',
          status: 'InProduction',
          createdAt: '2026-11-26T00:00:00Z',
        },
        {
          id: 'ch-5',
          seriesId: 'series-001',
          chapterNumber: 5,
          title: 'Chờ bàn giao',
          status: 'ChapterApproved',
          createdAt: '2026-11-27T00:00:00Z',
        },
        {
          id: 'ch-6',
          seriesId: 'series-001',
          chapterNumber: 6,
          title: 'Đã phát hành',
          status: 'HandedOffAndPublished',
          isHandedOff: true,
          createdAt: '2026-11-28T00:00:00Z',
        },
      ],
      totalCount: 6,
      pageIndex: 1,
      pageSize: 100,
      totalPages: 1,
    } as never);
    vi.spyOn(chapterService, 'getChapterReadiness').mockImplementation(
      async (chapterId: string) => {
        if (chapterId === 'ch-2') {
          return makeReadiness('ch-2', 2, 'Nút thắt', {
            chapterStatus: 'PreProduction',
            scriptStatus: 'InReview',
            bibleRequired: 5,
            bibleReady: 3,
            totalPages: 0,
            completedPages: 0,
          });
        }
        if (chapterId === 'ch-1') {
          return makeReadiness('ch-1', 1, 'Khởi đầu', {
            chapterStatus: 'InProduction',
            totalPages: 3,
            completedPages: 1,
            pencilApproved: 3,
            letterApproved: 1,
          });
        }
        if (chapterId === 'ch-3') {
          return makeReadiness('ch-3', 3, 'Đối đầu', {
            chapterStatus: 'InProduction',
            totalPages: 3,
            completedPages: 0,
            pencilApproved: 1,
            letterApproved: 0,
          });
        }
        if (chapterId === 'ch-4') {
          return makeReadiness('ch-4', 4, 'Chờ chốt', {
            chapterStatus: 'InProduction',
            totalPages: 3,
            completedPages: 3,
            pencilApproved: 3,
            letterApproved: 3,
          });
        }
        if (chapterId === 'ch-5') {
          return makeReadiness('ch-5', 5, 'Chờ bàn giao', {
            chapterStatus: 'ChapterApproved',
            totalPages: 3,
            completedPages: 3,
          });
        }
        return makeReadiness('ch-6', 6, 'Đã phát hành', {
          chapterStatus: 'HandedOffAndPublished',
          isHandedOff: true,
          totalPages: 3,
          completedPages: 3,
        });
      },
    );
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 't-ch3-p2',
        seriesId: 'series-001',
        seriesTitle: 'Demo Duyệt Editor',
        chapterId: 'ch-3',
        chapterNumber: 3,
        chapterTitle: 'Đối đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'ch-3-p2',
        pageNumber: 2,
        status: 'Submitted',
        submittedAt: '2026-11-28T08:00:00Z',
      },
      {
        taskId: 't-ch1-letter-p2',
        seriesId: 'series-001',
        seriesTitle: 'Demo Duyệt Editor',
        chapterId: 'ch-1',
        chapterNumber: 1,
        chapterTitle: 'Khởi đầu',
        pipelineStageId: 'stg-letter',
        stageName: 'Letter',
        pageId: 'ch-1-p2',
        pageNumber: 2,
        status: 'Submitted',
        submittedAt: '2026-11-27T10:00:00Z',
      },
    ] as TaskGridReviewItemDto[]);
    vi.spyOn(assignmentService, 'getTaskGrid').mockImplementation(async (chapterId: string) => {
      if (chapterId === 'ch-3') {
        return makeGrid('ch-3', [
          {
            id: 't-ch3-p1',
            pageId: 'ch-3-p1',
            pipelineStageId: 'stg-pencil',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 't-ch3-p2',
            pageId: 'ch-3-p2',
            pipelineStageId: 'stg-pencil',
            status: 'Submitted',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 't-ch3-p3',
            pageId: 'ch-3-p3',
            pipelineStageId: 'stg-pencil',
            status: 'ReworkRequired',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
        ]);
      }
      return makeGrid('ch-1', [
        {
          id: 't-ch1-p1',
          pageId: 'ch-1-p1',
          pipelineStageId: 'stg-pencil',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-ch1-p2',
          pageId: 'ch-1-p2',
          pipelineStageId: 'stg-pencil',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-ch1-p3',
          pageId: 'ch-1-p3',
          pipelineStageId: 'stg-pencil',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-ch1-letter-p1',
          pageId: 'ch-1-p1',
          pipelineStageId: 'stg-letter',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-ch1-letter-p2',
          pageId: 'ch-1-p2',
          pipelineStageId: 'stg-letter',
          status: 'Submitted',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ]);
    });
  });

  it('partitions chapters across Tiền kỳ / Sản xuất / Nghiệm thu with tab badges and opens Tiền kỳ by default when preprod has waiting work', async () => {
    renderDesk();

    // Tab Tiền kỳ mở mặc định (Ch2 đã nộp kịch bản + 1 concept Bible chờ xác nhận)
    const preprodTab = await screen.findByTestId('editor-desk-phase-preprod');
    const prodTab = screen.getByTestId('editor-desk-phase-production');
    const acceptTab = screen.getByTestId('editor-desk-phase-acceptance');

    expect(preprodTab).toHaveAttribute('aria-selected', 'true');
    expect(preprodTab).toHaveTextContent(/Tiền kỳ/i);
    expect(preprodTab).toHaveTextContent('1');
    expect(prodTab).toHaveTextContent(/Sản xuất/i);
    expect(prodTab).toHaveTextContent('2');
    expect(acceptTab).toHaveTextContent(/Nghiệm thu/i);
    expect(acceptTab).toHaveTextContent('3');

    // Đầu tab Tiền kỳ có khối concept Bible chờ xác nhận + thẻ Ch2
    expect(screen.getByTestId('concept-bible-pending-row')).toBeInTheDocument();
    const ch2Card = screen.getByTestId('editor-chapter-card-ch-2');
    expect(ch2Card).toHaveTextContent(/Đã nộp, chờ duyệt/i);
    expect(ch2Card).toHaveTextContent(/Còn 2 cần chốt/i);
    expect(screen.getByTestId('open-script-review-ch-2')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-2/script/review',
    );
    expect(screen.queryByTestId('editor-chapter-card-ch-1')).not.toBeInTheDocument();

    // Chuyển sang tab Sản xuất → thấy Ch1 & Ch3 với 2 thanh tiến độ + số chờ từng cổng + link đúng cổng sớm nhất
    fireEvent.click(prodTab);
    expect(prodTab).toHaveAttribute('aria-selected', 'true');
    const ch1Card = screen.getByTestId('editor-chapter-card-ch-1');
    expect(ch1Card).toHaveTextContent(/Trang xong Pencil 3\/3/i);
    expect(ch1Card).toHaveTextContent(/Trang xong hết 1\/3/i);
    expect(screen.getByTestId('chapter-gate-summary-ch-1')).toHaveTextContent(/Letter: 1 chờ/i);
    expect(screen.getByTestId('open-chapter-scroll-ch-1')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-1/review/scroll?stageId=stg-letter',
    );

    const ch3Card = screen.getByTestId('editor-chapter-card-ch-3');
    expect(ch3Card).toHaveTextContent(/Trang xong Pencil 1\/3/i);
    expect(ch3Card).toHaveTextContent(/Trang xong hết 0\/3/i);
    expect(screen.getByTestId('open-chapter-scroll-ch-3')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-3/review/scroll?stageId=stg-pencil',
    );

    // Chuyển sang tab Nghiệm thu → chỉ xem, KHÔNG có nút duyệt, có đúng 3 trạng thái & link Đọc chương
    fireEvent.click(acceptTab);
    expect(acceptTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('editor-chapter-card-ch-4')).toHaveTextContent(
      /Đang chờ Producer chốt/i,
    );
    expect(screen.getByTestId('editor-chapter-card-ch-5')).toHaveTextContent(
      /Producer đã chốt, chờ bàn giao/i,
    );
    expect(screen.getByTestId('editor-chapter-card-ch-6')).toHaveTextContent(/Đã bàn giao/i);
    expect(screen.getByTestId('read-chapter-ch-4')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/read?chapterId=ch-4',
    );
    expect(screen.queryByTestId('open-chapter-scroll-ch-4')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mở bảng duyệt/i)).not.toBeInTheDocument();

    // Khối Thống kê thu gọn mặc định; bấm mở hiện % sản xuất và TB giờ/lượt
    expect(screen.queryByTestId('editor-desk-stats-body')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('editor-desk-stats-toggle'));
    const statsBody = screen.getByTestId('editor-desk-stats-body');
    expect(statsBody).toHaveTextContent(/75%/);
    expect(statsBody).toHaveTextContent(/1,5 giờ|1\.5 giờ/i);
  });

  it('defaults to Sản xuất tab when Tiền kỳ has no waiting work and switches tabs on KPI click', async () => {
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue({
      ...defaultReviewStats,
      bible: { entries: 4, draft: 0, conceptSubmitted: 0, reworkRequired: 0, canonLocked: 4 },
      chapters: defaultReviewStats.chapters.map((c) =>
        c.chapterId === 'ch-2' ? { ...c, scriptStatus: 'Draft' } : c,
      ),
    });
    vi.spyOn(chapterService, 'getChapterReadiness').mockImplementation(
      async (chapterId: string) => {
        if (chapterId === 'ch-2') {
          return makeReadiness('ch-2', 2, 'Nút thắt', {
            chapterStatus: 'PreProduction',
            scriptStatus: 'Draft',
            bibleRequired: 2,
            bibleReady: 2,
          });
        }
        if (chapterId === 'ch-1') {
          return makeReadiness('ch-1', 1, 'Khởi đầu', {
            chapterStatus: 'InProduction',
            totalPages: 3,
            completedPages: 1,
            pencilApproved: 3,
            letterApproved: 1,
          });
        }
        return makeReadiness(chapterId, 3, 'Đối đầu', {
          chapterStatus: 'InProduction',
          totalPages: 3,
          completedPages: 0,
          pencilApproved: 1,
        });
      },
    );

    renderDesk();

    // Không có việc chờ ở Tiền kỳ → mặc định mở Sản xuất
    const prodTab = await screen.findByTestId('editor-desk-phase-production');
    expect(prodTab).toHaveAttribute('aria-selected', 'true');

    // Bấm KPI 'Kịch bản chờ duyệt' → chuyển sang Tiền kỳ (và hiện trạng thái 'Đang viết' + 'Đã đủ')
    fireEvent.click(screen.getByTestId('editor-dash-kpi-scripts'));
    expect(screen.getByTestId('editor-desk-phase-preprod')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const ch2Card = screen.getByTestId('editor-chapter-card-ch-2');
    expect(within(ch2Card).getByText('Đang viết')).toBeInTheDocument();
    expect(within(ch2Card).getByText('Đã đủ')).toBeInTheDocument();

    // Bấm KPI 'Yêu cầu sửa chờ xác minh' → chuyển sang Sản xuất & lọc còn ch-1
    fireEvent.click(screen.getByTestId('editor-dash-kpi-verify'));
    expect(screen.getByTestId('editor-desk-phase-production')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('editor-chapter-card-ch-1')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-chapter-card-ch-3')).not.toBeInTheDocument();

    // Bấm KPI 'Concept Bible chờ duyệt' → chuyển sang Tiền kỳ
    fireEvent.click(screen.getByTestId('editor-dash-kpi-bible'));
    expect(screen.getByTestId('editor-desk-phase-preprod')).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('respects URL ?phase=acceptance on initial render', async () => {
    renderDesk('/workspaces/ws-1/series/series-001/editor/desk?phase=acceptance');
    const acceptTab = await screen.findByTestId('editor-desk-phase-acceptance');
    expect(acceptTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('editor-chapter-card-ch-4')).toBeInTheDocument();
  });

  it('shows danger alert with Retry when both review queue and chapters fail to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockRejectedValue(
      new Error('Queue fail'),
    );
    vi.spyOn(chapterService, 'getChaptersBySeries').mockRejectedValue(new Error('Chapters fail'));

    renderDesk();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
  });
});
