import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type PlotThreadDto } from '@/services/story.service';
import { ScriptStoryStrip } from './ScriptStoryStrip';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: { outline: vi.fn(), threads: vi.fn() },
}));

const chapter = (id: string, chapterNumber: number, arcIds: string[] = []) => ({
  id,
  chapterNumber,
  title: null,
  status: 'Draft',
  scriptStatus: 'Draft' as const,
  inStoryOrder: null,
  storyTimeLabel: null,
  arcIds,
  rowVersion: 1,
});

const thread = (
  id: string,
  openedIn: string,
  beats: [PlotThreadDto['beats'][number]['beatKind'], string][],
  extra: Partial<PlotThreadDto> = {},
): PlotThreadDto => ({
  id,
  title: `Tuyến ${id}`,
  kind: 'Mystery',
  status: 'Open',
  openedInChapterId: openedIn,
  plannedPayoffChapter: null,
  resolvedInChapterId: null,
  ownerUserId: 'u',
  abandonReason: null,
  reopenReason: null,
  rowVersion: 1,
  entries: [],
  beats: beats.map(([beatKind, chapterId], i) => ({
    id: `${id}-${i}`,
    beatKind,
    chapterId,
    chapterNumber: 0,
    scriptLineId: null,
    lineOrder: null,
    narrationMode: null,
    quotedText: null,
    isLineDeleted: false,
    isRetracted: false,
    createdBy: 'u',
    createdAt: '',
    retractedAt: null,
    retractedBy: null,
    retractedReason: null,
  })),
  ...extra,
});

function renderStrip() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <MemoryRouter>
          <ScriptStoryStrip workspaceId='w' seriesId='s' chapterId='c3' chapterNumber={3} />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe('ScriptStoryStrip', () => {
  it('nhóm tuyến theo việc tuyến làm ở chương đang viết', async () => {
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 's',
      arcs: [
        { id: 'a1', title: 'Đất nước Sóng', order: 1, goal: null, status: 'Active', reopenReason: null, rowVersion: 1, chapterIds: ['c3'] },
      ],
      chapters: [chapter('c1', 1), chapter('c3', 3, ['a1']), chapter('c5', 5)],
    });
    vi.mocked(storyService.threads).mockResolvedValue([
      thread('mo', 'c3', [['Setup', 'c3']]),
      thread('tien', 'c1', [['Setup', 'c1'], ['Escalate', 'c3']]),
      thread('tra', 'c1', [['Setup', 'c1'], ['Payoff', 'c3']]),
      thread('han', 'c1', [['Setup', 'c1']], { plannedPayoffChapter: 3 }),
      thread('qua', 'c1', [['Setup', 'c1']]),
      thread('sau', 'c5', [['Setup', 'c5']]),
      thread('bo', 'c1', [['Setup', 'c1']], { status: 'Abandoned' }),
    ]);

    renderStrip();

    expect(await screen.findByRole('link', { name: 'Đất nước Sóng' })).toHaveAttribute(
      'href',
      '/workspaces/w/series/s/story',
    );
    expect(within(screen.getByTestId('story-strip-opened')).getByText('Tuyến mo')).toBeInTheDocument();
    expect(within(screen.getByTestId('story-strip-progress')).getByText('Tuyến tien')).toBeInTheDocument();
    expect(within(screen.getByTestId('story-strip-payoff')).getByText('Tuyến tra')).toBeInTheDocument();
    expect(within(screen.getByTestId('story-strip-due')).getByText('Tuyến han')).toBeInTheDocument();
    expect(within(screen.getByTestId('story-strip-carried')).getByText('Tuyến qua')).toBeInTheDocument();
    expect(screen.queryByText('Tuyến sau')).not.toBeInTheDocument();
    expect(screen.queryByText('Tuyến bo')).not.toBeInTheDocument();
  });

  it('ẩn khi chương không có arc và tuyến', async () => {
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 's',
      arcs: [],
      chapters: [chapter('c3', 3)],
    });
    vi.mocked(storyService.threads).mockResolvedValue([]);

    renderStrip();

    await vi.waitFor(() => expect(storyService.threads).toHaveBeenCalled());
    expect(screen.queryByTestId('script-story-strip')).not.toBeInTheDocument();
  });
});
