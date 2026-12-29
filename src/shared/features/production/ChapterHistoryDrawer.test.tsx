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
  generatedAtUtc: '2026-11-28T14:30:00Z',
  stats: {} as any,
  edges: [],
  nodes: [
    {
      id: 'node-art',
      nodeType: 'Revision',
      timestamp: '2026-11-28T14:20:00Z',
      summary: 'v1 [Artwork] Artwork Đi nét — Trang 13: page13.png',
      details: {
        kind: 'Artwork',
        role: 'Artist',
        versionNumber: 1,
        origin: 'Human',
        createdBy: 'Quốc Bảo',
        createdByUserId: 'u1',
        production: {
          pageId: 'pg-13',
          pageNumber: 13,
          stage: 'Đi nét',
          fileName: 'page13.png',
        },
      },
    },
    {
      id: 'node-submit',
      nodeType: 'Revision',
      timestamp: '2026-11-28T14:25:00Z',
      summary: 'v1 [Review] Nộp lần 1 — việc: Đi nét',
      details: {
        kind: 'Review',
        role: 'Artist',
        versionNumber: 1,
        origin: 'Human',
        createdBy: 'Quốc Bảo',
        createdByUserId: 'u1',
        production: {
          assignmentId: 'asg-1',
          stage: 'Đi nét',
          attemptNumber: 1,
          pageNumber: 13,
        },
      },
    },
    {
      id: 'node-cr',
      nodeType: 'Revision',
      timestamp: '2026-11-28T10:05:00Z',
      summary: 'v1 [Review] Nộp lần 1 — việc: trả về',
      details: {
        kind: 'Review',
        role: 'Editor',
        versionNumber: 1,
        origin: 'Human',
        createdBy: 'Minh Anh',
        createdByUserId: 'u2',
        production: {
          assignmentId: 'asg-1',
          status: 'Rejected',
          attemptNumber: 1,
          pageNumber: 7,
        },
      },
    },
    {
      id: 'node-approve',
      nodeType: 'Revision',
      timestamp: '2026-11-27T09:12:00Z',
      summary: 'v1 [Review] Nộp lần 1 — việc: đã duyệt',
      details: {
        kind: 'Review',
        role: 'Editor',
        versionNumber: 1,
        origin: 'Human',
        createdBy: 'Minh Anh',
        createdByUserId: 'u2',
        production: {
          assignmentId: 'asg-2',
          status: 'Approved',
          attemptNumber: 1,
          pageNumber: 10,
        },
      },
    },
    {
      id: 'node-ai-accept',
      nodeType: 'Decision',
      timestamp: '2026-11-26T08:00:00Z',
      summary: 'Accepted bởi Lan Chi',
      details: {
        decision: 'Accepted',
        decidedBy: 'Lan Chi',
        decidedByUserId: 'u3',
      },
    },
    {
      id: 'node-ai-reject',
      nodeType: 'Decision',
      timestamp: '2026-11-26T07:00:00Z',
      summary: 'Rejected bởi Lan Chi',
      details: {
        decision: 'Rejected',
        decidedBy: 'Lan Chi',
        decidedByUserId: 'u3',
      },
    },
    {
      id: 'node-snapshot',
      nodeType: 'Snapshot',
      timestamp: '2026-11-25T16:00:00Z',
      summary: 'Bản duyệt #1',
      details: {
        snapshotNumber: 1,
        chapterVersion: 1,
        approvedBy: 'Producer Nam',
      },
    },
    {
      id: 'node-step',
      nodeType: 'Step',
      timestamp: '2026-11-22T09:40:00Z',
      summary: 'Agent FrameSplitter — Completed',
      details: {
        agent: 'FrameSplitter',
        model: 'gemini-1.5-pro',
        requestedBy: 'Minh Anh',
      },
    },
    {
      id: 'node-summary-only-trang7',
      nodeType: 'Revision',
      timestamp: '2026-11-21T09:00:00Z',
      summary: 'Trang 7 không có thông tin trang trong details',
      details: {
        production: {},
      },
    },
  ],
  timeline: [
    {
      entityId: 'node-art',
      eventType: 'ArtworkUploaded' as const,
      timestamp: '2026-11-28T14:20:00Z',
      summary: 'Quốc Bảo (Artist): Artwork Đi nét — Trang 13: page13.png',
    },
    {
      entityId: 'node-submit',
      eventType: 'WorkSubmitted' as const,
      timestamp: '2026-11-28T14:25:00Z',
      summary: 'Quốc Bảo (Artist): Nộp lần 1 — việc: Đi nét',
    },
    {
      entityId: 'node-cr',
      eventType: 'ReviewDecided' as const,
      timestamp: '2026-11-28T10:05:00Z',
      summary: 'Minh Anh (Editor): Nộp lần 1 — việc: trả về',
    },
    {
      entityId: 'node-approve',
      eventType: 'ReviewDecided' as const,
      timestamp: '2026-11-27T09:12:00Z',
      summary: 'Minh Anh (Editor): Nộp lần 1 — việc: đã duyệt',
    },
    {
      entityId: 'node-ai-accept',
      eventType: 'DecisionMade' as const,
      timestamp: '2026-11-26T08:00:00Z',
      summary: 'Lan Chi quyết định Accepted',
    },
    {
      entityId: 'node-ai-reject',
      eventType: 'DecisionMade' as const,
      timestamp: '2026-11-26T07:00:00Z',
      summary: 'Lan Chi quyết định Rejected',
    },
    {
      entityId: 'node-snapshot',
      eventType: 'SnapshotCreated' as const,
      timestamp: '2026-11-25T16:00:00Z',
      summary: 'Producer Nam duyệt chương, tạo bản #1',
    },
    {
      entityId: 'node-step',
      eventType: 'StepCompleted' as const,
      timestamp: '2026-11-22T09:40:00Z',
      summary: 'Agent FrameSplitter — Completed',
    },
    {
      entityId: 'node-summary-only-trang7',
      eventType: 'RevisionCreated' as const,
      timestamp: '2026-11-21T09:00:00Z',
      summary: 'Trang 7 không có thông tin trang trong details',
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

  it('chip lọc chỉ hiện loại có sự kiện + "Tất cả" + loại đang chọn và dùng aria-label chuẩn', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Duyệt$/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('group', { name: 'Lọc loại sự kiện' })).toBeInTheDocument();

    const expectedPresentChips = ['Tất cả', 'Yêu cầu sửa', 'Nộp', 'Duyệt', 'Giai đoạn', 'AI'];

    for (const chip of expectedPresentChips) {
      expect(screen.getByRole('button', { name: new RegExp(`^${chip}`, 'i') })).toBeInTheDocument();
    }

    expect(screen.queryByRole('button', { name: /^Phân công/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Bản dịch/i })).not.toBeInTheDocument();
  });

  it('phân loại đúng sự kiện backend: ReviewDecided Approved -> Duyệt, Rejected -> Yêu cầu sửa, WorkSubmitted -> Nộp, DecisionMade -> AI, SnapshotCreated -> Giai đoạn, ArtworkUploaded -> chỉ ở Tất cả', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText(/Quốc Bảo \(Artist\): Artwork Đi nét/i)).toBeInTheDocument();
    });

    // 1. Duyệt (ReviewDecided Approved)
    const approveChip = screen.getByRole('button', { name: /^Duyệt$/i });
    fireEvent.click(approveChip);
    expect(
      screen.getByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: đã duyệt/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: trả về/i),
    ).not.toBeInTheDocument();

    // 2. Yêu cầu sửa (ReviewDecided Rejected)
    const crChip = screen.getByRole('button', { name: /^Yêu cầu sửa$/i });
    fireEvent.click(crChip);
    expect(screen.getByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: trả về/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: đã duyệt/i),
    ).not.toBeInTheDocument();

    // 3. Nộp (WorkSubmitted)
    const submitChip = screen.getByRole('button', { name: /^Nộp$/i });
    fireEvent.click(submitChip);
    expect(screen.getByText(/Quốc Bảo \(Artist\): Nộp lần 1 — việc: Đi nét/i)).toBeInTheDocument();
    expect(screen.queryByText(/Quốc Bảo \(Artist\): Artwork Đi nét/i)).not.toBeInTheDocument();

    // 4. AI (DecisionMade và StepCompleted)
    const aiChip = screen.getByRole('button', { name: /^AI$/i });
    fireEvent.click(aiChip);
    expect(screen.getByText(/Lan Chi quyết định Accepted/i)).toBeInTheDocument();
    expect(screen.getByText(/Lan Chi quyết định Rejected/i)).toBeInTheDocument();
    expect(screen.getByText(/Agent FrameSplitter — Completed/i)).toBeInTheDocument();
    expect(screen.queryByText(/Quốc Bảo \(Artist\): Artwork Đi nét/i)).not.toBeInTheDocument();

    // 5. Giai đoạn (SnapshotCreated)
    const phaseChip = screen.getByRole('button', { name: /^Giai đoạn$/i });
    fireEvent.click(phaseChip);
    expect(screen.getByText(/Producer Nam duyệt chương, tạo bản #1/i)).toBeInTheDocument();
    expect(screen.queryByText(/Quốc Bảo \(Artist\): Artwork Đi nét/i)).not.toBeInTheDocument();
  });

  it('"(chấp nhận)" chỉ hiện với quyết định chấp nhận; không lặp tên nếu summary đã có tên', async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText(/Lan Chi quyết định Accepted/i)).toBeInTheDocument();
    });

    // Sự kiện Accepted: summary đã có "Lan Chi", chỉ hiển thị thêm "(chấp nhận)", không lặp "Lan Chi"
    expect(screen.getByText('(chấp nhận)')).toBeInTheDocument();

    // Sự kiện Rejected: không có chữ "(chấp nhận)"
    const allAcceptedTexts = screen.getAllByText(/\(chấp nhận\)/i);
    expect(allAcceptedTexts).toHaveLength(1);
  });

  it('lọc trang theo production.pageNumber; chữ "Trang 7" trong summary nhưng không có trong details sẽ không khớp', async () => {
    renderDrawer({ initialPageNumber: 7 });

    await waitFor(() => {
      // Có node-cr với production.pageNumber = 7
      expect(
        screen.getByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: trả về/i),
      ).toBeInTheDocument();
    });

    // node-summary-only-trang7 không có trang trong details -> KHÔNG được hiện
    expect(
      screen.queryByText(/Trang 7 không có thông tin trang trong details/i),
    ).not.toBeInTheDocument();
  });

  it('đổi chương khi drawer đang mở: reset bộ lọc loại về "Tất cả" và reset bộ lọc trang về null', async () => {
    const { rerender } = renderDrawer({ initialPageNumber: 7 });

    await waitFor(() => {
      expect(
        screen.getByText(/Minh Anh \(Editor\): Nộp lần 1 — việc: trả về/i),
      ).toBeInTheDocument();
    });

    // Chọn bộ lọc loại "Yêu cầu sửa"
    const crChip = screen.getByRole('button', { name: /^Yêu cầu sửa$/i });
    fireEvent.click(crChip);
    expect(crChip).toHaveAttribute('aria-pressed', 'true');

    // Đổi chương sang chap-2
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ChapterHistoryDrawer
          isOpen={true}
          onClose={vi.fn()}
          seriesId='series-1'
          chapterId='chap-2'
          chapterNumber={2}
          chapterTitle='Hồi 2'
        />
      </QueryClientProvider>,
    );

    // Bộ lọc "Tất cả" được kích hoạt trở lại
    const allChip = screen.getByRole('button', { name: /^Tất cả$/i });
    expect(allChip).toHaveAttribute('aria-pressed', 'true');

    // Nút "Xem cả chương" không còn hiện vì trang đã reset về null
    expect(screen.queryByText(/Xem cả chương/i)).not.toBeInTheDocument();
  });

  it('nút "Xem cả chương" bỏ lọc trang nhưng giữ nguyên bộ lọc loại', async () => {
    renderDrawer({ initialPageNumber: 7 });

    await waitFor(() => {
      expect(screen.getByText(/Xem cả chương/i)).toBeInTheDocument();
    });

    // Chọn bộ lọc loại "Yêu cầu sửa" (chờ cho chip xuất hiện sau khi dữ liệu tải xong)
    const crChip = await screen.findByRole('button', { name: /^Yêu cầu sửa$/i });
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
      expect(screen.getByText(/Agent FrameSplitter — Completed/i)).toBeInTheDocument();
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

  it('shows 30 events first and reveals the rest with "Xem thêm"', async () => {
    const timeline = Array.from({ length: 35 }, (_, i) => ({
      entityId: `n-${i}`,
      eventType: 'StepCompleted' as const,
      timestamp: `2026-11-${String(28 - Math.floor(i / 2)).padStart(2, '0')}T${String(10 + (i % 2)).padStart(2, '0')}:00:00Z`,
      summary: `Bước số ${i}`,
    }));
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      ...mockReport,
      nodes: [],
      timeline,
    } as any);

    renderDrawer();

    const more = await screen.findByTestId('history-drawer-load-more');
    expect(more).toHaveTextContent('30/35');
    expect(screen.queryByText('Bước số 34')).not.toBeInTheDocument();

    fireEvent.click(more);
    expect(await screen.findByText('Bước số 34')).toBeInTheDocument();
    expect(screen.queryByTestId('history-drawer-load-more')).not.toBeInTheDocument();
  });

  it.each(['ARTIST', 'LETTERER', null] as const)(
    'không gọi provenance API khi viewerRole là %s',
    async (viewerRole) => {
      renderDrawer({ viewerRole });
      expect(await screen.findByText('Không có sự kiện.')).toBeInTheDocument();
      expect(aiAgentsService.getProvenanceReport).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /Truy vết đầy đủ/i })).not.toBeInTheDocument();
    },
  );

  it.each(['PRODUCER', 'EDITOR', 'WRITER'] as const)(
    'cho phép %s gọi provenance API',
    async (viewerRole) => {
      renderDrawer({ viewerRole });
      await waitFor(() => {
        expect(aiAgentsService.getProvenanceReport).toHaveBeenCalledWith('series-1', 'chap-1');
      });
    },
  );
});
