import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Check, History, MessageSquare, RotateCcw } from 'lucide-react';
import { useWorkspaceMembers } from '@/hooks/queries/useWorkspaces';
import { useTranslation } from '@/lib/i18n';
import {
  storyService,
  type StoryCommentDto,
  type StoryRevisionDto,
  type StoryTargetType,
} from '@/services/story.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Alert, Badge, Button, Card, Field, Input, Modal, Tabs, Textarea } from '@/shared/ui';
import { getStoredCurrentUserId } from '@/types/workspace';

export interface StoryActivityTarget {
  targetType: StoryTargetType;
  targetId: string;
  title: string;
  rowVersion: number;
}

interface Props {
  seriesId: string;
  workspaceId?: string;
  role?: string | null;
  target: StoryActivityTarget;
  initialTab?: 'history' | 'comments';
  onClose: () => void;
  onReverted?: () => void | Promise<unknown>;
}

const prefix = 'features.story.activity.';

function parseSnapshot(json: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function diffTopLevelKeys(currentJson: string, olderJson?: string): string[] {
  const current = parseSnapshot(currentJson);
  const older = olderJson ? parseSnapshot(olderJson) : null;
  if (!current || !older) return [];
  const keys = new Set([...Object.keys(older), ...Object.keys(current)]);
  return [...keys].filter((key) => JSON.stringify(older[key]) !== JSON.stringify(current[key]));
}

function getRevertRowVersion(revision: StoryRevisionDto, currentRowVersion: number): number {
  const snap = parseSnapshot(revision.snapshotJson);
  if (snap?.deleted === true) {
    if (typeof snap.RowVersion === 'number') return snap.RowVersion;
    if (typeof snap.rowVersion === 'number') return snap.rowVersion;
  }
  return currentRowVersion;
}

export function StoryActivity({
  seriesId,
  workspaceId,
  role,
  target,
  initialTab = 'history',
  onClose,
  onReverted,
}: Props) {
  const { t, lang } = useTranslation();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'history' | 'comments'>(initialTab);
  const [actionError, setActionError] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const upperRole = role?.toUpperCase();
  const writer = upperRole === 'WRITER';
  const publisher = upperRole === 'PUBLISHER';
  const currentUserId = getStoredCurrentUserId();

  const members = useWorkspaceMembers(workspaceId || undefined);
  const memberNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members.data ?? []) {
      map.set(member.userId, member.fullName || member.email || '—');
    }
    return map;
  }, [members.data]);

  const memberName = (userId: string | null | undefined) =>
    (userId ? memberNames.get(userId) : undefined) ?? '—';

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(iso),
    );

  const revisions = useQuery({
    queryKey: ['story-revisions', seriesId, target.targetType, target.targetId],
    queryFn: () => storyService.listRevisions(seriesId, target.targetType, target.targetId),
    enabled: Boolean(seriesId && target.targetId),
  });

  const comments = useQuery({
    queryKey: ['story-comments', seriesId, target.targetType, target.targetId],
    queryFn: () => storyService.listComments(seriesId, target.targetType, target.targetId),
    enabled: Boolean(seriesId && target.targetId),
  });

  const revertMutation = useMutation({
    mutationFn: ({ revisionId, rowVersion }: { revisionId: string; rowVersion: number }) =>
      storyService.revertRevision(seriesId, revisionId, rowVersion),
    retry: false,
    onSuccess: async () => {
      setActionError('');
      await Promise.all([revisions.refetch(), onReverted?.()]);
    },
    onError: async (error) => {
      const msg =
        (isAxiosError<{ error?: string }>(error) && error.response?.data?.error) ||
        t('features.story.failed');
      setActionError(msg);
      if (isAxiosError(error) && error.response?.status === 409) {
        await Promise.all([revisions.refetch(), onReverted?.()]);
      }
    },
  });

  const commentMutation = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    retry: false,
    onSuccess: async () => {
      setActionError('');
      await comments.refetch();
    },
    onError: (error) => {
      setActionError(
        (isAxiosError<{ error?: string }>(error) && error.response?.data?.error) ||
          t('features.story.failed'),
      );
    },
  });

  async function handleRevert(revision: StoryRevisionDto) {
    setActionError('');
    const ok = await confirm({
      title: t(prefix + 'revertTitle'),
      description: t(prefix + 'revertConfirm'),
      confirmLabel: t(prefix + 'revertBtn'),
      variant: 'warning',
    });
    if (!ok) return;
    revertMutation.mutate({
      revisionId: revision.id,
      rowVersion: getRevertRowVersion(revision, target.rowVersion),
    });
  }

  const rootComments: StoryCommentDto[] = [];
  const repliesByParent = new Map<string, StoryCommentDto[]>();
  for (const comment of comments.data ?? []) {
    if (!comment.parentCommentId) {
      rootComments.push(comment);
    } else {
      const list = repliesByParent.get(comment.parentCommentId);
      if (list) list.push(comment);
      else repliesByParent.set(comment.parentCommentId, [comment]);
    }
  }

  const busy = revertMutation.isPending || commentMutation.isPending;

  const renderComment = (comment: StoryCommentDto, isReply = false) => {
    const canResolve =
      !comment.resolvedAt &&
      (writer || (Boolean(currentUserId) && comment.authorId === currentUserId));
    return (
      <div
        key={comment.id}
        className={`space-y-1.5 ${comment.resolvedAt ? 'opacity-60' : ''} ${
          isReply ? 'ml-4 border-l border-studio-line pl-3' : ''
        }`}
      >
        <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-muted'>
          <span className='font-medium text-studio-ink'>{memberName(comment.authorId)}</span>
          <span>{formatDate(comment.createdAt)}</span>
        </div>
        <p className='whitespace-pre-wrap text-sm text-studio-ink'>{comment.body}</p>
        <div className='flex flex-wrap items-center gap-2'>
          {comment.resolvedAt && (
            <Badge tone='success'>
              {t(prefix + 'resolvedBy', { name: memberName(comment.resolvedBy) })}
            </Badge>
          )}
          {canResolve && (
            <Button
              size='sm'
              variant='ghost'
              disabled={busy}
              leadingIcon={<Check size={14} />}
              onClick={() =>
                commentMutation.mutate(() => storyService.resolveComment(seriesId, comment.id))
              }
            >
              {t(prefix + 'resolve')}
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <Modal
      isOpen
      size='lg'
      dismissible={!busy}
      onClose={onClose}
      title={t(prefix + 'title')}
      description={target.title}
      closeLabel={t('common.actions.close')}
    >
      <div className='space-y-4'>
        <Tabs
          aria-label={t(prefix + 'tabsLabel')}
          value={tab}
          onChange={(next) => {
            setActionError('');
            setTab(next as 'history' | 'comments');
          }}
          items={[
            {
              id: 'history',
              label: t(prefix + 'historyTab'),
              icon: <History size={16} />,
              count: revisions.data?.length,
            },
            {
              id: 'comments',
              label: t(prefix + 'commentsTab'),
              icon: <MessageSquare size={16} />,
              count: comments.data?.length,
            },
          ]}
        />

        {actionError && <Alert tone='danger'>{actionError}</Alert>}

        {tab === 'history' && (
          <div className='space-y-3'>
            {revisions.isPending && <Alert announce>{t('common.loading')}</Alert>}
            {revisions.isError && <Alert tone='danger'>{t('features.story.loadFailed')}</Alert>}
            {revisions.data && revisions.data.length === 0 && (
              <p className='text-sm text-studio-ink-muted'>{t(prefix + 'emptyHistory')}</p>
            )}
            {revisions.data?.map((rev, index) => {
              const older = revisions.data[index + 1];
              const changed = older ? diffTopLevelKeys(rev.snapshotJson, older.snapshotJson) : [];
              return (
                <Card padding='md' key={rev.id} className='space-y-2'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted'>
                      <span className='font-medium text-studio-ink'>
                        {memberName(rev.changedBy)}
                      </span>
                      <span>{formatDate(rev.changedAt)}</span>
                      {rev.revertOfRevisionId && (
                        <Badge tone='warning'>{t(prefix + 'revertedBadge')}</Badge>
                      )}
                    </div>
                    {writer && index > 0 && (
                      <Button
                        size='sm'
                        variant='secondary'
                        disabled={busy}
                        leadingIcon={<RotateCcw size={14} />}
                        onClick={() => void handleRevert(rev)}
                      >
                        {t(prefix + 'revertToThis')}
                      </Button>
                    )}
                  </div>
                  <p className='text-xs text-studio-ink-muted'>
                    {older
                      ? changed.length > 0
                        ? t(prefix + 'changedFields', { fields: changed.join(', ') })
                        : '—'
                      : t(prefix + 'initialVersion')}
                  </p>
                  {rev.reason && <p className='text-xs text-studio-ink-muted'>{rev.reason}</p>}
                </Card>
              );
            })}
          </div>
        )}

        {tab === 'comments' && (
          <div className='space-y-4'>
            {comments.isPending && <Alert announce>{t('common.loading')}</Alert>}
            {comments.isError && <Alert tone='danger'>{t('features.story.loadFailed')}</Alert>}
            {comments.data && rootComments.length === 0 && (
              <p className='text-sm text-studio-ink-muted'>{t(prefix + 'emptyComments')}</p>
            )}
            <div className='space-y-3'>
              {rootComments.map((root) => {
                const replies = repliesByParent.get(root.id) ?? [];
                const replyValue = replyDrafts[root.id] ?? '';
                return (
                  <Card padding='md' key={root.id} className='space-y-3'>
                    {renderComment(root)}
                    {replies.length > 0 && (
                      <div className='space-y-2'>
                        {replies.map((reply) => renderComment(reply, true))}
                      </div>
                    )}
                    {!publisher && (
                      <form
                        className='ml-4 flex items-center gap-2 border-l border-studio-line pl-3'
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = replyValue.trim();
                          if (!trimmed || trimmed.length > 2000 || busy) return;
                          commentMutation.mutate(async () => {
                            await storyService.replyComment(seriesId, root.id, trimmed);
                            setReplyDrafts((prev) => ({ ...prev, [root.id]: '' }));
                          });
                        }}
                      >
                        <Input
                          maxLength={2000}
                          aria-label={t(prefix + 'replyPlaceholder')}
                          placeholder={t(prefix + 'replyPlaceholder')}
                          value={replyValue}
                          disabled={busy}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [root.id]: e.target.value }))
                          }
                        />
                        <Button
                          type='submit'
                          size='sm'
                          variant='primary'
                          disabled={busy || !replyValue.trim() || replyValue.length > 2000}
                        >
                          {t(prefix + 'replySubmit')}
                        </Button>
                      </form>
                    )}
                  </Card>
                );
              })}
            </div>

            {!publisher && (
              <form
                className='space-y-2 border-t border-studio-line pt-3'
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = commentBody.trim();
                  if (!trimmed || trimmed.length > 2000 || busy) return;
                  commentMutation.mutate(async () => {
                    await storyService.addComment(seriesId, {
                      targetType: target.targetType,
                      targetId: target.targetId,
                      body: trimmed,
                    });
                    setCommentBody('');
                  });
                }}
              >
                <Field
                  label={t(prefix + 'newCommentLabel')}
                  hint={t(prefix + 'commentCounter', { count: commentBody.length })}
                >
                  <Textarea
                    maxLength={2000}
                    placeholder={t(prefix + 'newCommentPlaceholder')}
                    value={commentBody}
                    disabled={busy}
                    onChange={(e) => setCommentBody(e.target.value)}
                  />
                </Field>
                <Button variant='primary'
                  type='submit'
                  size='sm'
                  disabled={busy || !commentBody.trim() || commentBody.length > 2000}
                >
                  {t(prefix + 'newCommentSubmit')}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
