import React from 'react';
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useSearchParams } from 'react-router-dom';
import LettererDeskView from './LettererDeskView';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { elementService } from '@/services/element.service';
import { scriptLineService } from '@/services/scriptLine.service';
import { panelService } from '@/services/panel.service';
import { artworkService } from '@/services/artwork.service';
import { assignmentService } from '@/services/assignment.service';
import { aiAgentsService, AiApiError } from '@/services/aiAgents.service';
import { authService } from '@/services/auth.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { bibleService } from '@/services/bible.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/services/chapter.service');
vi.mock('@/services/page.service');
vi.mock('@/services/element.service');
vi.mock('@/services/scriptLine.service');
vi.mock('@/services/panel.service');
vi.mock('@/services/artwork.service');
vi.mock('@/services/assignment.service');
vi.mock('@/services/auth.service');
vi.mock('@/services/series.service');
vi.mock('@/services/pipeline.service');
vi.mock('@/services/chapter-edition.service');
vi.mock('@/services/bible.service');
vi.mock('@/services/chapterCast.service');
vi.mock('@/shared/utils/compositePageRenderer', () => ({
  buildPageComposite: vi.fn().mockResolvedValue({ dataUrl: '', failedImages: 0, mode: 'empty' }),
}));

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    measureText: vi.fn().mockReturnValue({ width: 100 }),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    getImageData: vi.fn(),
    putImageData: vi.fn(),
    createImageData: vi.fn(),
    setTransform: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
  });
});

const DESK_URL = '/workspaces/ws-1/series/series-1/letterer/desk?chapter=chap-1';

const DeskLocation = () => {
  const { pathname, search } = useLocation();
  return (
    <output data-testid='desk-location'>
      {pathname}
      {search}
    </output>
  );
};

const ProductionTarget = () => {
  const [params] = useSearchParams();
  return <div data-testid='production-target'>{params.toString()}</div>;
};

const renderDesk = (role: string, url = DESK_URL) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
            element={
              <>
                <DeskLocation />
                <LettererDeskView workspaceRole={role} />
              </>
            }
          />
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/production'
            element={<ProductionTarget />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('LettererDeskView', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(scriptLineService.getChapterScriptLines).mockResolvedValue([]);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([]);
    vi.mocked(artworkService.getArtworks).mockResolvedValue([]);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(authService.getMe).mockResolvedValue({ id: 'user-1' } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'series-1',
      title: 'Bão Cát',
      originalLanguage: 'vi',
      readingDirection: 'RightToLeft',
    } as any);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue(null);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({ entries: [] } as any);
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({ entities: [] } as any);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({
      stages: [
        {
          id: 'stage-letter',
          name: 'Letter',
          slug: 'letter',
          stageOrder: 4,
          track: 'B',
          allowedRole: 'Letterer',
          isApprovalGate: true,
          isInitial: false,
          isTerminal: false,
        },
      ],
    } as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'series-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        stageName: 'Letter',
        assignedRole: 'LETTERER',
        tasks: [],
      },
    ] as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'InProgress',
          assigneeUserId: 'user-1',
          isStartable: true,
        },
      ],
      lots: [],
    } as any);

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'series-1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          status: 'InProduction',
          isScriptFrozen: true,
          scriptStatus: 'Frozen',
          versionVector: 1,
          pagesCount: 1,
          createdAt: '2026-10-08T00:00:00Z',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });

    vi.mocked(pageService.getPagesByChapter).mockResolvedValue([
      {
        id: 'page-1',
        chapterId: 'chap-1',
        pageNumber: 1,
        layoutFormat: 'StandardPage',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
    ]);

    vi.mocked(pageService.getPageById).mockResolvedValue({
      id: 'page-1',
      chapterId: 'chap-1',
      pageNumber: 1,
      layoutFormat: 'StandardPage',
      widthPx: 1200,
      heightPx: 1800,
      dpi: 600,
      version: 1,
      activeElementsCount: 0,
    });

    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 1,
      pageNumber: 1,
      elements: [],
    });
  });

  // TASK-9.2 / ART-06: Letterer gỡ cờ kiểm tra lại bóng thoại ngay ở bàn chữ.
  it('trang có cờ kiểm tra bóng thoại: hiện banner, xác nhận thì gỡ cờ và banner biến mất', async () => {
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'panel-1',
        pageId: 'page-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }),
        balloonCheckRequired: true,
        createdAt: '2026-12-01T00:00:00Z',
      },
    ] as any);
    vi.mocked(assignmentService.acknowledgeBalloonCheck).mockResolvedValue({} as any);

    renderDesk('LETTERER');

    const banner = await screen.findByTestId('balloon-check-banner');
    fireEvent.click(within(banner).getByRole('button'));

    const modal = await screen.findByTestId('confirm-modal');
    expect(assignmentService.acknowledgeBalloonCheck).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByTestId('confirm-accept-btn'));

    await waitFor(() =>
      expect(assignmentService.acknowledgeBalloonCheck).toHaveBeenCalledWith('chap-1', 'page-1'),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('balloon-check-banner')).not.toBeInTheDocument(),
    );
  });

  it('không có việc chữ ở series và không chọn chương: chuyển về Sản xuất chương', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    renderDesk('ARTIST', '/workspaces/ws-1/series/series-1/letterer/desk');
    expect(await screen.findByTestId('production-target')).toBeInTheDocument();
  });

  it('TASK-98.12 (N6): bóng thoại tải lỗi thì báo kèm Thử lại, tải lại được thì hết báo', async () => {
    vi.mocked(elementService.getPageSnapshot).mockRejectedValueOnce(new Error('offline'));
    renderDesk('LETTERER');

    const alert = await screen.findByTestId('balloons-load-error');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));

    await waitFor(() =>
      expect(screen.queryByTestId('balloons-load-error')).not.toBeInTheDocument(),
    );
  });

  it('trang không có cờ kiểm tra bóng thoại: không hiện banner', async () => {
    renderDesk('LETTERER');
    expect(await screen.findByTestId('letterer-desk')).toBeInTheDocument();
    expect(screen.queryByTestId('balloon-check-banner')).not.toBeInTheDocument();
  });

  // Bố cục mới (lt-03): bàn chữ riêng thay cho bàn vẽ Artist; đọc ?page=N để chọn trang mở đầu.
  it.each(['script', 'grid'] as const)(
    'render bàn chữ với chương có việc của mình và mở đúng trang theo ?page= (%s)',
    async (tab) => {
      vi.mocked(pageService.getPagesByChapter).mockResolvedValue([
        {
          id: 'page-1',
          chapterId: 'chap-1',
          pageNumber: 1,
          layoutFormat: 'StandardPage',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 0,
        },
        {
          id: 'page-2',
          chapterId: 'chap-1',
          pageNumber: 2,
          layoutFormat: 'StandardPage',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 0,
        },
      ]);

      vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pageId) =>
        pageId === 'page-2'
          ? [
              {
                id: 'panel-2',
                pageId,
                panelNumber: 1,
                readingOrder: 1,
                boundingBox: JSON.stringify({ normalized: { x: 0.15, y: 0.2, w: 0.7, h: 0.4 } }),
                createdAt: '2026-12-01T00:00:00Z',
              },
            ]
          : [],
      );
      renderDesk('LETTERER', `${DESK_URL}&page=2&from=${tab}`);

      expect(await screen.findByTestId('letterer-desk')).toBeInTheDocument();
      expect(await screen.findByTestId('letterer-dialogue-tools')).toBeInTheDocument();
      expect(
        await screen.findByRole('option', { name: /Chương 1: Khởi đầu/i }),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('button', { current: 'page' })).toHaveTextContent('Trang 2');
      });
      const frame = await screen.findByTestId('canvas-panel-frame-1');
      expect(frame).toHaveStyle({ left: '15%', top: '20%', width: '70%', height: '40%' });
      const guidesToggle = screen.getByRole('menuitemcheckbox', {
        name: 'Khung truyện',
        hidden: true,
      });
      fireEvent.click(guidesToggle);
      expect(guidesToggle).toHaveAttribute('aria-checked', 'false');
      expect(screen.queryByTestId('canvas-panel-frame-1')).not.toBeInTheDocument();
      // Nút quay về cùng kiểu header bàn viết / bàn vẽ: "‹ Ch.N" về Khung chương.
      fireEvent.click(screen.getByTestId('letterer-desk-exit'));
      expect(await screen.findByTestId('production-target')).toHaveTextContent(
        `chapter=chap-1&tab=${tab}&page=2`,
      );
    },
  );

  const mockMyLetterCell = (status: string) =>
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status,
          assigneeUserId: 'user-1',
          isStartable: true,
        },
      ],
      lots: [],
    } as any);

  it('ô Chữ của tôi chưa bắt đầu: tự bắt đầu một lần, không có nút Bắt đầu', async () => {
    mockMyLetterCell('Assigned');
    vi.mocked(assignmentService.startStageTask).mockClear();
    vi.mocked(assignmentService.startStageTask).mockResolvedValue({} as any);

    renderDesk('LETTERER');

    await waitFor(() => {
      expect(assignmentService.startStageTask).toHaveBeenCalledWith('chap-1', 'task-letter-1');
    });
    expect(assignmentService.startStageTask).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Bắt đầu/ })).not.toBeInTheDocument();
  });

  it('ô Chữ của tôi còn khoá (chờ duyệt bố cục): không tự bắt đầu, nêu lý do khoá', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Pending',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.startStageTask).mockClear();

    renderDesk('LETTERER');

    expect(
      await screen.findByText('Trang chưa mở cho Chữ, đang chờ Editor duyệt bố cục'),
    ).toBeInTheDocument();
    expect(assignmentService.startStageTask).not.toHaveBeenCalled();
  });

  it('ô Chữ đang làm: không hiện câu chỉ xem', async () => {
    mockMyLetterCell('InProgress');

    renderDesk('LETTERER');

    expect(await screen.findByTestId('letterer-desk')).toBeInTheDocument();
    expect(await screen.findByText(/Kéo bóng để dời/)).toBeInTheDocument();
    expect(screen.queryByText(/Đang mở ô Chữ/)).not.toBeInTheDocument();
    expect(screen.queryByText('Chỉ xem')).not.toBeInTheDocument();
  });

  it('khi chọn bóng thoại trên chương Frozen: Letterer nhập maxChars, bấm "Rút gọn bằng AI", xem SuggestionCard và tải lại trang sau Accept', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'series-1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          status: 'InProduction',
          isScriptFrozen: true,
          scriptStatus: 'Frozen',
          versionVector: 3,
          pagesCount: 1,
          createdAt: '2026-10-08T00:00:00Z',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });

    const initialElement = {
      elementId: 'el-bubble-1',
      elementType: 'SPEECH_BALLOON',
      x: 100,
      y: 120,
      width: 260,
      height: 160,
      zIndex: 1,
      readingOrder: 1,
      content: 'Chúng ta không thể đứng nhìn họ gặp nguy hiểm thêm một giây nào nữa!',
      renderedText: 'Chúng ta không thể đứng nhìn họ gặp nguy hiểm thêm một giây nào nữa!',
      scriptLineId: 'line-1',
      version: 2,
      isRemoved: false,
    };

    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 2,
      pageNumber: 1,
      elements: [initialElement as any],
    });

    const runCopilotSpy = vi.spyOn(aiAgentsService, 'runCopilot').mockResolvedValueOnce({
      id: 'sug-short-1',
      runId: 'run-short-1',
      chapterId: 'c1',
      stepId: 'step-short-1',
      kind: 'Lettering',
      status: 'Pending',
      summary: 'Rút gọn thoại còn 20/25 ký tự',
      payload: {
        pageId: 'page-1',
        elementId: 'el-bubble-1',
        elementVersion: 2,
        originalText: initialElement.content,
        suggestedText: 'Không thể đứng nhìn!',
        reason: 'Ngắn gọn vừa bóng thoại',
        maxChars: 25,
      },
      payloadHash: 'hash-short-1',
      baseChapterVersion: 3,
      bibleRevisionIds: [],
      hasBlockingFindings: false,
      createdAt: '2026-11-18T10:00:00Z',
      decisions: [],
      canDecide: true,
      canAccept: true,
    });

    const reviewSpy = vi.spyOn(aiAgentsService, 'review').mockResolvedValueOnce({
      suggestionId: 'sug-short-1',
      status: 'Accepted',
      decisionId: 'dec-short-1',
      resultRevisionId: null,
      chapterVersion: 3,
    });

    renderDesk('LETTERER');

    const bubble = await screen.findByTestId('lettering-element-el-bubble-1');
    fireEvent.click(bubble);

    const maxCharsInput = await screen.findByLabelText(/Số ký tự tối đa/i);
    fireEvent.change(maxCharsInput, { target: { value: '25' } });

    const shortenBtn = screen.getByRole('button', { name: /Rút gọn bằng AI/i });
    expect(shortenBtn).toBeEnabled();
    fireEvent.click(shortenBtn);

    await waitFor(() => {
      expect(runCopilotSpy).toHaveBeenCalledWith('series-1', {
        task: 'letterer.shorten',
        pageId: 'page-1',
        elementId: 'el-bubble-1',
        maxChars: 25,
      });
    });

    expect(await screen.findByText('Không thể đứng nhìn!')).toBeInTheDocument();

    const snapshotCallsBeforeAccept = vi.mocked(elementService.getPageSnapshot).mock.calls.length;
    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 3,
      pageNumber: 1,
      elements: [
        {
          ...initialElement,
          content: 'Không thể đứng nhìn!',
          renderedText: 'Không thể đứng nhìn!',
          version: 3,
        } as any,
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /Accept \(áp dụng rút gọn thoại\)/i }));

    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith('series-1', 'sug-short-1', 'accept', {});
      expect(vi.mocked(elementService.getPageSnapshot).mock.calls.length).toBeGreaterThan(
        snapshotCallsBeforeAccept,
      );
    });
    expect(await screen.findByDisplayValue('Không thể đứng nhìn!')).toBeInTheDocument();
  });

  it('ẩn nút "Rút gọn bằng AI" khi người dùng không phải Letterer (ví dụ ARTIST)', async () => {
    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 1,
      pageNumber: 1,
      elements: [
        {
          elementId: 'el-bubble-1',
          elementType: 'SPEECH_BALLOON',
          x: 100,
          y: 120,
          width: 260,
          height: 160,
          zIndex: 1,
          readingOrder: 1,
          content: 'Thoại cần kiểm tra quyền',
          renderedText: 'Thoại cần kiểm tra quyền',
          scriptLineId: 'line-1',
          version: 1,
          isRemoved: false,
        } as any,
      ],
    });

    renderDesk('ARTIST');

    // CI chậm: panel thuộc tính có thể hiện sau mốc 1 giây mặc định của findBy*.
    fireEvent.click(
      await screen.findByTestId('lettering-element-el-bubble-1', {}, { timeout: 3000 }),
    );
    expect(
      await screen.findByTestId('lettering-property-panel', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rút gọn bằng AI/i })).not.toBeInTheDocument();
  });

  it('hiển thị đúng message lỗi 403 và 409 từ Backend trên LettererDeskView', async () => {
    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 1,
      pageNumber: 1,
      elements: [
        {
          elementId: 'el-bubble-1',
          elementType: 'SPEECH_BALLOON',
          x: 100,
          y: 120,
          width: 260,
          height: 160,
          zIndex: 1,
          readingOrder: 1,
          content: 'Thoại khá dài cần rút gọn cho vừa bóng thoại',
          renderedText: 'Thoại khá dài cần rút gọn cho vừa bóng thoại',
          scriptLineId: 'line-1',
          version: 1,
          isRemoved: false,
        } as any,
      ],
    });

    vi.spyOn(aiAgentsService, 'runCopilot')
      .mockRejectedValueOnce(
        new AiApiError('Bạn không giữ ô Letter của trang này.', 'FORBIDDEN', 403),
      )
      .mockRejectedValueOnce(
        new AiApiError('Chapter đang ở trạng thái ChapterApproved (chỉ đọc).', 'CONFLICT', 409),
      );

    renderDesk('LETTERER');

    fireEvent.click(await screen.findByTestId('lettering-element-el-bubble-1'));
    const shortenBtn = await screen.findByRole('button', { name: /Rút gọn bằng AI/i });

    fireEvent.click(shortenBtn);
    expect(await screen.findByText('Bạn không giữ ô Letter của trang này.')).toBeInTheDocument();

    fireEvent.click(shortenBtn);
    expect(
      await screen.findByText('Chapter đang ở trạng thái ChapterApproved (chỉ đọc).'),
    ).toBeInTheDocument();
  });

  it('hiển thị trạng thái trong danh sách trang và thao tác trên thanh đầu (locked, ready, review, fix, done)', async () => {
    // 1. ready
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Pending',
          assigneeUserId: 'user-1',
          isStartable: true,
        },
      ],
      lots: [],
    } as any);

    // Giữ lệnh tự bắt đầu ở trạng thái chờ để thấy được dòng "Đang mở ô Chữ".
    vi.mocked(assignmentService.startStageTask).mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = renderDesk('LETTERER');
    await screen.findByText('Đang mở ô Chữ trang 1…');
    expect(screen.queryByRole('button', { name: /^Bắt đầu/ })).not.toBeInTheDocument();
    unmount();

    // 2. locked
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Pending',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    const renderLocked = renderDesk('LETTERER');
    expect(
      within(await renderLocked.findByTestId('letterer-desk-cell-status')).getByText(/Đang khoá/i),
    ).toBeInTheDocument();
    renderLocked.unmount();

    // 3. review
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Submitted',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    const renderReview = renderDesk('LETTERER');
    expect(
      within(await renderReview.findByTestId('letterer-desk-cell-status')).getByText(/Chờ duyệt/i),
    ).toBeInTheDocument();
    expect(renderReview.getByRole('button', { name: /Rút lại để sửa/i })).toBeInTheDocument();
    renderReview.unmount();

    // 4. fix
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'ReworkRequired',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    const renderFix = renderDesk('LETTERER');
    expect(
      within(await renderFix.findByTestId('letterer-desk-cell-status')).getByText('Cần sửa'),
    ).toBeInTheDocument();
    renderFix.unmount();

    // 5. done
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Approved',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    const renderDone = renderDesk('LETTERER');
    expect(
      within(await renderDone.findByTestId('letterer-desk-cell-status')).getByText(/Đã duyệt/i),
    ).toBeInTheDocument();
    renderDone.unmount();
  });

  it('nút nộp bị disabled kèm lý do khi còn lời kịch bản chưa đặt trên trang', async () => {
    vi.mocked(scriptLineService.getChapterScriptLines).mockResolvedValue([
      {
        id: 'line-unplaced-1',
        pageNumber: 1,
        panelNumber: 1,
        lineNumber: 1,
        characterName: 'A',
        dialogueText: 'Câu chưa được đặt lên trang',
        lineType: 'Dialogue',
      } as any,
    ]);

    renderDesk('LETTERER');

    const blockedBtn = await screen.findByRole('button', { name: 'Nộp duyệt chữ' });
    expect(screen.getByTestId('letterer-submit-reason')).toHaveTextContent('Còn 1 lời chưa đặt');
    expect(blockedBtn).toBeDisabled();
    expect(blockedBtn).toHaveAttribute('title', 'Còn 1 lời chưa đặt');
  });

  it('các thao tác start, submit, withdraw gọi đúng service', async () => {
    // 1. start
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Pending',
          assigneeUserId: 'user-1',
          isStartable: true,
        },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.startStageTask).mockResolvedValueOnce({} as any);

    const { unmount: unmountStart } = renderDesk('LETTERER');
    await waitFor(() => {
      expect(assignmentService.startStageTask).toHaveBeenCalledWith('chap-1', 'task-letter-1');
    });
    unmountStart();

    // 2. submit
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'InProgress',
          assigneeUserId: 'user-1',
          isStartable: true,
        },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.submitStageTasks).mockResolvedValueOnce({} as any);

    const { unmount: unmountSubmit } = renderDesk('LETTERER');
    const submitBtn = await screen.findByRole('button', { name: /Nộp duyệt chữ/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(assignmentService.submitStageTasks).toHaveBeenCalledWith('chap-1', ['task-letter-1']);
    });
    unmountSubmit();

    // 3. withdraw
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-1',
      stages: [{ id: 'stage-letter', name: 'Letter', stageOrder: 4, allowedRole: 'Letterer' }],
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 'task-letter-1',
          pipelineStageId: 'stage-letter',
          pageId: 'page-1',
          status: 'Submitted',
          assigneeUserId: 'user-1',
          isStartable: false,
        },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.withdrawStageTask).mockResolvedValueOnce({} as any);

    const { unmount: unmountWithdraw } = renderDesk('LETTERER');
    const withdrawBtn = await screen.findByRole('button', { name: /Rút lại để sửa/i });
    fireEvent.click(withdrawBtn);
    await waitFor(() => {
      expect(assignmentService.withdrawStageTask).toHaveBeenCalledWith('chap-1', 'task-letter-1');
    });
    unmountWithdraw();
  });

  it('hiện ấn bản đã mở kể cả khi chỉ xem, giữ số trang và zoom khi đổi chế độ', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { languageCode: 'en', isOpened: true } as any,
      { languageCode: 'ja', isOpened: false } as any,
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue({
      edition: {
        id: 'ed-1',
        chapterId: 'chap-1',
        languageCode: 'en',
        status: 'Draft',
        isPaid: false,
        priceVnd: 0,
        freePreviewPages: 0,
        version: 1,
        createdAt: '2026-11-01T00:00:00Z',
        assigneeUserId: 'user-1',
      },
      originalLanguage: 'vi',
      canEdit: false,
      pages: [
        {
          pageId: 'page-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          canEdit: false,
          editLockReason: 'waitingForOriginalLetter',
          sourceElements: [],
          elements: [],
          warnings: [],
          untranslatedSourceElementIds: [],
        },
      ],
    });

    renderDesk('LETTERER');

    const translateTab = await screen.findByRole('tab', {
      name: /Dịch · Tiếng Anh|Dịch · English/i,
    });
    expect(translateTab).toBeInTheDocument();
    expect(screen.getAllByRole('tab', { name: /^Dịch ·/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Phóng to/ }));
    fireEvent.click(translateTab);

    expect(
      await screen.findByRole('tab', { name: /Dịch · Tiếng Anh|Dịch · English/i, selected: true }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('desk-location')).toHaveTextContent(`${DESK_URL}&page=1&lang=en`);
      expect(chapterEditionService.getTranslationWorkspace).toHaveBeenCalledWith('chap-1', 'en');
    });
    expect(await screen.findByText('125%')).toBeInTheDocument();
    expect(await screen.findByText('Chờ Letterer bản gốc nộp trang')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Đặt chữ' }));

    expect(await screen.findByRole('tab', { name: 'Đặt chữ', selected: true })).toBeInTheDocument();
    expect(screen.getByTestId('desk-location').textContent).toBe(`${DESK_URL}&page=1`);
  });

  it.each([
    {
      name: 'trang do người khác dịch',
      edition: { status: 'Draft', assigneeUserId: 'user-2', assigneeName: 'Lan' },
      expected: 'Trang này do Lan dịch',
    },
    {
      name: 'ấn bản chưa giao người dịch',
      edition: { status: 'Draft', assigneeUserId: null },
      expected: /chưa giao người dịch/,
    },
    {
      name: 'ấn bản đã duyệt (dù là người dịch)',
      edition: { status: 'Approved', assigneeUserId: 'user-1' },
      expected: /đã được Producer duyệt nên không sửa được nữa/,
    },
  ])('bản dịch chỉ xem nêu đúng lý do: $name', async ({ edition, expected }) => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { languageCode: 'en', isOpened: true } as any,
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue({
      edition: {
        id: 'ed-1',
        chapterId: 'chap-1',
        languageCode: 'en',
        isPaid: false,
        priceVnd: 0,
        freePreviewPages: 0,
        version: 1,
        createdAt: '2026-11-01T00:00:00Z',
        ...edition,
      } as any,
      originalLanguage: 'vi',
      canEdit: false,
      pages: [
        {
          pageId: 'page-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          canEdit: false,
          editLockReason: 'waitingForPencil',
          sourceElements: [],
          elements: [],
          warnings: [],
          untranslatedSourceElementIds: [],
        },
      ],
    });

    renderDesk('LETTERER');
    fireEvent.click(await screen.findByRole('tab', { name: /Dịch · Tiếng Anh|Dịch · English/i }));

    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText('Chờ Editor duyệt Pencil')).not.toBeInTheDocument();
  });

  it('bấm phím Esc bỏ chọn phần tử; phím tắt không chạy khi đang gõ hoặc IME', async () => {
    vi.mocked(elementService.getPageSnapshot).mockResolvedValue({
      pageId: 'page-1',
      version: 1,
      pageNumber: 1,
      elements: [
        {
          elementId: 'el-bubble-1',
          elementType: 'SPEECH_BALLOON',
          x: 100,
          y: 120,
          width: 260,
          height: 160,
          zIndex: 1,
          readingOrder: 1,
          content: 'Thoại kiểm tra phím tắt',
          renderedText: 'Thoại kiểm tra phím tắt',
          scriptLineId: 'line-1',
          version: 1,
          isRemoved: false,
        } as any,
      ],
    });

    renderDesk('LETTERER');

    const bubble = await screen.findByTestId('lettering-element-el-bubble-1');
    fireEvent.click(bubble);
    expect(await screen.findByTestId('lettering-property-panel')).toBeInTheDocument();

    // Khi đang soạn thảo / IME composing: phím Esc không được kích hoạt bỏ chọn
    const dummyInput = document.createElement('input');
    document.body.appendChild(dummyInput);
    dummyInput.focus();
    fireEvent.keyDown(dummyInput, { key: 'Escape', isComposing: true });
    expect(screen.getByTestId('lettering-property-panel')).toBeInTheDocument();
    document.body.removeChild(dummyInput);

    // Khi ở ngoài canvas: phím Esc bỏ chọn phần tử
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('lettering-property-panel')).toBeNull();
  });

  it('ẩn nút Lịch sử (ChapterHistoryDrawer) và không gọi API provenance ở bàn Letterer', async () => {
    const provenanceSpy = vi.spyOn(aiAgentsService, 'getProvenanceReport');
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { languageCode: 'en', isOpened: true } as any,
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue({
      edition: {
        id: 'ed-1',
        chapterId: 'chap-1',
        languageCode: 'en',
        status: 'Draft',
        isPaid: false,
        priceVnd: 0,
        freePreviewPages: 0,
        version: 1,
        createdAt: '2026-11-01T00:00:00Z',
        assigneeUserId: 'user-1',
      },
      originalLanguage: 'vi',
      canEdit: true,
      pages: [
        {
          pageId: 'page-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          canEdit: true,
          sourceElements: [],
          elements: [],
          warnings: [],
          untranslatedSourceElementIds: [],
        },
      ],
    });

    renderDesk('LETTERER');

    expect(await screen.findByTestId('letterer-desk-more')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Lịch sử/i, hidden: true })).toBeNull();
    expect(screen.queryByText('Lịch sử')).toBeNull();

    fireEvent.click(await screen.findByRole('tab', { name: /Dịch · Tiếng Anh|Dịch · English/i }));
    expect(await screen.findByTestId('letterer-desk-more')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Lịch sử/i, hidden: true })).toBeNull();
    expect(screen.queryByText('Lịch sử')).toBeNull();
    expect(provenanceSpy).not.toHaveBeenCalled();
  });
});
