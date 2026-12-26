import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { TranslationsTab } from './TranslationsTab';
import { applySfxView, type TextBox } from './translationSfxView';
import {
  chapterEditionService,
  type ChapterEditionDto,
  type TranslationWorkspaceDto,
  type PageTranslationStatusDto,
} from '@/services/chapter-edition.service';
import { makeChapter, renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    getTranslationWorkspace: vi.fn(),
    getEditionPages: vi.fn(),
    reviewEditionPage: vi.fn(),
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
      currentUserId='editor-1'
      isEditor
      {...props}
    />,
    { path: '/workspaces/:workspaceId/series/:seriesId/production', url },
  );

const reviewPage = (
  status: PageTranslationStatusDto['status'],
  submittedByUserId = 'letterer-1',
): PageTranslationStatusDto => ({
  pageId: 'p-1',
  pageNumber: 1,
  status,
  submittedByUserId,
  submittedByName: 'Letterer',
  translatedBalloons: 2,
  totalBalloons: 2,
  isGate2Approved: false,
  hasStaleBalloons: false,
  hasHardOverflow: false,
  isLeadAssignee: true,
});
describe('E12 · TranslationsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockImplementation(
      async (_cid: string, lang: string) => workspace(edition({ languageCode: lang })),
    );
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([reviewPage('Submitted')]);
    vi.mocked(chapterEditionService.reviewEditionPage).mockResolvedValue(undefined);
  });

  it('EmptyState 1: series chỉ một ngôn ngữ', () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'vi', status: 'Published' }),
    ]);
    renderTab({ releaseLanguages: ['vi'] });
    expect(screen.getByText(/^Series chỉ phát hành .+\.$/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duyệt trang' })).not.toBeInTheDocument();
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
    expect(await screen.findByRole('button', { name: 'Duyệt trang' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('lang=en'));
    expect(chapterEditionService.getTranslationWorkspace).toHaveBeenCalledWith('ch-12', 'en');
    // Tab đang chọn không lặp lại trạng thái đã có ở cột duyệt.
    expect(screen.queryByText(/· chờ bạn/)).not.toBeInTheDocument();
    expect(screen.getByText('Chờ bạn duyệt')).toBeInTheDocument();
  });

  it('Duyệt gửi reviewEdition với {action:"Approve"}', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt trang' }));
    await waitFor(() =>
      expect(chapterEditionService.reviewEditionPage).toHaveBeenCalledWith('ch-12', 'en', 'p-1', {
        action: 'Approve',
        note: undefined,
      }),
    );
  });

  it('IMP-8.5: yêu cầu sửa cần chọn bóng và nhận xét từng bóng, rồi gửi balloons', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    const send = await screen.findByRole('button', { name: 'Yêu cầu sửa', hidden: true });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription('Chọn ít nhất một bóng cần sửa.');

    // Bóng 2 chưa dịch: bấm thẳng trên ảnh để chọn.
    fireEvent.click(screen.getByRole('button', { name: 'Bóng 2', pressed: false }));
    expect(screen.getByRole('checkbox', { name: 'Bóng 2', hidden: true })).toBeChecked();
    const sendOne = screen.getByRole('button', { name: 'Yêu cầu sửa 1 bóng', hidden: true });
    expect(sendOne).toBeDisabled();
    expect(sendOne).toHaveAccessibleDescription('Còn 1 bóng chưa có nhận xét.');

    fireEvent.change(screen.getByRole('textbox', { name: 'Nhận xét cho bóng 2', hidden: true }), {
      target: { value: '  Câu này chưa dịch  ' },
    });
    expect(sendOne).toBeEnabled();
    fireEvent.click(sendOne);
    await waitFor(() =>
      expect(chapterEditionService.reviewEditionPage).toHaveBeenCalledWith('ch-12', 'en', 'p-1', {
        action: 'ReworkRequired',
        note: undefined,
        balloons: [
          {
            pageId: 'p-1',
            elementId: null,
            sourceElementId: 'src-2',
            comment: 'Câu này chưa dịch',
          },
        ],
      }),
    );
  });

  it('IMP-8.5: chọn bóng đã dịch gửi elementId, kèm nhận xét chung', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Bóng 1', hidden: true }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Nhận xét cho bóng 1', hidden: true }), {
      target: { value: 'Dịch sát hơn' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ghi chú chung cho cả trang'), {
      target: { value: 'Soát lại giọng nhân vật' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu sửa 1 bóng', hidden: true }));
    await waitFor(() =>
      expect(chapterEditionService.reviewEditionPage).toHaveBeenCalledWith('ch-12', 'en', 'p-1', {
        action: 'ReworkRequired',
        note: 'Soát lại giọng nhân vật',
        balloons: [
          { pageId: 'p-1', elementId: 'el-1', sourceElementId: null, comment: 'Dịch sát hơn' },
        ],
      }),
    );
  });

  it('trang đã duyệt chỉ hiện trạng thái', async () => {
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValueOnce([
      reviewPage('Approved'),
    ]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'EditorApproved' }),
    ]);
    renderTab();
    expect(await screen.findAllByText('Đã duyệt · chờ phát hành')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Duyệt trang' })).not.toBeInTheDocument();
    expect(screen.queryByText('Yêu cầu sửa chữ…')).not.toBeInTheDocument();
  });

  it('không phải Editor: không có nút quyết định dù InReview', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab({ isEditor: false });
    expect(await screen.findAllByText('Chờ bạn duyệt')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Duyệt trang' })).not.toBeInTheDocument();
  });

  it('khóa tự duyệt khi người nộp chính là Editor hiện tại', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValueOnce([
      reviewPage('Submitted', 'editor-1'),
    ]);
    renderTab();
    expect(await screen.findByText('Bạn không thể tự duyệt trang này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duyệt trang' })).not.toBeInTheDocument();
  });
  it('Bảng chữ: bóng chưa sửa hiện “— chưa sửa”; số bóng x/y', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    renderTab();
    fireEvent.click(await screen.findByRole('tab', { name: 'Bảng chữ' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('The storm is coming.')).toBeInTheDocument();
    expect(within(table).getByText('— chưa sửa')).toBeInTheDocument();
    expect(screen.getByText(/1\/2/)).toBeInTheDocument();
  });

  it.each(['', '   '])(
    'bóng có bản dịch trống %j chỉ chọn một lần và gửi elementId',
    async (text) => {
      const en = edition({ languageCode: 'en', status: 'InReview' });
      const data = workspace(en);
      data.pages[0].untranslatedSourceElementIds = [];
      data.pages[0].elements[0].text = text;
      vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([en]);
      vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValueOnce(data);
      renderTab();
      expect(await screen.findByText(/0\/2/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '1' })).toHaveClass('border-b-studio-accent');
      const fix = await screen.findByTestId('translation-balloon-fix');
      expect(within(fix).getAllByRole('checkbox', { hidden: true })).toHaveLength(2);
      expect(within(fix).getAllByText('chưa dịch')).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Bóng 1' }));
      expect(within(fix).getByRole('checkbox', { name: 'Bóng 1', hidden: true })).toBeChecked();
      fireEvent.change(
        within(fix).getByRole('textbox', { name: 'Nhận xét cho bóng 1', hidden: true }),
        { target: { value: 'Dịch câu này' } },
      );
      fireEvent.click(
        within(fix).getByRole('button', { name: 'Yêu cầu sửa 1 bóng', hidden: true }),
      );
      await waitFor(() =>
        expect(chapterEditionService.reviewEditionPage).toHaveBeenCalledWith('ch-12', 'en', 'p-1', {
          action: 'ReworkRequired',
          note: undefined,
          balloons: [
            { pageId: 'p-1', elementId: 'el-1', sourceElementId: null, comment: 'Dịch câu này' },
          ],
        }),
      );
    },
  );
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

describe('E12 · chế độ xem SFX (TASK-14.1)', () => {
  const box = (id: string, elementType: string, extra: Partial<TextBox> = {}): TextBox => ({
    id,
    elementType,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    text: id,
    rotation: 0,
    zIndex: 1,
    ...extra,
  });
  const source = [box('s-talk', 'SPEECH_BALLOON'), box('s-sfx', 'SOUND_EFFECT', { pickKey: 'k' })];
  const target = [box('t-talk', 'SPEECH_BALLOON'), box('t-sfx', 'SOUND_EFFECT')];

  it('Dịch: giữ nguyên lớp bản dịch', () => {
    expect(applySfxView(source, target, 'translated')).toEqual({ boxes: target, underlay: [] });
  });

  it('Gốc: SFX gốc thay SFX dịch, thoại dịch giữ nguyên, không chọn được SFX gốc', () => {
    const view = applySfxView(source, target, 'original');
    expect(view.boxes.map((b) => b.id)).toEqual(['t-talk', 's-sfx']);
    expect(view.boxes[1].pickKey).toBeUndefined();
    expect(view.underlay).toEqual([]);
  });

  it('Song song: SFX gốc nằm dưới, bản dịch đủ cả SFX', () => {
    const view = applySfxView(source, target, 'overlay');
    expect(view.boxes).toEqual(target);
    expect(view.underlay.map((b) => b.id)).toEqual(['s-sfx']);
  });

  it('chỉ hiện thanh chế độ xem khi trang có SFX, chuyển chế độ đổi trạng thái chọn', async () => {
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([reviewPage('Submitted')]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    const ws = workspace(edition({ languageCode: 'en' }));
    ws.pages[0].sourceElements.push({
      elementId: 'src-sfx',
      elementType: 'SOUND_EFFECT',
      x: 200,
      y: 200,
      width: 120,
      height: 80,
      rotation: -10,
      zIndex: 3,
      text: 'RẦM',
    });
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue(ws);
    renderTab();

    const group = await screen.findByRole('radiogroup', { name: 'Chế độ xem SFX' });
    const translated = within(group).getByRole('radio', { name: 'Dịch' });
    const overlay = within(group).getByRole('radio', { name: 'Gốc dưới bản dịch' });
    expect(translated).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(overlay);
    expect(overlay).toHaveAttribute('aria-checked', 'true');
    expect(translated).toHaveAttribute('aria-checked', 'false');
  });

  it('trang không có SFX thì không có thanh chế độ xem', async () => {
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([reviewPage('Submitted')]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      edition({ languageCode: 'en', status: 'InReview' }),
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue(
      workspace(edition({ languageCode: 'en' })),
    );
    renderTab();
    await screen.findByRole('button', { name: '1' });
    expect(screen.queryByRole('radiogroup', { name: 'Chế độ xem SFX' })).not.toBeInTheDocument();
  });
});
