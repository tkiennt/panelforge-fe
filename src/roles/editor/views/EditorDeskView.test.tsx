import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { EditorDeskView } from './EditorDeskView';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesService } from '@/services/series.service';
import type { TaskGridDto, TaskGridReviewItemDto } from '@/types';

const LocationConsumer: React.FC = () => {
  const location = useLocation();
  return <div data-testid='current-search'>{location.search}</div>;
};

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

const renderDesk = (initialEntry = '/workspaces/ws-1/series/series-001/editor/desk') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/editor/desk'
          element={
            <>
              <EditorDeskView workspaceRole='EDITOR' currentUserId='editor-1' />
              <LocationConsumer />
            </>
          }
        />
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/script'
          element={<div data-testid='script-route-landing'>Script Selection</div>}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('EditorDeskView (TASK-387: 2 dynamic gate tabs + chapter cards)', () => {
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
      ],
      totalCount: 2,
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

  it('builds dynamic tabs from isApprovalGate & isEnabled stages and renders chapter cards per tab', async () => {
    renderDesk();

    const pencilTab = await screen.findByTestId('editor-gate-tab-pencil');
    const letterTab = screen.getByTestId('editor-gate-tab-letter');
    expect(pencilTab).toHaveTextContent(/Duyệt Pencil/i);
    expect(letterTab).toHaveTextContent(/Duyệt Letter \(cuối\)/i);
    // Ink không phải cổng duyệt nên không xuất hiện tab riêng
    expect(screen.queryByTestId('editor-gate-tab-ink')).not.toBeInTheDocument();

    // Tab Pencil mặc định: Chương 3 có 1 trang chờ, 1/3 đã duyệt, 1 đang sửa
    const ch3Card = await screen.findByTestId('editor-chapter-card-ch-3');
    expect(ch3Card).toHaveTextContent(/1 trang chờ duyệt/i);
    expect(ch3Card).toHaveTextContent(/Đã duyệt 1\/3 trang/i);
    expect(ch3Card).toHaveTextContent(/1 đang sửa/i);
    expect(screen.getByTestId('open-chapter-scroll-ch-3')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-001/chapters/ch-3/review/scroll?stageId=stg-pencil',
    );

    // Chuyển sang tab Duyệt Letter (cuối) → cập nhật ?stageId=stg-letter và link sang màn cuộn lọc Letter
    fireEvent.click(letterTab);

    await waitFor(() => {
      expect(screen.getByTestId('current-search')).toHaveTextContent('stageId=stg-letter');
      expect(screen.getByTestId('open-chapter-scroll-ch-1')).toHaveAttribute(
        'href',
        '/workspaces/ws-1/series/series-001/chapters/ch-1/review/scroll?stageId=stg-letter',
      );
    });
    const ch1Card = screen.getByTestId('editor-chapter-card-ch-1');
    expect(ch1Card).toHaveTextContent(/1 trang chờ duyệt/i);
    expect(ch1Card).toHaveTextContent(/Đã duyệt 1\/2 trang/i);
  });

  it('preserves Gate 1 scripts in review and pending Bible concepts entry points at the top', async () => {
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

    expect(await screen.findByTestId('scripts-in-review')).toHaveTextContent(/Kịch bản mới/);
    expect(screen.getByTestId('concept-bible-pending-row')).toBeInTheDocument();

    // Lối vào 'Kịch bản chờ duyệt' cạnh 'Thiết kế Bible chờ duyệt' điều hướng tới /script (TASK-389)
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
