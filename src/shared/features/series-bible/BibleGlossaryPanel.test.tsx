import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BibleGlossaryPanel } from './BibleGlossaryPanel';
import { bibleService, type BibleGlossaryRowDto } from '@/services/bible.service';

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

const rowsFixture = (): BibleGlossaryRowDto[] => [
  {
    entryId: 'e-loc',
    entryName: 'Làng Lá',
    category: 'Location',
    languageCode: 'en',
    term: 'Leaf Village',
    updatedAt: '2026-11-30T03:00:00Z',
  },
  {
    entryId: 'e-char',
    entryName: 'Lam',
    category: 'Character',
    languageCode: 'en',
    term: null,
    updatedAt: null,
  },
];

describe('BibleGlossaryPanel (TASK-407 / BR-34)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads glossary rows, marks null terms as unset, and allows editing & deleting when canEdit is true', async () => {
    vi.mocked(bibleService.getGlossary).mockResolvedValue(rowsFixture());
    vi.mocked(bibleService.upsertGlossaryTerm).mockResolvedValue({
      entryId: 'e-char',
      entryName: 'Lam',
      category: 'Character',
      languageCode: 'en',
      term: 'Lam',
      updatedAt: '2026-11-30T03:20:00Z',
    });
    vi.mocked(bibleService.deleteGlossaryTerm).mockResolvedValue(undefined);
    const onChanged = vi.fn();
    const onShowToast = vi.fn();

    render(
      <BibleGlossaryPanel
        seriesId='s1'
        originalLanguage='vi'
        canEdit
        onChanged={onChanged}
        onShowToast={onShowToast}
      />,
    );

    expect(await screen.findByTestId('glossary-row-e-loc')).toBeInTheDocument();
    expect(bibleService.getGlossary).toHaveBeenCalledWith('s1', 'en');
    expect(screen.getByTestId('glossary-unset-e-char')).toBeInTheDocument();
    expect(screen.queryByTestId('glossary-unset-e-loc')).not.toBeInTheDocument();

    // Save term for unset character
    const charRow = screen.getByTestId('glossary-row-e-char');
    const charInput = within(charRow).getByRole('textbox');
    fireEvent.change(charInput, { target: { value: 'Lam' } });
    fireEvent.click(screen.getByTestId('glossary-save-e-char'));

    await waitFor(() =>
      expect(bibleService.upsertGlossaryTerm).toHaveBeenCalledWith('s1', 'e-char', 'en', 'Lam'),
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByTestId('glossary-unset-e-char')).not.toBeInTheDocument(),
    );

    // Delete existing term for location
    fireEvent.click(screen.getByTestId('glossary-delete-e-loc'));
    await waitFor(() =>
      expect(bibleService.deleteGlossaryTerm).toHaveBeenCalledWith('s1', 'e-loc', 'en'),
    );
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(await screen.findByTestId('glossary-unset-e-loc')).toBeInTheDocument();
  });

  it('reloads glossary automatically when PUT returns 409 Conflict', async () => {
    vi.mocked(bibleService.getGlossary)
      .mockResolvedValueOnce(rowsFixture())
      .mockResolvedValueOnce([
        {
          entryId: 'e-loc',
          entryName: 'Làng Lá',
          category: 'Location',
          languageCode: 'en',
          term: 'Leaf Village',
          updatedAt: '2026-11-30T03:00:00Z',
        },
        {
          entryId: 'e-char',
          entryName: 'Lam',
          category: 'Character',
          languageCode: 'en',
          term: 'Lam Official',
          updatedAt: '2026-11-30T03:15:00Z',
        },
      ]);
    const conflictErr: any = new Error(
      'Thuật ngữ của mục này vừa được người khác lưu, tải lại rồi sửa.',
    );
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';
    vi.mocked(bibleService.upsertGlossaryTerm).mockRejectedValueOnce(conflictErr);

    render(<BibleGlossaryPanel seriesId='s1' fixedLang='en' canEdit />);

    const charRow = await screen.findByTestId('glossary-row-e-char');
    const charInput = within(charRow).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(charInput, { target: { value: 'Blue' } });
    fireEvent.click(screen.getByTestId('glossary-save-e-char'));

    await waitFor(() => expect(bibleService.getGlossary).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('glossary-error-banner')).toHaveTextContent(
      /vừa được người khác lưu/i,
    );
    await waitFor(() => expect(charInput.value).toBe('Lam Official'));
  });

  it('renders read-only without edit/delete controls when canEdit is false', async () => {
    vi.mocked(bibleService.getGlossary).mockResolvedValue(rowsFixture());

    render(<BibleGlossaryPanel seriesId='s1' fixedLang='en' canEdit={false} />);

    expect(await screen.findByTestId('glossary-row-e-loc')).toHaveTextContent('Leaf Village');
    expect(screen.getByTestId('glossary-unset-e-char')).toBeInTheDocument();
    expect(screen.queryByTestId('glossary-save-e-loc')).not.toBeInTheDocument();
    expect(screen.queryByTestId('glossary-delete-e-loc')).not.toBeInTheDocument();
  });

  it('filters rows by unset status and search query', async () => {
    vi.mocked(bibleService.getGlossary).mockResolvedValue(rowsFixture());

    render(<BibleGlossaryPanel seriesId='s1' fixedLang='en' canEdit={false} />);

    await screen.findByTestId('glossary-row-e-loc');
    fireEvent.click(screen.getByTestId('glossary-filter-unset'));
    expect(screen.queryByTestId('glossary-row-e-loc')).not.toBeInTheDocument();
    expect(screen.getByTestId('glossary-row-e-char')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('glossary-filter-all'));
    fireEvent.change(screen.getByTestId('glossary-search-input'), {
      target: { value: 'Leaf' },
    });
    expect(screen.getByTestId('glossary-row-e-loc')).toBeInTheDocument();
    expect(screen.queryByTestId('glossary-row-e-char')).not.toBeInTheDocument();
  });

  it('ignores Enter key while IME is composing (isComposing = true)', async () => {
    vi.mocked(bibleService.getGlossary).mockResolvedValue(rowsFixture());

    render(<BibleGlossaryPanel seriesId='s1' fixedLang='en' canEdit compact />);

    const charRow = await screen.findByTestId('glossary-row-e-char');
    const charInput = within(charRow).getByRole('textbox');
    fireEvent.change(charInput, { target: { value: 'Lâm' } });

    const imeEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(imeEvent, 'isComposing', { value: true });
    charInput.dispatchEvent(imeEvent);

    expect(bibleService.upsertGlossaryTerm).not.toHaveBeenCalled();
  });
});
