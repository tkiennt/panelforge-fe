import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, RotateCw, AlertCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { Alert, Badge, ProgressBar, Spinner } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import {
  workspaceService,
  type WorkspaceDto,
  type WorkspaceMemberDto,
} from '@/services/workspace.service';
import { adminService } from '@/services/admin.service';
import { StudioAuditTab } from '@/shared/views/studio-overview/StudioAuditTab';
import { StudioAutomationTab } from '@/shared/views/studio-overview/StudioAutomationTab';
import { ProducerTranslationQuota } from '../components/ProducerTranslationQuota';
import { StudioPublishersPanel } from '../components/StudioPublishersPanel';
import { normalizeWorkspaceRole } from '@/types/auth';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';

const SETTINGS_SECTIONS = ['info', 'automation', 'ai', 'publishers', 'audit'] as const;
type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export interface StudioSettingsViewProps {
  onWorkspaceUpdated?: (workspace: WorkspaceDto) => void;
}

export const StudioSettingsView: React.FC<StudioSettingsViewProps> = ({ onWorkspaceUpdated }) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const { t } = useTranslation('workspace');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash } = useLocation();
  const sectionParam = searchParams.get('section');
  const section: SettingsSection = SETTINGS_SECTIONS.includes(sectionParam as SettingsSection)
    ? (sectionParam as SettingsSection)
    : 'info';
  const setSection = (next: string) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'info') params.delete('section');
        else params.set('section', next);
        return params;
      },
      { replace: true },
    );

  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [blockedTermsText, setBlockedTermsText] = useState('');

  const { data: studioAiConfig, refetch: refetchStudioAiConfig } = useQuery({
    queryKey: ['studio-ai-config', workspaceId],
    queryFn: () => adminService.getProducerWorkspaceAiConfig(workspaceId),
    enabled:
      Boolean(workspaceId) && typeof adminService.getProducerWorkspaceAiConfig === 'function',
    retry: false,
  });

  useEffect(() => {
    if (studioAiConfig?.imageBlockedTerms) {
      setBlockedTermsText(studioAiConfig.imageBlockedTerms.join('\n'));
    }
  }, [studioAiConfig?.imageBlockedTerms]);

  const saveBlockedTermsMutation = useMutation({
    mutationFn: (terms: string[]) =>
      adminService.setWorkspaceAiImageBlockedTerms(workspaceId, terms),
    onSuccess: (saved) => {
      setBlockedTermsText(saved.join('\n'));
      void refetchStudioAiConfig();
      showToast(
        t('producer.settings.aiImage.savedToast'),
        t('producer.settings.aiImage.savedToastDesc', { count: saved.length }),
        { tone: 'success' },
      );
    },
    onError: (err: unknown) => {
      showToast(t('producer.settings.aiImage.saveError'), err instanceof Error ? err.message : '', {
        tone: 'danger',
      });
    },
  });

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

  const showQuotaAnchor =
    section === 'info' && hash === '#translation-quota' && Boolean(usage) && !isWsLoading;
  useEffect(() => {
    if (showQuotaAnchor)
      document.getElementById('translation-quota')?.scrollIntoView({ block: 'start' });
  }, [showQuotaAnchor]);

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
    enabled: Boolean(workspaceId) && section === 'audit',
  });

  const auditLogs = useMemo(() => {
    if (!auditData) return [];
    if (Array.isArray(auditData)) return auditData;
    if (Array.isArray(auditData.items)) return auditData.items;
    return [];
  }, [auditData]);

  const totalMembersCount = members.length;
  const memberNameById = useMemo(
    () =>
      Object.fromEntries(members.map((m) => [m.userId, m.fullName?.trim() || m.email || m.userId])),
    [members],
  );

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

      window.dispatchEvent(new CustomEvent('workspace-updated', { detail: updated }));
      onWorkspaceUpdated?.(updated);

      showToast(t('producer.settings.saveSuccess'), undefined, {
        tone: 'success',
      });
    },
    onError: (err: unknown) => {
      const isConflict = (err as { status?: number })?.status === 409;
      const errMsg = err instanceof Error ? err.message : '';

      if (isConflict) {
        refetchWorkspace();
        showToast(t('producer.settings.saveConflict'), undefined, { tone: 'danger' });
      } else {
        showToast(t('producer.settings.saveError'), errMsg, {
          tone: 'danger',
        });
      }
    },
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t('producer.settings.studioNameRequired'));
      nameInputRef.current?.focus();
      return;
    }

    setNameError(null);
    updateMutation.mutate(trimmed);
  };

  const isLoading = isWsLoading || isUsageLoading;
  const canEditAutomation =
    Boolean(workspace?.isOwner) ||
    normalizeWorkspaceRole(workspace?.currentUserRole) === 'PRODUCER';

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-settings-view'
    >
      <PageHeader
        title={t('producer.settings.title')}
        description={t('producer.settings.subtitle')}
        actions={
          <SegTabs
            aria-label={t('producer.settings.sectionAria')}
            value={section}
            onChange={setSection}
            items={[
              { id: 'info', label: t('producer.settings.tabInfo'), testId: 'settings-tab-info' },
              {
                id: 'automation',
                label: t('producer.settings.tabAutomation'),
                testId: 'settings-tab-automation',
              },
              { id: 'ai', label: t('producer.settings.tabAi'), testId: 'settings-tab-ai' },
              {
                id: 'publishers',
                label: t('producer.settings.tabPublishers'),
                testId: 'settings-tab-publishers',
              },
              { id: 'audit', label: t('producer.settings.tabAudit'), testId: 'settings-tab-audit' },
            ]}
          />
        }
        accentRule
      />

      {section === 'automation' && (
        <StudioAutomationTab
          workspaceId={workspaceId}
          workspaceName={workspace?.name}
          canEdit={canEditAutomation}
          onShowToast={(title, desc) => showToast(title, desc)}
          compact
        />
      )}

      {section === 'info' &&
        (isLoading ? (
          <div className='py-12 flex flex-col items-center justify-center text-sm text-studio-ink-faint gap-2'>
            <Spinner size='md' tone='muted' />
            <span>{t('producer.revenue.loading')}</span>
          </div>
        ) : isWsError ? (
          <div className='p-6 text-center text-rose-600 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-800 space-y-3'>
            <AlertCircle className='w-5 h-5 mx-auto text-rose-500' />
            <p className='text-sm font-semibold'>{t('producer.settings.loadError')}</p>
            <button
              type='button'
              onClick={() => refetchWorkspace()}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-studio-paper-pure rounded-lg border border-studio-line hover:bg-studio-paper-warm cursor-pointer shadow-2xs'
            >
              <RotateCw className='w-3.5 h-3.5' />
              <span>{t('common.retry')}</span>
            </button>
          </div>
        ) : (
          <div className='space-y-4'>
            <form onSubmit={handleSave} className='space-y-4'>
              {/* Lưới 2 cột */}
              <div className='grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start'>
                {/* Cột trái: Thông tin studio */}
                <Panel title={t('producer.settings.studioInfoTitle')} className='p-4 space-y-4'>
                  <div>
                    <label
                      htmlFor='studio-name'
                      className='block text-xs font-semibold text-studio-ink-muted dark:text-stone-300 mb-1.5'
                    >
                      {t('producer.settings.studioNameLabel')}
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
                      className={`w-full px-3 py-2 text-sm rounded-lg border bg-studio-paper-pure dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-hidden focus:ring-2 ${
                        nameError
                          ? 'border-rose-500 focus:ring-rose-500/20'
                          : 'border-studio-line-soft dark:border-stone-700 focus:ring-orange-500/20'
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
                    <div className='pt-2 border-t border-studio-line-soft dark:border-stone-800 text-xs text-studio-ink-subtle flex justify-between'>
                      <span>{t('producer.settings.ownerLabel')}</span>
                      <span className='font-medium text-studio-ink-muted dark:text-stone-300'>
                        {workspace.ownerName} ({workspace.ownerEmail})
                      </span>
                    </div>
                  )}
                </Panel>

                {/* Cột phải: Gói & hạn mức + Quy tắc quy trình */}
                <div className='flex flex-col gap-3.5'>
                  {/* Panel Gói & hạn mức */}
                  <Panel
                    title={t('producer.settings.planAndLimitsTitle')}
                    className='p-4 space-y-3.5'
                  >
                    {/* Hàng 1: Thành viên */}
                    <div className='flex items-center justify-between text-xs'>
                      <span className='text-studio-ink-muted dark:text-stone-300 font-medium'>
                        {t('producer.settings.membersLabel')}
                      </span>
                      <span className='font-bold text-studio-ink dark:text-stone-100 font-mono'>
                        {totalMembersCount}
                      </span>
                    </div>

                    {/* Hàng 2: Lưu trữ */}
                    <div className='space-y-1.5 pt-1'>
                      <div className='flex items-center justify-between text-xs'>
                        <span className='text-studio-ink-muted dark:text-stone-300 font-medium'>
                          {t('producer.settings.storageLabel')}
                        </span>
                        <span className='font-bold text-studio-ink dark:text-stone-100 font-mono'>
                          {usedGb !== null ? usedGb : '—'}
                          {quotaGb !== null ? ` / ${quotaGb} GB` : ''}
                        </span>
                      </div>
                      {storagePct !== null && (
                        <ProgressBar
                          value={storagePct}
                          max={100}
                          tone='brand'
                          label={t('producer.settings.storageLabel')}
                        />
                      )}
                    </div>
                  </Panel>

                  {/* Panel Quy tắc quy trình */}
                  <Panel title={t('producer.settings.pipelineRulesTitle')}>
                    <div className='space-y-3 divide-y divide-studio-line-soft dark:divide-stone-800'>
                      {/* Rule 1 */}
                      <div className='pt-2 first:pt-0 flex items-center justify-between gap-3'>
                        <div className='space-y-0.5'>
                          <div className='text-xs font-semibold text-studio-ink dark:text-stone-100 flex items-center gap-1.5'>
                            <span>{t('producer.settings.ruleBibleTitle')}</span>
                            <Lock className='w-3 h-3 text-studio-ink-faint' />
                          </div>
                          <p className='text-xs text-studio-ink-subtle'>
                            {t('producer.settings.ruleBibleDesc')}
                          </p>
                        </div>
                        <span className='inline-flex shrink-0 items-center px-2 py-0.5 rounded-sm text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-400'>
                          {t('producer.settings.lockedBadge')}
                        </span>
                      </div>

                      {/* Rule 2 */}
                      <div className='pt-2.5 flex items-center justify-between gap-3'>
                        <div className='space-y-0.5'>
                          <div className='text-xs font-semibold text-studio-ink dark:text-stone-100 flex items-center gap-1.5'>
                            <span>{t('producer.settings.rulePageReviewTitle')}</span>
                            <Lock className='w-3 h-3 text-studio-ink-faint' />
                          </div>
                          <p className='text-xs text-studio-ink-subtle'>
                            {t('producer.settings.rulePageReviewDesc')}
                          </p>
                        </div>
                        <span className='inline-flex shrink-0 items-center px-2 py-0.5 rounded-sm text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-400'>
                          {t('producer.settings.lockedBadge')}
                        </span>
                      </div>

                      {/* Rule 3 */}
                      <div className='pt-2.5 flex items-center justify-between gap-3'>
                        <div className='space-y-0.5'>
                          <div className='text-xs font-semibold text-studio-ink dark:text-stone-100'>
                            {t('producer.settings.ruleAiTitle')}
                          </div>
                          <p className='text-xs text-studio-ink-subtle'>
                            {t('producer.settings.ruleAiDesc')}
                          </p>
                        </div>
                        <label className='relative inline-flex shrink-0 items-center cursor-not-allowed opacity-80'>
                          <input
                            type='checkbox'
                            checked
                            disabled
                            className='sr-only peer'
                            aria-label={t('producer.settings.ruleAiTitle')}
                          />
                          <div className='w-9 h-5 bg-orange-600 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[""] after:absolute after:top-[2px] after:left-[2px] after:bg-studio-paper-pure after:border-studio-line after:border after:rounded-full after:h-4 after:w-4 after:transition-all' />
                        </label>
                      </div>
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
                  {updateMutation.isPending && <Spinner size='sm' tone='current' />}
                  <span>{t('producer.settings.saveBtn')}</span>
                </button>
              </div>
            </form>
            <div id='translation-quota' className='scroll-mt-4'>
              <ProducerTranslationQuota workspaceId={workspaceId} usage={usage} />
            </div>
          </div>
        ))}

      {section === 'ai' && workspaceId && (
        <div className='space-y-2'>
          {/* Cấu hình AI sinh ảnh của Studio: loại gói khoá + từ cấm (TASK-425.32 & TASK-425.33) */}
          <Panel
            title={t('producer.settings.aiImage.title')}
            note={t('producer.settings.aiImage.note')}
            className='p-4 space-y-3'
          >
            <div
              data-testid='studio-ai-key-policy'
              className='flex flex-wrap items-center gap-2 rounded-lg border border-studio-line-soft bg-studio-paper-warm px-3 py-2 text-xs text-studio-ink-muted'
            >
              <span className='font-semibold text-studio-ink'>
                {t('producer.settings.aiImage.keyPolicyLabel')}
              </span>
              <Badge
                size='sm'
                tone={
                  studioAiConfig?.imageKeyDataUse === 'PaidNoTraining'
                    ? 'success'
                    : studioAiConfig?.imageKeyDataUse === 'FreeMayTrain'
                      ? 'warning'
                      : 'neutral'
                }
                title={
                  studioAiConfig?.imageKeyDataUse === 'PaidNoTraining'
                    ? t('producer.settings.aiImage.keyPaidNoTraining')
                    : studioAiConfig?.imageKeyDataUse === 'FreeMayTrain'
                      ? t('producer.settings.aiImage.keyFreeMayTrain')
                      : t('producer.settings.aiImage.keyUndeclared')
                }
              >
                {studioAiConfig?.imageKeyDataUse === 'PaidNoTraining'
                  ? t('producer.settings.aiImage.keyPaidShort', 'Gói trả phí')
                  : studioAiConfig?.imageKeyDataUse === 'FreeMayTrain'
                    ? t('producer.settings.aiImage.keyFreeShort', 'Gói miễn phí')
                    : t('producer.settings.aiImage.keyUndeclaredShort', 'Chưa khai báo')}
              </Badge>
              {studioAiConfig?.imageKeyLogRetentionDays != null && (
                <span className='text-studio-ink-subtle'>
                  {t('producer.settings.aiImage.logRetention', {
                    days: studioAiConfig.imageKeyLogRetentionDays,
                  })}
                </span>
              )}
            </div>

            <div className='space-y-1.5'>
              <label
                htmlFor='studio-ai-blocked-terms'
                className='block text-xs font-semibold text-studio-ink'
              >
                {t('producer.settings.aiImage.blockedTermsLabel')}
              </label>
              <p className='text-xs text-studio-ink-subtle'>
                {t('producer.settings.aiImage.blockedTermsHint')}
              </p>
              <textarea
                id='studio-ai-blocked-terms'
                data-testid='studio-ai-blocked-terms-input'
                rows={3}
                value={blockedTermsText}
                onChange={(e) => setBlockedTermsText(e.target.value)}
                placeholder={t('producer.settings.aiImage.blockedTermsPlaceholder')}
                className='w-full rounded-lg border border-studio-line bg-studio-paper-pure px-3 py-2 text-xs outline-none focus:border-violet-500'
              />
              <div className='flex justify-end'>
                <button
                  type='button'
                  data-testid='studio-ai-blocked-terms-save-btn'
                  disabled={saveBlockedTermsMutation.isPending}
                  onClick={() => {
                    const terms = blockedTermsText
                      .split(/[\n,]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    saveBlockedTermsMutation.mutate(terms);
                  }}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                >
                  {saveBlockedTermsMutation.isPending && <Spinner size='sm' tone='current' />}
                  <span>{t('producer.settings.aiImage.saveBlockedTerms')}</span>
                </button>
              </div>
            </div>
          </Panel>

          {/* Hạn mức & chi phí AI sinh ảnh toàn Studio */}
          <AiImageUsagePanel
            scope='workspace'
            workspaceId={workspaceId}
            nameById={memberNameById}
            className='p-4'
          />
        </div>
      )}

      {section === 'publishers' && <StudioPublishersPanel workspaceId={workspaceId} />}

      {section === 'audit' && (
        <Panel className='p-4'>
          {isAuditError ? (
            <div className='space-y-2 py-4'>
              <Alert tone='danger'>{t('producer.settings.auditError')}</Alert>
              <button
                type='button'
                onClick={() => refetchAudit()}
                className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm cursor-pointer'
              >
                <RotateCw className='w-3.5 h-3.5' />
                <span>{t('common.retry')}</span>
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
      )}
    </div>
  );
};
