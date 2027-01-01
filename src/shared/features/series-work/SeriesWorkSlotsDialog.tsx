import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  seriesWorkService,
  WORK_TYPES,
  workConflictReason,
  type WorkSlotDto,
  type WorkType,
} from '@/services/seriesWork.service';
import { Button, IconButton, MemberSelect, Modal, Skeleton } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard';
import {
  toMemberOptions,
  useAssignableMembers,
  useRefreshAssignableMembers,
  workSlotsQueryKey,
  workTypeLabel,
} from './assignableMembers';

export const useWorkSlots = (seriesId: string, enabled = true) =>
  useQuery({
    queryKey: workSlotsQueryKey(seriesId),
    queryFn: () => seriesWorkService.getWorkSlots(seriesId),
    enabled: Boolean(seriesId) && enabled,
  });

/** Số người đang giữ ít nhất một khe (nhãn số trên nút Phân việc). */
export const countSlotHolders = (slots: WorkSlotDto[] | undefined) =>
  new Set((slots ?? []).flatMap((s) => s.holders.map((h) => h.userId))).size;

const SlotSection: React.FC<{
  seriesId: string;
  workType: WorkType;
  slot: WorkSlotDto | undefined;
}> = ({ seriesId, workType, slot }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const refresh = useRefreshAssignableMembers();
  const { members, isLoading } = useAssignableMembers(seriesId, [workType]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const holders = slot?.holders ?? [];
  const holderIds = holders.map((h) => h.userId);
  const label = workTypeLabel(workType);

  const save = async (userIds: string[]) => {
    setBusy(true);
    setError(null);
    try {
      const next = await seriesWorkService.setWorkSlot(seriesId, workType, userIds);
      queryClient.setQueryData(workSlotsQueryKey(seriesId), next);
      await Promise.all([
        refresh(seriesId),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId] }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      if (workConflictReason(err)) await refresh(seriesId);
    } finally {
      setBusy(false);
    }
  };

  const options = toMemberOptions(
    members.filter((m) => !holderIds.includes(m.userId)),
    (m) => t('production.seriesWork.openTasks', { count: m.openTaskCount }),
  );

  return (
    <section className='py-4 first:pt-0' data-testid={`work-slot-${workType}`}>
      <h3 className='text-sm font-semibold text-studio-ink'>{label}</h3>
      {holders.length === 0 ? (
        <p className='mt-1 text-xs text-studio-ink-subtle'>{t('production.seriesWork.empty')}</p>
      ) : (
        <ul className='mt-2 flex flex-col gap-2'>
          {holders.map((h) => (
            <li key={h.userId} className='flex items-center gap-2'>
              <AvatarInitials
                id={h.userId}
                name={h.displayName}
                src={h.avatarUrl ?? undefined}
                size={24}
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 truncate text-sm text-studio-ink'>
                {h.displayName}
              </span>
              <IconButton
                size='xs'
                className='max-sm:min-h-11 max-sm:min-w-11'
                icon={<X aria-hidden='true' />}
                aria-label={t('production.seriesWork.remove', { name: h.displayName, work: label })}
                disabled={busy}
                onClick={() => void save(holderIds.filter((id) => id !== h.userId))}
                data-testid={`work-slot-${workType}-remove-${h.userId}`}
              />
            </li>
          ))}
        </ul>
      )}
      <MemberSelect
        className='mt-2'
        size='sm'
        members={options}
        value=''
        onChange={(userId) => userId && void save([...holderIds, userId])}
        placeholder={t('production.seriesWork.addPlaceholder')}
        loadingLabel={t('common.status.loading')}
        loading={isLoading}
        disabled={busy}
        aria-label={t('production.seriesWork.addLabel', { work: label })}
        data-testid={`work-slot-${workType}-add`}
      />
      {error && (
        <p role='alert' className='mt-1 text-xs text-studio-danger'>
          {error}
        </p>
      )}
    </section>
  );
};

/**
 * Plan 41 (SWS-D2): khe việc mặc định của Series, thay màn thành viên Series cũ. Mỗi loại việc một khe,
 * nhiều người. Chỉ Producer mở; luật chặn Vẽ/Chữ/Dịch ↔ Duyệt do BE quyết, ô chọn chỉ làm mờ người bị chặn.
 */
export const SeriesWorkSlotsDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  /** Nút đóng ở chân; ở bước cuối tạo Series đây là "Xong". */
  closeLabel?: string;
}> = ({ isOpen, onClose, seriesId, closeLabel }) => {
  const { t } = useTranslation();
  const { data: slots, isLoading } = useWorkSlots(seriesId, isOpen);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('production.seriesWork.title')}
      description={t('production.seriesWork.description')}
      closeLabel={t('common.actions.close')}
      footer={
        <div className='flex justify-end'>
          <Button onClick={onClose}>{closeLabel ?? t('common.actions.close')}</Button>
        </div>
      }
      data-testid='series-work-slots-dialog'
    >
      {isLoading ? (
        <Skeleton className='h-40 w-full' />
      ) : (
        <div className='divide-y divide-studio-line'>
          {WORK_TYPES.map((workType) => (
            <SlotSection
              key={workType}
              seriesId={seriesId}
              workType={workType}
              slot={slots?.find((s) => s.workType === workType)}
            />
          ))}
        </div>
      )}
    </Modal>
  );
};
