import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';
import {
  storyService,
  type StoryCommentDto,
  type StoryRevisionDto,
} from '@/services/story.service';
import { workspaceService } from '@/services/workspace.service';
import { StoryActivity, type StoryActivityTarget } from './StoryActivity';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: {
    listRevisions: vi.fn(),
    revertRevision: vi.fn(),
    listComments: vi.fn(),
    addComment: vi.fn(),
    replyComment: vi.fn(),
    resolveComment: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

let mockCurrentUserId = 'u-writer';
vi.mock('@/types/workspace', () => ({
  getStoredCurrentUserId: () => mockCurrentUserId,
}));

const target: StoryActivityTarget = {
  targetType: 'Arc',
  targetId: 'arc-1',
  title: 'Arrival',
  rowVersion: 7,
};

const revisions: StoryRevisionDto[] = [
  {
    id: 'rev-2',
    seriesId: 's-1',
    targetType: 'Arc',
    targetId: 'arc-1',
    snapshotJson: JSON.stringify({ title: 'Arrival v2', goal: 'Reach port' }),
    changedBy: 'u-editor',
    changedAt: '2026-12-10T10:00:00Z',
    reason: null,
    revertOfRevisionId: null,
  },
  {
    id: 'rev-1',
    seriesId: 's-1',
    targetType: 'Arc',
    targetId: 'arc-1',
    snapshotJson: JSON.stringify({ title: 'Arrival', goal: 'Reach port' }),
    changedBy: 'u-writer',
    changedAt: '2026-12-09T10:00:00Z',
    reason: null,
    revertOfRevisionId: 'rev-0',
  },
];

const comments: StoryCommentDto[] = [
  {
    id: 'c-1',
    seriesId: 's-1',
    targetType: 'Arc',
    targetId: 'arc-1',
    parentCommentId: null,
    body: 'Check pacing here',
    authorId: 'u-editor',
    createdAt: '2026-12-10T09:00:00Z',
    resolvedAt: null,
    resolvedBy: null,
  },
  {
    id: 'c-2',
    seriesId: 's-1',
    targetType: 'Arc',
    targetId: 'arc-1',
    parentCommentId: 'c-1',
    body: 'Agreed, trimming two beats',
    authorId: 'u-writer',
    createdAt: '2026-12-10T09:30:00Z',
    resolvedAt: '2026-12-10T09:45:00Z',
    resolvedBy: 'u-writer',
  },
  {
    id: 'c-3',
    seriesId: 's-1',
    targetType: 'Arc',
    targetId: 'arc-1',
    parentCommentId: null,
    body: 'Another root note',
    authorId: 'u-artist',
    createdAt: '2026-12-10T10:00:00Z',
    resolvedAt: null,
    resolvedBy: null,
  },
];

function renderActivity(
  role = 'WRITER',
  initialTab: 'history' | 'comments' = 'history',
  onReverted = vi.fn(),
) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <ConfirmProvider>
          <StoryActivity
            seriesId='s-1'
            workspaceId='ws-1'
            role={role}
            target={target}
            initialTab={initialTab}
            onClose={vi.fn()}
            onReverted={onReverted}
          />
        </ConfirmProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe('StoryActivity', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
    mockCurrentUserId = 'u-writer';
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      {
        userId: 'u-writer',
        fullName: 'Minh Writer',
        email: 'w@test.local',
        role: 'Writer',
        isOwner: false,
        joinedAt: '',
      },
      {
        userId: 'u-editor',
        fullName: 'Lan Editor',
        email: 'e@test.local',
        role: 'Editor',
        isOwner: false,
        joinedAt: '',
      },
      {
        userId: 'u-artist',
        fullName: 'An Artist',
        email: 'a@test.local',
        role: 'Artist',
        isOwner: false,
        joinedAt: '',
      },
    ]);
    vi.mocked(storyService.listRevisions).mockResolvedValue(revisions);
    vi.mocked(storyService.listComments).mockResolvedValue(comments);
  });

  it('renders history newest first with diff line and reverted badge', async () => {
    renderActivity('WRITER', 'history');
    expect(await screen.findByText('Lan Editor')).toBeVisible();
    expect(screen.getByText('Changed: title')).toBeVisible();
    expect(screen.getByText('Initial version')).toBeVisible();
    expect(screen.getByText('Reverted')).toBeVisible();
    const names = screen.getAllByText(/Editor|Writer/);
    expect(names[0]).toHaveTextContent('Lan Editor');
    expect(names[1]).toHaveTextContent('Minh Writer');
  });

  it('sends the right rowVersion on revert for Writer and hides revert for non-Writers', async () => {
    const user = userEvent.setup();
    const onReverted = vi.fn();
    vi.mocked(storyService.revertRevision).mockResolvedValue(revisions[0]);
    const { unmount } = renderActivity('WRITER', 'history', onReverted);

    const revertButtons = await screen.findAllByRole('button', { name: 'Revert to this' });
    expect(revertButtons).toHaveLength(1);
    await user.click(revertButtons[0]);
    await user.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(storyService.revertRevision).toHaveBeenCalledWith('s-1', 'rev-1', 7),
    );
    expect(onReverted).toHaveBeenCalled();

    unmount();
    renderActivity('EDITOR', 'history');
    expect(await screen.findByText('Lan Editor')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Revert to this' })).toBeNull();
  });

  it('uses snapshot RowVersion when reverting a deleted snapshot', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.listRevisions).mockResolvedValue([
      revisions[0],
      {
        ...revisions[1],
        id: 'rev-del',
        snapshotJson: JSON.stringify({ deleted: true, RowVersion: 12, title: 'Old' }),
      },
    ]);
    vi.mocked(storyService.revertRevision).mockResolvedValue(revisions[0]);
    renderActivity('WRITER', 'history');

    await user.click(await screen.findByRole('button', { name: 'Revert to this' }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(storyService.revertRevision).toHaveBeenCalledWith('s-1', 'rev-del', 12),
    );
  });

  it('shows server error and refetches on 409 revert conflict without resending', async () => {
    const user = userEvent.setup();
    const onReverted = vi.fn();
    vi.mocked(storyService.revertRevision).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { error: 'Arc was updated concurrently.' } },
    });
    renderActivity('WRITER', 'history', onReverted);

    await user.click(await screen.findByRole('button', { name: 'Revert to this' }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Arc was updated concurrently.')).toBeVisible();
    expect(storyService.revertRevision).toHaveBeenCalledTimes(1);
    expect(storyService.listRevisions).toHaveBeenCalledTimes(2);
    expect(onReverted).toHaveBeenCalled();
  });

  it('posts reply to the root comment', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.replyComment).mockResolvedValue({
      ...comments[1],
      id: 'c-4',
      body: 'Will adjust',
    });
    renderActivity('EDITOR', 'comments');

    const replyInputs = await screen.findAllByPlaceholderText('Write a reply...');
    expect(replyInputs).toHaveLength(2);
    await user.type(replyInputs[0], 'Will adjust');
    const replyButtons = screen.getAllByRole('button', { name: 'Reply' });
    await user.click(replyButtons[0]);

    await waitFor(() =>
      expect(storyService.replyComment).toHaveBeenCalledWith('s-1', 'c-1', 'Will adjust'),
    );
  });

  it('shows resolve action only to the Writer or the comment author', async () => {
    mockCurrentUserId = 'u-editor';
    const { unmount } = renderActivity('EDITOR', 'comments');
    await screen.findByText('Check pacing here');
    // u-editor authored c-1 (unresolved) but not c-3 (u-artist, unresolved)
    expect(screen.getAllByRole('button', { name: 'Mark resolved' })).toHaveLength(1);
    expect(screen.getByText('Resolved · Minh Writer')).toBeVisible();

    unmount();
    mockCurrentUserId = 'u-writer';
    renderActivity('WRITER', 'comments');
    await screen.findByText('Check pacing here');
    // Writer sees Mark resolved on both unresolved comments (c-1 and c-3)
    expect(screen.getAllByRole('button', { name: 'Mark resolved' })).toHaveLength(2);
  });

  it('hides comment and reply inputs for Publisher', async () => {
    renderActivity('PUBLISHER', 'comments');
    expect(await screen.findByText('Check pacing here')).toBeVisible();
    expect(screen.queryByPlaceholderText('Write a reply...')).toBeNull();
    expect(screen.queryByPlaceholderText('Add a comment...')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Post comment' })).toBeNull();
  });
});
