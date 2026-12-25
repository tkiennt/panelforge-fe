import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PostProductionTab, type PostProductionTabProps } from './PostProductionTab';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { pageService } from '@/services/page.service';
import { previewLinkService } from '@/services/previewLink.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { exportService } from '@/services/export.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

const mockConfirm = vi.fn();

vi.mock('@/shared/context/ConfirmContext', () => ({
  useConfirm: () => mockConfirm,
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterLockGate: vi.fn(),
    approveChapter: vi.fn(),
    handOffChapter: vi.fn(),
    reopenChapter: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/previewLink.service', () => ({
  previewLinkService: {
    getPreviewLinks: vi.fn(),
    revokePreviewLink: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getPageArtUrl: vi.fn(),
    getChapterEditions: vi.fn(),
    handOverEdition: vi.fn(),
  },
}));

vi.mock('@/services/export.service', () => ({
  exportService: {
    getExports: vi.fn(),
    createExport: vi.fn(),
    cancelExport: vi.fn(),
    downloadExport: vi.fn(),
  },
}));

vi.mock('../../modals/PreviewLinksModal', () => ({
  PreviewLinksModal: () => null,
}));

describe('PostProductionTab (§3.11.7 & P16/P19)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    mockConfirm.mockResolvedValue(true);
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue([]);
    vi.mocked(previewLinkService.getPreviewLinks).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(exportService.getExports).mockResolvedValue([]);
    vi.mocked(chapterService.getChapterLockGate).mockResolvedValue({
      chapterId: 'chap-1',
      status: 'InProduction',
      canApprove: false,
      items: [],
    });
    vi.mocked(chapterService.approveChapter).mockResolvedValue({} as any);
    vi.mocked(chapterService.handOffChapter).mockResolvedValue({} as any);
    vi.mocked(chapterService.reopenChapter).mockResolvedValue({} as any);
    vi.mocked(previewLinkService.revokePreviewLink).mockResolvedValue({} as any);
  });

  const createChapterInfo = (
    overrides: Partial<ProducerChapterInfo> = {},
  ): ProducerChapterInfo => ({
    chapter: {
      id: 'chap-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Chương 1',
      status: 'InProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      pagesCount: 10,
      targetReleaseDate: '2026-12-10T00:00:00Z',
      ...(overrides.chapter || {}),
    },
    phase: 'postProduction',
    locked: false,
    prog: [100, 100, 50],
    pageCount: 10,
    targetReleaseDate: '2026-12-10T00:00:00Z',
    ...overrides,
  });

  const renderComponent = (props: Partial<PostProductionTabProps> = {}) => {
    const defaultProps: PostProductionTabProps = {
      chapterInfo: createChapterInfo(),
      seriesId: 'ser-1',
      onNavigateTab: vi.fn(),
      onOpenPage: vi.fn(),
      onShowToast: vi.fn(),
      ...props,
    };

    const utils = render(
      <QueryClientProvider client={queryClient}>
        <PostProductionTab {...defaultProps} />
      </QueryClientProvider>,
    );

    return { ...utils, props: defaultProps };
  };

  describe('chưa tới hậu kỳ', () => {
    it('giai đoạn Tiền SX: hiện câu chưa bắt đầu sản xuất và nút Xem tiền sản xuất', () => {
      const onNavigateTab = vi.fn();
      const chapterInfo = createChapterInfo({
        phase: 'preProduction',
        locked: false,
        prog: [20, 0, 0],
      });

      renderComponent({ chapterInfo, onNavigateTab });

      expect(screen.getByText('Ch.1 chưa tới hậu kỳ — chưa bắt đầu sản xuất.')).toBeInTheDocument();

      const btn = screen.getByRole('button', { name: 'Xem tiền kỳ' });
      expect(btn).toBeInTheDocument();
      fireEvent.click(btn);
      expect(onNavigateTab).toHaveBeenCalledWith('pre');
    });

    it('giai đoạn Sản xuất: hiện tiến độ các trang và nút Xem bảng việc', async () => {
      const onNavigateTab = vi.fn();
      const chapterInfo = createChapterInfo({
        phase: 'production',
        locked: false,
        prog: [100, 50, 0],
      });

      vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
        chapterId: 'chap-1',
        stages: [
          {
            id: 'stg-1',
            name: 'Đi nét',
            stageOrder: 1,
            isApprovalGate: false,
            granularity: 'Page',
            isEnabled: true,
            prerequisiteStageIds: [],
          },
        ],
        pages: [
          { id: 'p-1', pageNumber: 1 },
          { id: 'p-2', pageNumber: 2 },
        ],
        lots: [],
        tasks: [
          {
            id: 't-1',
            pageId: 'p-1',
            pipelineStageId: 'stg-1',
            status: 'Approved',
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't-2',
            pageId: 'p-2',
            pipelineStageId: 'stg-1',
            status: 'InProgress',
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
        ],
      });

      renderComponent({ chapterInfo, onNavigateTab });

      await waitFor(() => {
        expect(
          screen.getByText('Ch.1 chưa tới hậu kỳ — 1/2 trang đã xong mọi công đoạn.'),
        ).toBeInTheDocument();
      });

      const btn = screen.getByRole('button', { name: 'Xem bảng việc' });
      expect(btn).toBeInTheDocument();
      fireEvent.click(btn);
      expect(onNavigateTab).toHaveBeenCalledWith('grid');
    });
  });

  describe('chưa chốt', () => {
    it('nút Chốt bị disabled khi canApprove=false', async () => {
      vi.mocked(chapterService.getChapterLockGate).mockResolvedValue({
        chapterId: 'chap-1',
        status: 'InProduction',
        canApprove: false,
        items: [
          {
            code: 'OPEN_CHANGE_REQUESTS',
            message: 'Còn 1 yêu cầu sửa',
            count: 1,
            blocking: true,
          },
        ],
      });

      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: false }),
      });

      const lockBtn = await screen.findByRole('button', { name: 'Chốt chương' });
      expect(lockBtn).toBeDisabled();

      fireEvent.click(lockBtn);
      expect(chapterService.approveChapter).not.toHaveBeenCalled();
    });

    it('PG-4: số trang lệch mục tiêu thì cảnh báo mà vẫn chốt được', async () => {
      vi.mocked(chapterService.getChapterLockGate).mockResolvedValue({
        chapterId: 'chap-1',
        status: 'InProduction',
        canApprove: true,
        items: [
          { code: 'PAGE_COUNT_OFF_TARGET', blocking: false, count: 10, message: 'lệch số trang' },
        ],
      });
      const info = createChapterInfo({ phase: 'postProduction', locked: false });
      renderComponent({
        chapterInfo: { ...info, chapter: { ...info.chapter, targetPageCount: 20 } },
      });

      expect(await screen.findByTestId('gate3-page-count-warning')).toHaveTextContent(
        'Chương có 10 trang, mục tiêu 20 trang.',
      );
      expect(screen.getByRole('button', { name: 'Chốt chương' })).toBeEnabled();
    });

    it('nút Chốt bấm được và gọi approveChapter khi canApprove=true', async () => {
      vi.mocked(chapterService.getChapterLockGate).mockResolvedValue({
        chapterId: 'chap-1',
        status: 'InProduction',
        canApprove: true,
        items: [],
      });

      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: false }),
      });

      const lockBtn = await screen.findByRole('button', { name: 'Chốt chương' });
      await waitFor(() => {
        expect(lockBtn).toBeEnabled();
      });

      fireEvent.click(lockBtn);

      await waitFor(() => {
        expect(mockConfirm).toHaveBeenCalled();
        expect(chapterService.approveChapter).toHaveBeenCalledWith('chap-1');
      });
    });
  });

  describe('đã chốt', () => {
    it('nút Bàn giao Publisher gọi handOffChapter sau khi xác nhận', async () => {
      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: true }),
      });

      const handOffBtn = await screen.findByRole('button', { name: 'Bàn giao' });
      expect(handOffBtn).toBeInTheDocument();

      fireEvent.click(handOffBtn);

      await waitFor(() => {
        expect(mockConfirm).toHaveBeenCalled();
        expect(chapterService.handOffChapter).toHaveBeenCalledWith('chap-1');
      });
    });

    it('bàn giao từng ấn bản dịch và hiện lý do Publisher trả lại (IMP-6.1/6.2)', async () => {
      const base = {
        chapterId: 'chap-1',
        isPaid: false,
        priceVnd: 0,
        freePreviewPages: 0,
        version: 1,
        createdAt: '2026-12-01T00:00:00Z',
        isOpened: true,
      };
      vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
        { ...base, id: 'ed-vi', languageCode: 'vi', status: 'Approved', isOriginal: true },
        {
          ...base,
          id: 'ed-en',
          languageCode: 'en',
          status: 'Approved',
          sentBackAt: '2026-12-02T00:00:00Z',
          sendBackReason: 'Sai tên riêng',
        },
      ]);
      vi.mocked(chapterEditionService.handOverEdition).mockResolvedValue({
        ...base,
        id: 'ed-en',
        languageCode: 'en',
        status: 'Approved',
        isHandedOver: true,
      });
      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: true }),
      });

      fireEvent.click(await screen.findByTestId('post-edition-tab-en'));
      expect(await screen.findByTestId('edition-sendback-reason-en')).toHaveTextContent(
        'Sai tên riêng',
      );
      fireEvent.click(screen.getByTestId('post-edition-handover-en'));

      await waitFor(() =>
        expect(chapterEditionService.handOverEdition).toHaveBeenCalledWith('chap-1', 'en'),
      );
      expect(chapterService.handOffChapter).not.toHaveBeenCalled();
    });

    it('Huỷ chốt không có lý do thì không gọi reopenChapter', async () => {
      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: true }),
      });

      const unlockBtn = await screen.findByRole('button', { name: 'Huỷ chốt' });
      fireEvent.click(unlockBtn);

      // ReasonForm appears
      const submitUnlockBtn = screen.getByRole('button', { name: 'Huỷ chốt' });
      expect(submitUnlockBtn).toBeDisabled();

      fireEvent.click(submitUnlockBtn);
      expect(chapterService.reopenChapter).not.toHaveBeenCalled();

      // If user inputs reason, it calls reopenChapter
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: 'Cần sửa đổi trang 3' } });
      expect(submitUnlockBtn).toBeEnabled();

      fireEvent.click(submitUnlockBtn);
      await waitFor(() => {
        expect(chapterService.reopenChapter).toHaveBeenCalledWith('chap-1', 'Cần sửa đổi trang 3');
      });
    });
  });

  describe('đã phát hành', () => {
    it('hiện trạng thái đã bàn giao và không còn nút Chốt / Bàn giao', () => {
      renderComponent({
        chapterInfo: createChapterInfo({
          phase: 'published',
          locked: true,
          chapter: {
            id: 'chap-1',
            seriesId: 'ser-1',
            chapterNumber: 1,
            title: 'Chương 1',
            status: 'HandedOffAndPublished',
            versionVector: 1,
            createdAt: '2026-11-20T00:00:00Z',
            pagesCount: 10,
            handedOffAt: '2026-11-25T10:00:00Z',
          },
        }),
      });

      expect(screen.getByText('Đã bàn giao')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Chốt chương' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Bàn giao' })).not.toBeInTheDocument();
    });
  });

  describe('link xem trước', () => {
    it('Thu hồi phải qua xác nhận rồi mới gọi service thu hồi', async () => {
      vi.mocked(previewLinkService.getPreviewLinks).mockResolvedValue([
        {
          id: 'link-123',
          chapterId: 'chap-1',
          recipientEmail: 'partner@example.com',
          status: 'Active',
          expiresAt: '2026-12-30T00:00:00Z',
          accessCount: 5,
        } as any,
      ]);

      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: false }),
      });

      const revokeBtn = await screen.findByRole('button', { name: 'Thu hồi' });
      expect(revokeBtn).toBeInTheDocument();

      // Case 1: user cancels confirm -> no service call
      mockConfirm.mockResolvedValueOnce(false);
      fireEvent.click(revokeBtn);

      await waitFor(() => {
        expect(mockConfirm).toHaveBeenCalled();
      });
      expect(previewLinkService.revokePreviewLink).not.toHaveBeenCalled();

      // Case 2: user accepts confirm -> calls revokePreviewLink
      mockConfirm.mockResolvedValueOnce(true);
      fireEvent.click(revokeBtn);

      await waitFor(() => {
        expect(previewLinkService.revokePreviewLink).toHaveBeenCalledWith('chap-1', 'link-123');
      });
    });
  });

  describe('Cờ AI trước khi phát hành (TASK-425.10)', () => {
    it('hiển thị tóm tắt cờ AI và nhãn AI trên trang có hasAiInFinal / hasUneditedAi', async () => {
      vi.mocked(pageService.getPagesByChapter).mockResolvedValue([
        {
          id: 'p-1',
          chapterId: 'chap-1',
          pageNumber: 1,
          layoutFormat: 'Page',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 300,
          elementsCount: 0,
          hasAiInFinal: true,
          hasUneditedAi: true,
        },
        {
          id: 'p-2',
          chapterId: 'chap-1',
          pageNumber: 2,
          layoutFormat: 'Page',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 300,
          elementsCount: 0,
          hasAiInFinal: false,
          hasUneditedAi: false,
        },
      ]);

      renderComponent({
        chapterInfo: createChapterInfo({ phase: 'postProduction', locked: false, pageCount: 2 }),
      });

      expect(await screen.findByTestId('post-tab-ai-flags-summary')).toBeInTheDocument();
      expect(screen.getByTestId('post-page-ai-chip-1')).toBeInTheDocument();
      expect(screen.queryByTestId('post-page-ai-chip-2')).not.toBeInTheDocument();
    });
  });
});
