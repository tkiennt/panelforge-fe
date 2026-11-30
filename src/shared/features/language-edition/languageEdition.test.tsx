import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChapterLanguageEditions } from './ChapterLanguageEditions';
import { TranslationDeskView } from './TranslationDeskView';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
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
    submitEditionTranslation: vi.fn(),
    reviewEdition: vi.fn(),
  },
}));
vi.mock('@/services/series.service', () => ({ seriesService: { getSeriesMembers: vi.fn() } }));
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
    </MemoryRouter>,
  );

describe('ChapterLanguageEditions (BR-34)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('opens the edition for a Letterer/Writer/Artist of the series once the chapter is approved', async () => {
    svc.getChapterEditions.mockResolvedValue([
      edition({ languageCode: 'vi', status: 'Approved' }),
      edition(),
    ]);
    svc.openEdition.mockResolvedValue(edition({ isOpened: true }));
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      { userId: 'u-letter', fullName: 'Linh', seriesRole: 'Letterer', status: 'Active' },
      { userId: 'u-editor', fullName: 'Emma', seriesRole: 'Editor', status: 'Active' },
    ] as any);
    renderTabs('ChapterApproved');

    fireEvent.click(await screen.findByTestId('edition-open-btn'));
    const select = await screen.findByTestId('edition-assignee-select');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(2)); // placeholder + Linh
    fireEvent.change(select, { target: { value: 'u-letter' } });
    fireEvent.click(screen.getByTestId('edition-assign-confirm'));

    await waitFor(() => expect(svc.openEdition).toHaveBeenCalledWith('c1', 'en', 'u-letter'));
  });

  it('keeps the open button disabled while the original chapter is still in production', async () => {
    svc.getChapterEditions.mockResolvedValue([edition()]);
    renderTabs('InProduction');

    expect(await screen.findByTestId('edition-open-btn')).toBeDisabled();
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
      </Routes>
    </MemoryRouter>,
  );

describe('TranslationDeskView (BR-34)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.getPageArtUrl.mockResolvedValue(null);
  });

  it('saves a translation on blur with the element version (BR-11) and blocks submit until filled', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('Draft', true, null));
    svc.saveTranslationElement.mockResolvedValue({ elementId: 'tr1' });
    renderDesk(['LETTERER']);

    expect(await screen.findByTestId('translation-submit-btn')).toBeDisabled();
    const box = within(screen.getByTestId('translation-row-tr1')).getByRole('textbox');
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

  it('lets the Editor review side by side and requires a comment to send it back', async () => {
    svc.getTranslationWorkspace.mockResolvedValue(workspace('InReview', false, 'Hello'));
    svc.reviewEdition.mockResolvedValue({});
    renderDesk(['EDITOR']);

    expect(await screen.findByTestId('translation-side-by-side')).toBeInTheDocument();
    const back = screen.getByTestId('translation-review-request-change');
    expect(back).toBeDisabled();
    fireEvent.change(within(screen.getByTestId('translation-review-box')).getByRole('textbox'), {
      target: { value: 'Sai giọng' },
    });
    fireEvent.click(back);

    await waitFor(() =>
      expect(svc.reviewEdition).toHaveBeenCalledWith('c1', 'en', {
        action: 'RequestChange',
        comment: 'Sai giọng',
      }),
    );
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

    // Submit must NOT be blocked by GLOSSARY_MISMATCH and no ack input is required
    expect(await screen.findByTestId('translation-submit-btn')).toBeEnabled();
    expect(screen.getByTestId('translation-glossary-count')).toBeInTheDocument();
    expect(screen.getByTestId('glossary-mismatch-list')).toHaveTextContent('Leaf Village');

    // Click the warning on page 2 -> switches to page 2 and highlights the target balloon
    fireEvent.click(screen.getByTestId('glossary-jump-tr2'));

    const targetBalloon = await screen.findByTestId('translation-balloon-tr2');
    expect(targetBalloon).toHaveAttribute('data-glossary-warning', 'true');
    expect(targetBalloon.className).toContain('ring-orange-400');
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
});
