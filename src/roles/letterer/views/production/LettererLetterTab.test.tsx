import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LettererLetterTab } from './LettererLetterTab';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto, TaskGridStageDto, StageTaskDto } from '@/types';
import { useLettererChangeRequests } from '@/roles/letterer/hooks/useLettererChangeRequests';

vi.mock('@/roles/letterer/hooks/useLettererChangeRequests');
vi.mock('@/services/element.service', () => ({
  elementService: {
    fetchPageSnapshot: vi.fn(async (id: string) => ({
      elements: [
        {
          elementId: 'speech',
          scriptLineId: 'line-' + id.slice(-1),
          elementType: 'SPEECH_BALLOON',
          x: 10,
          y: 10,
          width: 100,
          height: 50,
        },
        ...['THOUGHT_BALLOON', 'NARRATION_BOX', 'SOUND_EFFECT', 'ARTWORK_LAYER'].map(
          (elementType) => ({
            elementType,
            elementId: elementType,
            scriptLineId:
              elementType === 'SOUND_EFFECT' ? 'sfx-' + id.slice(-1) : 'line-' + id.slice(-1),
            x: 1,
            y: 1,
            width: 50,
            height: 40,
          }),
        ),
      ],
    })),
  },
}));

vi.mock('@/shared/features/script-review/readMemberScript', () => ({
  memberScriptKey: () => ['member-script'],
  readMemberScriptLines: async () =>
    [1, 2].flatMap((pageNumber) => [
      { id: 'line-' + pageNumber, pageNumber, dialogueText: 'Xin chào' },
      { id: 'sfx-' + pageNumber, pageNumber, kind: 5, text: 'BÙM' },
    ]),
}));
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const makeStage = (over: Partial<TaskGridStageDto> = {}): TaskGridStageDto => ({
  id: 'stage-letter',
  name: 'Letter',
  stageOrder: 3,
  allowedRole: 'Letterer',
  isApprovalGate: true,
  granularity: 'Page',
  isEnabled: true,
  prerequisiteStageIds: [],
  ...over,
});

const makeTask = (over: Partial<StageTaskDto> = {}): StageTaskDto => ({
  id: 't-1',
  pipelineStageId: 'stage-letter',
  pageId: 'p-1',
  status: 'InProgress',
  assigneeUserId: 'user-me',
  isStartable: false,
  isInputOutdated: false,
  rowVersion: 1,
  ...over,
});

const defaultChapter: ChapterDto = {
  id: 'chap-1',
  seriesId: 'ser-1',
  chapterNumber: 5,
  title: 'Chương 5',
  status: 'InProduction',
  versionVector: 1,
  pagesCount: 10,
  createdAt: '2026-10-01T00:00:00Z',
};

const renderLetterTab = (props: Partial<React.ComponentProps<typeof LettererLetterTab>> = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LettererLetterTab
          chapter={defaultChapter}
          phase='production'
          workspaceId='ws-1'
          seriesId='ser-1'
          currentUserId='user-me'
          isMeLoading={false}
          isMeError={false}
          onRetryMe={vi.fn()}
          taskGrid={null}
          isTaskGridLoading={false}
          taskGridError={null}
          onRetryTaskGrid={vi.fn()}
          letterStageIds={['stage-letter']}
          onOpenLocTab={vi.fn()}
          backUrl='/back'
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('LettererLetterTab (L05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useLettererChangeRequests).mockReturnValue({
      items: [],
      query: { isLoading: false, isError: false, error: null, refetch: vi.fn() } as any,
      objectChangeRequest: vi.fn(),
      resolveChangeRequest: vi.fn(),
      refetch: vi.fn(),
    });
  });

  it('hiển thị trạng thái từng trang và giữ nút mở từng trang', async () => {
    const taskGrid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: [makeStage()],
      pages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
      ],
      tasks: [
        makeTask({ id: 't-1', pageId: 'p-1', status: 'InProgress' }),
        makeTask({ id: 't-2', pageId: 'p-2', status: 'Approved' }),
      ],
      lots: [],
    };

    renderLetterTab({ taskGrid });

    await waitFor(() => expect(screen.getAllByText('Đã đặt 2 bóng')).toHaveLength(2));
    expect(screen.getByText('Đang làm', { selector: 'li span' })).toBeInTheDocument();
    expect(screen.getByText('Đã duyệt', { selector: 'li span' })).toBeInTheDocument();
    expect(screen.queryByText('Cần sửa', { selector: 'li span' })).not.toBeInTheDocument();
    expect(screen.queryByText('Không có yêu cầu sửa.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trang 2 · Đã duyệt' }));
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('page=2'));
  });

  it('trang khoá không mở được (nút bị disabled)', () => {
    const taskGrid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: [makeStage()],
      pages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
      ],
      tasks: [
        makeTask({
          id: 't-1',
          pageId: 'p-1',
          status: 'Unassigned',
          isStartable: false, // chưa bắt đầu được -> locked
        }),
      ],
      lots: [],
    };

    renderLetterTab({ taskGrid });

    const lockedPageBtn = screen.getByRole('button', { name: /Trang 1/i });
    expect(lockedPageBtn).toBeDisabled();

    fireEvent.click(lockedPageBtn);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('ưu tiên trang Cần sửa (fix) > Đang làm (doing) > Làm được (ready) cho nút "Mở bàn chữ"', () => {
    const taskGrid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: [makeStage()],
      pages: [
        { id: 'p-2', pageNumber: 2 },
        { id: 'p-3', pageNumber: 3 },
        { id: 'p-5', pageNumber: 5 },
      ],
      tasks: [
        makeTask({
          id: 't-2',
          pageId: 'p-2',
          status: 'Assigned',
          isStartable: true, // ready ở trang 2
        }),
        makeTask({
          id: 't-3',
          pageId: 'p-3',
          status: 'InProgress',
          isStartable: false, // doing ở trang 3
        }),
        makeTask({
          id: 't-5',
          pageId: 'p-5',
          status: 'ReworkRequired',
          isStartable: false, // fix ở trang 5
        }),
      ],
      lots: [],
    };

    renderLetterTab({ taskGrid });

    // Ưu tiên cao nhất là trang 5 (fix)
    const openDeskBtn = screen.getByRole('button', { name: /Mở bàn chữ · Trang 5/i });
    expect(openDeskBtn).toBeInTheDocument();
    expect(screen.getByText('Chưa có ghi chú sửa từ Editor.')).toBeInTheDocument();

    fireEvent.click(openDeskBtn);
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('page=5'));
  });

  it('giai đoạn Hậu kỳ (postProduction) chuyển sang EmptyState và có nút xem tab Bản dịch', () => {
    const onOpenLocTab = vi.fn();

    renderLetterTab({
      phase: 'postProduction',
      onOpenLocTab,
    });

    expect(screen.getByText(/không còn ở giai đoạn đặt chữ/i)).toBeInTheDocument();

    const locTabBtn = screen.getByRole('button', { name: /Xem tab Bản dịch/i });
    expect(locTabBtn).toBeInTheDocument();

    fireEvent.click(locTabBtn);
    expect(onOpenLocTab).toHaveBeenCalled();
  });

  it('yêu cầu sửa V3 hiển thị nhận xét từ Editor', () => {
    vi.mocked(useLettererChangeRequests).mockReturnValue({
      items: [
        {
          key: 'cr-v3-1',
          kind: 'v3',
          pageNumber: 3,
          description: 'Cần phóng to font chữ thoại bóng 2 vì chữ bị tràn viền',
          state: 'open',
          isMine: true,
        },
      ],
      query: { isLoading: false, isError: false, error: null, refetch: vi.fn() } as any,
      objectChangeRequest: vi.fn(),
      resolveChangeRequest: vi.fn(),
      refetch: vi.fn(),
    });

    const taskGrid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: [makeStage()],
      pages: [{ id: 'p-3', pageNumber: 3 }],
      tasks: [
        makeTask({
          id: 't-3',
          pageId: 'p-3',
          status: 'ReworkRequired',
          isStartable: false,
        }),
      ],
      lots: [],
    };

    renderLetterTab({ taskGrid });

    expect(
      screen.getByText('Cần phóng to font chữ thoại bóng 2 vì chữ bị tràn viền'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tr\.3 · Chữ/i)).toBeInTheDocument();
  });
});
