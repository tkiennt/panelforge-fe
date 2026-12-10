import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  adminService,
  type AdminWorkspaceDto,
  type UpdateWorkspaceAiConfigRequest,
  type WorkspaceAiConfigDto,
} from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { AdminBadge, AdminButton, AdminCard, AdminField } from '../../components/AdminUi';
import { adminFieldClass } from '../../components/adminUiStyles';
import type { ShowToast } from './AiProvidersPanel';

/**
 * Bật/tắt AI và hạn mức ảnh mỗi ngày của từng Studio. Studio không chọn API riêng nữa (spec Q50 Q1):
 * mọi Studio đi theo tuyến nền tảng ở tab Tuyến & dự phòng.
 */
export const StudioAiPanel: React.FC<{ showToast: ShowToast }> = ({ showToast }) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const fmt = (n?: number | null) => new Intl.NumberFormat(locale).format(n ?? 0);

  const [workspaces, setWorkspaces] = useState<AdminWorkspaceDto[]>([]);
  const [loadingWs, setLoadingWs] = useState(true);
  const [wsError, setWsError] = useState(false);
  const [workspaceId, setWorkspaceId] = useState('');

  const [config, setConfig] = useState<WorkspaceAiConfigDto | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [configError, setConfigError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [dailyImageQuota, setDailyImageQuota] = useState('0');

  const activeWorkspaceId = workspaceId || workspaces[0]?.id || '';

  const applyConfig = (c: WorkspaceAiConfigDto) => {
    setConfig(c);
    setIsEnabled(c.isEnabled);
    setDailyImageQuota(String(c.dailyImageQuota ?? 0));
  };

  const loadWorkspaces = useCallback(async () => {
    setLoadingWs(true);
    setWsError(false);
    try {
      setWorkspaces((await adminService.getWorkspaces()) || []);
    } catch {
      setWsError(true);
    } finally {
      setLoadingWs(false);
    }
  }, []);

  const loadConfig = useCallback(async (id: string) => {
    if (!id) return;
    setLoadingConfig(true);
    setConfigError(false);
    try {
      applyConfig(await adminService.getWorkspaceAiConfig(id));
    } catch {
      setConfig(null);
      setConfigError(true);
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    loadConfig(activeWorkspaceId);
  }, [activeWorkspaceId, loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId || saving || !config) return;
    const parsedDaily = Math.max(0, Math.floor(Number(dailyImageQuota) || 0));
    const payload: UpdateWorkspaceAiConfigRequest = { isEnabled };
    if (parsedDaily !== (config.dailyImageQuota ?? 0)) payload.dailyImageQuota = parsedDaily;
    setSaving(true);
    try {
      applyConfig(await adminService.updateWorkspaceAiConfig(activeWorkspaceId, payload));
      showToast(t('admin.aiConfig.studio.saveSuccess'));
    } catch (err: any) {
      showToast(err.message || t('admin.aiConfig.studio.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (wsError)
    return (
      <AdminCard>
        <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-red-700'>
          {t('admin.aiConfig.studio.loadStudiosError')}
          <AdminButton size='sm' onClick={loadWorkspaces}>
            {t('admin.aiConfig.studio.retry')}
          </AdminButton>
        </div>
      </AdminCard>
    );

  if (!loadingWs && workspaces.length === 0)
    return (
      <AdminCard>
        <p className='text-sm text-admin-muted'>{t('admin.aiConfig.studio.emptyStudios')}</p>
      </AdminCard>
    );

  const pending = loadingConfig || loadingWs || (!!activeWorkspaceId && !config && !configError);

  return (
    <AdminCard
      title={t('admin.aiConfig.studio.cardTitle')}
      description={t('admin.aiConfig.studio.cardDesc')}
      actions={
        <select
          value={activeWorkspaceId}
          onChange={(e) => setWorkspaceId(e.target.value)}
          disabled={loadingWs || saving}
          aria-label={t('admin.aiConfig.studio.selectStudioAria')}
          className={cn(
            adminFieldClass,
            'w-auto min-w-[180px] sm:min-w-[220px] max-w-full truncate',
          )}
        >
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </select>
      }
    >
      {pending ? (
        <p className='text-sm text-admin-muted py-6 text-center'>
          {t('admin.aiConfig.studio.loadingConfig')}
        </p>
      ) : configError || !config ? (
        <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-red-700'>
          {t('admin.aiConfig.studio.loadConfigError')}
          <AdminButton size='sm' onClick={() => loadConfig(activeWorkspaceId)}>
            {t('admin.aiConfig.studio.retry')}
          </AdminButton>
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          noValidate
          className='grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start'
        >
          <div className='space-y-5 min-w-0'>
            <label className='flex items-start gap-3 cursor-pointer'>
              <input
                type='checkbox'
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className='mt-0.5 w-5 h-5 accent-[#F97316]'
              />
              <span>
                <span className='block text-sm font-semibold text-admin-ink'>
                  {t('admin.aiConfig.studio.enableTitle')}
                </span>
                <span className='block text-sm text-admin-muted'>
                  {isEnabled
                    ? t('admin.aiConfig.studio.enableDescOn')
                    : t('admin.aiConfig.studio.enableDescOff')}
                </span>
              </span>
            </label>

            <AdminField
              label={t('admin.aiConfig.studio.dailyImageQuotaLabel')}
              htmlFor='ai-studio-daily-image-quota'
              hint={t('admin.aiConfig.studio.dailyImageQuotaHint')}
            >
              <input
                id='ai-studio-daily-image-quota'
                data-testid='ai-studio-daily-image-quota'
                type='number'
                min={0}
                step={1}
                value={dailyImageQuota}
                onChange={(e) => setDailyImageQuota(e.target.value)}
                className={cn(adminFieldClass, 'max-w-[200px] tabular-nums')}
              />
            </AdminField>
            <p className='text-sm text-admin-muted'>{t('admin.aiConfig.studio.quotaMovedHint')}</p>

            <div className='flex justify-end gap-2 pt-4 border-t border-admin-line'>
              <AdminButton onClick={() => applyConfig(config)} disabled={saving}>
                {t('admin.aiConfig.studio.reset')}
              </AdminButton>
              <AdminButton type='submit' variant='primary' isLoading={saving}>
                {t('admin.aiConfig.studio.save')}
              </AdminButton>
            </div>
          </div>

          <dl className='space-y-4 text-sm rounded-xl border border-admin-line p-4'>
            <div>
              <dt className='text-admin-muted'>{t('admin.aiConfig.summary.status')}</dt>
              <dd className='mt-1'>
                <AdminBadge tone={config.isEnabled ? 'success' : 'neutral'}>
                  {config.isEnabled
                    ? t('admin.aiConfig.summary.aiEnabled')
                    : t('admin.aiConfig.summary.aiDisabled')}
                </AdminBadge>
              </dd>
            </div>
            {[
              {
                label: t('admin.aiConfig.summary.tokensUsed'),
                used: config.usedTokensCurrentMonth,
                quota: config.monthlyTokenQuota,
                testId: undefined,
              },
              {
                label: t('admin.aiConfig.summary.imagesGenerated'),
                used: config.usedImagesCurrentMonth,
                quota: config.monthlyImageQuota,
                testId: undefined,
              },
              {
                label: t('admin.aiConfig.summary.imagesToday'),
                used: config.usedImagesToday,
                quota: config.dailyImageQuota,
                testId: 'ai-summary-daily-images',
              },
            ].map((row) => (
              <div key={row.label}>
                <dt className='text-admin-muted'>{row.label}</dt>
                <dd
                  data-testid={row.testId}
                  className='text-lg font-semibold text-admin-ink-strong tabular-nums'
                >
                  {fmt(row.used)}
                  <span className='text-sm font-normal text-admin-muted'>
                    {' / '}
                    {row.quota ? fmt(row.quota) : t('admin.aiConfig.summary.unlimited')}
                  </span>
                </dd>
              </div>
            ))}
            {config.imageQuotaWarning && (
              <div
                role='alert'
                data-testid='admin-ai-image-quota-warning'
                className='flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900'
              >
                <AlertCircle className='mt-0.5 h-4 w-4 shrink-0 text-amber-700' aria-hidden />
                <span>{t('admin.aiConfig.summary.imageQuotaWarning')}</span>
              </div>
            )}
          </dl>
        </form>
      )}
    </AdminCard>
  );
};
