import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock, RotateCw, AlertCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Alert } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import {
  workspaceService,
  type WorkspaceDto,
  type WorkspaceMemberDto,
} from '@/services/workspace.service';
import { StudioAuditTab } from '@/shared/views/studio-overview/StudioAuditTab';

export interface StudioSettingsViewProps {
  onWorkspaceUpdated?: (workspace: WorkspaceDto) => void;
}

export const StudioSettingsView: React.FC<StudioSettingsViewProps> = ({ onWorkspaceUpdated }) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const { t } = useTranslation('workspace');
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);

  // 1. Fetch workspace info
  const {
    data: workspace,
    isLoading: isWsLoading,
    isError: isWsError,
    refetch: refetchWorkspace,
  } = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => workspaceService.getWorkspaceById(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // Sync initial name
  useEffect(() => {
    if (workspace?.name) {
      setName(workspace.name);
    }
  }, [workspace?.name]);

  // 2. Fetch usage
  const { data: usage, isLoading: isUsageLoading } = useQuery({
    queryKey: ['workspace', workspaceId, 'usage'],
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 3. Fetch members (including pending invitations)
  const { data: members = [] } = useQuery<WorkspaceMemberDto[]>({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 4. Fetch audit logs
  const {
    data: auditData,
    isLoading: isAuditLoading,
    isError: isAuditError,
    refetch: refetchAudit,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'audit-logs'],
    queryFn: () => workspaceService.getWorkspaceAuditLogs(workspaceId, { page: 1, pageSize: 50 }),
    enabled: Boolean(workspaceId),
  });

  const auditLogs = useMemo(() => {
    if (!auditData) return [];
    if (Array.isArray(auditData)) return auditData;
    if (Array.isArray(auditData.items)) return auditData.items;
    return [];
  }, [auditData]);

  // Item 17: Bỏ maxSeats = max(..., 50) và 100 GB; chỉ hiện số đếm, quota từ usage, không có thì "—"
  const totalMembersCount = members.length;
  const seatQuota = usage?.activeMemberCount ?? null;
  const memberPct =
    seatQuota !== null && seatQuota > 0
      ? Math.min(100, Math.round((totalMembersCount / seatQuota) * 100))
      : null;

  const usedBytes = usage?.storage?.used ?? workspace?.usedStorageBytes ?? null;
  const quotaBytes = usage?.storage?.quota ?? workspace?.storageQuotaBytes ?? null;
  const usedGb = usedBytes !== null ? (usedBytes / (1024 * 1024 * 1024)).toFixed(1) : null;
  const quotaGb = quotaBytes !== null ? (quotaBytes / (1024 * 1024 * 1024)).toFixed(0) : null;
  const storagePct =
    usedBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100))
      : null;

  // Mutation to update workspace
  const updateMutation = useMutation({
    mutationFn: (newName: string) =>
      workspaceService.updateWorkspace(workspaceId, { name: newName }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['workspace', workspaceId], updated);
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['my-workspaces'] });

      // Item 15: dispatch event and callback to update switcher and App.tsx
      window.dispatchEvent(new CustomEvent('workspace-updated', { detail: updated }));
      onWorkspaceUpdated?.(updated);

      showToast(t('producer.settings.saveSuccess', 'Đã lưu cài đặt studio'), undefined, {
        tone: 'success',
      });
    },
    onError: (err: unknown) => {
      const errMsg = err instanceof Error ? err.message : '';
      const isConflict =
        (err as { status?: number })?.status === 409 ||
        errMsg.includes('409') ||
        errMsg.toLowerCase().includes('conflict') ||
        errMsg.toLowerCase().includes('xung đột');

      if (isConflict) {
        refetchWorkspace();
        showToast(
          t(
            'producer.settings.saveConflict',
            'Dữ liệu đã bị thay đổi bởi người khác, đang tải lại...',
          ),
          undefined,
          { tone: 'danger' },
        );
      } else {
        showToast(t('producer.settings.saveError', 'Không thể lưu cài đặt studio'), errMsg, {
          tone: 'danger',
        });
      }
    },
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t('producer.settings.studioNameRequired', 'Tên studio không được trống'));
      nameInputRef.current?.focus();
      return;
    }

    setNameError(null);
    updateMutation.mutate(trimmed);
  };

  const isLoading = isWsLoading || isUsageLoading;

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-settings-view'
    >
      <PageHeader
        title={t('producer.settings.title', 'Cài đặt studio')}
        description={t('producer.settings.subtitle', 'Áp dụng cho mọi series của studio')}
        accentRule
      />

      {isLoading ? (
        <div className='py-12 flex flex-col items-center justify-center text-sm text-stone-400 gap-2'>
          <Loader2 className='w-5 h-5 animate-spin text-stone-400' />
          <span>{t('producer.revenue.loading', 'Đang tải dữ liệu...')}</span>
        </div>
      ) : isWsError ? (
        // Item 18: Lỗi tải workspace phải hiện lỗi + thử lại, không dựng form tên rỗng
        <div className='p-6 text-center text-rose-600 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-800 space-y-3'>
          <AlertCircle className='w-5 h-5 mx-auto text-rose-500' />
          <p className='text-sm font-semibold'>
            {t('producer.settings.loadError', 'Không thể tải thông tin studio')}
          </p>
          <button
            type='button'
            onClick={() => refetchWorkspace()}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white rounded-lg border border-stone-300 hover:bg-stone-50 cursor-pointer shadow-2xs'
          >
            <RotateCw className='w-3.5 h-3.5' />
            <span>{t('common.retry', 'Thử lại')}</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSave} className='space-y-4'>
          {/* Lưới 2 cột */}
          <div className='grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start'>
            {/* Cột trái: Thông tin studio */}
            <Panel
              title={t('producer.settings.studioInfoTitle', 'Thông tin studio')}
              className='p-4 space-y-4'
            >
              <div>
                <label
                  htmlFor='studio-name'
                  className='block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5'
                >
                  {t('producer.settings.studioNameLabel', 'Tên studio *')}
                </label>
                <input
                  id='studio-name'
                  ref={nameInputRef}
                  type='text'
                  maxLength={60}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  className={`w-full px-3 py-2 text-sm rounded-lg border bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 ${
                    nameError
                      ? 'border-rose-500 focus:ring-rose-500/20'
                      : 'border-stone-200 dark:border-stone-700 focus:ring-orange-500/20'
                  }`}
                />
                {nameError && (
                  <p
                    id='studio-name-error'
                    className='text-xs text-rose-600 dark:text-rose-400 mt-1'
                    role='alert'
                  >
                    {nameError}
                  </p>
                )}
              </div>

              {workspace?.ownerName && (
                <div className='pt-2 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-500 flex justify-between'>
                  <span>{t('producer.settings.ownerLabel', 'Chủ sở hữu:')}</span>
                  <span className='font-medium text-stone-700 dark:text-stone-300'>
                    {workspace.ownerName} ({workspace.ownerEmail})
                  </span>
                </div>
              )}
            </Panel>

            {/* Cột phải: Gói & hạn mức + Quy tắc quy trình */}
            <div className='flex flex-col gap-3.5'>
              {/* Panel Gói & hạn mức */}
              <Panel
                title={t('producer.settings.planAndLimitsTitle', 'Gói & hạn mức')}
                className='p-4 space-y-3.5'
              >
                {/* Hàng 1: Thành viên */}
                <div className='space-y-1.5'>
                  <div className='flex items-center justify-between text-xs'>
                    <span className='text-stone-700 dark:text-stone-300 font-medium'>
                      {t('producer.settings.membersLabel', 'Thành viên (kể cả lời mời)')}
                    </span>
                    <span className='font-bold text-stone-900 dark:text-stone-100 font-mono'>
                      {totalMembersCount}
                      {seatQuota !== null ? ` / ${seatQuota}` : ''}
                    </span>
                  </div>
                  {memberPct !== null && (
                    <div className='w-full h-2 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden'>
                      <div
                        className='h-full bg-blue-600 rounded-full transition-all'
                        style={{ width: `${memberPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Hàng 2: Lưu trữ */}
                <div className='space-y-1.5 pt-1'>
                  <div className='flex items-center justify-between text-xs'>
                    <span className='text-stone-700 dark:text-stone-300 font-medium'>
                      {t('producer.settings.storageLabel', 'Lưu trữ (mọi series)')}
                    </span>
                    <span className='font-bold text-stone-900 dark:text-stone-100 font-mono'>
                      {usedGb !== null ? usedGb : '—'}
                      {quotaGb !== null ? ` / ${quotaGb} GB` : ''}
                    </span>
                  </div>
                  {storagePct !== null && (
                    <div className='w-full h-2 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden'>
                      <div
                        className='h-full bg-orange-600 rounded-full transition-all'
                        style={{ width: `${storagePct}%` }}
                      />
                    </div>
                  )}
                </div>
              </Panel>

              {/* Panel Quy tắc quy trình */}
              <Panel
                title={t('producer.settings.pipelineRulesTitle', 'Quy tắc quy trình')}
                className='p-4 space-y-3 divide-y divide-stone-100 dark:divide-stone-800'
              >
                {/* Rule 1 */}
                <div className='pt-2 first:pt-0 flex items-center justify-between gap-3'>
                  <div className='space-y-0.5'>
                    <div className='text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5'>
                      <span>
                        {t(
                          'producer.settings.ruleBibleTitle',
                          'Bible phải được xác nhận trước khi sản xuất',
                        )}
                      </span>
                      <Lock className='w-3 h-3 text-stone-400' />
                    </div>
                    <p className='text-xs text-stone-500'>
                      {t(
                        'producer.settings.ruleBibleDesc',
                        'Tắt: Producer có thể bắt đầu khi Bible còn chờ Editor',
                      )}
                    </p>
                  </div>
                  <span className='inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400'>
                    {t('producer.settings.lockedBadge', 'Khoá')}
                  </span>
                </div>

                {/* Rule 2 */}
                <div className='pt-2.5 flex items-center justify-between gap-3'>
                  <div className='space-y-0.5'>
                    <div className='text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5'>
                      <span>
                        {t('producer.settings.rulePageReviewTitle', 'Editor duyệt từng trang')}
                      </span>
                      <Lock className='w-3 h-3 text-stone-400' />
                    </div>
                    <p className='text-xs text-stone-500'>
                      {t(
                        'producer.settings.rulePageReviewDesc',
                        'Trang chỉ tính “Xong” sau khi Editor duyệt',
                      )}
                    </p>
                  </div>
                  <span className='inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400'>
                    {t('producer.settings.lockedBadge', 'Khoá')}
                  </span>
                </div>

                {/* Rule 3 */}
                <div className='pt-2.5 flex items-center justify-between gap-3'>
                  <div className='space-y-0.5'>
                    <div className='text-xs font-semibold text-stone-900 dark:text-stone-100'>
                      {t('producer.settings.ruleAiTitle', 'Đề xuất AI cần người chấp nhận')}
                    </div>
                    <p className='text-xs text-stone-500'>
                      {t('producer.settings.ruleAiDesc', 'Luôn bật, không tắt được')}
                    </p>
                  </div>
                  <label className='relative inline-flex items-center cursor-not-allowed opacity-80'>
                    <input
                      type='checkbox'
                      checked
                      disabled
                      className='sr-only peer'
                      aria-label={t(
                        'producer.settings.ruleAiTitle',
                        'Đề xuất AI cần người chấp nhận',
                      )}
                    />
                    <div className='w-9 h-5 bg-orange-600 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[""] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all' />
                  </label>
                </div>
              </Panel>
            </div>
          </div>

          {/* Nút lưu cài đặt */}
          <div className='flex justify-end pt-2'>
            <button
              type='submit'
              disabled={updateMutation.isPending}
              className='px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2'
            >
              {updateMutation.isPending && <Loader2 className='w-3.5 h-3.5 animate-spin' />}
              <span>{t('producer.settings.saveBtn', 'Lưu cài đặt')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Panel Nhật ký hoạt động */}
      <Panel title={t('producer.settings.auditLogTitle', 'Nhật ký hoạt động')} className='p-4 mt-2'>
        {isAuditError ? (
          <div className='space-y-2 py-4'>
            <Alert tone='danger'>
              {t('producer.settings.auditError', 'Không thể tải nhật ký hoạt động')}
            </Alert>
            <button
              type='button'
              onClick={() => refetchAudit()}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 bg-white hover:bg-stone-50 cursor-pointer'
            >
              <RotateCw className='w-3.5 h-3.5' />
              <span>{t('common.retry', 'Thử lại')}</span>
            </button>
          </div>
        ) : (
          <StudioAuditTab
            logs={auditLogs}
            loading={isAuditLoading}
            onRefresh={refetchAudit}
            workspaceName={workspace?.name}
            members={members}
          />
        )}
      </Panel>
    </div>
  );
};
