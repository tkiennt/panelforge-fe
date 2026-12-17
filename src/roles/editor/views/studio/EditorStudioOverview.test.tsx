import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { EditorStudioOverview } from './EditorStudioOverview';
import * as editorHooks from '@/roles/editor/hooks/useEditorQueue';
import { seriesService } from '@/services/series.service';
import { bibleService } from '@/services/bible.service';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: {
      getSeriesList: vi.fn(),
      getSeriesProgress: vi.fn(),
    },
  };
});

describe('E01 · EditorStudioOverview', () => {
  let queryClient: QueryClient;

  const mockSeries = [
    {
      id: 'ser-ksg',
      workspaceId: 'ws-test-1',
      title: 'Kiếm Sĩ Gió',
      color: '#ea580c',
      isCompleted: false,
    },
    {
      id: 'ser-ttd',
      workspaceId: 'ws-test-1',
      title: 'Tiệm Trà Đêm',
      color: '#7c3aed',
      isCompleted: false,
    },
  ];

  const mockProgress = {
    seriesId: 'ser-ksg',
    generatedAt: new Date().toISOString(),
    chapters: [
      {
        chapterId: 'ch-12',
        chapterNumber: 12,
        title: 'Cơn bão đầu mùa',
        status: 'Production',
        targetReleaseDate: '06/12',
        pageCount: 24,
        panelCount: 120,
        percentComplete: 45,
        stages: [
          {
            stageId: 'stg-1',
            name: 'Phác thảo',
            stageOrder: 1,
            notStarted: 0,
            inProgress: 2,
            submitted: 1,
            inReview: 2,
            changesRequested: 1,
            approved: 18,
          },
        ],
        assignmentsByStatus: {},
        overdueAssignments: 0,
      },
    ],
    workload: [],
    overdue: [],
    burndown: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    vi.mocked(seriesService.getSeriesList).mockResolvedValue(mockSeries as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(mockProgress as any);
    // ser-ksg: 1 mục chưa giao người vẽ (mục stub và mục đã giao không tính); ser-ttd: không có.
    vi.spyOn(bibleService, 'getBibleDesignQueue').mockImplementation(async (seriesId) =>
      seriesId === 'ser-ksg'
        ? ([
            { entryId: 'e1', assignedArtistUserId: null, isStub: false },
            { entryId: 'e2', assignedArtistUserId: null, isStub: true },
            { entryId: 'e3', assignedArtistUserId: 'artist-1', isStub: false },
          ] as any)
        : [],
    );
  });

  const renderView = (queueResultOverrides: Partial<editorHooks.UseEditorQueueResult> = {}) => {
    const defaultQueueResult: editorHooks.UseEditorQueueResult = {
      queue: [
        {
          id: 'q-1',
          kind: 'Bible',
          phase: 'PreProduction',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          entryName: 'Kai',
          title: 'Kai',
          subtitle: 'Thiết lập nhân vật',
          waitingSince: new Date(Date.now() - 48 * 3600 * 1000).toISOString(), // 2 ngày trước
          target: { screen: 'E05', entryId: 'kai-1' },
        },
        {
          id: 'q-2',
          kind: 'Page',
          phase: 'Production',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-12',
          chapterNumber: 12,
          pageNumbers: [1, 2, 3],
          stageName: 'Hoàn thiện & Thoại',
          title: 'Ch.12 · Tr.1–3',
          subtitle: 'Hoàn thiện & Thoại',
          waitingSince: new Date(Date.now() - 5 * 3600 * 1000).toISOString(), // 5 giờ trước
          target: { screen: 'E11', chapterId: 'ch-12', page: 1 },
        },
      ],
      waitingOnOthers: [],
      countsByKind: {
        bible: 1,
        script: 0,
        pencil: 0,
        page: 1,
        resubmitted: 0,
        dispute: 0,
        translation: 0,
      },
      countsBySeries: {
        'ser-ksg': 2,
        'ser-ttd': 0,
      },
      countsByChapter: {},
      queueCountsBySeries: [],
      queueCountsByChapter: [],
      openChangeRequests: 4,
      resubmittedCount: 1,
      disputedCount: 1,
      reasons: [{ reason: 'None', count: 4 }],
      avgReviewHours: 3.2,
      avgReviewHoursPrevWeek: 4.1,
      processedByDay: [
        { date: '2026-11-23', approved: 4, changesRequested: 1 },
        { date: '2026-11-24', approved: 6, changesRequested: 2 },
      ],
      errors: {},
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      ...queueResultOverrides,
    };

    vi.spyOn(editorHooks, 'useEditorQueue').mockReturnValue(defaultQueueResult);

    return render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-test-1/overview']}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/overview'
                element={
                  <EditorStudioOverview
                    currentUserId='editor-1'
                    workspaceRole='EDITOR'
                    currentUserName='Lan Chi'
                  />
                }
              />
              <Route path='*' element={<p data-testid='landed'>landed</p>} />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it('render đủ các khối chính khi có data', async () => {
    renderView();

    // 1. Header
    expect(screen.getByText(/Chào Lan Chi/i)).toBeInTheDocument();
    expect(
      await screen.findByText('1 series cần chia việc Bible · 1 series có việc chờ bạn duyệt'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('open-review-queue-btn')).toBeInTheDocument();

    // 2. KPI Cards
    expect(screen.getByTestId('kpi-waiting-review')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-open-cr')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-disputed')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-avg-hours')).toBeInTheDocument();

    // 3. Panels
    expect(screen.getByTestId('panel-do-now')).toBeInTheDocument();
    expect(screen.getByTestId('panel-series-status')).toBeInTheDocument();
    expect(screen.getByTestId('panel-processed-by-day')).toBeInTheDocument();
    expect(await screen.findByTestId('panel-reasons')).toBeInTheDocument();

    // 4. Việc theo series: series còn việc lên đầu, mỗi ô dẫn tới nơi xử lý.
    const work = screen.getByTestId('panel-series-work');
    const rows = within(work).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveAttribute('data-testid', 'series-work-ser-ksg');
    const assign = await screen.findByRole('link', { name: '1 mục chưa giao' });
    expect(assign).toHaveAttribute(
      'href',
      expect.stringContaining('/series/ser-ksg/bible?view=production'),
    );
    expect(screen.getByTestId('series-work-review-ser-ksg')).toHaveTextContent(
      'Ch.12 · 1 mục Bible',
    );
    expect(screen.getByTestId('series-work-review-ser-ttd')).toHaveTextContent('Không có');
    expect(screen.queryByText(/Series bạn phụ trách duyệt/i)).not.toBeInTheDocument();
  });

  it('ẩn KPI tranh luận khi null và ẩn panel lý do khi rỗng', async () => {
    renderView({
      reasons: [],
      disputedCount: null,
      avgReviewHours: null,
    });

    // Ô không có số liệu thì ẩn hẳn, không hiện "—"
    expect(screen.queryByTestId('kpi-disputed')).not.toBeInTheDocument();
    expect(screen.queryByTestId('kpi-avg-hours')).not.toBeInTheDocument();
    expect(screen.getByTestId('panel-processed-by-day')).toBeInTheDocument();
    expect(screen.queryByTestId('panel-reasons')).not.toBeInTheDocument();
  });

  it('"Làm ngay" xếp chờ lâu nhất trước, chờ quá 48 giờ là gấp và nút mở đúng target', async () => {
    renderView();

    const panel = screen.getByTestId('panel-do-now');
    const items = within(panel).getAllByTestId(/^do-now-item-/);
    expect(items).toHaveLength(2);

    // Mục 1 chờ 2 ngày (q-1) đứng trước mục 2 chờ 5 giờ (q-2)
    expect(items[0]).toHaveTextContent('Kai');
    expect(items[1]).toHaveTextContent('Ch.12 · Tr.1–3');
    expect(items[0]).toHaveAttribute('data-severity', 'bad');
    expect(items[1]).toHaveAttribute('data-severity', 'warn');

    // Nút hành động mở đúng màn (E05 cho Bible)
    fireEvent.click(within(items[0]).getByRole('button'));
    expect(await screen.findByTestId('landed')).toBeInTheDocument();
  });

  it('không có nút hay hành động quản trị của Producer', () => {
    renderView();

    // Không có nút tạo series mới hay quản lý ngân sách
    expect(screen.queryByText(/Tạo series mới/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Thêm series/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Series/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Xoá series/i)).not.toBeInTheDocument();
  });
});
