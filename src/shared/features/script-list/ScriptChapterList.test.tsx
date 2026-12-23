import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { I18nProvider } from '@/lib/i18n';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { ScriptChapterList } from './ScriptChapterList';

const chapters: ChapterDto[] = [
  {
    id: 'chap-1',
    seriesId: 'series-1',
    chapterNumber: 1,
    title: 'Khởi Đầu Mới',
    outline: 'Minh bắt đầu hành trình tại Tokyo.',
    status: 'InProduction',
    isScriptFrozen: false,
    versionVector: 1,
    createdAt: '2026-11-03T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
    pagesCount: 5,
  },
  {
    id: 'chap-2',
    seriesId: 'series-1',
    chapterNumber: 2,
    title: 'Đêm Tại Shibuya',
    outline: 'Gặp gỡ người đưa tin bí ẩn.',
    status: 'ChapterApproved',
    isScriptFrozen: true,
    scriptContentHash: 'a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0',
    versionVector: 2,
    createdAt: '2026-11-03T00:00:00Z',
    updatedAt: '2026-11-20T00:00:00Z',
    pagesCount: 6,
  },
  {
    id: 'chap-3',
    seriesId: 'series-1',
    chapterNumber: 3,
    title: 'Ánh Bình Minh',
    status: 'PreProduction',
    isScriptFrozen: false,
    versionVector: 1,
    createdAt: '2026-11-03T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    pagesCount: 0,
  },
];

const rowNumbers = () =>
  screen
    .getAllByTestId(/^script-row-/)
    .map((row) => Number(row.getAttribute('data-testid')!.replace('script-row-', '')));

describe('ScriptChapterList', () => {
  it('renders one compact row per chapter with its status, no cards', () => {
    render(<ScriptChapterList chapters={chapters} onSelectChapter={vi.fn()} />);

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(rowNumbers()).toEqual([1, 2, 3]);
    const row2 = screen.getByTestId('script-row-2');
    expect(within(row2).getByText('Kịch bản đã khoá')).toBeInTheDocument();
    expect(within(row2).getByText('#a1b2c3d4')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('script-row-3')).getByText('Tiền sản xuất'),
    ).toBeInTheDocument();
  });

  it('sorts by column header and toggles direction with aria-sort', () => {
    render(<ScriptChapterList chapters={chapters} onSelectChapter={vi.fn()} />);

    fireEvent.click(screen.getByTestId('script-sort-number'));
    expect(rowNumbers()).toEqual([3, 2, 1]);
    expect(screen.getByTestId('script-sort-number').closest('th')).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    fireEvent.click(screen.getByTestId('script-sort-title'));
    expect(rowNumbers()).toEqual([3, 2, 1]);

    fireEvent.click(screen.getByTestId('script-sort-status'));
    expect(rowNumbers()).toEqual([3, 1, 2]);

    fireEvent.click(screen.getByTestId('script-sort-date'));
    expect(rowNumbers()).toEqual([2, 1, 3]);
  });

  it('filters by status pill and by search', () => {
    render(<ScriptChapterList chapters={chapters} onSelectChapter={vi.fn()} />);

    fireEvent.click(screen.getByTestId('script-filter-frozen'));
    expect(rowNumbers()).toEqual([2]);

    fireEvent.click(screen.getByTestId('script-filter-all'));
    fireEvent.change(screen.getByPlaceholderText(/Tìm số hoặc tên chương/i), {
      target: { value: 'Shibuya' },
    });
    expect(rowNumbers()).toEqual([2]);
  });

  it('opens a chapter from the row and reads the demo without opening it', () => {
    const onSelectChapter = vi.fn();
    const onReadChapter = vi.fn();
    render(
      <ScriptChapterList
        chapters={chapters}
        onSelectChapter={onSelectChapter}
        onReadChapter={onReadChapter}
      />,
    );

    fireEvent.click(screen.getByTestId('script-read-btn-1'));
    expect(onReadChapter).toHaveBeenCalledWith(chapters[0]);
    expect(onSelectChapter).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('script-open-btn-1'));
    expect(onSelectChapter).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('script-row-2'));
    expect(onSelectChapter).toHaveBeenLastCalledWith(chapters[1]);
  });

  it('labels the main action "View script" for reference roles and hides the hash', () => {
    render(
      <ScriptChapterList
        chapters={chapters}
        onSelectChapter={vi.fn()}
        presentationMode='reference'
      />,
    );

    expect(screen.getByTestId('script-open-btn-1')).toHaveTextContent('Xem kịch bản');
    expect(screen.queryByText('#a1b2c3d4')).not.toBeInTheDocument();
  });

  it('labels the main action "View script" when the role cannot edit', () => {
    render(
      <ScriptChapterList chapters={chapters} onSelectChapter={vi.fn()} canEditScript={false} />,
    );
    expect(screen.getByTestId('script-open-btn-1')).toHaveTextContent('Xem kịch bản');
  });

  it('lets the Producer create a chapter and hides the button for other roles', async () => {
    const onCreateChapter = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ScriptChapterList chapters={chapters} onSelectChapter={vi.fn()} />,
    );
    expect(screen.queryByTestId('create-chapter-btn')).not.toBeInTheDocument();

    rerender(
      <ScriptChapterList
        chapters={chapters}
        canCreateChapter
        onSelectChapter={vi.fn()}
        onCreateChapter={onCreateChapter}
      />,
    );
    fireEvent.click(screen.getByTestId('create-chapter-btn'));
    fireEvent.change(screen.getByPlaceholderText(/Khởi đầu mới/i), {
      target: { value: 'Chương Thử' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo chương' }));

    await waitFor(() =>
      expect(onCreateChapter).toHaveBeenCalledWith(
        expect.objectContaining({ chapterNumber: 4, title: 'Chương Thử', targetPageCount: 20 }),
        [],
      ),
    );
  });

  it('rejects a target page count outside 1-100 without calling the API', async () => {
    const onCreateChapter = vi.fn().mockResolvedValue(undefined);
    render(
      <ScriptChapterList
        chapters={chapters}
        canCreateChapter
        onSelectChapter={vi.fn()}
        onCreateChapter={onCreateChapter}
      />,
    );
    fireEvent.click(screen.getByTestId('create-chapter-btn'));
    fireEvent.change(screen.getByTestId('create-chapter-target-pages'), {
      target: { value: '101' },
    });
    fireEvent.submit(screen.getByTestId('create-chapter-target-pages').closest('form')!);

    expect(await screen.findByText('Số trang mục tiêu phải từ 1 đến 100.')).toBeInTheDocument();
    expect(onCreateChapter).not.toHaveBeenCalled();
  });

  it('D9a: creates a decimal chapter 2.5 and rejects non-positive numbers', async () => {
    const onCreateChapter = vi.fn().mockResolvedValue(undefined);
    render(
      <ScriptChapterList
        chapters={chapters}
        canCreateChapter
        onSelectChapter={vi.fn()}
        onCreateChapter={onCreateChapter}
      />,
    );
    fireEvent.click(screen.getByTestId('create-chapter-btn'));
    const number = screen.getByTestId('create-chapter-number');
    fireEvent.change(number, { target: { value: '0' } });
    fireEvent.submit(number.closest('form')!);
    expect(await screen.findByText(/Số chương phải là số dương/)).toBeInTheDocument();
    expect(onCreateChapter).not.toHaveBeenCalled();

    fireEvent.change(number, { target: { value: '2.5' } });
    fireEvent.submit(number.closest('form')!);
    await waitFor(() =>
      expect(onCreateChapter).toHaveBeenCalledWith(
        expect.objectContaining({ chapterNumber: 2.5 }),
        [],
      ),
    );
  });

  it('passes the chosen arcs and hides closed ones', async () => {
    const onCreateChapter = vi.fn().mockResolvedValue(undefined);
    render(
      <ScriptChapterList
        chapters={chapters}
        canCreateChapter
        onSelectChapter={vi.fn()}
        onCreateChapter={onCreateChapter}
        arcs={[
          { id: 'arc-1', title: 'Phần 1', status: 'Active' },
          { id: 'arc-0', title: 'Mở đầu', status: 'Closed' },
        ]}
      />,
    );
    fireEvent.click(screen.getByTestId('create-chapter-btn'));
    expect(screen.queryByRole('button', { name: 'Mở đầu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Phần 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo chương' }));
    await waitFor(() => expect(onCreateChapter).toHaveBeenCalledWith(expect.anything(), ['arc-1']));
  });

  it('RDS-V20: renumbers a PreProduction chapter and lists threads still on the old number', async () => {
    const update = vi.spyOn(chapterService, 'updateChapter').mockResolvedValue({
      ...chapters[2],
      chapterNumber: 2.5,
      threadsPointingAtOldNumber: [{ threadId: 't-1', title: 'Tuyến Shibuya' }],
    });
    const onChapterRenumbered = vi.fn();
    render(
      <ScriptChapterList
        chapters={chapters}
        canCreateChapter
        onSelectChapter={vi.fn()}
        onCreateChapter={vi.fn()}
        onChapterRenumbered={onChapterRenumbered}
      />,
    );
    expect(screen.queryByTestId('script-renumber-btn-1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('script-renumber-btn-3'));
    const input = screen.getByTestId('renumber-chapter-input');
    fireEvent.change(input, { target: { value: '2.5' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('chap-3', {
        chapterNumber: 2.5,
        title: 'Ánh Bình Minh',
        targetReleaseDate: null,
        expectedChapterVersion: 1,
      }),
    );
    const warn = await screen.findByTestId('renumber-stale-threads');
    expect(warn).toHaveTextContent('Các tuyến sau vẫn trỏ tới số cũ 3:');
    expect(warn).toHaveTextContent('Tuyến Shibuya');
    expect(onChapterRenumbered).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'chap-3', chapterNumber: 2.5 }),
    );
    update.mockRestore();
  });

  it('hides renumber for roles that cannot create chapters', () => {
    render(
      <ScriptChapterList
        chapters={chapters}
        onSelectChapter={vi.fn()}
        onChapterRenumbered={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('script-renumber-btn-3')).not.toBeInTheDocument();
  });

  it('shows the empty state for a member when there are no chapters', () => {
    render(<ScriptChapterList chapters={[]} onSelectChapter={vi.fn()} />);
    expect(screen.getByText('Chưa có chương')).toBeInTheDocument();
    expect(screen.getByText(/Liên hệ Producer/i)).toBeInTheDocument();
  });

  it.each([
    ['vi', '27/12/2026'],
    ['en', '12/27/2026'],
  ])('formats the deadline in the %s locale', (lang, date) => {
    localStorage.setItem('panelforge_lang', lang);
    try {
      render(
        <I18nProvider>
          <ScriptChapterList
            chapters={[{ ...chapters[0], targetReleaseDate: '2026-12-26T18:00:00Z' }]}
            onSelectChapter={vi.fn()}
          />
        </I18nProvider>,
      );
      expect(screen.getAllByText(new RegExp(date)).length).toBeGreaterThan(0);
    } finally {
      localStorage.removeItem('panelforge_lang');
    }
  });
});
