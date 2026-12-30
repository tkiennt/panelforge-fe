import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as renderUi, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const render = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname + location.search}</div>;
}
import { ReviewView } from './ReviewView';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { bibleService } from '@/services/bible.service';
import { panelService } from '@/services/panel.service';
import { chapterService } from '@/services/chapter.service';
import type { RequestStageTaskChangesRequest } from '@/types/pipeline';

vi.mock('@/services/bible.service', () => ({
  bibleService: { getSeriesBible: vi.fn() },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn() },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChapterById: vi.fn().mockResolvedValue({ id: 'c1', chapterNumber: 3 }) },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn().mockResolvedValue([{ id: 'p1', pageNumber: 4 }]),
  },
}));

vi.mock('@/shared/utils/compositePageRenderer', () => ({
  buildPageComposite: vi.fn().mockResolvedValue({ dataUrl: 'data:image/png;base64,composite' }),
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getChangeRequests: vi.fn(),
    verifyChangeRequest: vi.fn(),
    reopenChangeRequest: vi.fn(),
    rejectChangeRequest: vi.fn(),
    triageConsistencyFinding: vi.fn(),
    getVisualConsistencyReport: vi.fn(),
    runVisualConsistencyCheck: vi.fn(),
    getTaskGrid: vi.fn(),
    getTaskGridReviewQueue: vi.fn(),
    getStageTaskSubmissions: vi.fn(),
    openStageTaskReview: vi.fn(),
    releaseStageTaskReview: vi.fn(),
    approveStageTask: vi.fn(),
    requestStageTaskChanges: vi.fn(),
    reopenStageTask: vi.fn(),
    resolveStageTaskImpact: vi.fn(),
  },
}));

vi.mock('@/services/artwork.service', () => ({
  artworkService: { getArtworks: vi.fn(), getArtworkAccessLink: vi.fn() },
  resolveArtworkUrl: (u: string) => `http://api${u}`,
}));

const grid = {
  stages: [{ id: 'st1', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true }],
  pages: [{ id: 'p1', pageNumber: 4 }],
  lots: [],
  tasks: [
    {
      id: 'a1',
      chapterId: 'c1',
      pageId: 'p1',
      pipelineStageId: 'st1',
      status: 'UnderReview',
      assigneeUserId: 'artist-1',
      reviewerUserId: 'editor-1',
      isStartable: false,
      isInputOutdated: false,
    },
  ],
};

const art = (id: string, v: number, panelId?: string) => ({
  id,
  assetId: `asset-${id}`,
  chapterId: 'c1',
  pageId: 'p1',
  panelId,
  pipelineStageId: 'st1',
  versionNumber: v,
  fileName: `v${v}.png`,
  contentType: 'image/png',
  sizeBytes: 10,
  sha256: 'x',
  reused: false,
  uploadedByUserId: 'artist-1',
  createdAt: '2026-10-08T00:00:00Z',
});

const submissions = [
  {
    id: 's2',
    attemptNumber: 2,
    status: 'Pending',
    artworkReferenceIds: ['r2'],
    submittedAt: '2026-10-09T00:00:00Z',
  },
  {
    id: 's1',
    attemptNumber: 1,
    status: 'Rejected',
    artworkReferenceIds: ['r1'],
    submittedAt: '2026-10-08T00:00:00Z',
  },
];

const renderView = (role = 'EDITOR', userId = 'editor-1') =>
  render(
    <MemoryRouter initialEntries={['/review/a1?chapterId=c1']}>
      <Routes>
        <Route
          path='/review/:taskId'
          element={<ReviewView currentUserId={userId} workspaceRole={role} />}
        />
        <Route path='/workspaces' element={<p>Editor queue</p>} />
      </Routes>
    </MemoryRouter>,
  );

/** jsdom không đo layout: cho vùng ảnh kích thước 100×100 để toạ độ chuột đổi ra 0–1. */
const FULL_PAGE_BOX = '{"x":0,"y":0,"width":1200,"height":1800}';

const sizeImage = (el: HTMLElement) => {
  el.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 100,
      height: 100,
      right: 100,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
};

const drawBox = (area: HTMLElement) => {
  sizeImage(area);
  fireEvent.mouseDown(area, { clientX: 10, clientY: 20, button: 0 });
  fireEvent.mouseMove(area, { clientX: 40, clientY: 60 });
  fireEvent.mouseUp(area);
};

describe('ReviewView (CF3: duyệt bản nộp tranh)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid as any);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue(submissions as any);
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue(null as any);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({ entries: [] } as any);
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue({
      id: 'a1',
      status: 'ReworkRequired',
    } as any);
    vi.mocked(assignmentService.approveStageTask).mockResolvedValue({
      id: 'a1',
      status: 'Approved',
    } as any);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({
      status: 'UnderReview',
    } as any);
    vi.mocked(assignmentService.openStageTaskReview).mockResolvedValue({
      status: 'UnderReview',
    } as any);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([]);
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'c1',
      chapterNumber: 3,
    } as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([]);
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      art('r1', 1),
      art('r2', 2),
      art('r3', 3),
    ] as any);
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_c, id) => ({
      url: `/assets/${id}`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));
  });

  it('locks approve button with awaitingStage when task has awaitingStageName in review queue', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      tasks: [
        {
          id: 'a1',
          chapterId: 'c1',
          pageId: 'p1',
          pipelineStageId: 'stage-1',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
        },
      ],
      stages: [{ id: 'stage-1', name: 'Ink' }],
      lots: [],
      pages: [{ id: 'p1', pageNumber: 1 }],
    } as any);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'a1',
        seriesId: 'series-1',
        seriesTitle: 'Series 1',
        chapterId: 'c1',
        chapterNumber: 1,
        pipelineStageId: 'stage-1',
        stageName: 'Ink',
        status: 'UnderReview',
        awaitingStageName: 'Pencil',
      } as any,
    ]);
    renderView();

    const approveBtn = await screen.findByRole('button', { name: 'Duyệt bản nộp' });
    expect(approveBtn).toBeDisabled();
    expect(screen.getByText(/Chờ.*Pencil/)).toBeInTheDocument();
  });

  it('shows the pending submission and compares it with the last decided one, ignoring later uploads', async () => {
    renderView();

    expect(await screen.findByAltText('Lần nộp 2 · đang duyệt')).toHaveAttribute(
      'src',
      'http://api/assets/r2',
    );
    expect(screen.getByText('Chương 3 · Trang 4 · Ink')).toBeInTheDocument();
    expect(screen.queryByTestId('review-previous-image')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'So với bản trước' }));
    expect(await screen.findByAltText('Lần nộp 1')).toHaveAttribute('src', 'http://api/assets/r1');
    expect(screen.queryByAltText(/Phiên bản 3/)).not.toBeInTheDocument();
  });

  it('returns the work with the overall comment after marking an area', async () => {
    const user = userEvent.setup();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-1', pageId: 'p1', panelNumber: 1, boundingBox: FULL_PAGE_BOX } as any,
    ]);
    renderView();
    drawBox(await screen.findByTestId('review-current-image'));

    await user.type(screen.getByLabelText('Mô tả vùng cần sửa'), 'Mặt Mira lệch');
    const returnBtn = screen.getByRole('button', { name: /Trả bài · 1 yêu cầu sửa/ });
    expect(returnBtn).toBeDisabled(); // BR-06: chưa có nhận xét chung
    expect(screen.getByRole('button', { name: 'Duyệt bản nộp' })).toBeDisabled();

    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Chưa ổn');
    await user.click(returnBtn);

    await waitFor(() =>
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith('c1', 'a1', {
        items: [
          {
            panelId: 'panel-1',
            layer: 'Artwork',
            comment: 'Mặt Mira lệch',
            region: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
          },
        ],
        comment: 'Chưa ổn',
        reworkDueDate: expect.any(String),
      }),
    );
  });

  it('blocks returning while a marked area lies on no frame (Q35 / BR-39)', async () => {
    const user = userEvent.setup();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'p1',
        panelNumber: 1,
        boundingBox: '{"x":1080,"y":1620,"width":120,"height":180}',
      } as any,
    ]);
    renderView();
    drawBox(await screen.findByTestId('review-current-image'));
    await user.type(screen.getByLabelText('Mô tả vùng cần sửa'), 'Mặt Mira lệch');
    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Chưa ổn');

    expect(
      screen.getByText('1 vùng khoanh không nằm trên khung nào. Khoanh lại trong một khung.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trả bài · 1 yêu cầu sửa/ })).toBeDisabled();
    expect(assignmentService.requestStageTaskChanges).not.toHaveBeenCalled();
  });

  it('blocks returning while a marked area has no description', async () => {
    const user = userEvent.setup();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-1', pageId: 'p1', panelNumber: 1, boundingBox: FULL_PAGE_BOX } as any,
    ]);
    renderView();
    drawBox(await screen.findByTestId('review-current-image'));
    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Chưa ổn');

    expect(screen.getByText('Còn 1 vùng khoanh chưa có mô tả.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trả bài · 1 yêu cầu sửa/ })).toBeDisabled();
  });

  it('requests stage task changes with panel-based items on task grid task', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      tasks: [
        {
          id: 'a1',
          chapterId: 'c1',
          pageId: 'p1',
          pipelineStageId: 'st1',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
        },
      ],
      stages: [{ id: 'st1', name: 'Ink' }],
      lots: [],
      pages: [{ id: 'p1', pageNumber: 1 }],
    } as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        stageTaskId: 'a1',
        attemptNumber: 1,
        status: 'Pending',
        artworkReferenceIds: ['r2'],
        submittedAt: '2026-10-09T00:00:00Z',
      } as any,
    ]);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-1', pageId: 'p1', panelNumber: 1, boundingBox: FULL_PAGE_BOX } as any,
    ]);

    const user = userEvent.setup();
    renderView();
    drawBox(await screen.findByTestId('review-current-image'));

    await user.type(screen.getByLabelText('Mô tả vùng cần sửa'), 'Sửa nét mặt');
    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Cần vẽ lại');

    const returnBtn = screen.getByRole('button', { name: /Trả bài · 1 yêu cầu sửa/ });
    await user.click(returnBtn);

    await waitFor(() => {
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
        'c1',
        'a1',
        expect.objectContaining({
          comment: 'Cần vẽ lại',
          items: [
            expect.objectContaining({
              panelId: 'panel-1',
              layer: 'Artwork',
              comment: 'Sửa nét mặt',
            }),
          ],
        }),
      );
    });
  });

  it('ignores a click without dragging', async () => {
    renderView();
    const area = await screen.findByTestId('review-current-image');
    sizeImage(area);
    fireEvent.mouseDown(area, { clientX: 10, clientY: 20, button: 0 });
    fireEvent.mouseUp(area);
    expect(screen.queryByText('Nhận xét lần duyệt này')).not.toBeInTheDocument();
  });

  it('does not let the assignee review their own work', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      ...grid,
      tasks: [{ ...grid.tasks[0], status: 'Submitted', reviewerUserId: null }],
    } as any);
    renderView('EDITOR', 'artist-1');
    expect(await screen.findByText(/không thể tự duyệt/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duyệt bản nộp' })).not.toBeInTheDocument();
  });

  it('TASK-98.8: kiểm tra hình ảnh tải lỗi thì khoá Duyệt, báo ở tab kiểm tra và Thử lại tải lại', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getVisualConsistencyReport).mockRejectedValueOnce(new Error('x'));
    renderView();

    const approveBtn = await screen.findByRole('button', { name: 'Duyệt bản nộp' });
    expect(approveBtn).toBeDisabled();
    expect(screen.getByText(/Chưa tải đủ dữ liệu kiểm tra/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Kiểm tra/ }));
    const alert = await screen.findByTestId('review-visual-load-error');
    await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Duyệt bản nộp' })).not.toBeDisabled(),
    );
  });

  it('TASK-98.8: lịch sử nộp tải lỗi thì báo lỗi, khoá Duyệt và Thử lại tải lại', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getStageTaskSubmissions).mockRejectedValueOnce(new Error('x'));
    renderView();

    const alert = await screen.findByTestId('review-submissions-load-error');
    expect(screen.getByRole('button', { name: 'Duyệt bản nộp' })).toBeDisabled();
    await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Duyệt bản nộp' })).not.toBeDisabled(),
    );
    expect(screen.queryByTestId('review-submissions-load-error')).not.toBeInTheDocument();
  });

  it('returns to the editor queue after approving the submission', async () => {
    const user = userEvent.setup();
    renderView();

    await user.click(await screen.findByRole('button', { name: 'Duyệt bản nộp' }));

    await waitFor(() =>
      expect(assignmentService.approveStageTask).toHaveBeenCalledWith('c1', 'a1', 's2', undefined),
    );
    expect(await screen.findByText('Editor queue')).toBeInTheDocument();
  });

  it('composes panel-only submissions into one page and detects the panel of a marked area', async () => {
    const user = userEvent.setup();
    vi.mocked(artworkService.getArtworks).mockResolvedValue([art('pa1', 1, 'panel-1')] as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's9',
        attemptNumber: 1,
        status: 'Pending',
        artworkReferenceIds: ['pa1'],
        submittedAt: '2026-10-09T00:00:00Z',
      },
    ] as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'p1',
        panelNumber: 1,
        boundingBox: JSON.stringify({ x: 0, y: 0, width: 1200, height: 1800 }),
      },
    ] as any);
    renderView();

    const image = await screen.findByAltText('Lần nộp 1 · đang duyệt');
    expect(image).toHaveAttribute('src', 'data:image/png;base64,composite');
    drawBox(screen.getByTestId('review-current-image'));
    await user.type(screen.getByLabelText('Mô tả vùng cần sửa'), 'Lệch khung');
    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Sửa khung 1');
    await user.click(screen.getByRole('button', { name: /Trả bài · 1 yêu cầu sửa/ }));

    await waitFor(() => expect(assignmentService.requestStageTaskChanges).toHaveBeenCalled());
    const change = (
      vi.mocked(assignmentService.requestStageTaskChanges).mock
        .calls[0][2] as RequestStageTaskChangesRequest
    ).items![0];
    expect(change.panelId).toBe('panel-1');
    expect(change.layer).toBe('Artwork');
  });

  it('creates one change item for every panel with at least 15% overlap', async () => {
    const user = userEvent.setup();
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      art('pa1', 1, 'panel-1'),
      art('pa2', 1, 'panel-2'),
    ] as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's9',
        attemptNumber: 1,
        status: 'Pending',
        artworkReferenceIds: ['pa1', 'pa2'],
        submittedAt: '2026-10-09T00:00:00Z',
      },
    ] as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'p1',
        panelNumber: 1,
        boundingBox: JSON.stringify({ x: 0, y: 0, width: 1200, height: 720 }),
      },
      {
        id: 'panel-2',
        pageId: 'p1',
        panelNumber: 2,
        boundingBox: JSON.stringify({ x: 0, y: 720, width: 1200, height: 1080 }),
      },
    ] as any);
    renderView();

    drawBox(await screen.findByTestId('review-current-image'));
    await user.type(screen.getByLabelText('Mô tả vùng cần sửa'), 'Sửa cả tranh và chữ');
    await user.click(screen.getByLabelText('Chữ thoại'));
    await user.type(screen.getByPlaceholderText(/Đánh giá tổng quát/), 'Cần sửa hai khung');
    await user.click(screen.getByRole('button', { name: /Trả bài · 2 yêu cầu sửa/ }));

    await waitFor(() => expect(assignmentService.requestStageTaskChanges).toHaveBeenCalled());
    const changes = (
      vi.mocked(assignmentService.requestStageTaskChanges).mock
        .calls[0][2] as RequestStageTaskChangesRequest
    ).items!;
    expect(changes).toHaveLength(2);
    expect(changes.map((change) => change.panelId)).toEqual(['panel-1', 'panel-2']);
    expect(changes.every((change) => change.layer === 'Lettering')).toBe(true);
  });

  it('requires a reason to ignore a visual deviation (BR-21)', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue({
      chapterId: 'c1',
      threshold: 0.75,
      deviations: [
        {
          findingId: 'vf1',
          chapterId: 'c1',
          characterId: 'ch1',
          characterName: 'Mira',
          pageId: 'p1',
          similarityScore: 0.6,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Màu tóc khác character sheet',
          status: 'Open',
          detectedAt: '2026-10-08T00:00:00Z',
        },
      ],
    } as any);
    renderView();

    await user.click(await screen.findByRole('tab', { name: 'Kiểm tra' }));
    expect(screen.getByText('Màu tóc khác character sheet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    await user.type(screen.getByLabelText(/Lý do bỏ qua/), 'Cảnh ánh hoàng hôn');
    await user.click(screen.getAllByRole('button', { name: 'Bỏ qua' }).at(-1)!);
    await waitFor(() =>
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'c1',
        'vf1',
        'Ignored',
        'Cảnh ánh hoàng hôn',
      ),
    );
  });

  it('IMP-4.3: link cũ có ?lang= chuyển sang màn thẩm định bản dịch theo trang, không duyệt cả ấn bản', async () => {
    render(
      <MemoryRouter
        initialEntries={['/workspaces/w1/series/s1/chapters/c1/review/a1?lang=en&page=3']}
      >
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
            element={<ReviewView currentUserId='editor-1' workspaceRole='EDITOR' />}
          />
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/production'
            element={<LocationProbe />}
          />
        </Routes>
      </MemoryRouter>,
    );

    const location = await screen.findByTestId('location');
    expect(location.textContent).toContain('/workspaces/w1/series/s1/production');
    expect(location.textContent).toContain('chapter=c1');
    expect(location.textContent).toContain('tab=translations');
    expect(location.textContent).toContain('lang=en');
    expect(location.textContent).toContain('page=3');
  });

  it.each([
    ['EDITOR', 'review', '?chapter=c1&tab=review'],
    ['EDITOR', 'review?tab=consistency', '?chapter=c1&tab=review&sub=consistency'],
    ['EDITOR', 'review/latest', '?chapter=c1&tab=review'],
    ['PRODUCER', 'review', '?chapter=c1&tab=read'],
  ])('link duyệt cả chương (%s, %s) mở màn Sản xuất chương', async (role, path, search) => {
    const element = <ReviewView currentUserId='u-1' workspaceRole={role} />;
    const base = '/workspaces/:workspaceId/series/:seriesId';
    const Landing = () => <p data-testid='landing'>{useLocation().search}</p>;
    render(
      <MemoryRouter initialEntries={[`/workspaces/ws-1/series/s1/chapters/c1/${path}`]}>
        <Routes>
          <Route path={`${base}/chapters/:chapterId/review`} element={element} />
          <Route path={`${base}/chapters/:chapterId/review/:taskId`} element={element} />
          <Route path={`${base}/production`} element={<Landing />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('landing')).toHaveTextContent(search);
    expect(assignmentService.getTaskGrid).not.toHaveBeenCalled();
  });

  it('V3 Grid: calls openStageTaskReview when opening a Submitted cell and releaseStageTaskReview when closed without decision', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      stages: [{ id: 'st1', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true }],
      pages: [{ id: 'p1', pageNumber: 4 }],
      lots: [],
      tasks: [
        {
          id: 'a1',
          pipelineStageId: 'st1',
          pageId: 'p1',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
          isStartable: false,
          isInputOutdated: false,
          attemptCount: 1,
        },
      ],
    } as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's2',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'artist-1',
        submittedAt: '2026-10-09T00:00:00Z',
        artworkReferenceIds: ['r2'],
      },
    ] as any);
    vi.mocked(assignmentService.openStageTaskReview).mockResolvedValue({
      id: 'a1',
      status: 'UnderReview',
      reviewerUserId: 'editor-1',
    } as any);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({
      id: 'a1',
      status: 'Submitted',
    } as any);

    renderView('EDITOR', 'editor-1');

    await waitFor(() => {
      expect(assignmentService.openStageTaskReview).toHaveBeenCalledWith('c1', 'a1');
    });

    await user.click(await screen.findByTestId('review-close-btn'));

    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledTimes(1);
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith('c1', 'a1');
    });
    expect(await screen.findByText('Editor queue')).toBeInTheDocument();
  });

  it('V3 Grid: does NOT call releaseStageTaskReview after approving a cell', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      stages: [{ id: 'st1', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true }],
      pages: [{ id: 'p1', pageNumber: 4 }],
      lots: [],
      tasks: [
        {
          id: 'a1',
          pipelineStageId: 'st1',
          pageId: 'p1',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
          isStartable: false,
          isInputOutdated: false,
        },
      ],
    } as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's2',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'artist-1',
        submittedAt: '2026-10-09T00:00:00Z',
        artworkReferenceIds: ['r2'],
      },
    ] as any);
    vi.mocked(assignmentService.openStageTaskReview).mockResolvedValue({
      id: 'a1',
      status: 'UnderReview',
      reviewerUserId: 'editor-1',
    } as any);
    vi.mocked(assignmentService.approveStageTask).mockResolvedValue({
      id: 'a1',
      status: 'Approved',
    } as any);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({} as any);

    renderView('EDITOR', 'editor-1');

    await user.click(await screen.findByRole('button', { name: 'Duyệt bản nộp' }));

    await waitFor(() => {
      expect(assignmentService.approveStageTask).toHaveBeenCalledWith('c1', 'a1', 's2', undefined);
    });
    expect(await screen.findByText('Editor queue')).toBeInTheDocument();
    expect(assignmentService.releaseStageTaskReview).not.toHaveBeenCalled();
  });

  it('V3 Grid: locks decision buttons when UnderReview by another Editor and lets Producer force-release', async () => {
    const user = userEvent.setup();
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'a1',
        reviewerUserId: 'editor-other',
        reviewerName: 'Editor Lan',
        isInputOutdated: false,
      },
    ] as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      stages: [{ id: 'st1', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true }],
      pages: [{ id: 'p1', pageNumber: 4 }],
      lots: [],
      tasks: [
        {
          id: 'a1',
          pipelineStageId: 'st1',
          pageId: 'p1',
          status: 'UnderReview',
          assigneeUserId: 'artist-1',
          reviewerUserId: 'editor-other',
          isStartable: false,
          isInputOutdated: false,
        },
      ],
    } as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's2',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'artist-1',
        submittedAt: '2026-10-09T00:00:00Z',
        artworkReferenceIds: ['r2'],
      },
    ] as any);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({
      id: 'a1',
      status: 'Submitted',
    } as any);

    const renderWithWs = (role: string, userId: string) =>
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/s1/chapters/c1/review/a1']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
              element={<ReviewView currentUserId={userId} workspaceRole={role} />}
            />
          </Routes>
        </MemoryRouter>,
      );

    const { unmount } = renderWithWs('EDITOR', 'editor-1');

    expect(await screen.findByTestId('review-locked-by-other')).toHaveTextContent(
      /Editor Lan đang duyệt/i,
    );
    expect(screen.getByRole('button', { name: 'Duyệt bản nộp' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Trả bài/ })).toBeDisabled();
    expect(screen.queryByTestId('review-force-release-btn')).not.toBeInTheDocument();

    unmount();

    renderWithWs('PRODUCER', 'producer-1');
    const forceReleaseBtn = await screen.findByTestId('review-force-release-btn');
    await user.click(forceReleaseBtn);
    await user.type(await screen.findByTestId('release-review-reason'), 'Lan nghỉ ốm hôm nay');
    await user.click(screen.getByRole('button', { name: 'Thu hồi khoá' }));
    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith(
        'c1',
        'a1',
        'Lan nghỉ ốm hôm nay',
      );
    });
  });

  it('REV-09: Editor mở lại trang đã duyệt kèm lý do và chọn Panel lỗi; 409 sau Gate 3 hiện thông báo cần Producer mở lại chương', async () => {
    const user = userEvent.setup();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'p1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: '{"x":0,"y":0,"width":600,"height":900}',
      },
      {
        id: 'panel-2',
        pageId: 'p1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: '{"x":600,"y":0,"width":600,"height":900}',
      },
    ] as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      stages: [{ id: 'st1', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true }],
      pages: [{ id: 'p1', pageNumber: 4 }],
      lots: [],
      tasks: [
        {
          id: 'a1',
          pipelineStageId: 'st1',
          pageId: 'p1',
          status: 'Approved',
          assigneeUserId: 'artist-1',
          isStartable: false,
          isInputOutdated: false,
        },
      ],
    } as any);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 's2',
        attemptNumber: 1,
        status: 'Approved',
        submittedByUserId: 'artist-1',
        submittedAt: '2026-10-09T00:00:00Z',
        artworkReferenceIds: ['r2'],
      },
    ] as any);

    const conflictErr: any = new Error('Chương đã duyệt Gate 3, không mở lại ô được.');
    conflictErr.status = 409;
    vi.mocked(assignmentService.reopenStageTask)
      .mockRejectedValueOnce(conflictErr)
      .mockResolvedValueOnce({
        task: { id: 'a1', status: 'ReworkRequired', reopenReason: 'Sửa biểu cảm' },
        outdatedTaskIds: [],
      } as any);

    renderView('EDITOR', 'editor-1');

    const toggleBtn = await screen.findByTestId('review-reopen-toggle-btn');
    await user.click(toggleBtn);

    const confirmBtn = screen.getByTestId('review-reopen-confirm-btn');
    expect(confirmBtn).toBeDisabled();

    await user.type(screen.getByTestId('review-reopen-reason-input'), 'Sửa biểu cảm');
    await user.click(screen.getByTestId('review-reopen-panel-panel-2'));
    expect(confirmBtn).not.toBeDisabled();

    // Lần 1: 409 (chương đã qua Gate 3) → hiện thông báo cần Producer mở lại chương
    await user.click(confirmBtn);
    expect(await screen.findByTestId('review-reopen-error')).toHaveTextContent(
      /cần Producer mở lại chương/i,
    );
    expect(assignmentService.reopenStageTask).toHaveBeenCalledWith('c1', 'a1', 'Sửa biểu cảm', [
      'panel-2',
    ]);

    // Lần 2: thành công
    await user.click(confirmBtn);
    await waitFor(() => {
      expect(assignmentService.reopenStageTask).toHaveBeenCalledTimes(2);
    });
  });

  it('VisualChecksTab (TASK-398): phân giải panel theo panelId, bắt buộc lý do Rejected và báo tải lại khi 409', async () => {
    const user = userEvent.setup();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'pnl-p1-2',
        pageId: 'p1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: '{"x":0,"y":0,"w":1,"h":1}',
      },
    ] as any);
    const report = {
      chapterId: 'c1',
      threshold: 0.75,
      deviations: [
        {
          findingId: 'vf-panel-2',
          chapterId: 'c1',
          characterId: 'loc-1',
          characterName: 'Nhà ga cũ',
          pageId: null,
          panelId: 'pnl-p1-2',
          panelNumber: null,
          similarityScore: 0.58,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Thiết kế địa điểm lệch cấu trúc cửa vòm',
          status: 'Open',
          detectedAt: '2026-11-30T08:00:00Z',
        },
        {
          findingId: 'vf-other-page',
          chapterId: 'c1',
          characterId: 'ch-other',
          characterName: 'Khung trang khác',
          pageId: null,
          panelId: 'pnl-other-page',
          panelNumber: 9,
          similarityScore: 0.5,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Không thuộc trang này',
          status: 'Open',
          detectedAt: '2026-11-30T08:00:00Z',
        },
      ],
    };
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue(report as any);

    const conflictErr: any = new Error(
      'Finding vừa được cập nhật bởi lượt kiểm khác hoặc người khác. Tải lại rồi quyết định lại.',
    );
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';
    vi.mocked(assignmentService.triageConsistencyFinding).mockRejectedValueOnce(conflictErr);

    renderView();
    await user.click(await screen.findByRole('tab', { name: 'Kiểm tra' }));

    // Lọc đúng theo panelId và hiển thị "khung 2" từ danh sách panels của trang
    expect(screen.getByText('Nhà ga cũ')).toBeInTheDocument();
    const panelTag = screen.getByText('khung 2');
    expect(panelTag).toHaveAttribute('data-panel-id', 'pnl-p1-2');
    expect(screen.queryByText('Khung trang khác')).not.toBeInTheDocument();

    // Bắt buộc lý do khi bấm "Không phải lỗi" (Rejected)
    await user.click(screen.getByRole('button', { name: 'Không phải lỗi' }));
    const confirmBtn = screen.getAllByRole('button', { name: 'Không phải lỗi' }).at(-1)!;
    expect(confirmBtn).toBeDisabled();
    await user.type(screen.getByLabelText(/Lý do không phải lỗi/i), 'Vẽ góc nhìn từ trong ra');
    expect(confirmBtn).toBeEnabled();

    await user.click(confirmBtn);
    await waitFor(() =>
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'c1',
        'vf-panel-2',
        'Rejected',
        'Vẽ góc nhìn từ trong ra',
      ),
    );

    // Gặp 409 xmin → hiện cảnh báo và nút Tải lại
    expect(await screen.findByTestId('visual-triage-conflict')).toHaveTextContent(
      /Tải lại rồi quyết định lại/i,
    );
    const beforeCalls = vi.mocked(assignmentService.getVisualConsistencyReport).mock.calls.length;
    await user.click(screen.getByTestId('visual-triage-reload-btn'));
    await waitFor(() =>
      expect(assignmentService.getVisualConsistencyReport).toHaveBeenCalledTimes(beforeCalls + 1),
    );
    expect(screen.queryByTestId('visual-triage-conflict')).not.toBeInTheDocument();
  });

  it('hiện nhãn "Dựa trên AI" và dấu nhỏ "từng tải AI" trên màn duyệt Editor kèm nút Đồ thị AI (TASK-425.39)', async () => {
    vi.mocked(artworkService.getArtworks).mockResolvedValueOnce([
      {
        ...art('r2', 2, 'pnl-1'),
        aiDownloadDraftIds: ['draft-111111'],
        aiDownloadDeclined: false,
        hasAiLineage: true,
      },
      {
        ...art('r1', 1, 'pnl-1'),
        aiDownloadDraftIds: ['draft-222222'],
        aiDownloadDeclined: true,
        hasAiLineage: false,
      },
    ]);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValueOnce([
      { id: 'pnl-1', pageId: 'p1', panelNumber: 1, readingOrder: 1 } as any,
    ]);

    // Nút Đồ thị AI cần seriesId; HEAD chỉ lấy seriesId từ route nên mở đúng URL có series.
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/series-1/chapters/c1/review/a1']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
            element={<ReviewView currentUserId='editor-1' workspaceRole='EDITOR' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('review-stage-ai-badge')).toBeInTheDocument();
    expect(screen.getByTestId('review-ai-download-based-badge')).toHaveTextContent(
      /Dựa trên AI #draft-/i,
    );
    expect(screen.getByTestId('review-ai-download-declined-badge')).toHaveTextContent(
      /từng tải AI #draft-/i,
    );
    expect(await screen.findByTestId('review-ai-version-graph-btn')).toBeInTheDocument();
  });

  it('hiện nhãn Đầu vào cũ khi bản ảnh đang duyệt có inputFreshness=Outdated', async () => {
    vi.mocked(artworkService.getArtworks).mockResolvedValueOnce([
      { ...art('r3', 3), inputFreshness: 'Outdated' },
    ]);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/series-1/chapters/c1/review/a1']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
            element={<ReviewView currentUserId='editor-1' workspaceRole='EDITOR' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('review-artwork-input-outdated-badge')).toHaveTextContent(
      'Đầu vào cũ',
    );
  });

  it('chỉ tải Bible khi mở tab Kiểm tra có phát hiện, ghép đúng phiên bản sheet và bỏ qua bản lệch', async () => {
    const user = userEvent.setup();
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      entries: [
        {
          id: 'ch-match',
          isActive: true,
          referenceImageUrl: 'https://cdn.example/mai-v2.png',
          effectiveRevision: { versionNumber: 2 },
        },
        {
          id: 'ch-mismatch',
          isActive: true,
          referenceImageUrl: 'https://cdn.example/sora-v3.png',
          effectiveRevision: { versionNumber: 3 },
        },
      ],
    } as any);
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue({
      chapterId: 'c1',
      threshold: 0.75,
      deviations: [
        {
          findingId: 'vf-match',
          chapterId: 'c1',
          characterId: 'ch-match',
          characterName: 'Mai',
          characterSheetVersion: 2,
          characterSheetImageUrl: null,
          pageId: 'p1',
          assetReferenceId: 'art-match',
          artworkUrl: null,
          similarityScore: 0.5,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Sai màu tóc Mai',
          status: 'Open',
          detectedAt: '2026-12-25T08:00:00Z',
        },
        {
          findingId: 'vf-mismatch',
          chapterId: 'c1',
          characterId: 'ch-mismatch',
          characterName: 'Sora',
          characterSheetVersion: 1,
          characterSheetImageUrl: null,
          pageId: 'p1',
          assetReferenceId: 'art-mismatch',
          artworkUrl: null,
          similarityScore: 0.55,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Sai trang phục Sora',
          status: 'Open',
          detectedAt: '2026-12-25T08:00:00Z',
        },
      ],
    } as any);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/s1/chapters/c1/review/a1']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
            element={<ReviewView currentUserId='editor-1' workspaceRole='EDITOR' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId('review-current-image');
    expect(bibleService.getSeriesBible).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: 'Kiểm tra' }));
    await waitFor(() => {
      expect(bibleService.getSeriesBible).toHaveBeenCalledWith('s1');
    });

    const sheetImgs = await screen.findAllByAltText('Character sheet');
    expect(sheetImgs).toHaveLength(1);
    expect(sheetImgs[0]).toHaveAttribute('src', 'https://cdn.example/mai-v2.png');

    const artworkImgs = await screen.findAllByAltText('Bản vẽ');
    expect(artworkImgs).toHaveLength(2);
    expect(artworkImgs[0]).toHaveAttribute('src', 'http://api/assets/art-match');
    expect(artworkImgs[1]).toHaveAttribute('src', 'http://api/assets/art-mismatch');
  });

  it('lỗi tải Bible không làm vỡ tab Kiểm tra và vẫn hiện ảnh đã chấm', async () => {
    const user = userEvent.setup();
    vi.mocked(bibleService.getSeriesBible).mockRejectedValue(new Error('Bible unavailable'));
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue({
      chapterId: 'c1',
      threshold: 0.75,
      deviations: [
        {
          findingId: 'vf-only-art',
          chapterId: 'c1',
          characterId: 'ch-1',
          characterName: 'Mai',
          characterSheetVersion: 1,
          characterSheetImageUrl: null,
          pageId: 'p1',
          assetReferenceId: 'art-only-1',
          artworkUrl: null,
          similarityScore: 0.45,
          threshold: 0.75,
          isDeviation: true,
          severity: 'Warning',
          message: 'Khác kiểu tóc',
          status: 'Open',
          detectedAt: '2026-12-25T08:00:00Z',
        },
      ],
    } as any);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/s1/chapters/c1/review/a1']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/:taskId'
            element={<ReviewView currentUserId='editor-1' workspaceRole='EDITOR' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('tab', { name: 'Kiểm tra' }));
    await waitFor(() => {
      expect(bibleService.getSeriesBible).toHaveBeenCalledWith('s1');
    });

    expect(await screen.findByAltText('Bản vẽ')).toHaveAttribute(
      'src',
      'http://api/assets/art-only-1',
    );
    expect(screen.queryByAltText('Character sheet')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận lỗi' })).toBeInTheDocument();
  });
});
