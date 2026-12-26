import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { ButtonLink } from '@/shared/ui';
import { LostPageNotice } from '@/shared/components/LostPageNotice';

/** Địa chỉ không có trong hệ thống. `studioPath` chỉ có khi người xem làm việc trong Studio. */
export const NotFoundView: React.FC<{ studioPath?: string }> = ({ studioPath }) => {
  const { t } = useTranslation();
  return (
    <main className='pf-reader-frame flex flex-1 items-center justify-center py-12'>
      <LostPageNotice
        title={t('common.notFound.title')}
        description={<p>{t('common.notFound.description')}</p>}
      >
        {studioPath && (
          <ButtonLink to={studioPath} variant='primary'>
            {t('common.notFound.studio')}
          </ButtonLink>
        )}
        <ButtonLink to='/catalog' variant={studioPath ? 'secondary' : 'primary'}>
          {t('common.notFound.catalog')}
        </ButtonLink>
        <ButtonLink to='/' variant='secondary'>
          {t('common.notFound.home')}
        </ButtonLink>
      </LostPageNotice>
    </main>
  );
};
