import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { attentionService, type AttentionRowDto } from '@/services/attention.service';
import { assignmentService } from '@/services/assignment.service';
import { AttentionPanel } from './AttentionPanel';

vi.mock('@/services/attention.service', () => ({
  attentionService: { getForWorkspace: vi.fn(), getMine: vi.fn(), resolve: vi.fn(), nudge: vi.fn() },
}));
vi.mock('@/services/assignment.service', () => ({
  assignmentService: { releaseStageTaskReview: vi.fn() },
}));
const toast = { success: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));

const row = (over: Partial<AttentionRowDto>): AttentionRowDto => ({
  itemId: 'i1',
  kind: 'ReviewLockHeld',
  severity: 'Critical',
  subjectType: 'StageTask',
  subjectId: 't1',
  workspaceId: 'w1',
  seriesId: 's1',
  seriesTitle: 'Mây Trắng',
  chapterId: 'c1',
  chapterNumber: 3,
  title: 'Chương 3: ô Tô mực trang 5 bị giữ duyệt quá lâu',
  message: null,
  detectedAt: '2026-12-30T00:00:00Z',
  notifyCount: 1,
  isMine: false,
  ...over,
});

const renderPanel = (props: React.ComponentProps<typeof AttentionPanel>) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AttentionPanel {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('AttentionPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('Producer gỡ khoá duyệt rồi đóng mục; việc người rời không lặp ở đây', async () => {
    vi.mocked(attentionService.getForWorkspace).mockResolvedValue([
      row({}),
      row({ kind: 'OrphanWork', subjectId: 'cr1', title: 'Việc còn đứng tên người đã rời' }),
    ]);
    renderPanel({ workspaceId: 'w1' });

    fireEvent.click(await screen.findByTestId('attention-unlock'));
    const reasonInput = await screen.findByTestId('attention-unlock-reason');
    fireEvent.change(reasonInput, { target: { value: 'Lan nghỉ ốm hôm nay' } });
    fireEvent.click(screen.getByTestId('attention-unlock-confirm'));
    await waitFor(() => expect(attentionService.resolve).toHaveBeenCalledWith('i1', 'unlock'));
    expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith('c1', 't1', 'Lan nghỉ ốm hôm nay');
    expect(screen.queryByTestId('attention-row-cr1')).toBeNull();
  });

  it('lọc theo loại khi có nhiều loại', async () => {
    vi.mocked(attentionService.getForWorkspace).mockResolvedValue([
      row({}),
      row({ kind: 'LotOverdue', subjectType: 'StageTaskLot', subjectId: 'l1', title: 'Lô quá hạn' }),
    ]);
    renderPanel({ workspaceId: 'w1' });
    expect(await screen.findByTestId('attention-filter')).toBeTruthy();
    expect(screen.getByTestId('attention-row-l1')).toBeTruthy();
  });

  it('Việc của tôi chỉ có nút Mở, không có nút xử lý', async () => {
    vi.mocked(attentionService.getMine).mockResolvedValue([row({ isMine: true, message: 'Bạn đã giữ ô này 30 giờ.' })]);
    renderPanel({});
    expect(await screen.findByText('Bạn đã giữ ô này 30 giờ.')).toBeTruthy();
    expect(screen.getByTestId('attention-open')).toBeTruthy();
    expect(screen.queryByTestId('attention-unlock')).toBeNull();
    expect(screen.queryByTestId('attention-resolve')).toBeNull();
  });

  it('không có tình huống thì không hiện gì', async () => {
    vi.mocked(attentionService.getMine).mockResolvedValue([]);
    const { container } = renderPanel({});
    await waitFor(() => expect(attentionService.getMine).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('giới hạn số dòng mặc định và cho phép mở rộng xem tất cả', async () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      row({ subjectId: `t${i + 1}`, title: `Tình huống ${i + 1}` }),
    );
    vi.mocked(attentionService.getForWorkspace).mockResolvedValue(items);
    renderPanel({ workspaceId: 'w1' });

    expect(await screen.findByText('Tình huống 1')).toBeTruthy();
    expect(screen.queryByText('Tình huống 6')).toBeNull();

    const toggle = screen.getByTestId('attention-toggle-all');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);

    expect(screen.getByText('Tình huống 6')).toBeTruthy();
    expect(screen.getByText('Tình huống 7')).toBeTruthy();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});
