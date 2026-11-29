import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Card, Metric } from '@/shared/ui';
import { buildEditorDeskUrl, buildSeriesPath } from '@/app/routePaths';
import type { ReviewTotals } from './reviewStats';

export type ReviewKpiKey = 'scripts' | 'bible' | 'queue' | 'verify' | 'findings';

export interface ReviewKpiStripProps {
  totals: ReviewTotals;
  bibleConcepts?: number;
  workspaceId?: string;
  seriesId?: string;
  /** Khi truyền callback (Bàn duyệt hợp nhất TASK-390), bấm mỗi số để lọc/nhảy ngay trên màn. */
  onSelectKpi?: (kpi: ReviewKpiKey) => void;
  activeKpi?: ReviewKpiKey | null;
}

/** Một dải số liệu "Cần bạn xử lý" cho Tổng quan duyệt và Bàn duyệt Editor. */
export const ReviewKpiStrip: React.FC<ReviewKpiStripProps> = ({
  totals,
  bibleConcepts,
  workspaceId,
  seriesId,
  onSelectKpi,
  activeKpi = null,
}) => {
  const { t, lang } = useTranslation('review');
  const params = useParams();
  const ws = workspaceId ?? params.workspaceId ?? '';
  const sId = seriesId ?? params.seriesId ?? '';
  const n = new Intl.NumberFormat(lang);
  const showBible = bibleConcepts !== undefined;

  const renderTile = (
    kpi: ReviewKpiKey,
    testId: string,
    to: string | null,
    content: React.ReactNode,
  ) => {
    if (onSelectKpi) {
      const isSelected = activeKpi === kpi;
      return (
        <button
          type='button'
          onClick={() => onSelectKpi(kpi)}
          aria-pressed={isSelected}
          data-testid={testId}
          className={`block w-full cursor-pointer text-left transition-colors focus-ring ${
            isSelected ? 'bg-orange-50/80 ring-1 ring-inset ring-orange-300' : 'hover:bg-stone-50'
          }`}
        >
          {content}
        </button>
      );
    }
    if (to) {
      return (
        <Link
          to={to}
          className='block hover:bg-stone-50 transition-colors focus-ring'
          data-testid={testId}
        >
          {content}
        </Link>
      );
    }
    return <div data-testid={testId}>{content}</div>;
  };

  return (
    <Card as='section' aria-label={t('dashboard.kpi.ariaLabel')}>
      <div
        className={
          showBible
            ? 'grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-stone-200/80'
            : 'grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-stone-200/80'
        }
      >
        {renderTile(
          'scripts',
          'editor-dash-kpi-scripts',
          buildEditorDeskUrl(ws, sId),
          <Metric
            className='px-4 py-3'
            label={t('dashboard.kpi.scriptsInReview')}
            value={n.format(totals.scriptsInReview)}
          />,
        )}
        {showBible &&
          renderTile(
            'bible',
            'editor-dash-kpi-bible',
            buildSeriesPath(ws, sId, 'bible?tab=review'),
            <Metric
              className='px-4 py-3'
              label={t('dashboard.kpi.bibleConcepts')}
              value={n.format(bibleConcepts)}
            />,
          )}
        {renderTile(
          'queue',
          'editor-dash-kpi-queue',
          buildEditorDeskUrl(ws, sId),
          <Metric
            className='px-4 py-3'
            label={t('dashboard.kpi.queue')}
            value={n.format(totals.queue)}
            hint={t('dashboard.kpi.queueHint', { count: totals.inReview })}
          />,
        )}
        {renderTile(
          'verify',
          'editor-dash-kpi-verify',
          buildEditorDeskUrl(ws, sId),
          <Metric
            className='px-4 py-3'
            label={t('dashboard.kpi.toVerify')}
            value={n.format(totals.resolvedChangeRequests)}
          />,
        )}
        {renderTile(
          'findings',
          'editor-dash-kpi-findings',
          null,
          <Metric
            className='px-4 py-3'
            label={t('dashboard.kpi.findings')}
            value={n.format(totals.openFindings)}
            hint={
              totals.blockingFindings > 0 ? (
                <span className='font-semibold text-rose-700'>
                  {t('dashboard.kpi.blockingHint', { count: totals.blockingFindings })}
                </span>
              ) : undefined
            }
          />,
        )}
      </div>
    </Card>
  );
};
