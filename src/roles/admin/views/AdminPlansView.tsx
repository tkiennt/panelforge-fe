import { useTranslation } from '@/lib/i18n';
import { StudioPlansCard } from './components/StudioPlansCard';
import { AdminPageHeader, AdminToast } from './components/AdminUi';
import { useAdminToast } from './components/adminUiStyles';
import { PlanShareCard } from './components/SalesCharts';
import { StudioResourcePriceCard } from './components/StudioResourcePriceCard';

export function AdminPlansView() {
  const { t } = useTranslation();
  const { toast, show: showToast, clear } = useAdminToast();
  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clear} />
      <AdminPageHeader title={t('admin.nav.items.plans')} />
      <PlanShareCard />
      <StudioPlansCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      />
      <StudioResourcePriceCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      />
    </div>
  );
}
