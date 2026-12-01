import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { TranslationsTab } from './TranslationsTab';
import {
  chapterEditionService,
  type ChapterEditionDto,
  type TranslationWorkspaceDto,
} from '@/services/chapter-edition.service';
import { makeChapter, renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    getTranslationWorkspace: vi.fn(),
    reviewEdition: vi.fn(),
    fetchPageArtBlob: vi.fn(),
  },
}));

const edition = (
  overrides: Partial<ChapterEditionDto> & { languageCode: string },
): ChapterEditionDto => ({
  id: `ed-${overrides.languageCode}`,
  chapterId: 'ch-12',
  status: 'Draft',
  isPaid: false,
  priceVnd: 0,
  freePreviewPages: 0,
  version: 1,
  createdAt: '2026-11-20T00:00:00Z',
  ...overrides,
});

const workspace = (ed: ChapterEditionDto): TranslationWorkspaceDto => ({
  edition: ed,
  originalLanguage: 'vi',
  canEdit: false,
  pages: [
    {
      pageId: 'p-1',
      canEdit: true,
      pageNumber: 1,
      widthPx: 800,
      heightPx: 1200,
      warnings: [],
      untranslatedSourceElementIds: ['src-2'],
      sourceElements: [
        {
          elementId: 'src-1',
          elementType: 'Balloon',
          x: 10,
          y: 10,
          width: 100,
          height: 50,
          rotation: 0,
          zIndex: 1,
          text: 'Bão sắp tới rồi.',
        },
        {
          elementId: 'src-2',
          elementType: 'Balloon',
          x: 10,
          y: 100,
          width: 100,
          height: 50,
          rotation: 0,
          zIndex: 2,
          text: 'Chạy mau!',
        },
      ],
      elements: [
        {
          elementId: 'el-1',
          sourceElementId: 'src-1',
          elementType: 'Balloon',
          x: 10,
          y: 10,
          width: 100,
          height: 50,
          rotation: 0,
          zIndex: 1,
          text: 'The storm is coming.',
          isSourceChanged: false,
          version: 1,
        },
      ],
    },
  ],
});

const renderTab = (
  props: Partial<React.ComponentProps<typeof TranslationsTab>> = {},
  url = '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12&tab=translations',
) =>
  renderWithProviders(
    <TranslationsTab
      chapter={makeChapter({ id: 'ch-12', seriesId: 'ser-ksg', chapterNumber: 12 })}
      workspaceId='ws-1'
      originalLanguage='vi'
      releaseLanguages={['vi', 'en', 'ja']}
      isEditor
      {...props}
    />,
    { path: '/workspaces/:workspaceId/series/:seriesId/production', url },
  );

describe('E12 · TranslationsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockImplementation(
      async (_cid: string, lang: string) => workspace(edition({ languageCode: lang })),
    );
    vi.mocked(chapterEditionService.reviewEdition).mockResolvedValue(
      edition({ languageCode: 'en', status: 'EditorApproved' }),
    );
  });

  it('EmptyState 1: series chỉ một ngôn ngữ', () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'vi', status: 'Published' }),
    ]);
    renderTab({ releaseLanguages: ['vi'] });
    expect(screen.getByText(/^Series chỉ phát hành .+\.$/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duyệt bản dịch' })).not.toBeInTheDocument();
    expect(chapterEditionService.getChapterEditions).not.toHaveBeenCalled();
  });

  it('EmptyState 2: chưa có edition nào ngoài bản gốc', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'vi', status: 'Published' }),
    ]);
    renderTab();
    expect(await screen.findByText('Chưa có bản dịch cho Ch.12.')).toBeInTheDocument();
    expect(screen.getByText('Producer tạo bản dịch sau khi chốt chương.')).toBeInTheDocument();
  });

  it('EmptyState 3: bản dịch chưa có trang', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue({
      ...workspace(edition({ languageCode: 'en' })),
      pages: [],
    });
    renderTab();
    expect(await screen.findByText('Chưa có trang')).toBeInTheDocument();
  });

  it('mặc định chọn ngôn ngữ đang InReview đầu tiên và ghi ?lang=', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'ja', status: 'Draft' }),
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    expect(await screen.findByRole('button', { name: 'Duyệt bản dịch' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('lang=en'));
    expect(chapterEditionService.getTranslationWorkspace).toHaveBeenCalledWith('ch-12', 'en');
    expect(screen.getByText('· chờ bạn')).toBeInTheDocument();
  });

  it('Duyệt gửi reviewEdition với {action:"Approve"}', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt bản dịch' }));
    await waitFor(() =>
      expect(chapterEditionService.reviewEdition).toHaveBeenCalledWith('ch-12', 'en', {
        action: 'Approve',
        comment: undefined,
      }),
    );
  });

  it('Yêu cầu sửa bắt buộc lý do, rồi gửi {action:"RequestChange", comment}', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    const send = await screen.findByRole('button', { name: 'Gửi yêu cầu sửa' });
    fireEvent.click(send);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cần ghi bóng nào, sửa gì');
    expect(chapterEditionService.reviewEdition).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Bóng nào, sửa gì?'), {
      target: { value: '  Bóng 2 chưa dịch  ' },
    });
    fireEvent.click(send);
    await waitFor(() =>
      expect(chapterEditionService.reviewEdition).toHaveBeenCalledWith('ch-12', 'en', {
        action: 'RequestChange',
        comment: 'Bóng 2 chưa dịch',
      }),
    );
  });

  it('bản dịch không ở InReview: không có nút quyết định, chỉ dòng trạng thái', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'EditorApproved' }),
    ]);
    renderTab();
    expect(await screen.findAllByText('Đã duyệt · chờ phát hành')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Duyệt bản dịch' })).not.toBeInTheDocument();
    expect(screen.queryByText('Yêu cầu sửa chữ…')).not.toBeInTheDocument();
  });

  it('không phải Editor: không có nút quyết định dù InReview', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab({ isEditor: false });
    expect(await screen.findAllByText('Chờ bạn duyệt')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Duyệt bản dịch' })).not.toBeInTheDocument();
  });

  it('Bảng chữ: bóng chưa sửa hiện “— chưa sửa”; số bóng x/y', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    fireEvent.click(await screen.findByRole('tab', { name: 'Bảng chữ' }));
    expect(await screen.findByText('The storm is coming.')).toBeInTheDocument();
    expect(screen.getByText('— chưa sửa')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('đổi ngôn ngữ: page bị xoá khỏi URL (về trang 1)', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
      edition({ languageCode: 'ja', status: 'Draft' }),
    ]);

    renderTab(
      {},
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12&tab=translations&lang=en&page=2',
    );

    // Chờ bản dịch Tiếng Anh nạp xong hoàn toàn
    expect(await screen.findByText(/gốc Tiếng Việt → Tiếng Anh/)).toBeInTheDocument();

    // Tìm tab Tiếng Nhật
    const jaTab = screen.getByRole('tab', { name: /Tiếng Nhật|Japanese|ja/i });
    fireEvent.click(jaTab);

    // Sau khi đổi ngôn ngữ, lang=ja và page cũ (page=2) bị xoá khỏi URL
    await waitFor(() => {
      const locationText = screen.getByTestId('location').textContent ?? '';
      expect(locationText).toContain('lang=ja');
      expect(locationText).not.toContain('page=2');
    });
  });
});
