import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import {
  storyService,
  type ChapterStoryboard,
  type StoryboardLine,
} from '@/services/story.service';
import { ScriptPanelMode } from './ScriptPanelMode';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: {
    storyboard: vi.fn(),
    threads: vi.fn(),
    addBeat: vi.fn(),
    retractBeat: vi.fn(),
    createThread: vi.fn(),
  },
}));

const line = (lineOrder: number, text: string, type = 'action'): StoryboardLine => ({
  scriptLineId: `l${lineOrder}`,
  lineOrder,
  type,
  characterName: null,
  text,
  narrationMode: null,
  bibleLinks: [],
});

const board: ChapterStoryboard = {
  chapter: { id: 'c1', chapterNumber: 1, title: null, scriptStatus: 'Draft', versionShown: null },
  pages: [
    {
      pageNumber: 1,
      panels: [
        {
          panelId: 'p1',
          panelNumber: 1,
          readingOrder: 1,
          direction: 'Toàn cảnh bến đò lúc rạng sáng.',
          lines: [line(1, 'Rain falls on the old harbor.')],
          bibleEntries: [],
          beats: [],
        },
        {
          panelId: 'p2',
          panelNumber: 2,
          readingOrder: 2,
          direction: null,
          lines: [line(2, 'Mai opens the red box.')],
          bibleEntries: [
            {
              id: 'b1',
              name: 'Mai',
              category: 'Character',
              canonStatus: 'CanonLocked',
              lineIds: ['l2'],
            },
          ],
          beats: [
            {
              beatId: 'bt1',
              threadId: 't1',
              threadTitle: 'The red box',
              threadKind: 'Mystery',
              beatKind: 'Hint',
              scriptLineId: 'l2',
              quotedText: 'red box',
              isRetracted: false,
            },
          ],
        },
      ],
    },
    { pageNumber: 2, panels: [] },
  ],
  unplacedLines: [],
  chapterBeats: [],
  threads: [],
};

function renderMode(props: Partial<Parameters<typeof ScriptPanelMode>[0]> = {}) {
  const handlers = {
    onSelectPanel: vi.fn(),
    onEditPanel: vi.fn(),
    onCreateEntry: vi.fn().mockResolvedValue(true),
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <ScriptPanelMode
          chapterId='c1'
          seriesId='s1'
          isWriter={false}
          canEdit
          savedLines={[]}
          hasUnsavedText={false}
          selected={null}
          urlPanelId={null}
          {...handlers}
          {...props}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return handlers;
}

describe('ScriptPanelMode', () => {
  beforeEach(() => {
    vi.mocked(storyService.storyboard).mockReset().mockResolvedValue(board);
    vi.mocked(storyService.threads).mockReset().mockResolvedValue([]);
  });

  it('opens the deep-linked panel and lists its Bible entries with Canon status and beats', async () => {
    renderMode({ urlPanelId: 'p2' });
    const links = await screen.findByRole('complementary');
    expect(within(links).getByText('Mai')).toBeInTheDocument();
    expect(within(links).getByText('Đã khoá Canon')).toBeInTheDocument();
    expect(within(links).getByText('The red box')).toBeInTheDocument();
    expect(within(links).queryByText('Dấu mốc của chương')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chọn khung 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('hides empty link sections and reports the panel shown to the parent', async () => {
    const { onSelectPanel } = renderMode();
    const links = await screen.findByRole('complementary');
    expect(
      within(links).getByText('Khung này chưa gắn mục Bible hay tuyến truyện nào.'),
    ).toBeInTheDocument();
    expect(within(links).queryByText('Mục Series Bible')).not.toBeInTheDocument();
    expect(onSelectPanel).toHaveBeenCalledWith({ pageNumber: 1, panelNumber: 1 }, 'p1');
  });

  it('"Sửa khung" asks to switch to text mode at that panel', async () => {
    const { onEditPanel } = renderMode({ selected: { pageNumber: 1, panelNumber: 2 } });
    const cards = await screen.findAllByTestId('panel-mode-card');
    await userEvent.click(within(cards[1]).getByRole('button', { name: /Sửa khung/ }));
    expect(onEditPanel).toHaveBeenCalledWith({ pageNumber: 1, panelNumber: 2 });
  });

  it('creates a Bible entry from the excerpt of the selected line', async () => {
    const { onCreateEntry } = renderMode({ selected: { pageNumber: 1, panelNumber: 1 } });
    await userEvent.click(await screen.findByRole('button', { name: /Rain falls/ }));
    const excerpt = screen.getByLabelText('Đoạn trích trong dòng');
    await userEvent.clear(excerpt);
    await userEvent.type(excerpt, 'old harbor');
    await userEvent.selectOptions(screen.getByLabelText('Loại mục'), 'Location');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo và gắn vào dòng' }));
    expect(onCreateEntry).toHaveBeenCalledWith('l1', 'old harbor', 'Location');
    expect(await screen.findByText('Đã tạo mục Bible nháp và gắn vào dòng.')).toBeInTheDocument();
  });

  it('blocks an excerpt that is not in the line', async () => {
    renderMode({ selected: { pageNumber: 1, panelNumber: 1 } });
    await userEvent.click(await screen.findByRole('button', { name: /Rain falls/ }));
    const excerpt = screen.getByLabelText('Đoạn trích trong dòng');
    await userEvent.clear(excerpt);
    await userEvent.type(excerpt, 'sunny');
    expect(screen.getByText('Đoạn trích phải nằm nguyên văn trong dòng.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo và gắn vào dòng' })).toBeDisabled();
  });

  it('shows no edit controls to read-only roles', async () => {
    renderMode({ canEdit: false, isWriter: false, selected: { pageNumber: 1, panelNumber: 1 } });
    await screen.findAllByTestId('panel-mode-card');
    expect(screen.queryByRole('button', { name: /Sửa khung/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Dòng đang chọn')).not.toBeInTheDocument();
  });

  it('pages to the next page', async () => {
    const { onSelectPanel } = renderMode({ selected: { pageNumber: 1, panelNumber: 1 } });
    await userEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
    expect(onSelectPanel).toHaveBeenCalledWith({ pageNumber: 2, panelNumber: 0 }, null);
  });

  it('shows the panel description under the panel title', async () => {
    renderMode({ selected: { pageNumber: 1, panelNumber: 1 } });
    expect(await screen.findByText('Toàn cảnh bến đò lúc rạng sáng.')).toBeInTheDocument();
    expect(screen.getAllByTestId('panel-mode-direction')).toHaveLength(1);
  });

  it('keeps the selected page while the URL still names a panel of the previous page', async () => {
    const { onSelectPanel } = renderMode({
      selected: { pageNumber: 2, panelNumber: 0 },
      urlPanelId: 'p1',
    });
    expect(await screen.findByText(/2\/2/)).toBeInTheDocument();
    expect(onSelectPanel).not.toHaveBeenCalledWith({ pageNumber: 1, panelNumber: 1 }, 'p1');
  });
});
