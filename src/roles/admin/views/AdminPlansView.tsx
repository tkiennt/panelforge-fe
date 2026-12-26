import { useTranslation } from '@/lib/i18n';
import { StudioPlansCard } from './components/StudioPlansCard';

import { useAdminToast } from './components/adminUiStyles';
import { PlanShareCard } from './components/SalesCharts';

export function AdminPlansView() {
  const { t } = useTranslation();
  const { show: showToast } = useAdminToast();
  return (
    <div className='space-y-4'>
      <h1 className='sr-only'>{t('admin.nav.items.plans')}</h1>
      <StudioPlansCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      >
        <PlanShareCard />
      </StudioPlansCard>
    </div>
  );
}
