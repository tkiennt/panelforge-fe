import React from 'react';
import { ArrowRight, Bookmark, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PublicSeriesDto } from '@/services/catalog.service';
import type { ReadingProgressDto } from '@/services/readerLibrary.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';

interface ContinueReadingRowProps {
  progress: ReadingProgressDto;
  series: PublicSeriesDto;
  onContinue: (progress: ReadingProgressDto) => void;
}

export const ContinueReadingRow: React.FC<ContinueReadingRowProps> = ({
  progress,
  series,
  onContinue,
}) => {
  const { t, lang } = useTranslation();
  const total = Math.max(1, progress.totalPages);
  const fraction = Math.max(0, Math.min(1, progress.lastPageNumber / total));
  const percentLabel = new Intl.NumberFormat(lang, { style: 'percent' }).format(fraction);

  return (
    <section aria-labelledby='continue-reading-title' className='pf-home-panel pf-continue-panel'>
      <div className='pf-home-panel-head'>
        <h2 id='continue-reading-title'>
          <Bookmark aria-hidden='true' />
          {t('workspace.reader.catalog.continueReading')}
        </h2>
        <Link to='/catalog/library?tab=history' className='pf-home-link'>
          {t('workspace.reader.library.tabHistory')}
          <ArrowRight size={14} aria-hidden='true' />
        </Link>
      </div>
      <div className='pf-continue-body'>
        <SeriesCover
          title={series.title}
          coverUrl={series.coverUrl}
          className='pf-continue-cover'
        />
        <div className='pf-continue-info'>
          <h3>{series.title}</h3>
          <div className='pf-continue-meta'>
            <span>
              {t('workspace.reader.catalog.chapterBadge', { number: progress.chapterNumber })}
            </span>
            <span>{percentLabel}</span>
          </div>
          <progress max={1} value={fraction} aria-label={series.title} />
          <button type='button' onClick={() => onContinue(progress)} className='pf-banner-cta'>
            <Play size={15} aria-hidden='true' />
            {t('workspace.reader.catalog.continueReading')}
          </button>
        </div>
      </div>
    </section>
  );
};
