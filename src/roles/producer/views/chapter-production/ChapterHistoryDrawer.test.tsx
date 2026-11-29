import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { aiAgentsService } from '@/services/aiAgents.service';

vi.mock('@/services/aiAgents.service', () => ({
  aiAgentsService: {
    getProvenanceReport: vi.fn(),
  },
}));

const mockReport = {
  chapterId: 'chap-1',
  sceneId: null,
  generatedAtUtc: '2026-11-28T14:30:00Z',
  stats: {} as any,
  edges: [],
  nodes: [
    {
      id: 'node-1',
      nodeType: 'Step',
      timestamp: '2026-11-28T14:20:00Z',
      summary: 'Tr.13–14 · Đi nét',
      details: { pageNumber: 13, author: 'Quốc Bảo' },
    },
    {
      id: 'node-2',
      nodeType: 'Decision',
      timestamp: '2026-11-28T10:05:00Z',
      summary: 'Tr.7 · Phản đối yêu cầu sửa',
      details: { pageNumber: 7, decision: 'reject', decidedBy: 'Minh Anh' },
    },
    {
      id: 'node-3',
      nodeType: 'Decision',
      timestamp: '2026-11-27T09:12:00Z',
      summary: 'Tr.10–12 · Đi nét',
      details: { pageNumber: 10, decision: 'accept', decidedBy: 'Lan Chi' },
    },
    {
      id: 'node-4',
      nodeType: 'Step',
      timestamp: '2026-11-22T09:40:00Z',
      summary: 'AI tách khung tự động',
      details: { pages: [1, 2, 3], requestedBy: 'Minh Anh' },
    },
  ],
  timeline: [
    {
      entityId: 'node-1',
      eventType: 'ArtworkUploaded' as const,
      timestamp: '2026-11-28T14:20:00Z',
      summary: 'Tr.13–14 · Đi nét',
    },
    {
      entityId: 'node-2',
      eventType: 'DecisionMade' as const,
      timestamp: '2026-11-28T10:05:00Z',
      summary: 'Tr.7 · Phản đối yêu cầu sửa',
    },
    {
      entityId: 'node-3',
      eventType: 'DecisionMade' as const,
      timestamp: '2026-11-27T09:12:00Z',
      summary: 'Tr.10–12 · Đi nét',
    },
    {
      entityId: 'node-4',
      eventType: 'StepCompleted' as const,
      timestamp: '2026-11-22T09:40:00Z',
      summary: 'AI tách khung tự động',
    },
  ],
};

function renderDrawer(props: Partial<React.ComponentProps<typeof ChapterHistoryDrawer>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ChapterHistoryDrawer
        isOpen={true}
        onClose={vi.fn()}
        seriesId='series-1'
        chapterId='chap-1'
        chapterNumber={1}
        chapterTitle='Hồi 1'
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('ChapterHistoryDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue(mockReport as any);
  });

  it('hiển thị đủ 8 chip lọc theo §4.5', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('Tất cả')).toBeInTheDocument();
    });

    const expectedChips = [
      'Tất cả',
      'Yêu cầu sửa',
      'Nộp',
      'Duyệt',
      'Phân công',
      'Giai đoạn',
      'AI',
      'Bản dịch',
    ];

    for (const chip of expectedChips) {
      expect(screen.getByRole('button', { name: new RegExp(`^${chip}`, 'i') })).toBeInTheDocument();
    }
  });

  it('lọc sự kiện theo loại (FilterChips)', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('AI tách khung tự động')).toBeInTheDocument();
      expect(screen.getByText(/Tr\.13–14 · Đi nét/i)).toBeInTheDocument();
    });

    // Bấm chip "AI" -> chỉ hiện sự kiện AI
    const aiChip = screen.getByRole('button', { name: /^AI$/i });
    fireEvent.click(aiChip);

    expect(screen.getByText('AI tách khung tự động')).toBeInTheDocument();
    expect(screen.queryByText(/Tr\.13–14 · Đi nét/i)).not.toBeInTheDocument();

    // Bấm chip "Phân công" (chưa có sự kiện) -> hiện "Không có sự kiện."
    const assignChip = screen.getByRole('button', { name: /^Phân công$/i });
    fireEvent.click(assignChip);

    expect(screen.getByText('Không có sự kiện.')).toBeInTheDocument();
  });

  it('lọc sự kiện theo trang', async () => {
    renderDrawer({ initialPageNumber: 7 });

    await waitFor(() => {
      expect(screen.getByText(/Tr\.7 · Phản đối yêu cầu sửa/i)).toBeInTheDocument();
    });

    // Trang 7 chỉ có sự kiện "Tr.7 · Phản đối yêu cầu sửa"
    expect(screen.queryByText(/Tr\.13–14 · Đi nét/i)).not.toBeInTheDocument();
    expect(screen.queryByText('AI tách khung tự động')).not.toBeInTheDocument();
  });

  it('nút "Xem cả chương" bỏ lọc trang nhưng giữ nguyên bộ lọc loại', async () => {
    renderDrawer({ initialPageNumber: 7 });

    await waitFor(() => {
      expect(screen.getByText(/Xem cả chương/i)).toBeInTheDocument();
    });

    // Chọn bộ lọc loại "Yêu cầu sửa"
    const crChip = screen.getByRole('button', { name: /^Yêu cầu sửa$/i });
    fireEvent.click(crChip);

    // Bấm "Xem cả chương"
    const viewAllBtn = screen.getByText(/Xem cả chương/i);
    fireEvent.click(viewAllBtn);

    // Sau khi bấm "Xem cả chương", nút đó biến mất
    expect(screen.queryByText(/Xem cả chương/i)).not.toBeInTheDocument();

    // Bộ lọc "Yêu cầu sửa" vẫn đang được kích hoạt (aria-pressed=true)
    expect(crChip).toHaveAttribute('aria-pressed', 'true');
  });

  it('hiển thị lỗi và có nút thử lại', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockRejectedValueOnce(
      new Error('Mạng không phản hồi'),
    );

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('Không thể tải lịch sử')).toBeInTheDocument();
    });

    const retryBtn = screen.getByRole('button', { name: /Thử lại/i });
    expect(retryBtn).toBeInTheDocument();

    // Thử lại thành công
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue(mockReport as any);
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('AI tách khung tự động')).toBeInTheDocument();
    });
  });

  it('không có nút sửa hoặc xoá lịch sử; có thông báo append-only', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(
        screen.getByText('Lịch sử chỉ ghi thêm — không sửa hay xoá được.'),
      ).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /^Sửa$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Chỉnh sửa$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Xoá$/i })).not.toBeInTheDocument();
  });

  it('"Truy vết đầy đủ" đóng drawer và gọi đúng callback', async () => {
    const onClose = vi.fn();
    const onOpenFullProvenance = vi.fn();

    renderDrawer({ onClose, onOpenFullProvenance });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Truy vết đầy đủ/i })).toBeInTheDocument();
    });

    const fullBtn = screen.getByRole('button', { name: /Truy vết đầy đủ/i });
    fireEvent.click(fullBtn);

    expect(onClose).toHaveBeenCalled();
    expect(onOpenFullProvenance).toHaveBeenCalled();
  });
});
