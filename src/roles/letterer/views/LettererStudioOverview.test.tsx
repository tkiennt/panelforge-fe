import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LettererStudioOverview } from './LettererStudioOverview';
import { authService } from '@/services/auth.service';
import { seriesService } from '@/services/series.service';
import { useLettererTodos, type UseLettererTodosResult } from '../hooks/useLettererTodos';
import { getEditionProgress } from '@/services/pending/editionProgress.adapter';

vi.mock('@/services/auth.service', () => ({
  authService: {
    getMe: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/pending/editionProgress.adapter', () => ({
  getEditionProgress: vi.fn(),
}));

vi.mock('../hooks/useLettererTodos', () => ({
  useLettererTodos: vi.fn(),
  isLettererLot: vi.fn(),
  computeDueInfo: vi.fn(),
}));

const mockTodosResult: UseLettererTodosResult = {
  todos: [],
  kpis: {
    readyCount: 0,
    reworkCount: 0,
    reviewCount: 0,
    draftEditionsCount: 0,
  },
  editionTasks: [],
  lots: [],
  seriesIdsWithWork: new Set<string>(),
  seriesTodoCounts: {},
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  isLotsLoading: false,
  isLotsError: false,
  refetchLots: vi.fn(),
  isEditionsLoading: false,
  isEditionsError: false,
  refetchEditions: vi.fn(),
};

const renderOverview = (workspaceId = 'ws-1') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/workspaces/${workspaceId}/overview`]}>
        <Routes>
          <Route path='/workspaces/:workspaceId/overview' element={<LettererStudioOverview />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('LettererStudioOverview (L01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authService.getMe).mockResolvedValue({
      id: 'u-1',
      fullName: 'Văn Chữ',
    } as any);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      chapters: [],
    } as any);
    vi.mocked(getEditionProgress).mockResolvedValue(null);
  });

  it('KPI đếm đúng số liệu từ useLettererTodos', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
      kpis: {
        readyCount: 12,
        reworkCount: 3,
        reviewCount: 4,
        draftEditionsCount: 2,
      },
      todos: [
        {
          id: 't-1',
          level: 'bad',
          title: 'Sửa chữ trang 1',
          description: 'Ch.1 · Tr.1',
          seriesId: 'ser-1',
          seriesTitle: 'Series 1',
          chapterId: 'c-1',
          chapterNumber: 1,
          actionLabel: 'Mở',
          targetUrl: '/desk',
        },
      ],
    });

    renderOverview();

    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Trang làm được')).toBeInTheDocument();
    expect(screen.getByText('Cần sửa')).toBeInTheDocument();
    expect(screen.getByText('Chờ Editor duyệt')).toBeInTheDocument();
    expect(screen.getByText('Bản dịch đang làm')).toBeInTheDocument();
  });

  it('đang tải hoặc lỗi không hiện số 0 ở các KPI card mà hiển thị dấu gạch ngang (—)', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
      isLotsLoading: true,
      isEditionsLoading: true,
      kpis: {
        readyCount: 0,
        reworkCount: 0,
        reviewCount: 0,
        draftEditionsCount: 0,
      },
    });

    renderOverview();

    // 4 thẻ KPI đều hiển thị "—" thay vì số 0
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(4);
    dashes.forEach((el) => {
      expect(el).toHaveTextContent('—');
      expect(el).not.toHaveTextContent('0');
    });
  });

  it('phân nhóm việc theo hạn (Quá hạn, Trong 3 ngày tới...)', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
      todos: [
        {
          id: 'todo-overdue',
          level: 'bad',
          title: 'Sửa chữ gấp',
          description: 'Ch.1 · Tr.2',
          seriesId: 'ser-1',
          seriesTitle: 'Series A',
          chapterId: 'c-1',
          chapterNumber: 1,
          actionLabel: 'Mở',
          targetUrl: '/desk',
          dueInfo: {
            days: -2,
            formattedDate: '28/11',
            label: 'Quá hạn 2 ngày · 28/11',
            level: 'bad',
            groupKey: 'groupOverdue',
          },
        },
        {
          id: 'todo-in3days',
          level: 'warn',
          title: 'Đặt chữ hoàn thiện',
          description: 'Ch.1 · Tr.5',
          seriesId: 'ser-1',
          seriesTitle: 'Series A',
          chapterId: 'c-1',
          chapterNumber: 1,
          actionLabel: 'Làm tiếp',
          targetUrl: '/desk',
          dueInfo: {
            days: 2,
            formattedDate: '03/12',
            label: 'Còn 2 ngày · 03/12',
            level: 'warn',
            groupKey: 'groupIn3Days',
          },
        },
      ],
    });

    renderOverview();

    expect(screen.getByText('Quá hạn')).toBeInTheDocument();
    expect(screen.getByText('Trong 3 ngày tới')).toBeInTheDocument();
    expect(screen.getByText('Sửa chữ gấp')).toBeInTheDocument();
    expect(screen.getByText('Đặt chữ hoàn thiện')).toBeInTheDocument();
  });

  it('nút hành động là primary khi việc bad hoặc hạn ≤ 3 ngày, secondary khi còn nhiều ngày', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
      todos: [
        {
          id: 'todo-bad',
          level: 'bad',
          title: 'Việc cần sửa',
          description: 'Ch.1',
          seriesId: 'ser-1',
          seriesTitle: 'Series A',
          chapterId: 'c-1',
          chapterNumber: 1,
          actionLabel: 'Mở',
          targetUrl: '/desk',
          dueInfo: {
            days: 10,
            formattedDate: '11/12',
            label: 'Còn 10 ngày · 11/12',
            level: 'todo',
            groupKey: 'groupAfterWeek',
          },
        },
        {
          id: 'todo-normal',
          level: 'todo',
          title: 'Việc hạn xa',
          description: 'Ch.2',
          seriesId: 'ser-1',
          seriesTitle: 'Series A',
          chapterId: 'c-2',
          chapterNumber: 2,
          actionLabel: 'Bắt đầu',
          targetUrl: '/desk',
          dueInfo: {
            days: 14,
            formattedDate: '15/12',
            label: 'Còn 14 ngày · 15/12',
            level: 'todo',
            groupKey: 'groupAfterWeek',
          },
        },
      ],
    });

    renderOverview();

    const openButton = screen.getByRole('button', { name: 'Mở' });
    const startButton = screen.getByRole('button', { name: 'Bắt đầu' });

    // isPrimary = todo.level === 'bad' || todo.dueInfo.days <= 3
    // Button primary dùng variant='primary' có nền cam (bg-studio-accent-hover)
    expect(openButton.className).toMatch(/bg-studio-accent-hover/);
    // Button normal dùng secondary variant không có nền cam primary
    expect(startButton.className).not.toMatch(/bg-studio-accent-hover/);
  });

  it('hiển thị trạng thái rỗng khi "Bản dịch của bạn" không có việc', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
      editionTasks: [],
    });

    renderOverview();

    expect(screen.getByText('Chưa được giao bản dịch nào.')).toBeInTheDocument();
  });

  it('không có các nút quản trị và phân công của Producer', () => {
    vi.mocked(useLettererTodos).mockReturnValue({
      ...mockTodosResult,
    });

    renderOverview();

    expect(screen.queryByRole('button', { name: /Tạo series/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm chương/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Phân công/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cài đặt studio/i })).not.toBeInTheDocument();
  });
});
