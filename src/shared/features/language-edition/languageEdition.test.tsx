import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChapterLanguageEditions } from './ChapterLanguageEditions';
import { TranslationDeskView } from './TranslationDeskView';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';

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
      vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
        { userId: 'u-letter', fullName: 'Linh', seriesRole: 'Letterer', status: 'Active' },
        { userId: 'u-editor', fullName: 'Emma', seriesRole: 'Editor', status: 'Active' },
      ] as any);
      renderTabs(status);

      fireEvent.click(await screen.findByTestId('edition-open-btn'));
      const select = await screen.findByTestId('edition-assignee-select');
      await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(2)); // placeholder + Linh
      fireEvent.change(select, { target: { value: 'u-letter' } });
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
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      { userId: 'u-letter', fullName: 'Linh', seriesRole: 'Letterer', status: 'Active' },
    ] as any);
    renderTabs('ChapterApproved');

    fireEvent.click(await screen.findByTestId('edition-open-btn'));
    const select = await screen.findByTestId('edition-assignee-select');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(2));
    fireEvent.change(select, { target: { value: 'u-letter' } });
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

const renderDesk = (roles: string[]) =>
  render(
    <MemoryRouter initialEntries={['/workspaces/w1/series/s1/chapters/c1/translate/en']}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/translate/:lang'
          element={<TranslationDeskView userRoles={roles} />}
        />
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
});
