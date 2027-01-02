import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { catalogService, type ChapterRatingSummaryDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';

interface Props {
  chapterId: string;
  language?: string;
  isSignedIn: boolean;
  onLogin: () => void;
}

const STARS = [1, 2, 3, 4, 5] as const;

/** RDR-04: đánh giá 1–5 sao cho chương ở thẻ cuối chương (mỗi độc giả một đánh giá, bấm lại để sửa). */
export const ChapterRatingStars: React.FC<Props> = ({
  chapterId,
  language,
  isSignedIn,
  onLogin,
}) => {
  const { t, lang } = useTranslation();
  const [summary, setSummary] = useState<ChapterRatingSummaryDto | null>(null);
  const [hover, setHover] = useState(0);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setSummary(null);
    setStatus(null);
    catalogService
      .getChapterRating(chapterId)
      .then((res) => active && setSummary(res))
      .catch(() => active && setSummary(null));
    return () => {
      active = false;
    };
  }, [chapterId, isSignedIn]);

  const rate = async (stars: number) => {
    if (!isSignedIn) {
      onLogin();
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      setSummary(await catalogService.rateChapter(chapterId, stars, language));
      setStatus({ tone: 'ok', text: t('workspace.reader.readerPage.rateSaved', { stars }) });
    } catch {
      setStatus({ tone: 'error', text: t('workspace.reader.readerPage.rateError') });
    } finally {
      setSaving(false);
    }
  };

  const mine = summary?.myRating ?? 0;
  const shown = hover || mine;
  const average = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
    summary?.ratingAverage ?? 0,
  );

  return (
    <div className='pf-chapter-rating'>
      <p className='text-lg font-extrabold text-(--chapter-fg)'>
        {t('workspace.reader.readerPage.rateTitle')}
      </p>
      <div className='-ml-2.5 mt-1 flex' onMouseLeave={() => setHover(0)}>
        {STARS.map((n) => (
          <button
            key={n}
            type='button'
            disabled={saving}
            onClick={() => rate(n)}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            aria-pressed={mine === n}
            aria-label={t('workspace.reader.readerPage.rateStar', { stars: n })}
            className='p-2.5 text-(--chapter-muted) transition-colors hover:text-studio-warning focus-visible:outline-2 focus-visible:outline-(--chapter-accent) disabled:opacity-60'
          >
            <Star
              className={`w-6 h-6 ${n <= shown ? 'fill-studio-warning text-studio-warning' : ''}`}
              aria-hidden='true'
            />
          </button>
        ))}
      </div>
      <p className='mt-1 text-sm text-(--chapter-muted)' aria-live='polite'>
        {status ? (
          <span className={status.tone === 'ok' ? 'text-studio-success' : 'text-studio-danger'}>
            {status.text}
          </span>
        ) : !isSignedIn ? (
          t('workspace.reader.readerPage.rateLogin')
        ) : summary && summary.ratingCount > 0 ? (
          t('workspace.reader.readerPage.rateSummary', { average, count: summary.ratingCount })
        ) : (
          t('workspace.reader.readerPage.rateNone')
        )}
      </p>
    </div>
  );
};
