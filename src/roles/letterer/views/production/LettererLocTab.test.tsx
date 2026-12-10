import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LettererLocTab } from './LettererLocTab';
import {
  chapterEditionService,
  type ChapterEditionDto,
  type EditionTaskDto,
} from '@/services/chapter-edition.service';
import type { ChapterDto } from '@/services/chapter.service';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    getEditionPages: vi.fn(),
    submitEditionPage: vi.fn(),
    recallEditionPage: vi.fn(),
  },
  EditionApiError: class EditionApiError extends Error {
    status: number;
    constructor(msg: string, status: number) {
      super(msg);
      this.status = status;
    }
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const defaultChapter: ChapterDto = {
  id: 'chap-1',
  seriesId: 'ser-1',
  chapterNumber: 3,
  title: 'Chương 3',
  status: 'InProduction',
  versionVector: 1,
  scenesCount: 1,
  pagesCount: 5,
  createdAt: '2026-10-01T00:00:00Z',
};

const renderLocTab = (props: Partial<React.ComponentProps<typeof LettererLocTab>> = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LettererLocTab
          chapter={defaultChapter}
          workspaceId='ws-1'
          seriesId='ser-1'
          myEditionTasks={[]}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('LettererLocTab (L06)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hiển thị EmptyState khi Letterer không được giao bản dịch nào', () => {
    renderLocTab({ myEditionTasks: [] });

    expect(screen.getByText('Bạn chưa được giao bản dịch nào ở Ch.3.')).toBeInTheDocument();
    expect(screen.getByText('Producer tạo bản dịch sau khi chốt chương.')).toBeInTheDocument();
  });

  it('hiển thị nút chính theo trạng thái ấn bản (Draft: Mở bàn dịch, Approved/InReview: Xem bản dịch)', async () => {
    const draftTask: EditionTaskDto = {
      editionId: 'ed-en',
      chapterId: 'chap-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 5,
      isLead: false,
      myPageNumbers: [],
    };

    const approvedTask: EditionTaskDto = {
      editionId: 'ed-ja',
      chapterId: 'chap-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'ja',
      originalLanguage: 'vi',
      status: 'Approved',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 5,
      isLead: false,
      myPageNumbers: [],
    };

    const mockEditions: ChapterEditionDto[] = [
      {
        id: 'ed-en',
        chapterId: 'chap-1',
        languageCode: 'en',
        status: 'Draft',
        lastReviewComment: null,
      } as any,
      {
        id: 'ed-ja',
        chapterId: 'chap-1',
        languageCode: 'ja',
        status: 'Approved',
        lastReviewComment: null,
      } as any,
    ];

    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue(mockEditions);
    vi.mocked(chapterEditionService.getEditionPages).mockImplementation(async (_, language) =>
      language === 'en'
        ? [
            {
              pageId: 'p1',
              pageNumber: 1,
              status: 'NotStarted',
              totalBalloons: 3,
              translatedBalloons: 0,
              hasHardOverflow: false,
              hasStaleBalloons: false,
              isGate2Approved: true,
              isLeadAssignee: true,
            },
            {
              pageId: 'p2',
              pageNumber: 2,
              status: 'ReworkRequired',
              totalBalloons: 2,
              translatedBalloons: 1,
              hasHardOverflow: false,
              hasStaleBalloons: false,
              isGate2Approved: true,
              isLeadAssignee: true,
            },
          ]
        : [],
    );

    renderLocTab({ myEditionTasks: [draftTask, approvedTask] });

    await waitFor(() => {
      expect(screen.getByText(/Mở bàn dịch/i)).toBeInTheDocument();
      expect(screen.getByText(/Xem bản dịch/i)).toBeInTheDocument();
    });

    const openDeskBtn = screen.getByRole('button', { name: /Mở bàn dịch/i });
    const viewDeskBtn = screen.getByRole('button', { name: /Xem bản dịch/i });

    // Draft có variant='primary' -> nền cam
    expect(openDeskBtn.className).toContain('bg-[var(--studio-action)]');
    // Approved có variant='secondary' -> không có nền cam
    expect(viewDeskBtn.className).not.toContain('bg-[var(--studio-action)]');
    await waitFor(() => expect(openDeskBtn).toHaveTextContent('Trang 2'));
    fireEvent.click(openDeskBtn);
    expect(mockNavigate).toHaveBeenLastCalledWith(
      expect.stringContaining('letterer/desk?chapter=chap-1&page=2&lang=en'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Trang 1' }));
    expect(mockNavigate).toHaveBeenLastCalledWith(
      expect.stringContaining('letterer/desk?chapter=chap-1&page=1&lang=en'),
    );
    expect(screen.getByText('Còn 3 câu chưa dịch')).toBeVisible();
  });

  it('hiển thị dải trang của tôi và nhãn phụ trách chính', async () => {
    const task: EditionTaskDto = {
      editionId: 'ed-en',
      chapterId: 'chap-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 8,
      isLead: true,
      myPageNumbers: [1, 2, 3, 7],
    };
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([]);

    renderLocTab({ myEditionTasks: [task] });

    expect(await screen.findByText('Trang của bạn: 1–3, 7')).toBeInTheDocument();
    expect(screen.getByText('Phụ trách chính')).toBeInTheDocument();
  });

  it('hiển thị đã chia hết trang khi người phụ trách chính không còn trang nào', async () => {
    const task: EditionTaskDto = {
      editionId: 'ed-en',
      chapterId: 'chap-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: null,
      pageCount: 8,
      isLead: true,
      myPageNumbers: [],
    };
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([]);

    renderLocTab({ myEditionTasks: [task] });

    expect(await screen.findByText('Đã chia hết trang cho người khác')).toBeInTheDocument();
  });

  it('hiển thị khối "Editor yêu cầu sửa" khi ấn bản Draft có lastReviewComment', async () => {
    const reworkTask: EditionTaskDto = {
      editionId: 'ed-en',
      chapterId: 'chap-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3',
      seriesId: 'ser-1',
      seriesTitle: 'Series 1',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      lastReviewComment: 'Bóng thoại trang 2 dịch sai nghĩa so với bản gốc',
      pageCount: 5,
      isLead: false,
      myPageNumbers: [],
    };

    const mockEditions: ChapterEditionDto[] = [
      {
        id: 'ed-en',
        chapterId: 'chap-1',
        languageCode: 'en',
        status: 'Draft',
        lastReviewComment: 'Bóng thoại trang 2 dịch sai nghĩa so với bản gốc',
      } as any,
    ];

    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue(mockEditions);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([]);

    renderLocTab({ myEditionTasks: [reworkTask] });

    await waitFor(() => {
      expect(screen.getAllByText('Editor yêu cầu sửa').length).toBeGreaterThanOrEqual(1);
    });

    expect(
      screen.getByText('Bóng thoại trang 2 dịch sai nghĩa so với bản gốc'),
    ).toBeInTheDocument();
  });
});
