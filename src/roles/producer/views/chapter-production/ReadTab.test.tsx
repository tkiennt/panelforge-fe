import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReadTab } from './ReadTab';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService } from '@/services/pageComment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    getChangeRequests: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getPageArtUrl: vi.fn(),
  },
}));

vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: {
    listBySeries: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
}));

const mockChapterInfo: ProducerChapterInfo = {
  chapter: {
    id: 'chap-1',
    seriesId: 'series-1',
    chapterNumber: 1,
    title: 'Hồi 1: Bão nổi',
    status: 'InProduction',
    isScriptFrozen: true,
    totalPanels: 10,
    pageCount: 3,
  } as any,
  phase: 'production',
  pageCount: 3,
};

const mockPages = [
  { id: 'page-1', chapterId: 'chap-1', pageNumber: 1, widthPx: 300, heightPx: 420 },
  { id: 'page-2', chapterId: 'chap-1', pageNumber: 2, widthPx: 300, heightPx: 420 },
  { id: 'page-3', chapterId: 'chap-1', pageNumber: 3, widthPx: 300, heightPx: 420 },
];

const mockPanelsPage1 = [
  {
    id: 'panel-1',
    pageId: 'page-1',
    panelNumber: 1,
    boundingBox: JSON.stringify({ x: 10, y: 10, width: 100, height: 100 }),
  },
  {
    id: 'panel-2',
    pageId: 'page-1',
    panelNumber: 2,
    boundingBox: JSON.stringify({ x: 10, y: 120, width: 100, height: 100 }),
  },
];

const mockScriptCopy = {
  contentHash: 'hash-1',
  lineCount: 2,
  rows: [
    { key: 'r1', page: 1, panel: 1, type: 'Action', label: 'Mô tả', text: 'Trời mưa gió lớn' },
    { key: 'r2', page: 1, panel: 2, type: 'Dialogue', label: 'Kai', text: 'Cơn bão đã tới!' },
  ],
};

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('ReadTab Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue(mockPages as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue(mockPanelsPage1 as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue(mockScriptCopy as any);
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue('https://example.com/art1.png');
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue([]);
  });

  it('disabled ở hai đầu (Trang trước ở trang 1; Trang sau ở trang cuối)', async () => {
    const { rerender } = renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    const prevBtn = screen.getByText(/Trang trước/i);
    const nextBtn = screen.getByText(/Trang sau/i);
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Chuyển sang trang 3 (trang cuối)
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ReadTab
          chapterInfo={mockChapterInfo}
          currentPage={3}
          onNavigateTab={vi.fn()}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });

    const prevBtnAtEnd = screen.getByText(/Trang trước/i);
    const nextBtnAtEnd = screen.getByText(/Trang sau/i);
    expect(prevBtnAtEnd).not.toBeDisabled();
    expect(nextBtnAtEnd).toBeDisabled();
  });

  it('chọn trang gọi callback đúng số trang', async () => {
    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    // Bấm nút Trang sau
    const nextBtn = screen.getByText(/Trang sau/i);
    fireEvent.click(nextBtn);
    expect(onSelectPage).toHaveBeenCalledWith(2);

    // Bấm nút tab trang 3 trên dải trang
    const page3Btn = screen.getByRole('tab', { name: /Trang 3/i });
    fireEvent.click(page3Btn);
    expect(onSelectPage).toHaveBeenCalledWith(3);
  });

  it('khung có phiếu mở được đánh dấu', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([
      {
        id: 'cr-1',
        chapterId: 'chap-1',
        pageId: 'page-1',
        panelId: 'panel-1',
        description: 'Kiếm sai bên tay',
        status: 'Open',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Kiếm sai bên tay')).toBeInTheDocument();
      const rects = document.querySelectorAll('svg rect');
      expect(rects.length).toBeGreaterThan(0);
      const hasRoseStroke = Array.from(rects).some((r) =>
        r.getAttribute('stroke')?.includes('rose'),
      );
      expect(hasRoseStroke).toBe(true);
    });
  });

  it('phản đối hiện đúng (objectionReason hiện viền trái đỏ và chip Phản đối · vòng N)', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([
      {
        id: 'cr-dispute',
        chapterId: 'chap-1',
        pageId: 'page-1',
        panelId: 'panel-1',
        description: 'Thiếu vết sẹo má trái',
        status: 'Open',
        objectionReason: 'Minh Anh: sẹo chỉ có từ Ch.12 — đây là trang hồi tưởng.',
        reworkRound: 2,
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Thiếu vết sẹo má trái')).toBeInTheDocument();
    });

    // Chip phản đối vòng 2
    expect(screen.getByText(/Phản đối · vòng 2/i)).toBeInTheDocument();

    // Nội dung phản đối với viền đỏ
    const objectionEl = screen.getByText(
      /Minh Anh: sẹo chỉ có từ Ch.12 — đây là trang hồi tưởng/i,
    );
    expect(objectionEl).toBeInTheDocument();
    expect(objectionEl.className).toContain('border-rose-500');
  });

  it('gửi ghi chú gọi create với đúng pageId, xoá ô nhập khi thành công', async () => {
    const onShowToast = vi.fn();
    vi.mocked(pageCommentService.create).mockResolvedValue({
      id: 'c-new',
      message: 'Kiểm tra lại bóng thoại',
      pageId: 'page-1',
    } as any);

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
        onShowToast={onShowToast}
      />,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Ghi chú cho Editor/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/Ghi chú cho Editor/i);
    const sendBtn = screen.getByRole('button', { name: /^Gửi ghi chú$/i });

    // Ban đầu ô trống -> nút gửi disabled
    expect(sendBtn).toBeDisabled();

    // Nhập nội dung
    fireEvent.change(textarea, { target: { value: '  Kiểm tra lại bóng thoại  ' } });
    expect(sendBtn).not.toBeDisabled();

    // Bấm gửi
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        message: 'Kiểm tra lại bóng thoại',
      });
      expect(onShowToast).toHaveBeenCalledWith('Đã gửi ghi chú', '');
    });

    // Ô nhập được xoá
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('gửi lỗi vẫn giữ nội dung và hiện thông báo lỗi', async () => {
    vi.mocked(pageCommentService.create).mockRejectedValue(new Error('Mạng không ổn định'));

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Ghi chú cho Editor/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/Ghi chú cho Editor/i);
    fireEvent.change(textarea, { target: { value: 'Nội dung quan trọng cần giữ' } });

    const sendBtn = screen.getByRole('button', { name: /^Gửi ghi chú$/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText('Mạng không ổn định')).toBeInTheDocument();
    });

    // Nội dung vẫn được giữ trong ô nhập
    expect((textarea as HTMLTextAreaElement).value).toBe('Nội dung quan trọng cần giữ');
  });

  it('lỗi tải không hiện thành "chưa có nhận xét", mà hiện nút thử lại', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockRejectedValue(new Error('Lỗi tải CR'));

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Không thể tải dữ liệu')).toBeInTheDocument();
    });

    // Không được hiện "Chưa có nhận xét cho trang này."
    expect(screen.queryByText(/Chưa có nhận xét cho trang này/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
  });

  it('"Lịch sử trang N" gọi callback với đúng số trang', async () => {
    const onOpenHistory = vi.fn();

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={2}
        onNavigateTab={vi.fn()}
        onOpenHistory={onOpenHistory}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 2')).toBeInTheDocument();
    });

    const historyBtn = screen.getByRole('button', { name: /Lịch sử trang 2/i });
    fireEvent.click(historyBtn);

    expect(onOpenHistory).toHaveBeenCalledWith(2);
  });
});
