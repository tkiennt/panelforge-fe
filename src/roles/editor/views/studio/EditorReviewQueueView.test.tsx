import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { EditorReviewQueueView } from './EditorReviewQueueView';
import * as editorHooks from '@/roles/editor/hooks/useEditorQueue';
import { seriesService } from '@/services/series.service';

const RouteRedirectHelper: React.FC = () => {
  const { seriesId = '' } = useParams<{ seriesId: string }>();
  return <Navigate to={`../../review-queue?series=${encodeURIComponent(seriesId)}`} replace />;
};

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
  },
}));

describe('E02 · EditorReviewQueueView', () => {
  let queryClient: QueryClient;

  const mockSeries = [
    {
      id: 'ser-ksg',
      workspaceId: 'ws-test-1',
      title: 'Kiếm Sĩ Gió',
    },
    {
      id: 'ser-ttd',
      workspaceId: 'ws-test-1',
      title: 'Tiệm Trà Đêm',
    },
  ];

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
  });

  const renderView = (
    queueResultOverrides: Partial<editorHooks.UseEditorQueueResult> = {},
    initialRoute = '/workspaces/ws-test-1/review-queue',
  ) => {
    const defaultQueueResult: editorHooks.UseEditorQueueResult = {
      queue: [
        {
          id: 'q-bible-1',
          kind: 'Bible',
          phase: 'PreProduction',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          entryName: 'Kai',
          title: 'Kai - Nhân vật chính',
          subtitle: 'Thiết lập nhân vật',
          fromUserId: 'artist-1',
          fromUserName: 'Họa sĩ Minh',
          waitingSince: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
          target: { screen: 'E05', entryId: 'kai-1' },
        },
        {
          id: 'q-page-1',
          kind: 'Page',
          phase: 'Production',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-12',
          chapterNumber: 12,
          pageNumbers: [1, 2],
          stageName: 'Đi nét',
          title: 'Ch.12 · Tr.1–2',
          subtitle: 'Đi nét đang chờ duyệt',
          fromUserId: 'artist-2',
          fromUserName: 'Họa sĩ Lan',
          waitingSince: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
          target: { screen: 'E11', chapterId: 'ch-12', page: 1 },
        },
        {
          id: 'q-trans-1',
          kind: 'Translation',
          phase: 'Translation',
          seriesId: 'ser-ttd',
          seriesTitle: 'Tiệm Trà Đêm',
          chapterId: 'ch-5',
          chapterNumber: 5,
          language: 'English',
          title: 'Ch.5 · English',
          subtitle: 'Chờ duyệt bản dịch',
          fromUserId: 'trans-1',
          fromUserName: 'Dịch giả Nam',
          waitingSince: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
          target: { screen: 'E12', chapterId: 'ch-5', lang: 'en' },
        },
        // Thẻ tự nộp (isSelfSubmission) - phải bị lọc bỏ
        {
          id: 'q-self-1',
          kind: 'Page',
          phase: 'Production',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          title: 'Bài tự nộp',
          fromUserId: 'editor-1', // Trùng currentUser
          fromUserName: 'Biên tập viên',
          waitingSince: new Date().toISOString(),
          target: { screen: 'E11', chapterId: 'ch-12' },
        },
      ],
      waitingOnOthers: [
        {
          id: 'wait-1',
          kind: 'Script',
          phase: 'PreProduction',
          seriesId: 'ser-ksg',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-13',
          chapterNumber: 13,
          title: 'Ch.13 · Kịch bản',
          subtitle: '1 góp ý chờ Thảo My xử lý',
          waitingSince: new Date().toISOString(),
          target: { screen: 'E08', chapterId: 'ch-13' },
        },
      ],
      countsByKind: {
        bible: 1,
        script: 0,
        layout: 0,
        page: 1,
        resubmitted: 0,
        dispute: 0,
        translation: 1,
      },
      countsBySeries: {
        'ser-ksg': 2,
        'ser-ttd': 1,
      },
      countsByChapter: {},
      queueCountsBySeries: [],
      queueCountsByChapter: [],
      openChangeRequests: 0,
      resubmittedCount: 0,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: [],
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
          <MemoryRouter initialEntries={[initialRoute]}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/review-queue'
                element={<EditorReviewQueueView currentUserId='editor-1' workspaceRole='EDITOR' />}
              />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it('phân chia đúng 3 cột theo phase và loại bài của chính mình nộp', async () => {
    renderView();

    // 3 cột phase xuất hiện
    const preCol = await screen.findByTestId('queue-column-PreProduction');
    const prodCol = await screen.findByTestId('queue-column-Production');
    const transCol = await screen.findByTestId('queue-column-Translation');

    expect(preCol).toBeInTheDocument();
    expect(prodCol).toBeInTheDocument();
    expect(transCol).toBeInTheDocument();

    // Kiểm tra số lượng và thẻ trong từng cột
    expect(within(preCol).getByTestId('queue-card-q-bible-1')).toBeInTheDocument();
    expect(within(prodCol).getByTestId('queue-card-q-page-1')).toBeInTheDocument();
    expect(within(transCol).getByTestId('queue-card-q-trans-1')).toBeInTheDocument();

    // Thẻ do chính Editor tự nộp (q-self-1) tuyệt đối không xuất hiện
    expect(screen.queryByTestId('queue-card-q-self-1')).not.toBeInTheDocument();
    expect(screen.queryByText('Bài tự nộp')).not.toBeInTheDocument();
  });

  it('lọc danh sách theo FilterChips (?series=)', async () => {
    renderView();

    // Chờ filter chips nạp series
    expect(await screen.findByRole('button', { name: /Tiệm Trà Đêm/i })).toBeInTheDocument();

    // Bấm chip "Tiệm Trà Đêm"
    const ttdChip = screen.getByRole('button', { name: /Tiệm Trà Đêm/i });
    fireEvent.click(ttdChip);

    // Cột Tiền sản xuất và Sản xuất lúc này rỗng vì thuộc Kiếm Sĩ Gió
    expect(await screen.findByTestId('column-empty-PreProduction')).toBeInTheDocument();
    expect(await screen.findByTestId('column-empty-Production')).toBeInTheDocument();

    // Cột Bản dịch vẫn có bài của Tiệm Trà Đêm
    expect(screen.getByTestId('queue-card-q-trans-1')).toBeInTheDocument();
  });

  it('hiển thị mục gập "Đang chờ người khác" với số lượng và thẻ tương ứng', async () => {
    renderView();

    const waitSection = await screen.findByTestId('waiting-others-PreProduction');
    expect(waitSection).toBeInTheDocument();
    expect(within(waitSection).getByText(/Đang chờ người khác · 1/i)).toBeInTheDocument();

    // Thẻ chờ người khác có mặt bên trong details
    expect(within(waitSection).getByText(/Ch.13 · Kịch bản/i)).toBeInTheDocument();
    expect(within(waitSection).getByText(/1 góp ý chờ Thảo My xử lý/i)).toBeInTheDocument();
  });

  it('hỗ trợ điều hướng redirect từ deep link editor/desk cũ sang review-queue', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-test-1/series/ser-ksg/editor/desk']}>
            <Routes>
              <Route path='workspaces/:workspaceId'>
                <Route
                  path='review-queue'
                  element={<div data-testid='redirected-review-queue'>Review Queue Screen</div>}
                />
                <Route path='series/:seriesId'>
                  <Route path='editor/desk' element={<RouteRedirectHelper />} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('redirected-review-queue')).toBeInTheDocument();
  });
});
