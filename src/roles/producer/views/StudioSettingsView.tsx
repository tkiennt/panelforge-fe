import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

import { Panel } from '@/shared/ui/dashboard/Panel';
import { Alert, Tabs, Button, Field, Input, ProgressBar, Spinner } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { useToast } from '@/shared/context/ToastContext';
import {
  workspaceService,
  type WorkspaceDto,
  type WorkspaceMemberDto,
} from '@/services/workspace.service';
import { adminService } from '@/services/admin.service';
import { StudioAuditTab } from '@/shared/views/studio-overview/StudioAuditTab';
import { StudioAiRoutesDisclosure } from '../components/StudioAiRoutesDisclosure';
import { StudioWorkCalendarPanel } from '../components/StudioWorkCalendarPanel';

const SETTINGS_SECTIONS = ['info', 'audit'] as const;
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

  const { data: studioAiConfig } = useQuery({
    queryKey: ['studio-ai-config', workspaceId],
    queryFn: () => adminService.getProducerWorkspaceAiConfig(workspaceId),
    enabled:
      Boolean(workspaceId) && typeof adminService.getProducerWorkspaceAiConfig === 'function',
    retry: false,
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

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-settings-view'
    >
      <h1 className='text-xl font-bold lg:sr-only'>{t('producer.settings.title')}</h1>
      <Tabs
        idPrefix='studio-settings'
        aria-label={t('producer.settings.sectionAria')}
        value={section}
        onChange={setSection}
        items={[
          { id: 'info', label: t('producer.settings.tabInfo'), testId: 'settings-tab-info' },
          { id: 'audit', label: t('producer.settings.tabAudit'), testId: 'settings-tab-audit' },
        ]}
      />
      <div
        role='tabpanel'
        id={`studio-settings-panel-${section}`}
        aria-labelledby={`studio-settings-tab-${section}`}
        className='max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10'
      >
        {section === 'info' &&
          (isLoading ? (
            <div className='py-12 flex flex-col items-center justify-center text-sm text-studio-ink-subtle gap-2'>
              <Spinner size='md' tone='muted' />
              <span>{t('producer.revenue.loading')}</span>
            </div>
          ) : isWsError ? (
            <DashboardErrorState
              title={t('producer.settings.loadError')}
              onRetry={() => refetchWorkspace({ throwOnError: true })}
            />
          ) : (
            <div className='space-y-4'>
              <div className='grid grid-cols-1 lg:grid-cols-2 gap-3.5'>
                {/* Cột trái: tên Studio, nút Lưu chỉ lưu tên */}
                <form onSubmit={handleSave}>
                  <Panel
                    emphasis='frame'
                    title={t('producer.settings.studioInfoTitle')}
                    className='h-full [&>div:last-child]:space-y-4'
                  >
                    <Field
                      label={t('producer.settings.studioNameLabel')}
                      htmlFor='studio-name'
                      required
                      error={nameError ?? undefined}
                    >
                      <Input
                        id='studio-name'
                        ref={nameInputRef}
                        maxLength={60}
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (nameError) setNameError(null);
                        }}
                      />
                    </Field>

                    {workspace?.ownerName && (
                      <div className='pt-2 border-t border-studio-line-soft text-xs text-studio-ink-subtle flex flex-wrap justify-between gap-1 break-all'>
                        <span>{t('producer.settings.ownerLabel')}</span>
                        <span className='font-medium text-studio-ink-muted'>
                          {workspace.ownerName} ({workspace.ownerEmail})
                        </span>
                      </div>
                    )}

                    <div className='flex justify-end'>
                      <Button type='submit' variant='primary' loading={updateMutation.isPending}>
                        {t('producer.settings.saveBtn')}
                      </Button>
                    </div>
                  </Panel>
                </form>

                {/* Cột phải: Gói & hạn mức */}
                <Panel
                  emphasis='frame'
                  title={t('producer.settings.planAndLimitsTitle')}
                  className='[&>div:last-child]:space-y-3.5'
                >
                  <div className='flex items-center justify-between text-xs'>
                    <span className='text-studio-ink-muted font-medium'>
                      {t('producer.settings.membersLabel')}
                    </span>
                    <span className='font-bold text-studio-ink font-mono'>{totalMembersCount}</span>
                  </div>

                  <div className='space-y-1.5 pt-1'>
                    <div className='flex items-center justify-between text-xs'>
                      <span className='text-studio-ink-muted font-medium'>
                        {t('producer.settings.storageLabel')}
                      </span>
                      <span className='font-bold text-studio-ink font-mono'>
                        {usedGb !== null ? `${usedGb} GB` : '—'}
                        {usage?.storage?.isUnlimited
                          ? ` · ${t('producer.settings.unlimited')}`
                          : quotaGb !== null
                            ? ` / ${quotaGb} GB`
                            : ''}
                      </span>
                    </div>
                    {storagePct !== null && (
                      <ProgressBar
                        className='rounded-none [&>div]:rounded-none'
                        value={storagePct}
                        max={100}
                        tone='brand'
                        label={t('producer.settings.storageLabel')}
                      />
                    )}
                  </div>
                </Panel>
              </div>
              {workspace && <StudioWorkCalendarPanel workspace={workspace} />}
              {/* Tuyến AI do Admin đặt; Studio chỉ xem API nhận dữ liệu (plan 24) */}
              <Panel
                emphasis='frame'
                title={t('producer.settings.aiImage.title')}
                note={t('producer.settings.aiImage.note')}
              >
                <StudioAiRoutesDisclosure routes={studioAiConfig?.routes} />
              </Panel>
            </div>
          ))}

        {section === 'audit' && (
          <Panel emphasis='frame'>
            {isAuditError ? (
              <div className='space-y-2 py-4'>
                <Alert tone='danger'>{t('producer.settings.auditError')}</Alert>
                <Button
                  size='sm'
                  leadingIcon={<RotateCw aria-hidden='true' />}
                  onClick={() => refetchAudit()}
                >
                  {t('common.retry')}
                </Button>
              </div>
            ) : (
              <StudioAuditTab
                embedded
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
    </div>
  );
};
