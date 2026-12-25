import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  memberWorkService,
  type MemberOpenWorkDto,
  type MemberWorkItemDto,
  type MemberWorkResultDto,
} from '@/services/memberWork.service';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { useToast } from '@/shared/context/ToastContext';
import {
  Alert,
  Button,
  CountChip,
  MemberSelect,
  Modal,
  Spinner,
  type MemberOption,
} from '@/shared/ui';

export interface MemberWorkTarget {
  userId: string;
  name: string;
}

/**
 * remove: gỡ khỏi Studio (seriesId trống) hoặc khỏi một Series, giao việc dở trong cùng lệnh.
 * reassign: giao việc còn lại của người đã rời (thẻ "Việc chưa giao", nút Giao việc của toast).
 */
export type MemberWorkMode = 'remove' | 'reassign';

const GROUPS = ['stageTasks', 'changeRequests', 'translations', 'bibleDesigns'] as const;
type Group = (typeof GROUPS)[number];

const itemKey = (item: MemberWorkItemDto) => `${item.itemType}:${item.itemId}`;

export const unassignedWorkQueryKey = (workspaceId: string) => [
  'workspace',
  workspaceId,
  'unassigned-work',
];

/** Thành viên đang hoạt động của từng Series có việc, trừ người đang rời; mỗi người kèm các vai của họ. */
function useSeriesReceivers(seriesIds: string[], excludeUserId: string) {
  const [members, setMembers] = useState<Record<string, SeriesMemberDto[]>>({});
  const idsKey = seriesIds.join(',');
  useEffect(() => {
    if (!idsKey) return;
    let active = true;
    Promise.all(
      idsKey
        .split(',')
        .map(async (id) => [id, await seriesService.getSeriesMembers('', id)] as const),
    )
      .then((pairs) => {
        if (active) setMembers(Object.fromEntries(pairs));
      })
      .catch(() => {
        if (active) setMembers({});
      });
    return () => {
      active = false;
    };
  }, [idsKey]);

  return useCallback(
    (item: MemberWorkItemDto) => {
      const roles = item.receiverRoles.map((r) => r.toUpperCase());
      const byUser = new Map<string, { fullName: string; roles: string[] }>();
      for (const m of members[item.seriesId] ?? []) {
        if (m.userId === excludeUserId || (m.status && m.status !== 'Active')) continue;
        const role = String(m.seriesRole).toUpperCase();
        if (roles.length > 0 && !roles.includes(role)) continue;
        const entry = byUser.get(m.userId) ?? { fullName: m.fullName, roles: [] };
        entry.roles.push(role);
        byUser.set(m.userId, entry);
      }
      return [...byUser].map(([userId, v]) => ({ userId, fullName: v.fullName, roles: v.roles }));
    },
    [members, excludeUserId],
  );
}

const RemoveMemberDialog: React.FC<{
  workspaceId: string;
  seriesId?: string;
  seriesTitle?: string;
  target: MemberWorkTarget;
  mode: MemberWorkMode;
  onClose: () => void;
  onDone: (result: MemberWorkResultDto, mode: MemberWorkMode) => void;
}> = ({ workspaceId, seriesId, seriesTitle, target, mode, onClose, onDone }) => {
  const { t } = useTranslation();
  const keepRef = useRef<HTMLButtonElement>(null);
  const bulkId = useId();
  const [work, setWork] = useState<MemberOpenWorkDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState('');

  useEffect(() => {
    let active = true;
    memberWorkService
      .getOpenWork(workspaceId, target.userId, seriesId)
      .then((res) => active && setWork(res))
      .catch((err: Error) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [workspaceId, target.userId, seriesId]);

  // Ô Đã nộp, Đang duyệt và việc của chương đã khoá giữ nguyên (spec V3 §12.1), không liệt kê.
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        group,
        items: (work?.[group] ?? []).filter((i) => i.canReassign),
      })).filter((g) => g.items.length > 0),
    [work],
  );
  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const seriesIds = useMemo(() => [...new Set(allItems.map((i) => i.seriesId))].sort(), [allItems]);
  const receiversOf = useSeriesReceivers(seriesIds, target.userId);

  const roleLabel = (role: string) =>
    t(`workspace.producerStudioOverview.dashboard.roles.${role}`, role);
  const toOptions = (list: ReturnType<typeof receiversOf>): MemberOption[] =>
    list.map((r) => ({
      userId: r.userId,
      fullName: r.fullName,
      role: r.roles.map(roleLabel).join(', '),
    }));

  const bulkOptions = useMemo(() => {
    const seen = new Map<string, MemberOption>();
    for (const item of allItems)
      for (const r of receiversOf(item))
        if (!seen.has(r.userId)) seen.set(r.userId, { userId: r.userId, fullName: r.fullName });
    return [...seen.values()];
  }, [allItems, receiversOf]);

  const applyBulk = (userId: string) => {
    setBulk(userId);
    if (!userId) return;
    setPicked((prev) => {
      const next = { ...prev };
      for (const item of allItems)
        if (receiversOf(item).some((r) => r.userId === userId)) next[itemKey(item)] = userId;
      return next;
    });
  };

  const itemLabel = (item: MemberWorkItemDto) =>
    [
      seriesId ? null : item.seriesTitle,
      item.chapterNumber != null
        ? t('members.memberWork.chapter', { number: item.chapterNumber })
        : null,
      item.pageNumber != null ? t('members.memberWork.page', { number: item.pageNumber }) : null,
      item.stageName,
      item.languageCode?.toUpperCase(),
      item.name,
    ]
      .filter(Boolean)
      .join(' · ');

  const reassignments = allItems
    .filter((i) => picked[itemKey(i)])
    .map((i) => ({ itemType: i.itemType, itemId: i.itemId, newUserId: picked[itemKey(i)] }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      let result: MemberWorkResultDto;
      if (mode === 'reassign') {
        result = await memberWorkService.reassign(workspaceId, target.userId, reassignments);
      } else if (seriesId) {
        result = (await seriesService.removeSeriesMember(
          workspaceId,
          seriesId,
          target.userId,
          reassignments,
        )) ?? { reassignedCount: 0, unassignedCount: 0 };
      } else {
        const res = await workspaceService.removeMember(workspaceId, target.userId, reassignments);
        result = {
          reassignedCount: res?.reassignedCount ?? 0,
          unassignedCount: res?.unassignedCount ?? 0,
        };
      }
      onDone(result, mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isRemove = mode === 'remove';
  const title = isRemove
    ? seriesId
      ? t('members.memberWork.removeSeriesTitle', { name: target.name })
      : t('members.memberWork.removeStudioTitle', { name: target.name })
    : t('members.memberWork.reassignTitle', { name: target.name });
  const description = isRemove
    ? seriesId
      ? t('members.memberWork.removeSeriesDesc', { name: target.name, series: seriesTitle ?? '' })
      : t('members.memberWork.removeStudioDesc', { name: target.name })
    : undefined;

  return (
    <Modal
      isOpen
      onClose={() => !busy && onClose()}
      closeLabel={t('common.actions.close')}
      size={allItems.length > 6 ? 'lg' : 'md'}
      title={title}
      description={description}
      initialFocusRef={keepRef}
      data-testid='remove-member-dialog'
      footer={
        <div className='flex justify-end gap-2'>
          <Button ref={keepRef} variant='secondary' onClick={onClose} disabled={busy}>
            {t(isRemove ? 'members.memberWork.keep' : 'members.memberWork.back')}
          </Button>
          <Button
            variant={isRemove ? 'danger' : 'primary'}
            loading={busy}
            disabled={busy || !work || (!isRemove && reassignments.length === 0)}
            onClick={() => void submit()}
            data-testid='remove-member-submit'
          >
            {!isRemove
              ? t('members.memberWork.assign')
              : reassignments.length > 0
                ? t('members.memberWork.assignAndRemove')
                : t('members.memberWork.remove')}
          </Button>
        </div>
      }
    >
      <div className='space-y-3'>
        {error && <Alert tone='danger'>{error}</Alert>}
        {loadError ? (
          <Alert tone='danger'>{loadError}</Alert>
        ) : !work ? (
          <Spinner />
        ) : allItems.length === 0 ? (
          <p className='text-sm text-studio-ink-subtle' data-testid='member-work-empty'>
            {t('members.memberWork.noOpenWork')}
          </p>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-2'>
              <label htmlFor={bulkId} className='text-xs font-semibold text-studio-ink-muted'>
                {t('members.memberWork.assignAllTo')}
              </label>
              <MemberSelect
                id={bulkId}
                size='sm'
                className='min-w-40 flex-1'
                members={bulkOptions}
                value={bulk}
                onChange={applyBulk}
                placeholder={t('members.memberWork.pickPerson')}
                disabled={busy}
                data-testid='member-work-bulk'
              />
            </div>
            {groups.map(({ group, items }) => (
              <details key={group} open className='group' data-testid={`member-work-${group}`}>
                <summary className='flex cursor-pointer items-center gap-2 py-1 text-sm font-semibold text-studio-ink'>
                  {t(`members.memberWork.groups.${group satisfies Group}`)}
                  <CountChip>{items.length}</CountChip>
                </summary>
                <ul className='divide-y divide-studio-line-soft'>
                  {items.map((item) => {
                    const label = itemLabel(item);
                    return (
                      <li
                        key={itemKey(item)}
                        className='flex flex-wrap items-center justify-between gap-2 py-2'
                      >
                        <span className='min-w-0 flex-1 text-sm text-studio-ink'>{label}</span>
                        <MemberSelect
                          size='sm'
                          className='w-52'
                          members={toOptions(receiversOf(item))}
                          value={picked[itemKey(item)] ?? ''}
                          onChange={(userId) =>
                            setPicked((prev) => ({ ...prev, [itemKey(item)]: userId }))
                          }
                          placeholder={t('members.memberWork.unassigned')}
                          aria-label={t('members.memberWork.receiverFor', { item: label })}
                          disabled={busy}
                          data-testid={`member-work-receiver-${item.itemId}`}
                        />
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
};

/**
 * Một chỗ cho cả ba màn gỡ thành viên và thẻ "Việc chưa giao": mở hộp, báo toast theo spec V3 §12.1,
 * và nút Giao việc của toast mở lại hộp ở chế độ giao việc.
 */
export function useRemoveMemberDialog({
  workspaceId,
  seriesId,
  seriesTitle,
  onDone,
}: {
  workspaceId: string;
  seriesId?: string;
  seriesTitle?: string;
  onDone?: (mode: MemberWorkMode, target: MemberWorkTarget) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  // Hộp có thể mở ngoài QueryClientProvider (cùng lý do với StudioOverviewView).
  const queryClient = useContext(QueryClientContext);
  const [state, setState] = useState<{ target: MemberWorkTarget; mode: MemberWorkMode } | null>(
    null,
  );

  const open = useCallback(
    (target: MemberWorkTarget, mode: MemberWorkMode = 'remove') => setState({ target, mode }),
    [],
  );

  const handleDone = (result: MemberWorkResultDto, mode: MemberWorkMode) => {
    const target = state!.target;
    setState(null);
    void queryClient?.invalidateQueries({ queryKey: unassignedWorkQueryKey(workspaceId) });
    const name = target.name;
    const left = result.unassignedCount;
    const done = result.reassignedCount;
    const action =
      left > 0
        ? { label: t('members.memberWork.assign'), onClick: () => open(target, 'reassign') }
        : undefined;
    if (mode === 'reassign') {
      if (left > 0)
        toast.warning(t('members.memberWork.toastAssignedSome', { count: done, left }), '', {
          action,
        });
      else toast.success(t('members.memberWork.toastAssigned', { count: done }));
    } else if (left > 0) {
      toast.warning(t('members.memberWork.toastRemovedUnassigned', { name, count: left }), '', {
        action,
      });
    } else if (done > 0) {
      toast.success(t('members.memberWork.toastRemovedAssigned', { name, count: done }));
    } else {
      toast.success(t('members.memberWork.toastRemoved', { name }));
    }
    onDone?.(mode, target);
  };

  const element = state ? (
    <RemoveMemberDialog
      key={`${state.target.userId}:${state.mode}`}
      workspaceId={workspaceId}
      seriesId={state.mode === 'reassign' ? undefined : seriesId}
      seriesTitle={seriesTitle}
      target={state.target}
      mode={state.mode}
      onClose={() => setState(null)}
      onDone={handleDone}
    />
  ) : null;

  return { open, element };
}
