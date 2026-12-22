import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { chapterService } from '@/services/chapter.service';
import {
  CollaborationRequestError,
  seriesCollaborationService,
  type SeriesCollaborationDto,
} from '@/services/seriesCollaboration.service';
import type { SeriesDto } from '@/services/series.service';
import { ProposeCollaborationDialog } from './ProposeCollaborationDialog';
import { PersonalWorkspaceOverview } from '@/shared/views/studio-overview/PersonalWorkspaceOverview';
import { CollaborationInboxPanel } from './CollaborationInboxPanel';

vi.mock('@/services/chapter.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/chapter.service')>();
  return { ...actual, chapterService: { getChaptersBySeries: vi.fn() } };
});

vi.mock('@/services/seriesCollaboration.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/seriesCollaboration.service')>();
  return {
    ...actual,
    seriesCollaborationService: {
      mine: vi.fn(),
      studioChapters: vi.fn(),
      sendToStudio: vi.fn(),
      propose: vi.fn(),
      inbox: vi.fn(),
      accept: vi.fn(),
      decline: vi.fn(),
      getSample: vi.fn(),
    },
  };
});

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );

const proposal: SeriesCollaborationDto = {
  id: 'col-1',
  sourceSeriesId: 'src-1',
  seriesTitle: 'Đèn Lồng Gió',
  studioWorkspaceId: 'ws-1',
  studioName: 'KomaForge',
  proposedByUserId: 'u-writer',
  proposedByName: 'Minh Anh',
  status: 'Pending',
  importChapterCount: 7,
  importBibleEntryCount: 3,
  message: 'Mời đọc thử',
  createdAt: '2026-12-17T00:00:00Z',
  samples: [{ chapterId: 'ch-1', chapterNumber: 1, chapterTitle: 'Bến đò', scriptVersionId: 'v1' }],
};

beforeEach(() => {
  localStorage.setItem('panelforge_lang', 'vi');
  vi.clearAllMocks();
});

describe('ProposeCollaborationDialog (COL-05, COL-09)', () => {
  beforeEach(() => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [{ id: 'ch-1', chapterNumber: 1, title: 'Bến đò' }],
    } as never);
  });

  it('keeps Send disabled until the terms box is ticked, then sends termsAccepted', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.propose).mockResolvedValue(proposal);
    wrap(<ProposeCollaborationDialog isOpen onClose={vi.fn()} seriesId='src-1' />);

    await user.type(screen.getByTestId('propose-collaboration-email'), 'producer@panelforge.com');
    await user.click(await screen.findByTestId('propose-sample-1'));
    const submit = () => screen.getByTestId('propose-collaboration-submit');
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveAccessibleDescription('Tick xác nhận để gửi');

    await user.click(screen.getByTestId('propose-collaboration-terms'));
    expect(submit()).toBeEnabled();
    await user.click(submit());

    await waitFor(() =>
      expect(seriesCollaborationService.propose).toHaveBeenCalledWith('src-1', {
        producerEmail: 'producer@panelforge.com',
        sampleChapterIds: ['ch-1'],
        termsAccepted: true,
        message: undefined,
        studioWorkspaceId: undefined,
      }),
    );
  });

  it('asks for a Studio when the email maps to several Studios (400 details)', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.propose).mockRejectedValueOnce(
      new CollaborationRequestError('many', 400, 'VALIDATION_FAILED', [
        { id: 'ws-a', name: 'Studio A' },
        { id: 'ws-b', name: 'Studio B' },
      ]),
    );
    wrap(<ProposeCollaborationDialog isOpen onClose={vi.fn()} seriesId='src-1' />);

    await user.type(screen.getByTestId('propose-collaboration-email'), 'p@x.com');
    await user.click(await screen.findByTestId('propose-sample-1'));
    await user.click(screen.getByTestId('propose-collaboration-terms'));
    await user.click(screen.getByTestId('propose-collaboration-submit'));

    const picker = await screen.findByTestId('propose-collaboration-studio');
    expect(screen.getByTestId('propose-collaboration-submit')).toBeDisabled();
    await user.selectOptions(picker, 'ws-b');
    await user.click(screen.getByTestId('propose-collaboration-submit'));
    await waitFor(() =>
      expect(seriesCollaborationService.propose).toHaveBeenLastCalledWith(
        'src-1',
        expect.objectContaining({ studioWorkspaceId: 'ws-b' }),
      ),
    );
  });
});

describe('CollaborationInboxPanel (COL-05 Studio side)', () => {
  beforeEach(() => {
    vi.mocked(seriesCollaborationService.inbox).mockResolvedValue([proposal]);
  });

  it('accepts a pending proposal', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.accept).mockResolvedValue({
      ...proposal,
      status: 'Active',
      studioSeriesId: 'ser-new',
    });
    wrap(<CollaborationInboxPanel workspaceId='ws-1' />);

    await user.click(await screen.findByTestId('collaboration-accept'));
    expect(seriesCollaborationService.accept).not.toHaveBeenCalled();
    const dialog = screen.getByTestId('collaboration-accept-dialog');
    expect(dialog).toHaveTextContent('Nhập 7 chương có kịch bản, trong đó 1 chương mẫu');
    expect(dialog).toHaveTextContent('3 mục Bible');
    await user.dblClick(within(dialog).getByTestId('collaboration-accept-confirm'));
    expect(seriesCollaborationService.accept).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(seriesCollaborationService.accept).toHaveBeenCalledWith('col-1'));
  });

  it('keeps an accept error inside the dialog', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.accept).mockRejectedValueOnce(new Error('Conflict'));
    wrap(<CollaborationInboxPanel workspaceId='ws-1' />);
    await user.click(await screen.findByTestId('collaboration-accept'));
    await user.click(screen.getByTestId('collaboration-accept-confirm'));
    expect(
      await within(screen.getByTestId('collaboration-accept-dialog')).findByText('Conflict'),
    ).toBeVisible();
    await waitFor(() => expect(seriesCollaborationService.inbox).toHaveBeenCalledTimes(2));
  });

  it('declines only with a reason', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.decline).mockResolvedValue({
      ...proposal,
      status: 'Declined',
    });
    wrap(<CollaborationInboxPanel workspaceId='ws-1' />);

    await user.click(await screen.findByTestId('collaboration-decline'));
    const confirm = screen.getByTestId('collaboration-decline-confirm');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByTestId('collaboration-decline-reason'), 'Chưa hợp dòng truyện');
    await user.click(confirm);
    await waitFor(() =>
      expect(seriesCollaborationService.decline).toHaveBeenCalledWith(
        'col-1',
        'Chưa hợp dòng truyện',
      ),
    );
  });

  it('reads the sample chapters read-only and can decline from the reader', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.inbox).mockResolvedValue([
      {
        ...proposal,
        samples: [
          ...proposal.samples,
          { chapterId: 'ch-2', chapterNumber: 2, chapterTitle: 'Đêm rằm', scriptVersionId: 'v2' },
        ],
      },
    ]);
    vi.mocked(seriesCollaborationService.getSample).mockImplementation(
      async (_id, chapterId) =>
        ({
          chapterId,
          rows: [
            {
              key: `line:${chapterId}`,
              type: 'Action',
              page: 1,
              panel: 1,
              text: `Lời ${chapterId}`,
            },
          ],
        }) as never,
    );
    wrap(<CollaborationInboxPanel workspaceId='ws-1' />);
    await user.click(await screen.findByTestId('collaboration-read-samples'));
    expect(await screen.findByText('Lời ch-1')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Chương sau' }));
    expect(await screen.findByText('Lời ch-2')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Chương sau' })).toBeDisabled();
    await user.click(
      within(screen.getByTestId('collaboration-sample-reader')).getByRole('button', {
        name: 'Từ chối',
      }),
    );
    expect(screen.getByTestId('collaboration-decline-dialog')).toBeVisible();
  });

  it('renders nothing when no proposal is pending', async () => {
    vi.mocked(seriesCollaborationService.inbox).mockResolvedValue([
      { ...proposal, status: 'Declined' },
    ]);
    const { container } = wrap(<CollaborationInboxPanel workspaceId='ws-1' />);
    await waitFor(() => expect(seriesCollaborationService.inbox).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="collaboration-inbox"]')).toBeNull();
  });
});

it('shows server chapter states and refreshes them after sending', async () => {
  const user = userEvent.setup();
  const service = seriesCollaborationService;
  vi.mocked(service.mine).mockResolvedValue([{ ...proposal, status: 'Active' }]);
  const chapters = (['InStudio', 'Ready', 'NoScript'] as const).map((state, i) => ({
    chapterId: String(i + 1),
    chapterNumber: i + 1,
    title: null,
    state,
    studioChapterId: state === 'InStudio' ? 'studio-1' : null,
  }));
  vi.mocked(service.studioChapters)
    .mockResolvedValueOnce(chapters)
    .mockResolvedValue(
      chapters.map((ch) => ({ ...ch, state: 'InStudio', studioChapterId: ch.chapterId })),
    );
  vi.mocked(service.sendToStudio).mockResolvedValue({
    studioSeriesId: 's',
    studioChapterId: 'c',
    versionNumber: 1,
  });
  wrap(
    <PersonalWorkspaceOverview
      workspaceId='ws-p'
      ownerName='Minh Anh'
      seriesList={
        [
          { id: 'src-1', title: 'Đèn Lồng Gió', chaptersCount: 3 },
          { id: 'src-2', title: 'Bến Đò Cuối', chaptersCount: 1 },
        ] as SeriesDto[]
      }
      loading={false}
      onCreateSeries={vi.fn()}
    />,
  );
  expect(await screen.findByText('Đang hợp tác · KomaForge')).toBeVisible();
  // Only a series without an open proposal can be proposed.
  expect(screen.queryByTestId('personal-propose-src-1')).toBeNull();
  expect(screen.getByTestId('personal-propose-src-2')).toBeVisible();
  expect(await screen.findByTestId('studio-chapter-state-1')).toHaveTextContent('Đã ở Studio');
  expect(screen.getByTestId('studio-chapter-state-3')).toHaveTextContent('Chưa có kịch bản');
  expect(screen.getAllByTestId(/^send-to-studio-/)).toHaveLength(1);
  await user.click(
    within(screen.getByTestId('studio-chapter-state-2')).getByTestId('send-to-studio-2'),
  );
  expect(service.sendToStudio).toHaveBeenCalledWith('src-1', '2');
  await waitFor(() => expect(screen.queryByTestId(/^send-to-studio-/)).toBeNull());
  expect(service.studioChapters).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('studio-chapter-state-3')).toHaveTextContent('Đã ở Studio');
});
