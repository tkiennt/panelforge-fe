import React, { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, ChevronDown } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesPath } from '@/app/routePaths';
import { attentionService, type AttentionRowDto, type AttentionSeverity } from '@/services/attention.service';
import { assignmentService } from '@/services/assignment.service';
import { useToast } from '@/shared/context/ToastContext';
import { Button, Field, Input, Modal, Panel, SelectMenu } from '@/shared/ui';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';

const severityDot: Record<AttentionSeverity, string> = {
  Critical: toneTokens.bad.dot,
  Warning: toneTokens.warn.dot,
  Info: toneTokens.doing.dot,
};

const ALL = 'all';
const DEFAULT_LIMIT = 5;
const MIN_UNLOCK_REASON_LENGTH = 10;

export const attentionQueryKey = (workspaceId?: string, seriesId?: string) =>
  ['attention', workspaceId ?? 'mine', seriesId ?? 'all'] as const;

/**
 * UHC-05: khối "Cần xử lý" từ bộ quét nền (khoá duyệt treo, quá hạn, chờ duyệt lâu…).
 * Có `workspaceId`: Producer xem cả Studio (lọc thêm theo `seriesId`) và bấm xử lý.
 * Không có: "Việc của tôi", chỉ các tình huống người xem được báo, chỉ có nút Mở.
 * Không có tình huống thì không chiếm chỗ.
 */
export const AttentionPanel: React.FC<{ workspaceId?: string; seriesId?: string; limit?: number }> = ({
  workspaceId,
  seriesId,
  limit = DEFAULT_LIMIT,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const unlockFormId = useId();
  const [kind, setKind] = useState(ALL);
  const [expanded, setExpanded] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<AttentionRowDto | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const canManage = Boolean(workspaceId);
  const queryKey = attentionQueryKey(workspaceId, seriesId);
  const { data } = useQuery({
    queryKey,
    queryFn: () =>
      workspaceId ? attentionService.getForWorkspace(workspaceId, seriesId) : attentionService.getMine(),
    retry: false,
  });

  const act = useMutation({
    mutationFn: async ({
      row,
      action,
      reason,
    }: {
      row: AttentionRowDto;
      action: 'unlock' | 'nudge' | 'resolve';
      reason?: string;
    }) => {
      if (action === 'nudge') return attentionService.nudge(row.itemId!);
      if (action === 'unlock')
        await assignmentService.releaseStageTaskReview(row.chapterId!, row.subjectId, reason);
      if (row.itemId) await attentionService.resolve(row.itemId, action === 'unlock' ? 'unlock' : 'manual');
    },
    onSuccess: (_, { action }) => {
      toast.success(t(`notifications.attention.toast.${action}`));
      setUnlockTarget(null);
      setUnlockReason('');
      setUnlockError(null);
      void queryClient.invalidateQueries({ queryKey: ['attention'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Việc người rời để lại đã có thẻ "Việc chưa giao" kèm nút giao lại (UHC-07), không lặp ở đây.
  const rows = (data ?? []).filter((r) => r.kind !== 'OrphanWork');
  if (rows.length === 0) return null;

  const kinds = [...new Set(rows.map((r) => r.kind))];
  const effectiveKind = kind !== ALL && kinds.includes(kind as AttentionRowDto['kind']) ? kind : ALL;
  const shown = effectiveKind === ALL ? rows : rows.filter((r) => r.kind === effectiveKind);
  const hasMore = shown.length > limit;
  const visible = expanded ? shown : shown.slice(0, limit);
  const busy = (row: AttentionRowDto) => act.isPending && act.variables?.row === row;
  const openHref = (row: AttentionRowDto) => {
    if (!row.seriesId) return null;
    if (canManage && row.chapterId)
      return buildSeriesPath(row.workspaceId, row.seriesId, `production?chapter=${row.chapterId}`);
    return buildSeriesPath(row.workspaceId, row.seriesId);
  };

  const openUnlockDialog = (row: AttentionRowDto) => {
    setUnlockTarget(row);
    setUnlockReason('');
    setUnlockError(null);
  };

  const submitUnlock = (event: React.FormEvent) => {
    event.preventDefault();
    if (!unlockTarget) return;
    const trimmed = unlockReason.trim();
    if (trimmed.length < MIN_UNLOCK_REASON_LENGTH) {
      setUnlockError(t('notifications.attention.unlockDialog.tooShort'));
      return;
    }
    setUnlockError(null);
    act.mutate({ row: unlockTarget, action: 'unlock', reason: trimmed });
  };

  return (
    <Panel
      title={t('notifications.attention.title')}
      icon={BellRing}
      count={rows.length}
      emphasis='attention'
      data-testid='attention-panel'
      actions={
        kinds.length > 1 ? (
          <SelectMenu
            size='sm'
            aria-label={t('notifications.attention.filterLabel')}
            value={effectiveKind}
            onChange={(value) => {
              setKind(value);
              setExpanded(false);
            }}
            options={[
              { value: ALL, label: t('notifications.attention.filterAll') },
              ...kinds.map((k) => ({ value: k, label: t(`notifications.attention.kinds.${k}`) })),
            ]}
            data-testid='attention-filter'
          />
        ) : undefined
      }
    >
      <ul className='@container divide-y divide-studio-line-soft'>
        {visible.map((row) => {
          const href = openHref(row);
          const meta = [
            row.seriesTitle,
            row.chapterNumber != null
              ? t('notifications.attention.chapter', { number: row.chapterNumber })
              : null,
            t(`notifications.attention.kinds.${row.kind}`),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li
              key={`${row.kind}-${row.subjectId}`}
              className='flex flex-col gap-2.5 py-3 first:pt-0 @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-4'
              data-testid={`attention-row-${row.subjectId}`}
            >
              <div className='flex min-w-0 flex-1 items-start gap-2.5'>
                <span className='mt-1.5 inline-flex shrink-0 items-center'>
                  <span className={cn('size-2.5 shrink-0 rounded-full', severityDot[row.severity])} aria-hidden='true' />
                  <span className='sr-only'>{t(`notifications.attention.severity.${row.severity}`)}</span>
                </span>
                <div className='min-w-0 flex-1 space-y-0.5'>
                  <p className='text-sm font-semibold text-studio-ink'>{row.title}</p>
                  <p className='text-xs text-studio-ink-muted'>{meta}</p>
                  {row.message && <p className='pt-0.5 text-xs text-studio-ink-muted'>{row.message}</p>}
                </div>
              </div>
              <div className='flex flex-wrap items-center gap-2 pl-5 @xl:shrink-0 @xl:pl-0'>
                {canManage && row.kind === 'ReviewLockHeld' && row.chapterId && (
                  <>
                    <Button
                      variant='primary'
                      size='sm'
                      disabled={busy(row)}
                      onClick={() => openUnlockDialog(row)}
                      data-testid='attention-unlock'
                    >
                      {t('notifications.attention.unlock')}
                    </Button>
                    {row.itemId && (
                      <Button
                        variant='secondary'
                        size='sm'
                        disabled={busy(row)}
                        onClick={() => act.mutate({ row, action: 'nudge' })}
                        data-testid='attention-nudge'
                      >
                        {t('notifications.attention.nudge')}
                      </Button>
                    )}
                  </>
                )}
                {href && (
                  <Button variant='secondary' size='sm' onClick={() => navigate(href)} data-testid='attention-open'>
                    {t('notifications.attention.open')}
                  </Button>
                )}
                {canManage && row.itemId && (
                  <Button
                    variant='ghost'
                    size='sm'
                    disabled={busy(row)}
                    onClick={() => act.mutate({ row, action: 'resolve' })}
                    data-testid='attention-resolve'
                  >
                    {t('notifications.attention.resolve')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <div className='pt-2'>
          <Button
            variant='ghost'
            size='sm'
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            data-testid='attention-toggle-all'
          >
            <span>
              {expanded
                ? t('notifications.attention.showLess')
                : t('notifications.attention.showAll', { count: shown.length })}
            </span>
            <ChevronDown
              className={cn(
                'size-3.5 transition-transform motion-reduce:transition-none',
                expanded && 'rotate-180',
              )}
              aria-hidden='true'
            />
          </Button>
        </div>
      )}
      {unlockTarget && (
        <Modal
          isOpen
          onClose={() => !act.isPending && setUnlockTarget(null)}
          title={t('notifications.attention.unlockDialog.title')}
          description={t('notifications.attention.unlockDialog.desc')}
          closeLabel={t('common.actions.close')}
          size='sm'
          data-testid='attention-unlock-dialog'
          footer={
            <div className='flex justify-end gap-2'>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => setUnlockTarget(null)}
                disabled={act.isPending}
              >
                {t('notifications.attention.unlockDialog.keep')}
              </Button>
              <Button
                type='submit'
                form={unlockFormId}
                variant='danger'
                size='sm'
                loading={act.isPending}
                disabled={act.isPending || unlockReason.trim().length < MIN_UNLOCK_REASON_LENGTH}
                data-testid='attention-unlock-confirm'
              >
                {t('notifications.attention.unlockDialog.confirm')}
              </Button>
            </div>
          }
        >
          <form id={unlockFormId} onSubmit={submitUnlock} className='space-y-3'>
            <Field
              label={t('notifications.attention.unlockDialog.reasonLabel')}
              htmlFor='attention-unlock-reason'
              required
              error={unlockError ?? undefined}
            >
              <Input
                id='attention-unlock-reason'
                value={unlockReason}
                onChange={(e) => {
                  setUnlockReason(e.target.value);
                  if (unlockError) setUnlockError(null);
                }}
                placeholder={t('notifications.attention.unlockDialog.placeholder')}
                data-testid='attention-unlock-reason'
              />
            </Field>
          </form>
        </Modal>
      )}
    </Panel>
  );
};
