import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { openComboboxOptions, pickComboboxOption } from '@/test/combobox';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssignTranslationButton } from './AssignTranslationButton';
import { chapterEditionService, OpenEditionsError } from '@/services/chapter-edition.service';
import type { ChapterDto } from '@/services/chapter.service';

vi.mock('@/services/chapter-edition.service', () => ({
  OpenEditionsError: class extends Error {
    constructor(
      message: string,
      readonly errors: { languageCode: string; code: string; error: string }[],
    ) {
      super(message);
    }
  },
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    openEditions: vi.fn(async () => []),
  },
}));
vi.mock('@/services/seriesWork.service', async (importOriginal) => {
  const m = (userId: string, displayName: string) => ({
    userId,
    displayName,
    heldWorkTypes: [],
    openTaskCount: 0,
    isEligible: true,
    blockedReason: null,
  });
  return {
    ...(await importOriginal<typeof import('@/services/seriesWork.service')>()),
    seriesWorkService: {
      getAssignableMembers: vi.fn(async () => [
        m('u-l', 'David Letterer'),
        m('u-l2', 'Yuki Letterer'),
      ]),
    },
  };
});

const chapter = { id: 'c-1', chapterNumber: 3, status: 'InProduction' } as ChapterDto;

const renderButton = (
  props: Partial<React.ComponentProps<typeof AssignTranslationButton>> = {},
) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AssignTranslationButton
        workspaceId='ws-1'
        seriesId='ser-1'
        chapter={chapter}
        originalLanguage='vi'
        releaseLanguages={['vi', 'en']}
        {...props}
      />
    </QueryClientProvider>,
  );
};

describe('AssignTranslationButton (BR-34)', () => {
  beforeEach(() => vi.clearAllMocks());

  const openForm = async () => {
    fireEvent.click(await screen.findByTestId('assign-translation-btn'));
  };
  const names: Record<string, string> = { 'u-l': 'David Letterer', 'u-l2': 'Yuki Letterer' };
  const pickAssignee = async (lang: string, userId: string) => {
    const input = await screen.findByTestId(`assign-translation-assignee-${lang}`);
    // BE chọn người nhận được việc Dịch (plan 41); FE hiện đúng danh sách đó.
    await waitFor(async () => expect(await openComboboxOptions(input)).toHaveLength(2));
    await pickComboboxOption(input, names[userId]);
  };

  it('opens the only unopened edition with the chosen Letterer', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    renderButton();

    await openForm();
    await pickAssignee('en', 'u-l');
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    await waitFor(() =>
      expect(chapterEditionService.openEditions).toHaveBeenCalledWith('c-1', [
        { languageCode: 'en', assigneeUserId: 'u-l', dueDate: null },
      ]),
    );
  });

  it('opens English and Japanese together, each with its own translator', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    renderButton({ releaseLanguages: ['vi', 'en', 'ja'] });

    await openForm();
    fireEvent.click(screen.getByTestId('assign-translation-lang-en'));
    fireEvent.click(screen.getByTestId('assign-translation-lang-ja'));
    await pickAssignee('en', 'u-l');
    await pickAssignee('ja', 'u-l2');
    fireEvent.change(screen.getByTestId('assign-translation-due-ja'), {
      target: { value: '2099-01-15' },
    });
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    await waitFor(() => expect(chapterEditionService.openEditions).toHaveBeenCalledTimes(1));
    const [, items] = vi.mocked(chapterEditionService.openEditions).mock.calls[0];
    expect(items.map((i) => [i.languageCode, i.assigneeUserId])).toEqual([
      ['en', 'u-l'],
      ['ja', 'u-l2'],
    ]);
    expect(items[0].dueDate).toBeNull();
    expect(items[1].dueDate).not.toBeNull();
  });

  it('lets one translator take both languages', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    renderButton({ releaseLanguages: ['vi', 'en', 'ja'] });

    await openForm();
    fireEvent.click(screen.getByTestId('assign-translation-lang-en'));
    fireEvent.click(screen.getByTestId('assign-translation-lang-ja'));
    await pickAssignee('en', 'u-l');
    await pickAssignee('ja', 'u-l');
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    await waitFor(() =>
      expect(chapterEditionService.openEditions).toHaveBeenCalledWith('c-1', [
        { languageCode: 'en', assigneeUserId: 'u-l', dueDate: null },
        { languageCode: 'ja', assigneeUserId: 'u-l', dueDate: null },
      ]),
    );
  });

  it('keeps every checked language waiting for a translator', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    renderButton({ releaseLanguages: ['vi', 'en', 'ja'] });

    await openForm();
    expect(screen.getByTestId('assign-translation-confirm')).toBeDisabled();
    fireEvent.click(screen.getByTestId('assign-translation-lang-en'));
    fireEvent.click(screen.getByTestId('assign-translation-lang-ja'));
    await pickAssignee('en', 'u-l');
    expect(screen.getByTestId('assign-translation-confirm')).toBeDisabled();
  });

  it('locks a language that is already opened', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { id: 'e-en', languageCode: 'en', isOpened: true } as never,
    ]);
    renderButton({ releaseLanguages: ['vi', 'en', 'ja'] });

    await openForm();
    const en = screen.getByTestId('assign-translation-lang-en');
    expect(en).toBeDisabled();
    expect(en).toBeChecked();
    expect(screen.queryByTestId('assign-translation-assignee-en')).not.toBeInTheDocument();
    await pickAssignee('ja', 'u-l');
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    await waitFor(() =>
      expect(chapterEditionService.openEditions).toHaveBeenCalledWith('c-1', [
        { languageCode: 'ja', assigneeUserId: 'u-l', dueDate: null },
      ]),
    );
  });

  it('shows the server error on the failing language and keeps the form open', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(chapterEditionService.openEditions).mockRejectedValueOnce(
      new OpenEditionsError('[ja] Hạn nộp bản dịch phải ở tương lai.', [
        {
          languageCode: 'ja',
          code: 'VALIDATION_FAILED',
          error: 'Hạn nộp bản dịch phải ở tương lai.',
        },
      ]),
    );
    const onShowToast = vi.fn();
    renderButton({ releaseLanguages: ['vi', 'en', 'ja'], onShowToast });

    await openForm();
    fireEvent.click(screen.getByTestId('assign-translation-lang-en'));
    fireEvent.click(screen.getByTestId('assign-translation-lang-ja'));
    await pickAssignee('en', 'u-l');
    await pickAssignee('ja', 'u-l2');
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Hạn nộp bản dịch phải ở tương lai.');
    expect(screen.getByTestId('assign-translation-row-ja')).toContainElement(alert);
    expect(screen.getByTestId('assign-translation-confirm')).toBeInTheDocument();
    expect(onShowToast).not.toHaveBeenCalled();
  });

  it('hides when every release language is already opened', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { id: 'e-en', languageCode: 'en', isOpened: true } as never,
    ]);
    renderButton();

    await waitFor(() => expect(chapterEditionService.getChapterEditions).toHaveBeenCalled());
    expect(screen.queryByTestId('assign-translation-btn')).not.toBeInTheDocument();
  });

  it('hides for archived chapters and single-language series', () => {
    renderButton({ chapter: { ...chapter, status: 'Archived' } });
    renderButton({ releaseLanguages: ['vi'] });
    expect(screen.queryByTestId('assign-translation-btn')).not.toBeInTheDocument();
    expect(chapterEditionService.getChapterEditions).not.toHaveBeenCalled();
  });
});
