import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  adminService,
  type AiCapability,
  type AiProviderCredentialDto,
} from '@/services/admin.service';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';
import { useTranslation } from '@/lib/i18n';
import { SegTabs } from '@/shared/ui';
import { Button, PageHeader, ToastPortal } from '@/shared/ui';
import { useAdminToast } from '../components/adminUiStyles';
import { AiProvidersPanel, type ShowToast } from './ai-config/AiProvidersPanel';
import { AiRoutesPanel } from './ai-config/AiRoutesPanel';
import { AiUsageReportsPanel } from './ai-config/AiUsageReportsPanel';

type SubTab = 'credentials' | 'routes' | 'reports';

const ApiTab: React.FC<{ showToast: ShowToast }> = ({ showToast }) => {
  const { t } = useTranslation();
  const [providers, setProviders] = useState<AiProviderCredentialDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setProviders((await adminService.getAiProviders()) || []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Một loại việc có tuyến khi có API làm API chính cho nó; Ảnh chỉ tính khi giao diện ảnh AI đang bật.
  const jobs = AI_IMAGE_UI_ENABLED ? ['Text', 'Image'] : ['Text'];
  const primaryUses = new Set(
    providers.flatMap((p) => p.routeUses.filter((u) => !u.isFallback).map((u) => u.capability)),
  );
  const routed = jobs.filter((job) => primaryUses.has(job as AiCapability)).length;

  return (
    <div className='space-y-6'>
      {routed < jobs.length && (
        <p className='text-sm text-studio-warning' role='status'>
          {t('admin.aiConfig.summary.routed')}: {routed} / {jobs.length}
        </p>
      )}
      <AiProvidersPanel
        providers={providers}
        loading={loading}
        error={error}
        onReload={load}
        onMutated={load}
        showToast={showToast}
      />
    </div>
  );
};

/** Cấu hình AI của Admin (plan 24): API dùng chung, Tuyến & dự phòng cho AI/Ảnh, Báo cáo sử dụng. */
export const AIConfigurationView: React.FC<{
  view?: string | null;
  // Khung Admin truyền onView khi nó tự vẽ tab nhóm AI ở đầu trang.
  onView?: (view: SubTab) => void;
}> = ({ view, onView }) => {
  const { t } = useTranslation();
  const [local, setActiveSubTab] = useState<SubTab>('credentials');
  const activeSubTab = onView
    ? view === 'reports' || view === 'routes'
      ? view
      : 'credentials'
    : local;
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  const [reloadKey, setReloadKey] = useState(0);

  const tabs: { id: SubTab; label: string }[] = [
    { id: 'credentials', label: t('admin.aiConfig.tabs.credentials') },
    { id: 'routes', label: t('admin.aiConfig.tabs.routes') },
    { id: 'reports', label: t('admin.aiConfig.tabs.reports') },
  ];

  return (
    <>
      <ToastPortal className='pf-admin' toast={toast} onClose={clearToast} />
      <PageHeader
        accentRule={false}
        title={
          onView
            ? t(
                activeSubTab === 'routes'
                  ? 'admin.nav.items.aiRoutes'
                  : activeSubTab === 'reports'
                    ? 'admin.nav.items.aiUsage'
                    : 'admin.nav.items.aiProviders',
              )
            : t('admin.aiConfig.title')
        }
        actions={
          <Button
            radius='xl'
            density='comfortable'
            onClick={() => setReloadKey((k) => k + 1)}
            leadingIcon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.aiConfig.refresh')}
          </Button>
        }
      />

      {!onView && (
        <SegTabs
          aria-label={t('admin.aiConfig.tabs.ariaLabel')}
          value={activeSubTab}
          onChange={(id) => setActiveSubTab(id as SubTab)}
          items={tabs}
        />
      )}

      {activeSubTab === 'credentials' && <ApiTab key={reloadKey} showToast={showToast} />}
      {activeSubTab === 'routes' && <AiRoutesPanel key={reloadKey} showToast={showToast} />}
      {activeSubTab === 'reports' && <AiUsageReportsPanel key={reloadKey} showToast={showToast} />}
    </>
  );
};
