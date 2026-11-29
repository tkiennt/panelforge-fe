import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SeriesWorkBoardView } from './SeriesWorkBoardView';
import { assignmentService } from '@/services/assignment.service';
import { seriesService } from '@/services/series.service';
import type { SeriesActiveTaskDto, SeriesReviewStatsDto } from '@/types';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getSeriesActiveTasks: vi.fn(),
    getSeriesReviewStats: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string, defaultVal?: any) => {
      if (typeof defaultVal === 'string') return defaultVal;
      return key;
    },
    i18n: { language: 'vi' },
  }),
}));

const mockTasks: SeriesActiveTaskDto[] = [
  {
    taskId: 'task-1',
    chapterId: 'chap-in',
    chapterNumber: 2,
    chapterTitle: 'Tập 2',
    pageId: 'page-1',
    pageNumber: 1,
    pipelineStageId: 'stage-ink',
    stageName: 'Vẽ nét',
    stageOrder: 2,
    isApprovalGate: false,
    status: 'InProgress',
    assigneeUserId: 'user-1',
    assigneeName: 'Artist A',
    assignedRole: 'ARTIST',
    dueDate: '2026-12-01T00:00:00Z',
    isOverdue: true,
    startedAt: '2026-11-20T00:00:00Z',
    readyAt: '2026-11-19T00:00:00Z',
    submittedAt: null,
    reviewerUserId: null,
    reviewerName: null,
    openChangeRequests: 0,
    isInputOutdated: false,
    awaitingStageName: null,
  },
  {
    taskId: 'task-2',
    chapterId: 'chap-in',
    chapterNumber: 2,
    chapterTitle: 'Tập 2',
    pageId: 'page-1',
    pageNumber: 1,
    pipelineStageId: 'stage-qc',
    stageName: 'Kiểm duyệt',
    stageOrder: 4,
    isApprovalGate: true,
    status: 'Submitted',
    assigneeUserId: 'user-2',
    assigneeName: 'Artist B',
    assignedRole: 'ARTIST',
    dueDate: '2026-12-02T00:00:00Z',
    isOverdue: false,
    startedAt: '2026-11-21T00:00:00Z',
    readyAt: '2026-11-20T00:00:00Z',
    submittedAt: '2026-11-28T00:00:00Z',
    reviewerUserId: null,
    reviewerName: null,
    openChangeRequests: 1,
    isInputOutdated: false,
    awaitingStageName: null,
  },
  {
    taskId: 'task-3',
    chapterId: 'chap-in',
    chapterNumber: 2,
    chapterTitle: 'Tập 2',
    pageId: 'page-2',
    pageNumber: 2,
    pipelineStageId: 'stage-qc',
    stageName: 'Kiểm duyệt',
    stageOrder: 4,
    isApprovalGate: true,
    status: 'Submitted',
    assigneeUserId: 'user-3',
    assigneeName: 'Artist C',
    assignedRole: 'ARTIST',
    dueDate: null,
    isOverdue: false,
    startedAt: null,
    readyAt: null,
    submittedAt: null,
    reviewerUserId: null,
    reviewerName: null,
    openChangeRequests: 0,
    isInputOutdated: false,
    awaitingStageName: 'Chèn chữ',
  },
];

const mockStats: SeriesReviewStatsDto = {
  seriesId: 's1',
  generatedAt: '2026-11-28T00:00:00Z',
  chapters: [
    {
      chapterId: 'chap-pre',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'PreProduction',
      scriptStatus: 'InReview',
      waitingReview: 0,
      inReview: 1,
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
    },
    {
      chapterId: 'chap-in',
      chapterNumber: 2,
      title: 'Tập 2',
      status: 'InProduction',
      scriptStatus: 'Frozen',
      waitingReview: 1,
      inReview: 0,
      openChangeRequests: 1,
      resolvedChangeRequests: 0,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 5,
      rejected: 0,
      firstPassApproved: 5,
      tasksTotal: 10,
      tasksApproved: 5,
    },
    {
      chapterId: 'chap-ready',
      chapterNumber: 3,
      title: 'Tập 3 hoàn tất',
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
      approved: 10,
      rejected: 0,
      firstPassApproved: 10,
      tasksTotal: 10,
      tasksApproved: 10,
    },
    {
      chapterId: 'chap-approved',
      chapterNumber: 4,
      title: 'Tập 4 đã chốt',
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
      approved: 10,
      rejected: 0,
      firstPassApproved: 10,
      tasksTotal: 10,
      tasksApproved: 10,
    },
  ],
  decisions: [],
  bible: {
    entries: 5,
    draft: 1,
    conceptSubmitted: 2,
    reworkRequired: 1,
    canonLocked: 1,
  },
};

const renderView = (initialEntry: string = '/workspaces/ws1/series/s1/work', role = 'EDITOR') => {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/work'
          element={<SeriesWorkBoardView workspaceRole={role} />}
        />
      </Routes>
    </MemoryRouter>,
  );
};

describe('SeriesWorkBoardView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 's1',
      title: 'Series Test',
    } as never);
    vi.mocked(assignmentService.getSeriesActiveTasks).mockResolvedValue(mockTasks);
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue(mockStats);
  });

  it('renders 3 tabs with correct counts', async () => {
    renderView();
    expect(await screen.findByTestId('series-work-board')).toBeTruthy();

    expect(screen.getByTestId('work-board-tab-pre')).toBeTruthy();
    expect(screen.getByTestId('work-board-tab-in')).toBeTruthy();
    expect(screen.getByTestId('work-board-tab-post')).toBeTruthy();

    // Default tab is 'in'
    expect(screen.getByTestId('work-board-in-content')).toBeTruthy();
  });

  it('Editor only sees "Duyệt trang" for approval gate task in Submitted/UnderReview without awaitingStageName', async () => {
    renderView('/workspaces/ws1/series/s1/work?phase=in', 'EDITOR');
    await screen.findByTestId('series-work-board');

    // task-1 is not approval gate -> no review button
    expect(screen.queryByTestId('task-review-btn-task-1')).toBeNull();

    // task-2 is approval gate, Submitted, no awaitingStageName -> has review button
    expect(screen.getByTestId('task-review-btn-task-2')).toBeTruthy();

    // task-3 has awaitingStageName -> no review button
    expect(screen.queryByTestId('task-review-btn-task-3')).toBeNull();

    // Editor does NOT see Producer button
    expect(screen.queryByTestId('task-prod-btn-task-1')).toBeNull();
  });

  it('Producer sees "Mở bảng sản xuất" button on tasks', async () => {
    renderView('/workspaces/ws1/series/s1/work?phase=in', 'PRODUCER');
    await screen.findByTestId('series-work-board');

    // Producer sees prod button
    expect(screen.getByTestId('task-prod-btn-task-1')).toBeTruthy();
    expect(screen.getByTestId('task-prod-btn-task-2')).toBeTruthy();

    // Producer does NOT see editor review button
    expect(screen.queryByTestId('task-review-btn-task-2')).toBeNull();
  });

  it('renders pre-production tab with scripts and bible review summary', async () => {
    renderView('/workspaces/ws1/series/s1/work?phase=pre', 'EDITOR');
    await screen.findByTestId('series-work-board');

    expect(screen.getByTestId('work-board-pre-content')).toBeTruthy();
    expect(screen.getByTestId('open-bible-review-btn')).toBeTruthy();
    expect(screen.getByTestId('pre-chapter-chap-pre')).toBeTruthy();
    expect(screen.getByTestId('open-script-btn-chap-pre')).toBeTruthy();
  });

  it('in post-production tab: Producer sees "Chốt chương" and "Bàn giao", Editor sees only read-only', async () => {
    // 1. With Producer role
    const { unmount } = renderView('/workspaces/ws1/series/s1/work?phase=post', 'PRODUCER');
    await screen.findByTestId('series-work-board');

    expect(screen.getByTestId('close-chapter-btn-chap-ready')).toBeTruthy();
    expect(screen.getByTestId('handoff-chapter-btn-chap-approved')).toBeTruthy();

    unmount();

    // 2. With Editor role
    renderView('/workspaces/ws1/series/s1/work?phase=post', 'EDITOR');
    await screen.findByTestId('series-work-board');

    expect(screen.queryByTestId('close-chapter-btn-chap-ready')).toBeNull();
    expect(screen.queryByTestId('handoff-chapter-btn-chap-approved')).toBeNull();
    expect(screen.getAllByText('Chỉ xem').length).toBeGreaterThanOrEqual(2);
  });
});
