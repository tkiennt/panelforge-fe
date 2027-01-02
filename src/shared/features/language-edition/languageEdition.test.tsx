import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { openComboboxOptions, pickComboboxOption } from '@/test/combobox';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChapterLanguageEditions } from './ChapterLanguageEditions';
import { TranslationDeskView } from './TranslationDeskView';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { seriesWorkService } from '@/services/seriesWork.service';
import { bibleService } from '@/services/bible.service';

vi.mock('@/services/bible.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/bible.service')>();
  return {
    ...actual,
    bibleService: {
      ...actual.bibleService,
      getGlossary: vi.fn(),
      upsertGlossaryTerm: vi.fn(),
      deleteGlossaryTerm: vi.fn(),
    },
  };
});

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    openEdition: vi.fn(),
    assignEdition: vi.fn(),
    approveEdition: vi.fn(),
    reopenEdition: vi.fn(),
    getTranslationWorkspace: vi.fn(),
    getPageArtUrl: vi.fn(),
    saveTranslationElement: vi.fn(),
    removeTranslationElement: vi.fn(),
    handOverEdition: vi.fn(),
  },
}));
vi.mock('@/services/seriesWork.service', () => ({
  seriesWorkService: { getAssignableMembers: vi.fn() },
}));
vi.mock('@/services/translation.service', () => ({
  isAutoTranslateSupportedPair: () => true,
  translateText: vi.fn(),
}));

const svc = chapterEditionService as unknown as Record<string, ReturnType<typeof vi.fn>>;

const edition = (over: Record<string, unknown> = {}) => ({
  id: 'ed-en',
  chapterId: 'c1',
  languageCode: 'en',
  status: 'Draft',
  isOpened: false,
  version: 0,
  createdAt: '2026-11-29T00:00:00Z',
  isPaid: false,
  priceVnd: 0,
  freePreviewPages: 0,
  ...over,
});

const renderTabs = (chapterStatus: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <ChapterLanguageEditions
          workspaceId='w1'
          seriesId='s1'
          chapter={{ id: 'c1', chapterNumber: 1, status: chapterStatus } as any}
          originalLanguage='vi'
          selectedLang='en'
          onSelectLang={vi.fn()}
          isProducer
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('ChapterLanguageEditions (BR-34)', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['InProduction', 'ChapterApproved'])(
    'opens an edition for the selected Letterer while %s',
    async (status) => {
      svc.getChapterEditions.mockResolvedValue([
        edition({ languageCode: 'vi', status: 'Approved' }),
        edition(),
      ]);
      svc.openEdition.mockResolvedValue(edition({ isOpened: true }));
      vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([
        {
          userId: 'u-letter',
          displayName: 'Linh',
          heldWorkTypes: [],
          openTaskCount: 0,
          isEligible: true,
          blockedReason: null,
        },
      ]);
      renderTabs(status);

      fireEvent.click(await screen.findByTestId('edition-open-btn'));
      const input = await screen.findByTestId('edition-assignee-select');
      await waitFor(async () => expect(await openComboboxOptions(input)).toHaveLength(1));
      await pickComboboxOption(input, 'Linh');
      fireEvent.click(screen.getByTestId('edition-assign-confirm'));

      await waitFor(() =>
        expect(svc.openEdition).toHaveBeenCalledWith('c1', 'en', 'u-letter', null),
      );
    },
  );

  it('sends the chosen due date as the end of that local day', async () => {
    svc.getChapterEditions.mockResolvedValue([
      edition({ languageCode: 'vi', status: 'Approved' }),
      edition(),
    ]);
    svc.openEdition.mockResolvedValue(edition({ isOpened: true }));
    vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([
      {
        userId: 'u-letter',
        displayName: 'Linh',
        heldWorkTypes: [],
        openTaskCount: 0,
        isEligible: true,
        blockedReason: null,
      },
    ]);
    renderTabs('ChapterApproved');

    fireEvent.click(await screen.findByTestId('edition-open-btn'));
    const input = await screen.findByTestId('edition-assignee-select');
    await waitFor(async () => expect(await openComboboxOptions(input)).toHaveLength(1));
    await pickComboboxOption(input, 'Linh');
    fireEvent.change(screen.getByTestId('edition-due-input'), { target: { value: '2099-12-20' } });
    fireEvent.click(screen.getByTestId('edition-assign-confirm'));

    await waitFor(() =>
      expect(svc.openEdition).toHaveBeenCalledWith(
        'c1',
        'en',
        'u-letter',
        new Date('2099-12-20T23:59:59').toISOString(),
      ),
    );
  });

  it('enables the open button once the chapter is in production (pencil gate is checked by the backend)', async () => {
    svc.getChapterEditions.mockResolvedValue([edition()]);
    renderTabs('InProduction');

    expect(await screen.findByTestId('edition-open-btn')).toBeEnabled();
  });

  it('lets Producer open the translation edition in pre-production', async () => {
    svc.getChapterEditions.mockResolvedValue([edition()]);
    renderTabs('PreProduction');

    expect(await screen.findByTestId('edition-open-btn')).toBeEnabled();
  });

  it('hands over an approved edition and shows the Publisher send-back reason (IMP-6.1/6.2)', async () => {
    svc.getChapterEditions.mockResolvedValue([
      edition({
        status: 'Approved',
        isOpened: true,
        sentBackAt: '2026-12-03T00:00:00Z',
        sendBackReason: 'Sai tên nhân vật',
      }),
    ]);
    svc.handOverEdition.mockResolvedValue(
      edition({ status: 'Approved', isOpened: true, isHandedOver: true }),
    );
    renderTabs('ChapterApproved');

    expect(await screen.findByTestId('edition-sendback-reason-en')).toHaveTextContent(
      'Sai tên nhân vật',
    );
    fireEvent.click(screen.getByTestId('edition-handover-btn'));

    await waitFor(() => expect(svc.handOverEdition).toHaveBeenCalledWith('c1', 'en'));
  });

  it('shows a handed-over edition without the handover action', async () => {
    svc.getChapterEditions.mockResolvedValue([
      edition({ status: 'Approved', isOpened: true, isHandedOver: true }),
    ]);
    renderTabs('ChapterApproved');

    expect(await screen.findByTestId('edition-handover-state-en')).toBeInTheDocument();
    expect(screen.queryByTestId('edition-handover-btn')).not.toBeInTheDocument();
  });
});

const workspace = (status: string, canEdit: boolean, text: string | null) => ({
  edition: edition({ status, isOpened: true, assigneeUserId: 'u-letter' }),
  originalLanguage: 'vi',
  canEdit,
  pages: [
    {
      pageId: 'p1',
      pageNumber: 1,
      widthPx: 1200,
      heightPx: 1800,
      sourceElements: [
        {
          elementId: 'src1',
          elementType: 'SPEECH_BALLOON',
          x: 10,
          y: 10,
          width: 200,
          height: 100,
          rotation: 0,
          zIndex: 1,
          text: 'Xin chào',
        },
      ],
      elements: [
        {
          elementId: 'tr1',
          sourceElementId: 'src1',
          elementType: 'SPEECH_BALLOON',
          x: 10,
          y: 10,
          width: 200,
          height: 100,
          rotation: 0,
          zIndex: 1,
          text,
          sourceText: 'Xin chào',
          isSourceChanged: false,
          version: 3,
        },
      ],
      warnings: [],
      untranslatedSourceElementIds: [],
    },
  ],
});

const renderDesk = (roles: string[], currentUserId?: string | null) =>
  render(
    <MemoryRouter initialEntries={['/workspaces/w1/series/s1/chapters/c1/translate/en']}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/translate/:lang'
          element={<TranslationDeskView userRoles={roles} currentUserId={currentUserId} />}
        />
        <Route path='*' element={<div data-testid='navigated-away' />} />
      </Routes>
    </MemoryRouter>,
  );

describe('TranslationDeskView (BR-34)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.getPageArtUrl.mockResolvedValue(null);
  });

  it('saves a translation on blur with the element version (BR-11)', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, null));
    svc.saveTranslationElement.mockResolvedValue({ elementId: 'tr1' });
    renderDesk(['LETTERER']);

    const box = within(await screen.findByTestId('translation-row-tr1')).getByRole('textbox');
    fireEvent.change(box, { target: { value: 'Hello' } });
    fireEvent.blur(box);

    await waitFor(() =>
      expect(svc.saveTranslationElement).toHaveBeenCalledWith(
        'p1',
        'en',
        'tr1',
        expect.objectContaining({ text: 'Hello', expectedVersion: 3, x: 10 }),
      ),
    );
  });

  it('CTR-05: opened straight from a link, the back link returns to the same chapter frame', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, null));
    renderDesk(['ARTIST']);

    const back = await screen.findByRole('link', { name: /Về trang chương/ });
    expect(back).toHaveAttribute('href', '/workspaces/w1/series/s1/production?chapter=c1');
  });

  it('CTR-05: the Producer back link keeps the languages tab and language', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, null));
    renderDesk(['PRODUCER']);

    const back = await screen.findByRole('link', { name: /Về trang chương/ });
    expect(back).toHaveAttribute(
      'href',
      '/workspaces/w1/series/s1/production?chapter=c1&tab=languages&lang=en',
    );
  });

  it('lets the Editor review side by side and sends both approval and change requests to the per-page review screen', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('InReview', false, 'Hello'));
    renderDesk(['EDITOR']);

    expect(await screen.findByTestId('translation-side-by-side')).toBeInTheDocument();
    // IMP-4.3: bàn dịch không còn nút duyệt cả ấn bản; duyệt và yêu cầu sửa làm theo từng trang
    expect(screen.queryByRole('button', { name: 'Đạt' })).not.toBeInTheDocument();
    const open = screen.getByTestId('translation-review-open');
    expect(open).toBeEnabled();
    fireEvent.click(open);

    expect(await screen.findByTestId('navigated-away')).toBeInTheDocument();
  });

  it('shows GLOSSARY_MISMATCH warnings as non-blocking, highlights balloons, and jumps across pages', async () => {
    const multiPage = {
      edition: edition({ status: 'Draft', isOpened: true, assigneeUserId: 'u-letter' }),
      originalLanguage: 'vi',
      canEdit: true,
      pages: [
        {
          pageId: 'p1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          sourceElements: [
            {
              elementId: 'src1',
              elementType: 'SPEECH_BALLOON',
              x: 10,
              y: 10,
              width: 200,
              height: 100,
              rotation: 0,
              zIndex: 1,
              text: 'Xin chào',
            },
          ],
          elements: [
            {
              elementId: 'tr1',
              sourceElementId: 'src1',
              elementType: 'SPEECH_BALLOON',
              x: 10,
              y: 10,
              width: 200,
              height: 100,
              rotation: 0,
              zIndex: 1,
              text: 'Hello',
              sourceText: 'Xin chào',
              isSourceChanged: false,
              version: 1,
            },
          ],
          warnings: [],
          untranslatedSourceElementIds: [],
        },
        {
          pageId: 'p2',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          sourceElements: [
            {
              elementId: 'src2',
              elementType: 'SPEECH_BALLOON',
              x: 20,
              y: 20,
              width: 200,
              height: 100,
              rotation: 0,
              zIndex: 1,
              text: 'Về Làng Lá thôi.',
            },
          ],
          elements: [
            {
              elementId: 'tr2',
              sourceElementId: 'src2',
              elementType: 'SPEECH_BALLOON',
              x: 20,
              y: 20,
              width: 200,
              height: 100,
              rotation: 0,
              zIndex: 1,
              text: 'Back to Konoha.',
              sourceText: 'Về Làng Lá thôi.',
              isSourceChanged: false,
              version: 1,
            },
          ],
          warnings: [
            {
              elementId: 'tr2',
              code: 'GLOSSARY_MISMATCH',
              message:
                "Bản gốc nhắc 'Làng Lá' nhưng bản dịch chưa dùng 'Leaf Village' theo Series Bible.",
            },
          ],
          untranslatedSourceElementIds: [],
        },
      ],
    };
    svc.getTranslationWorkspace.mockResolvedValue(multiPage);
    renderDesk(['LETTERER']);

    // GLOSSARY_MISMATCH chỉ cảnh báo, không cần ô xác nhận như tràn chữ (nộp trang nằm ở bàn Letterer)
    expect(await screen.findByTestId('translation-glossary-count')).toBeInTheDocument();
    expect(screen.getByTestId('glossary-mismatch-list')).toHaveTextContent('Leaf Village');

    // Click the warning on page 2 -> switches to page 2 and highlights the target balloon
    fireEvent.click(screen.getByTestId('glossary-jump-tr2'));

    const targetBalloon = await screen.findByTestId('translation-balloon-tr2');
    expect(targetBalloon).toHaveAttribute('data-glossary-warning', 'true');
    expect(targetBalloon.className).toContain('ring-studio-accent');
    expect(screen.getByTestId('glossary-warning-tr2')).toHaveTextContent('Leaf Village');
  });

  it('highlights GLOSSARY_MISMATCH on Editor side-by-side review and lets Editor edit glossary beside the desk', async () => {
    const wsWithGlossary = workspace('InReview', false, 'Back to Konoha.');
    wsWithGlossary.pages[0].warnings = [
      {
        elementId: 'tr1',
        code: 'GLOSSARY_MISMATCH',
        message:
          "Bản gốc nhắc 'Làng Lá' nhưng bản dịch chưa dùng 'Leaf Village' theo Series Bible.",
      },
    ];
    svc.getTranslationWorkspace.mockResolvedValue(wsWithGlossary);
    vi.mocked(bibleService.getGlossary).mockResolvedValue([
      {
        entryId: 'e-loc',
        entryName: 'Làng Lá',
        category: 'Location',
        languageCode: 'en',
        term: null,
        updatedAt: null,
      },
    ]);
    vi.mocked(bibleService.upsertGlossaryTerm).mockResolvedValue({
      entryId: 'e-loc',
      entryName: 'Làng Lá',
      category: 'Location',
      languageCode: 'en',
      term: 'Leaf Village',
      updatedAt: '2026-11-30T04:00:00Z',
    });

    renderDesk(['EDITOR']);

    expect(await screen.findByTestId('translation-side-by-side')).toBeInTheDocument();
    expect(screen.getByTestId('translation-balloon-tr1')).toHaveAttribute(
      'data-glossary-warning',
      'true',
    );
    expect(screen.getByTestId('translation-balloon-src1')).not.toHaveAttribute(
      'data-glossary-warning',
    );
    expect(screen.getByTestId('glossary-warning-tr1')).toHaveTextContent('Leaf Village');

    // Open glossary tab beside Editor review desk and save a term -> reloads workspace warnings
    fireEvent.click(screen.getByTestId('translation-aside-tab-glossary'));
    const row = await screen.findByTestId('glossary-row-e-loc');
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: 'Leaf Village' } });
    fireEvent.click(screen.getByTestId('glossary-save-e-loc'));

    await waitFor(() =>
      expect(bibleService.upsertGlossaryTerm).toHaveBeenCalledWith(
        's1',
        'e-loc',
        'en',
        'Leaf Village',
      ),
    );
    await waitFor(() => expect(svc.getTranslationWorkspace).toHaveBeenCalledTimes(2));
  });

  it('lets the assigned translator edit glossary for their opened edition language and displays BE 403 errors (TASK-422)', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, 'Hello'));
    vi.mocked(bibleService.getGlossary).mockResolvedValue([
      {
        entryId: 'e-loc',
        entryName: 'Làng Lá',
        category: 'Location',
        languageCode: 'en',
        term: null,
        updatedAt: null,
      },
    ]);
    const forbiddenErr: any = new Error(
      'Chỉ Producer, Writer, Editor hoặc người được giao dịch sang ngôn ngữ này mới sửa được thuật ngữ.',
    );
    forbiddenErr.status = 403;
    vi.mocked(bibleService.upsertGlossaryTerm)
      .mockResolvedValueOnce({
        entryId: 'e-loc',
        entryName: 'Làng Lá',
        category: 'Location',
        languageCode: 'en',
        term: 'Leaf Village',
        updatedAt: '2026-11-30T08:00:00Z',
      })
      .mockRejectedValueOnce(forbiddenErr);

    renderDesk(['ARTIST'], 'u-letter');

    fireEvent.click(await screen.findByTestId('translation-aside-tab-glossary'));
    expect(screen.queryByTestId('glossary-lang-select')).not.toBeInTheDocument();
    expect(screen.getByTestId('glossary-lang-badge')).toBeInTheDocument();

    const row = await screen.findByTestId('glossary-row-e-loc');
    const input = within(row).getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Leaf Village' } });
    fireEvent.click(screen.getByTestId('glossary-save-e-loc'));

    await waitFor(() =>
      expect(bibleService.upsertGlossaryTerm).toHaveBeenCalledWith(
        's1',
        'e-loc',
        'en',
        'Leaf Village',
      ),
    );

    // Nếu BE trả 403 (vd. vừa bị đổi người được giao) phải hiển thị đúng thông báo lỗi
    fireEvent.change(input, { target: { value: 'Hidden Leaf' } });
    fireEvent.click(screen.getByTestId('glossary-save-e-loc'));

    expect(await screen.findByTestId('glossary-error-banner')).toHaveTextContent(
      'Chỉ Producer, Writer, Editor hoặc người được giao dịch sang ngôn ngữ này mới sửa được thuật ngữ.',
    );
  });

  it('keeps glossary read-only for an Artist/Letterer who is NOT the edition assignee (TASK-422)', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', false, 'Hello'));
    vi.mocked(bibleService.getGlossary).mockResolvedValue([
      {
        entryId: 'e-loc',
        entryName: 'Làng Lá',
        category: 'Location',
        languageCode: 'en',
        term: 'Leaf Village',
        updatedAt: '2026-11-30T08:00:00Z',
      },
    ]);

    renderDesk(['LETTERER'], 'u-other');

    fireEvent.click(await screen.findByTestId('translation-aside-tab-glossary'));
    expect(await screen.findByTestId('glossary-row-e-loc')).toHaveTextContent('Leaf Village');
    expect(screen.queryByTestId('glossary-save-e-loc')).not.toBeInTheDocument();
    expect(screen.queryByTestId('glossary-delete-e-loc')).not.toBeInTheDocument();
  });

  it.each(['ARTIST', 'PRODUCER', 'WRITER', 'EDITOR'])(
    'TASK-516: does not render machine-translate or AI auto-translate button for %s',
    async (role) => {
      svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, 'Hello'));
      renderDesk([role]);

      await screen.findByTestId('translation-row-tr1');
      expect(
        screen.queryByRole('button', { name: /Dịch máy|Machine translate|Dịch tự động|Auto/i }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(['ARTIST', 'LETTERER'])(
    'TASK-446: hides history/provenance menu trigger for non-Producer/Editor/Writer role %s',
    async (role) => {
      svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', false, 'Hello'));
      renderDesk([role]);

      await screen.findByTestId('translation-desk');
      expect(screen.queryByTestId('translation-desk-more')).not.toBeInTheDocument();
    },
  );

  it.each(['PRODUCER', 'EDITOR', 'WRITER'])(
    'TASK-446: shows history menu trigger for permitted role %s',
    async (role) => {
      svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', false, 'Hello'));
      renderDesk([role]);

      await screen.findByTestId('translation-desk');
      expect(screen.getByTestId('translation-desk-more')).toBeInTheDocument();
    },
  );
});
