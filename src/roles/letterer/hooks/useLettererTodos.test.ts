import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLettererTodos, isLettererLot, computeDueInfo } from './useLettererTodos';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getMyTaskLots: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getMyEditionTasks: vi.fn(),
  },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
};

describe('useLettererTodos (L01 §2.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isLettererLot nhận diện đúng vai trò LETTERER hoặc công đoạn Chữ', () => {
    expect(isLettererLot({ assignedRole: 'LETTERER', stageName: 'Giai đoạn 1' })).toBe(true);
    expect(isLettererLot({ assignedRole: 'ARTIST', stageName: 'Đặt chữ thoại' })).toBe(true);
    expect(isLettererLot({ assignedRole: 'ARTIST', stageName: 'Lettering stage' })).toBe(true);
    expect(isLettererLot({ assignedRole: 'ARTIST', stageName: 'Vẽ nét phác thảo' })).toBe(false);
  });

  it('gom ô theo trạng thái và định dạng dải trang "Tr.3–5, 9"', async () => {
    const mockLot: MyTaskLotDto = {
      id: 'lot-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series A',
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Chương 1',
      pipelineStageId: 'stage-1',
      stageName: 'Đặt chữ',
      stageOrder: 1,
      assignedRole: 'LETTERER',
      dueDate: '2026-12-05T00:00:00Z',
      isOverdue: false,
      status: 'Active',
      tasks: [
        { id: 't-3', pageNumber: 3, status: 'InProgress', isStartable: false } as any,
        { id: 't-4', pageNumber: 4, status: 'InProgress', isStartable: false } as any,
        { id: 't-5', pageNumber: 5, status: 'InProgress', isStartable: false } as any,
        { id: 't-9', pageNumber: 9, status: 'InProgress', isStartable: false } as any,
      ],
    };

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([mockLot]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);

    const { result } = renderHook(() => useLettererTodos('ws-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.todos).toHaveLength(1);
    const todo = result.current.todos[0];
    expect(todo.level).toBe('warn');
    expect(todo.pages).toEqual([3, 4, 5, 9]);
    expect(todo.description).toContain('Tr.3–5, 9');
    expect(todo.pageNumber).toBe(3);
    expect(result.current.kpis.readyCount).toBe(4);
  });

  it('sắp hạn gần nhất trước, cùng hạn thì bad < warn < todo', async () => {
    const lotDueSoonWarn: MyTaskLotDto = {
      id: 'due-today-warn',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: new Date(Date.now() + 86400000).toISOString(), // ngày mai
      status: 'InProgress',
      tasks: [{ id: 't-1', pageNumber: 1, status: 'InProgress', isStartable: false } as any],
    } as any;

    const lotDueSoonBad: MyTaskLotDto = {
      id: 'due-today-bad',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: new Date(Date.now() + 86400000).toISOString(), // cùng ngày mai
      status: 'InProgress',
      tasks: [{ id: 't-2', pageNumber: 2, status: 'ReworkRequired', isStartable: false } as any],
    } as any;

    const lotDueSoonTodo: MyTaskLotDto = {
      id: 'due-today-todo',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: new Date(Date.now() + 86400000).toISOString(), // cùng ngày mai
      status: 'InProgress',
      tasks: [{ id: 't-3', pageNumber: 3, status: 'Assigned', isStartable: true } as any],
    } as any;

    const lotDueLate: MyTaskLotDto = {
      id: 'due-late',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-2',
      chapterNumber: 2,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: new Date(Date.now() + 5 * 86400000).toISOString(), // 5 ngày sau
      status: 'InProgress',
      tasks: [{ id: 't-4', pageNumber: 1, status: 'ReworkRequired', isStartable: false } as any],
    } as any;

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      lotDueLate,
      lotDueSoonTodo,
      lotDueSoonWarn,
      lotDueSoonBad,
    ]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);

    const { result } = renderHook(() => useLettererTodos('ws-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const todos = result.current.todos;
    expect(todos).toHaveLength(4);

    // Cùng hạn ngày mai: bad xếp trước warn, warn xếp trước todo
    expect(todos[0].id).toBe('lot-due-today-bad-rework');
    expect(todos[0].level).toBe('bad');
    expect(todos[1].id).toBe('lot-due-today-warn-inprogress');
    expect(todos[1].level).toBe('warn');
    expect(todos[2].id).toBe('lot-due-today-todo-ready');
    expect(todos[2].level).toBe('todo');

    // Hạn xa hơn xếp sau
    expect(todos[3].id).toBe('lot-due-late-rework');
  });

  it('edition không có hạn được xếp cuối cùng', async () => {
    const lotWithDue: MyTaskLotDto = {
      id: 'lot-1',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: new Date(Date.now() + 2 * 86400000).toISOString(),
      status: 'InProgress',
      tasks: [{ id: 't-1', pageNumber: 1, status: 'InProgress', isStartable: false } as any],
    } as any;

    const editionNoDue: EditionTaskDto = {
      editionId: 'ed-1',
      chapterId: 'chap-2',
      chapterNumber: 2,
      chapterTitle: 'Chương 2',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 20,
      isLead: false,
      myPageNumbers: [],
    };

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([lotWithDue]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([editionNoDue]);

    const { result } = renderHook(() => useLettererTodos('ws-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.todos).toHaveLength(2);
    expect(result.current.todos[0].id).toBe('lot-lot-1-inprogress');
    expect(result.current.todos[1].id).toBe('ed-ed-1-draft');
    expect(result.current.todos[1].dueInfo).toBeNull();
  });

  it('lọc đúng tasks và editions theo workspaceId', async () => {
    const lotWs1: MyTaskLotDto = {
      id: 'lot-ws-1',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      stageName: 'Lettering',
      assignedRole: 'LETTERER',
      dueDate: null,
      status: 'InProgress',
      tasks: [{ id: 't-1', pageNumber: 1, status: 'InProgress', isStartable: false } as any],
    } as any;

    const editionWs1: EditionTaskDto = {
      editionId: 'ed-ws-1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Chương 1',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 15,
      isLead: false,
      myPageNumbers: [],
    };

    const editionWsOther: EditionTaskDto = {
      editionId: 'ed-ws-2',
      chapterId: 'chap-9',
      chapterNumber: 9,
      chapterTitle: 'Chương 9',
      seriesId: 'ser-2',
      seriesTitle: 'Series 2',
      workspaceId: 'ws-other',
      languageCode: 'ja',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 18,
      isLead: false,
      myPageNumbers: [],
    };

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([lotWs1]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([
      editionWs1,
      editionWsOther,
    ]);

    const { result } = renderHook(() => useLettererTodos('ws-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(assignmentService.getMyTaskLots).toHaveBeenCalledWith('ws-1', {
      includeCompleted: false,
    });
    expect(result.current.editionTasks).toHaveLength(1);
    expect(result.current.editionTasks[0].editionId).toBe('ed-ws-1');
    expect(result.current.todos.some((t) => t.id === 'ed-ed-ws-2-draft')).toBe(false);
  });
});
