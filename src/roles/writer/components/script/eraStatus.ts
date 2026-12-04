import { useTranslation } from '@/lib/i18n';

export function useEraStatusLabel() {
  const { t } = useTranslation('production');
  return (status: string) => {
    switch (status) {
      case 'Draft':
        return t('production.cast.eraStatusDraft', 'Nháp – chờ Artist vẽ');
      case 'ConceptSubmitted':
        return t('production.cast.eraStatusSubmitted', 'Đã nộp – chờ Editor khoá');
      case 'ReworkRequired':
        return t('production.cast.eraStatusRework', 'Vẽ lại');
      case 'CanonLocked':
        return t('production.cast.eraStatusLocked', 'Đã khoá');
      default:
        return status;
    }
  };
}
