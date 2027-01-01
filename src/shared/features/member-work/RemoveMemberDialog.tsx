import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  memberWorkService,
  type MemberOpenWorkDto,
  type MemberWorkItemDto,
  type MemberWorkResultDto,
} from '@/services/memberWork.service';
import {
  seriesWorkService,
  workTypeOfRole,
  type AssignableMemberDto,
  type WorkType,
} from '@/services/seriesWork.service';
import { toMemberOptions } from '@/shared/features/series-work/assignableMembers';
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
 * remove: gỡ khỏi Studio, giao việc dở trong cùng lệnh. Gỡ khỏi một Series là bỏ người khỏi khe ở hộp Phân việc.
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

const workTypesOf = (item: MemberWorkItemDto): WorkType[] => {
  const types = item.receiverRoles.flatMap((r) => workTypeOfRole(r) ?? []);
  // Không giới hạn vai: lấy danh sách Kịch bản, loại việc không bao giờ bị chặn (SWS-D6).
  return types.length > 0 ? types : ['Script'];
};

/**
 * Người nhận được từng việc dở (plan 41): danh sách `assignable-members` của Series theo loại việc, trừ người đang
 * rời. Người bị luật xung đột chặn vẫn hiện, mờ và kèm lý do.
 */
function useSeriesReceivers(items: MemberWorkItemDto[], excludeUserId: string) {
  const [lists, setLists] = useState<Record<string, AssignableMemberDto[]>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const pairsKey = [
    ...new Set(items.flatMap((i) => workTypesOf(i).map((w) => `${i.seriesId}|${w}`))),
  ]
    .sort()
    .join(',');
  useEffect(() => {
    if (!pairsKey) return;
    let active = true;
    setLoadError(null);
    Promise.all(
      pairsKey.split(',').map(async (pair) => {
        const [seriesId, workType] = pair.split('|');
        return [
          pair,
          await seriesWorkService.getAssignableMembers(seriesId, workType as WorkType),
        ] as const;
      }),
    )
      .then((pairs) => {
        if (active) setLists(Object.fromEntries(pairs));
      })
      .catch((err: unknown) => {
        if (active) {
          setLists({});
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      active = false;
    };
  }, [pairsKey]);

  const receiversOf = useCallback(
    (item: MemberWorkItemDto): AssignableMemberDto[] => {
      const [first = [], ...rest] = workTypesOf(item).map(
        (w) => lists[`${item.seriesId}|${w}`] ?? [],
      );
      return first.flatMap((member) => {
        if (member.userId === excludeUserId) return [];
        const all = [member, ...rest.map((l) => l.find((m) => m.userId === member.userId))];
        if (all.some((m) => !m)) return [];
        const blocked = all.find((m) => !m!.isEligible);
        return [
          blocked ? { ...member, isEligible: false, blockedReason: blocked.blockedReason } : member,
        ];
      });
    },
    [lists, excludeUserId],
  );
  return { receiversOf, receiversError: loadError };
}

const RemoveMemberDialog: React.FC<{
  workspaceId: string;
  target: MemberWorkTarget;
  mode: MemberWorkMode;
  onClose: () => void;
  onDone: (result: MemberWorkResultDto, mode: MemberWorkMode) => void;
}> = ({ workspaceId, target, mode, onClose, onDone }) => {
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
      .getOpenWork(workspaceId, target.userId)
      .then((res) => active && setWork(res))
      .catch((err: Error) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [workspaceId, target.userId]);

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
  const { receiversOf, receiversError } = useSeriesReceivers(allItems, target.userId);

  const bulkOptions = useMemo(() => {
    const seen = new Map<string, MemberOption>();
    for (const item of allItems)
      for (const r of receiversOf(item))
        if (r.isEligible && !seen.has(r.userId))
          seen.set(r.userId, { userId: r.userId, fullName: r.displayName });
    return [...seen.values()];
  }, [allItems, receiversOf]);

  const applyBulk = (userId: string) => {
    setBulk(userId);
    if (!userId) return;
    setPicked((prev) => {
      const next = { ...prev };
      for (const item of allItems)
        if (receiversOf(item).some((r) => r.userId === userId && r.isEligible))
          next[itemKey(item)] = userId;
      return next;
    });
  };

  const itemLabel = (item: MemberWorkItemDto) =>
    [
      item.seriesTitle,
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
    ? t('members.memberWork.removeStudioTitle', { name: target.name })
    : t('members.memberWork.reassignTitle', { name: target.name });
  const description = isRemove
    ? t('members.memberWork.removeStudioDesc', { name: target.name })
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
        {receiversError && <Alert tone='danger'>{receiversError}</Alert>}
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
                          members={toMemberOptions(receiversOf(item))}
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
  onDone,
}: {
  workspaceId: string;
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
      target={state.target}
      mode={state.mode}
      onClose={() => setState(null)}
      onDone={handleDone}
    />
  ) : null;

  return { open, element };
}
