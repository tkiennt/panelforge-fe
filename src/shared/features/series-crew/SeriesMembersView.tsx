import React from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { PageHeader } from '@/shared/ui/Surface';
import { SeriesCrewList } from './SeriesCrewList';

/** Read-only members page for Writer, Artist and Letterer. */
export const SeriesMembersView: React.FC = () => {
  const { t } = useTranslation();
  const { seriesId = '' } = useParams<{ seriesId: string }>();
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  return (
    <div className='space-y-3.5 px-7 pb-10 pt-5 max-md:p-4' data-testid='series-members'>
      <PageHeader
        title={t('navigation.nav.items.crew')}
        description={seriesQuery.data?.title ?? ''}
      />
      <div className='max-w-3xl'>
        <SeriesCrewList seriesId={seriesId} />
      </div>
    </div>
  );
};

export default SeriesMembersView;
