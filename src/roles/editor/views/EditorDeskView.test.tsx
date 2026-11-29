import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { EditorDeskView } from './EditorDeskView';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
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
      id: 'stg-review',
      name: 'Review',
      slug: 'review',
      stageOrder: 4,
      allowedRole: 'Editor',
      isApprovalGate: true,
      isInitial: false,
      isTerminal: false,
      isEnabled: false,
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
      title: 'Hoàn tất',
      status: 'ChapterApproved',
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

describe('EditorDeskView (TASK-390: unified desk with 5 KPIs, unified chapter cards, collapsible stats)', () => {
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
          title: 'Hoàn tất',
          status: 'ChapterApproved',
          createdAt: '2026-11-26T00:00:00Z',
        },
      ],
      totalCount: 3,
      page: 1,
      pageSize: 100,
    } as never);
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
      if (chapterId === 'ch-4') {
        return makeGrid('ch-4', [
          {
            id: 't-ch4-l1',
            pageId: 'ch-4-p1',
            pipelineStageId: 'stg-letter',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 't-ch4-l2',
            pageId: 'ch-4-p2',
            pipelineStageId: 'stg-letter',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 't-ch4-l3',
            pageId: 'ch-4-p3',
            pipelineStageId: 'stg-letter',
            status: 'Approved',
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

  it('renders 5-KPI strip, unified chapter cards without Pencil/Letter tabs, and routes each card to earliest pending gate (or final gate)', async () => {
    renderDesk();

    // Không còn 2 tab Pencil/Letter ở màn Desk và không còn 3 cột Tiền kỳ/Sản xuất/Hậu kỳ
    expect(await screen.findByTestId('editor-chapter-card-ch-1')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-gate-tab-pencil')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-gate-tab-letter')).not.toBeInTheDocument();
    expect(screen.queryByTestId('phase-work-board')).not.toBeInTheDocument();

    // Dải 5 KPI khớp review-stats
    expect(screen.getByTestId('editor-dash-kpi-queue')).toHaveTextContent('2');
    expect(screen.getByTestId('editor-dash-kpi-verify')).toHaveTextContent('2');
    expect(screen.getByTestId('editor-dash-kpi-findings')).toHaveTextContent('1');
    expect(screen.getByTestId('editor-dash-kpi-bible')).toHaveTextContent('1');

    // Mỗi thẻ chương ghi rõ số chờ từng cổng động + đã xong x/y trang + link đúng cổng mặc định
    const ch3Summary = screen.getByTestId('chapter-gate-summary-ch-3');
    expect(ch3Summary).toHaveTextContent(/Pencil: 1 chờ/i);
    expect(ch3Summary).toHaveTextContent(/Letter: 0 chờ/i);
    expect(screen.getByTestId('open-chapter-scroll-ch-3')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-3/review/scroll?stageId=stg-pencil',
    );

    const ch1Summary = screen.getByTestId('chapter-gate-summary-ch-1');
    expect(ch1Summary).toHaveTextContent(/Pencil: 0 chờ/i);
    expect(ch1Summary).toHaveTextContent(/Letter: 1 chờ/i);
    expect(screen.getByTestId('editor-chapter-card-ch-1')).toHaveTextContent(/Đã xong 1\/3 trang/i);
    expect(screen.getByTestId('open-chapter-scroll-ch-1')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-1/review/scroll?stageId=stg-letter',
    );

    // Chương 4 không có bài chờ → mở cổng cuối (Letter)
    expect(screen.getByTestId('open-chapter-scroll-ch-4')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-4/review/scroll?stageId=stg-letter',
    );

    // Bấm KPI 'Yêu cầu sửa chờ xác minh' → lọc còn chương 1
    fireEvent.click(screen.getByTestId('editor-dash-kpi-verify'));
    expect(screen.getByTestId('editor-chapter-card-ch-1')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-chapter-card-ch-3')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-chapter-card-ch-4')).not.toBeInTheDocument();

    // Bấm lại để bỏ lọc → hiện lại cả 3 chương
    fireEvent.click(screen.getByTestId('editor-dash-kpi-verify'));
    expect(screen.getByTestId('editor-chapter-card-ch-3')).toBeInTheDocument();

    // Khối Thống kê thu gọn mặc định; bấm mở hiện % sản xuất, duyệt lần đầu, TB giờ/lượt
    expect(screen.queryByTestId('editor-desk-stats-body')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('editor-desk-stats-toggle'));
    const statsBody = screen.getByTestId('editor-desk-stats-body');
    expect(statsBody).toHaveTextContent(/75%/);
    expect(statsBody).toHaveTextContent(/1,5 giờ|1\.5 giờ/i);
    expect(statsBody).toHaveTextContent(/Đã duyệt: 6/i);
  });

  it('preserves Pre-production scripts in review and pending Bible concepts entry points', async () => {
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
      items: [
        {
          id: 'ch-script-1',
          seriesId: 'series-001',
          chapterNumber: 4,
          title: 'Kịch bản mới',
          status: 'PreProduction',
          scriptStatus: 'InReview',
          scriptSubmittedAt: '2026-11-28T09:00:00Z',
          createdAt: '2026-11-28T00:00:00Z',
        },
      ],
      totalCount: 1,
      page: 1,
      pageSize: 100,
    } as never);
    vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-001',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: [
        {
          id: 'e1',
          seriesBibleId: 'bible-1',
          category: 'Character',
          code: 'CHR-01',
          name: 'Nhân vật A',
          description: '',
          detailsJson: '{}',
          createdAt: '2026-11-28T00:00:00Z',
          effectiveRevision: {
            id: 'r1',
            bibleEntryId: 'e1',
            versionNumber: 1,
            summary: '',
            snapshotJson: '{}',
            contentHash: 'h',
            isInitialVersion: true,
            createdAt: '2026-11-28T00:00:00Z',
            reviewStatus: 'ConceptSubmitted',
            isLocked: false,
          },
        },
      ],
    });

    renderDesk();

    const preProd = await screen.findByTestId('desk-pre-production');
    expect(within(preProd).getByTestId('scripts-in-review')).toHaveTextContent(/Kịch bản mới/);
    expect(within(preProd).getByTestId('concept-bible-pending-row')).toBeInTheDocument();

    const scriptsBtn = screen.getByTestId('editor-desk-scripts-btn');
    expect(scriptsBtn).toHaveTextContent(/Kịch bản chờ duyệt \(1\)/i);
    fireEvent.click(scriptsBtn);
    expect(await screen.findByTestId('script-route-landing')).toBeInTheDocument();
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
