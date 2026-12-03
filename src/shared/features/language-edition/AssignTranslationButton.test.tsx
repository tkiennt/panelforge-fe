import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssignTranslationButton } from './AssignTranslationButton';
import { chapterEditionService } from '@/services/chapter-edition.service';
import type { ChapterDto } from '@/services/chapter.service';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(),
    openEdition: vi.fn(async () => ({})),
  },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesMembers: vi.fn(async () => [
      { userId: 'u-l', fullName: 'David Letterer', seriesRole: 'Letterer', status: 'Active' },
      { userId: 'u-a', fullName: 'Ann Artist', seriesRole: 'Artist', status: 'Active' },
    ]),
  },
}));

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

  it('opens the unopened edition with the chosen Letterer', async () => {
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    renderButton();

    fireEvent.click(await screen.findByTestId('assign-translation-btn'));
    const select = await screen.findByTestId('assign-translation-assignee');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(2));
    fireEvent.change(select, { target: { value: 'u-l' } });
    fireEvent.click(screen.getByTestId('assign-translation-confirm'));

    await waitFor(() =>
      expect(chapterEditionService.openEdition).toHaveBeenCalledWith('c-1', 'en', 'u-l', null),
    );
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
