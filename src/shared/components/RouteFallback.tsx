import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';

export const RouteFallback: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div
      className='flex h-full min-h-[40vh] w-full items-center justify-center gap-3 text-studio-ink-subtle font-sans'
      role='status'
      aria-label={t('common.components.routeFallback.loading')}
    >
      <Spinner size='md' tone='brand' />
      <span className='text-xs font-medium'>{t('common.components.routeFallback.loading')}</span>
    </div>
  );
};
