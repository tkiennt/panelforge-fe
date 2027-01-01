import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserMinus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { memberWorkService, type MemberWorkCountsDto } from '@/services/memberWork.service';
import { AvatarInitials, Button, Panel } from '@/shared/ui';
import { unassignedWorkQueryKey, type MemberWorkTarget } from './RemoveMemberDialog';

const COUNT_KEYS = [
  'stageTasks',
  'changeRequests',
  'editions',
  'translationPages',
  'bibleDesigns',
] as const;

/**
 * UHC-07 (spec V3 §12.1, báo cáo hậu kiểm): thẻ "Việc chưa giao" trên Tổng quan studio của Producer,
 * mỗi dòng một người đã rời. Không có việc chưa giao thì không chiếm chỗ.
 */
export const UnassignedWorkPanel: React.FC<{
  workspaceId: string;
  onAssign: (target: MemberWorkTarget) => void;
}> = ({ workspaceId, onAssign }) => {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: unassignedWorkQueryKey(workspaceId),
    queryFn: () => memberWorkService.getUnassigned(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
  });
  const rows = (data ?? []).filter((r) => r.counts.total > 0);
  if (rows.length === 0) return null;

  const summary = (counts: MemberWorkCountsDto) =>
    COUNT_KEYS.filter((k) => counts[k] > 0)
      .map((k) => t(`members.memberWork.counts.${k}`, { count: counts[k] }))
      .join(' · ');

  return (
    <Panel
      title={t('members.memberWork.panelTitle')}
      note={t('members.memberWork.panelNote')}
      icon={UserMinus}
      count={rows.length}
      emphasis='frame'
      data-testid='unassigned-work-panel'
    >
      <ul className='divide-y divide-studio-line-soft'>
        {rows.map((row, index) => (
          <li
            key={row.userId}
            className='flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0'
            data-testid={`unassigned-work-${row.userId}`}
          >
            <div className='flex min-w-0 flex-1 items-center gap-3'>
              <AvatarInitials id={row.userId} name={row.fullName} size={36} />
              <div className='min-w-0'>
                <p className='text-sm font-semibold text-studio-ink'>{row.fullName}</p>
                <p className='text-xs text-studio-ink-muted'>{summary(row.counts)}</p>
              </div>
            </div>
            <Button
              variant={index === 0 ? 'primary' : 'secondary'}
              size='sm'
              onClick={() => onAssign({ userId: row.userId, name: row.fullName })}
              data-testid='unassigned-work-assign'
            >
              {t('members.memberWork.assign')}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};
