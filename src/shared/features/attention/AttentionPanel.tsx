import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesPath } from '@/app/routePaths';
import { attentionService, type AttentionRowDto, type AttentionSeverity } from '@/services/attention.service';
import { assignmentService } from '@/services/assignment.service';
import { useToast } from '@/shared/context/ToastContext';
import { Button, Panel, SelectMenu } from '@/shared/ui';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';

const severityDot: Record<AttentionSeverity, string> = {
  Critical: toneTokens.bad.dot,
  Warning: toneTokens.warn.dot,
  Info: toneTokens.doing.dot,
};

const ALL = 'all';

export const attentionQueryKey = (workspaceId?: string, seriesId?: string) =>
  ['attention', workspaceId ?? 'mine', seriesId ?? 'all'] as const;

/**
 * UHC-05: khối "Cần xử lý" từ bộ quét nền (khoá duyệt treo, quá hạn, chờ duyệt lâu…).
 * Có `workspaceId`: Producer xem cả Studio (lọc thêm theo `seriesId`) và bấm xử lý.
 * Không có: "Việc của tôi", chỉ các tình huống người xem được báo, chỉ có nút Mở.
 * Không có tình huống thì không chiếm chỗ.
 */
export const AttentionPanel: React.FC<{ workspaceId?: string; seriesId?: string }> = ({
  workspaceId,
  seriesId,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState(ALL);
  const canManage = Boolean(workspaceId);
  const queryKey = attentionQueryKey(workspaceId, seriesId);
  const { data } = useQuery({
    queryKey,
    queryFn: () =>
      workspaceId ? attentionService.getForWorkspace(workspaceId, seriesId) : attentionService.getMine(),
    retry: false,
  });

  const act = useMutation({
    mutationFn: async ({ row, action }: { row: AttentionRowDto; action: 'unlock' | 'nudge' | 'resolve' }) => {
      if (action === 'nudge') return attentionService.nudge(row.itemId!);
      if (action === 'unlock')
        await assignmentService.releaseStageTaskReview(row.chapterId!, row.subjectId, t('notifications.attention.unlockReason'));
      if (row.itemId) await attentionService.resolve(row.itemId, action === 'unlock' ? 'unlock' : 'manual');
    },
    onSuccess: (_, { action }) => {
      toast.success(t(`notifications.attention.toast.${action}`));
      void queryClient.invalidateQueries({ queryKey: ['attention'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Việc người rời để lại đã có thẻ "Việc chưa giao" kèm nút giao lại (UHC-07), không lặp ở đây.
  const rows = (data ?? []).filter((r) => r.kind !== 'OrphanWork');
  if (rows.length === 0) return null;

  const kinds = [...new Set(rows.map((r) => r.kind))];
  const shown = kind === ALL ? rows : rows.filter((r) => r.kind === kind);
  const busy = (row: AttentionRowDto) => act.isPending && act.variables?.row === row;
  const openHref = (row: AttentionRowDto) =>
    row.seriesId && row.chapterId
      ? buildSeriesPath(row.workspaceId, row.seriesId, `production?chapter=${row.chapterId}`)
      : row.seriesId
        ? buildSeriesPath(row.workspaceId, row.seriesId)
        : null;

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
            value={kind}
            onChange={setKind}
            options={[
              { value: ALL, label: t('notifications.attention.filterAll') },
              ...kinds.map((k) => ({ value: k, label: t(`notifications.attention.kinds.${k}`) })),
            ]}
            data-testid='attention-filter'
          />
        ) : undefined
      }
    >
      <ul className='divide-y divide-studio-line-soft'>
        {shown.map((row) => {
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
              className='flex flex-wrap items-center gap-3 py-3 first:pt-0'
              data-testid={`attention-row-${row.subjectId}`}
            >
              <span className={cn('size-2.5 shrink-0 rounded-full', severityDot[row.severity])} aria-hidden='true' />
              <div className='min-w-0 flex-1'>
                <p className='text-sm font-semibold text-studio-ink'>{row.title}</p>
                <p className='text-xs text-studio-ink-muted'>{meta}</p>
                {row.message && <p className='text-xs text-studio-ink-muted'>{row.message}</p>}
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                {canManage && row.kind === 'ReviewLockHeld' && row.chapterId && (
                  <>
                    <Button
                      variant='primary'
                      size='sm'
                      disabled={busy(row)}
                      onClick={() => act.mutate({ row, action: 'unlock' })}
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
    </Panel>
  );
};
