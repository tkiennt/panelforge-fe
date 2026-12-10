import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { adminService, type AiProviderCredentialDto } from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { SegTabs } from '@/shared/ui';
import { AdminButton, AdminPageHeader, AdminToast } from '../components/AdminUi';
import { useAdminToast } from '../components/adminUiStyles';
import { AiProvidersPanel, type ShowToast } from './ai-config/AiProvidersPanel';
import { AiRoutesPanel } from './ai-config/AiRoutesPanel';
import { AiUsageReportsPanel } from './ai-config/AiUsageReportsPanel';
import { StudioAiPanel } from './ai-config/StudioAiPanel';

type SubTab = 'credentials' | 'routes' | 'reports';

const ApiTab: React.FC<{ showToast: ShowToast }> = ({ showToast }) => {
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

  return (
    <div className='space-y-6'>
      <AiProvidersPanel
        providers={providers}
        loading={loading}
        error={error}
        onReload={load}
        onMutated={load}
        showToast={showToast}
      />
      <StudioAiPanel showToast={showToast} />
    </div>
  );
};

/** Cấu hình AI của Admin (plan 24): API dùng chung, Tuyến & dự phòng cho Chữ/Ảnh/Dịch, Báo cáo sử dụng. */
export const AIConfigurationView: React.FC<{
  view?: string | null;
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
      <AdminToast toast={toast} onClose={clearToast} />
      <AdminPageHeader
        title={t('admin.aiConfig.title')}
        description={t('admin.aiConfig.description')}
        actions={
          <AdminButton
            onClick={() => setReloadKey((k) => k + 1)}
            icon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.aiConfig.refresh')}
          </AdminButton>
        }
      />

      <SegTabs
        aria-label={t('admin.aiConfig.tabs.ariaLabel')}
        value={activeSubTab}
        onChange={(id) => (onView ?? setActiveSubTab)(id as SubTab)}
        items={tabs}
      />

      {activeSubTab === 'credentials' && <ApiTab key={reloadKey} showToast={showToast} />}
      {activeSubTab === 'routes' && <AiRoutesPanel key={reloadKey} showToast={showToast} />}
      {activeSubTab === 'reports' && <AiUsageReportsPanel key={reloadKey} showToast={showToast} />}
    </>
  );
};
