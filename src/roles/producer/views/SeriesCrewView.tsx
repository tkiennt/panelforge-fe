import React, { useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Users, Kanban, Trash2, PenLine, Brush, Type, ClipboardCheck } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SummaryBand, type SummaryBandItem } from '@/shared/ui/dashboard/SummaryBand';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';

const isForbiddenStatus = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; response?: { status?: number } };
  return e.status === 403 || e.response?.status === 403;
};
import { workspaceService } from '@/services/workspace.service';
import { extractError } from '@/services/assignment.service';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import { buildSeriesWorkBoardUrl } from '@/app/routePaths';
import { SeriesMembersModal } from '../modals/SeriesMembersModal';
import { useToast } from '@/shared/context/ToastContext';

export interface SeriesCrewViewProps {
  readOnly?: boolean;
}

export const SeriesCrewView: React.FC<SeriesCrewViewProps> = ({ readOnly = false }) => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { t, lang } = useTranslation('production');
  const { showToast } = useToast();

  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<SeriesMemberDto | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<string | null>(null);

  const { data: series } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  const {
    data: seriesMembers = [],
    isLoading: isMembersLoading,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['series', seriesId, 'members'],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(seriesId),
  });

  const { data: workspaceMembers = [] } = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId).catch(() => []),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const phoneByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of workspaceMembers) {
      if (m.userId && m.phoneNumber) map.set(m.userId, m.phoneNumber);
    }
    return map;
  }, [workspaceMembers]);

  const { data: progress, error: progressError } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
    retry: (failureCount, err) => !isForbiddenStatus(err) && failureCount < 3,
  });
  const workloadForbidden = isForbiddenStatus(progressError);

  const numberFmt = useMemo(() => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN'), [lang]);

  const workloadList = useMemo(() => {
    return [...(progress?.workload ?? [])].sort((a, b) => b.overdue - a.overdue || b.open - a.open);
  }, [progress]);

  const handleRoleChange = async (member: SeriesMemberDto, nextRole: string) => {
    if (readOnly || updatingRoleUserId) return;
    const currentRole = member.seriesRole || member.studioRole || '';
    if (currentRole.toLowerCase() === nextRole.toLowerCase()) return;
    setUpdatingRoleUserId(member.userId);
    try {
      await seriesService.updateSeriesMember(workspaceId, seriesId, member.userId, {
        seriesRole: nextRole,
      });
      showToast(
        t('common.success', 'Thành công'),
        t(
          'producer.crew.updateRoleSuccess',
          { name: member.fullName, role: workRoleLabel(nextRole, lang) },
          `Đã đổi vai trò của ${member.fullName} thành ${workRoleLabel(nextRole, lang)}`,
        ),
      );
      await refetchMembers();
    } catch (err) {
      showToast(
        t('common.error', 'Lỗi'),
        extractError(err, t('producer.crew.updateRoleError', 'Không thể đổi vai trò thành viên')),
      );
    } finally {
      setUpdatingRoleUserId(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!memberToRemove || isRemoving) return;
    setIsRemoving(true);
    try {
      await seriesService.removeSeriesMember(workspaceId, seriesId, memberToRemove.userId);
      showToast(
        t('common.success', 'Thành công'),
        t(
          'producer.crew.removeSuccess',
          { name: memberToRemove.fullName },
          `Đã xóa ${memberToRemove.fullName} khỏi series`,
        ),
      );
      setMemberToRemove(null);
      await refetchMembers();
    } catch (err) {
      showToast(
        t('common.error', 'Lỗi'),
        extractError(err, t('producer.crew.removeError', 'Không thể xóa thành viên')),
      );
    } finally {
      setIsRemoving(false);
    }
  };

  // Dải tóm tắt: số người mỗi vai sáng tác trong bộ, thanh = tỉ lệ trên cả đội.
  const craftRoles = [
    { role: 'Writer', tone: 'default', icon: <PenLine aria-hidden='true' /> },
    { role: 'Artist', tone: 'default', icon: <Brush aria-hidden='true' /> },
    { role: 'Letterer', tone: 'default', icon: <Type aria-hidden='true' /> },
    { role: 'Editor', tone: 'default', icon: <ClipboardCheck aria-hidden='true' /> },
  ] as const;
  const crewTotal = seriesMembers.length;
  const crewItems: SummaryBandItem[] = craftRoles.map(({ role, tone, icon }) => {
    const count = seriesMembers.filter(
      (m) => (m.seriesRole || m.studioRole || '').toLowerCase() === role.toLowerCase(),
    ).length;
    return {
      id: role,
      icon,
      label: workRoleLabel(role, lang),
      value: isMembersLoading ? '…' : count,
      tone,
      muted: !isMembersLoading && count === 0,
      meter:
        !isMembersLoading && crewTotal > 0
          ? {
              value: count,
              max: crewTotal,
              label: t('producer.crew.roleShare', { value: count, max: crewTotal }),
            }
          : undefined,
      testId: `crew-band-${role.toLowerCase()}`,
    };
  });

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='series-crew-view'
    >
      <PageHeader
        title={t('producer.crew.title', 'Nhân sự')}
        description={series?.title || t('producer.crew.subtitle', 'Nhân sự series')}
        actions={
          readOnly ? (
            <span className='inline-flex items-center rounded-full border border-studio-line-soft bg-studio-hover px-2.5 py-1 text-xs text-studio-ink-muted dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'>
              {t('seriesCrew.readOnly', 'Chỉ xem · Producer phân công')}
            </span>
          ) : (
            <div className='flex items-center gap-2'>
              <ButtonLink
                to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
                variant='secondary'
                size='sm'
                leadingIcon={<Kanban className='w-3.5 h-3.5' aria-hidden='true' />}
              >
                {t('producer.crew.workBoard', 'Bảng việc')}
              </ButtonLink>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => setIsMembersModalOpen(true)}
                leadingIcon={<Users className='w-3.5 h-3.5' aria-hidden='true' />}
              >
                {t('producer.crew.manageMembers', 'Quản lý thành viên')}
              </Button>
            </div>
          )
        }
        accentRule
      />

      <SummaryBand
        variant='tinted'
        aria-label={t('producer.crew.bandLabel')}
        data-testid='crew-summary'
        items={crewItems}
      />

      {/* Panel 1: Danh sách thành viên series */}
      <Panel
        flush
        title={t('producer.crew.membersListTitle', 'Danh sách nhân sự')}
        note={t(
          'producer.crew.membersCount',
          { count: seriesMembers.length },
          `${seriesMembers.length} thành viên`,
        )}
      >
        {isMembersLoading ? (
          <div className='py-8 text-center text-sm text-studio-ink-faint'>
            {t('common.loading', 'Đang tải dữ liệu...')}
          </div>
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full text-sm text-left border-collapse min-w-[640px]'>
              <thead className='text-xs font-medium text-studio-ink-subtle dark:text-stone-400 border-b border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/50 dark:bg-studio-paper-pure/50'>
                <tr>
                  <th scope='col' className='py-2.5 px-4'>
                    {t('producer.crew.colName', 'Tên')}
                  </th>
                  <th scope='col' className='py-2.5 px-4'>
                    {t('producer.crew.colRole', 'Vai trò')}
                  </th>
                  <th scope='col' className='py-2.5 px-4'>
                    {t('producer.crew.colEmail', 'Email')}
                  </th>
                  <th scope='col' className='py-2.5 px-4'>
                    {t('producer.crew.colPhone', 'SĐT')}
                  </th>
                  {!readOnly && (
                    <th scope='col' className='py-2.5 px-4 text-right'>
                      {t('producer.crew.colActions', 'Thao tác')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody
                className='divide-y divide-studio-line-soft dark:divide-stone-800'
                data-testid='crew-table-body'
              >
                {seriesMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={readOnly ? 4 : 5}
                      className='py-8 text-center text-studio-ink-subtle'
                    >
                      {t('producer.crew.empty', 'Chưa có nhân sự nào trong series')}
                    </td>
                  </tr>
                ) : (
                  seriesMembers.map((member) => {
                    const roleCode = member.seriesRole || member.studioRole || '';
                    const phone = phoneByUserId.get(member.userId) || '—';
                    const isProducerMember = roleCode.toLowerCase() === 'producer';
                    return (
                      <tr
                        key={member.userId}
                        className='hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40 transition-colors'
                        data-testid={`crew-row-${member.userId}`}
                      >
                        <td className='py-2.5 px-4'>
                          <div className='flex items-center gap-2.5'>
                            <AvatarInitials id={member.userId} name={member.fullName} size={26} />
                            <span className='font-semibold text-studio-ink dark:text-stone-100'>
                              {member.fullName || member.email}
                            </span>
                          </div>
                        </td>
                        <td className='py-2.5 px-4 text-studio-ink-muted dark:text-stone-300'>
                          {!readOnly && !isProducerMember ? (
                            <select
                              aria-label={t(
                                'producer.crew.roleSelectLabel',
                                'Vai trò trong series',
                              )}
                              data-testid={`crew-role-select-${member.userId}`}
                              value={
                                ['Writer', 'Artist', 'Letterer', 'Editor'].find(
                                  (r) => r.toLowerCase() === roleCode.toLowerCase(),
                                ) ?? 'Artist'
                              }
                              disabled={updatingRoleUserId === member.userId}
                              onChange={(e) => void handleRoleChange(member, e.target.value)}
                              className='h-8 rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink dark:text-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 focus:border-orange-500 cursor-pointer disabled:opacity-60'
                            >
                              {(['Writer', 'Artist', 'Letterer', 'Editor'] as const).map((r) => (
                                <option key={r} value={r}>
                                  {workRoleLabel(r, lang)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            workRoleLabel(roleCode, lang)
                          )}
                        </td>
                        <td className='py-2.5 px-4 text-studio-ink-muted dark:text-stone-300'>
                          {member.email || '—'}
                        </td>
                        <td className='py-2.5 px-4 font-mono text-xs text-studio-ink-muted dark:text-stone-300 tabular-nums'>
                          {phone}
                        </td>
                        {!readOnly && (
                          <td className='py-2.5 px-4 text-right'>
                            {!isProducerMember && (
                              <button
                                type='button'
                                data-testid={`remove-crew-member-${member.userId}`}
                                onClick={() => setMemberToRemove(member)}
                                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer transition-colors'
                              >
                                <Trash2 className='w-3.5 h-3.5' aria-hidden='true' />
                                <span>{t('common.delete', 'Xóa')}</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Panel 2: Khối lượng theo người */}
      {!workloadForbidden && (
        <Panel flush title={t('producer.crew.workload.title', 'Khối lượng theo người')}>
          <div className='overflow-x-auto'>
            <table className='w-full text-sm text-left border-collapse min-w-[640px]'>
              <thead className='text-xs font-semibold text-studio-ink-subtle dark:text-stone-400 border-b border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/50 dark:bg-studio-paper-pure/50'>
                <tr>
                  <th scope='col' className='px-4 py-2.5 font-semibold'>
                    {t('producer.crew.workload.colName', 'Thành viên')}
                  </th>
                  <th scope='col' className='px-4 py-2.5 font-semibold'>
                    {t('producer.crew.workload.colRole', 'Vai trò')}
                  </th>
                  <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                    {t('producer.crew.workload.colOpen', 'Việc mở')}
                  </th>
                  <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                    {t('producer.crew.workload.colOverdue', 'Trễ hạn')}
                  </th>
                  <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                    {t('producer.crew.workload.colWaitingReview', 'Chờ duyệt')}
                  </th>
                  <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                    {t('producer.crew.workload.colDone', 'Đã xong')}
                  </th>
                </tr>
              </thead>
              <tbody
                className='divide-y divide-studio-line-soft dark:divide-stone-800'
                data-testid='workload-table-body'
              >
                {workloadList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className='py-8 text-center text-studio-ink-subtle'>
                      {t('common.empty', 'Không có dữ liệu')}
                    </td>
                  </tr>
                ) : (
                  workloadList.map((w) => (
                    <tr
                      key={w.userId}
                      className='hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40'
                    >
                      <td className='px-4 py-2.5 font-medium text-studio-ink dark:text-stone-100'>
                        {w.fullName}
                      </td>
                      <td className='px-4 py-2.5 text-studio-ink-muted dark:text-stone-400'>
                        {workRoleLabel(w.role, lang)}
                      </td>
                      <td className='px-4 py-2.5 text-right font-mono tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.open)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          w.overdue > 0
                            ? 'font-semibold text-rose-700 dark:text-rose-400'
                            : 'text-studio-ink-subtle'
                        }`}
                      >
                        {numberFmt.format(w.overdue)}
                      </td>
                      <td className='px-4 py-2.5 text-right font-mono tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.waitingReview)}
                      </td>
                      <td className='px-4 py-2.5 text-right font-mono tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.done)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {!readOnly && (
        <>
          <ConfirmDialog
            isOpen={Boolean(memberToRemove)}
            variant='danger'
            title={t('producer.crew.removeConfirmTitle', 'Xóa thành viên khỏi series?')}
            description={
              memberToRemove
                ? t(
                    'producer.crew.removeConfirmDesc',
                    { name: memberToRemove.fullName },
                    `Bạn có chắc muốn xóa ${memberToRemove.fullName} khỏi series này?`,
                  )
                : undefined
            }
            confirmLabel={t('common.delete', 'Xóa')}
            cancelLabel={t('common.cancel', 'Hủy')}
            closeLabel={t('common.close', 'Đóng')}
            confirmDisabled={isRemoving}
            onCancel={() => setMemberToRemove(null)}
            onConfirm={() => void handleConfirmRemove()}
          />

          <SeriesMembersModal
            isOpen={isMembersModalOpen}
            workspaceId={workspaceId}
            seriesId={seriesId}
            seriesTitle={series?.title || ''}
            onClose={() => setIsMembersModalOpen(false)}
            onMembersChanged={() => {
              refetchMembers();
            }}
          />
        </>
      )}
    </div>
  );
};
