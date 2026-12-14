import { useTranslation } from '@/lib/i18n';
import { StudioPlansCard } from './components/StudioPlansCard';
import { PageHeader, ToastPortal } from '@/shared/ui';
import { useAdminToast } from './components/adminUiStyles';
import { PlanShareCard } from './components/SalesCharts';

export function AdminPlansView() {
  const { t } = useTranslation();
  const { toast, show: showToast, clear } = useAdminToast();
  return (
    <div className='space-y-6'>
      <ToastPortal className='pf-admin' toast={toast} onClose={clear} />
      <PageHeader accentRule={false} title={t('admin.nav.items.plans')} />
      <PlanShareCard />
      <StudioPlansCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      />
    </div>
  );
}
