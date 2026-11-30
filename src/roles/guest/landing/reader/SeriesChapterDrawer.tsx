import React from 'react';
import { Drawer } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { SeriesDetailPanel, type SeriesDetailPanelProps } from './SeriesDetailPanel';

type SeriesChapterDrawerProps = Omit<SeriesDetailPanelProps, 'series' | 'onClose' | 'hideTitle'> & {
  series: SeriesDetailPanelProps['series'] | null;
  onClose: () => void;
};

/** Màn hẹp: chi tiết truyện mở thành drawer bên phải; desktop dùng panel cố định cạnh lưới. */
export const SeriesChapterDrawer: React.FC<SeriesChapterDrawerProps> = ({
  series,
  onClose,
  ...panel
}) => {
  const { t } = useTranslation('landingReader');
  return (
    <Drawer
      isOpen={!!series}
      title={series?.title ?? ''}
      closeLabel={t('drawer.close')}
      onClose={onClose}
      size='md'
    >
      {series && <SeriesDetailPanel series={series} hideTitle className='px-5 py-4' {...panel} />}
    </Drawer>
  );
};
