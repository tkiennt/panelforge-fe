import { useTranslation } from '@/lib/i18n';
import { StudioPlansCard } from './components/StudioPlansCard';
import { StudioResourcePriceCard } from './components/StudioResourcePriceCard';
import { AdminPageHeader, AdminToast } from './components/AdminUi';
import { useAdminToast } from './components/adminUiStyles';
export function AdminPlansView() {
  const { t } = useTranslation();
  const { toast, show: showToast, clear } = useAdminToast();
  return (
    <>
      <AdminToast toast={toast} onClose={clear} />
      <AdminPageHeader title={t('admin.nav.items.plans')} />{' '}
      <StudioPlansCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      />
      <StudioResourcePriceCard
        onSaved={(message) => showToast(message)}
        onError={(message) => showToast(message, 'error')}
      />
    </>
  );
}
