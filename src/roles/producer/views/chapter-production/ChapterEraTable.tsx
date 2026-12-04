import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Badge } from '@/shared/ui';
import type { ChapterEraRows, ChapterEraSource } from './chapterEraRows';

const STATUS_TONE: Record<string, 'warning' | 'info' | 'danger' | 'success'> = {
  Draft: 'warning',
  ConceptSubmitted: 'info',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
};

const STATUS_KEY: Record<string, string> = {
  Draft: 'eraStatusDraft',
  ConceptSubmitted: 'eraStatusSubmitted',
  ReworkRequired: 'eraStatusRework',
  CanonLocked: 'eraStatusLocked',
};

export const ChapterEraTable: React.FC<{ data: ChapterEraRows }> = ({ data }) => {
  const { t } = useTranslation('production');

  if (data.total === 0) return null;

  const sourceLabel = (source: ChapterEraSource): string => {
    switch (source.kind) {
      case 'writer':
        return t('production.preTab.eraSourceWriter', 'Writer chọn');
      case 'inherited':
        return t(
          'production.preTab.eraSourceInherited',
          { number: source.chapterNumber },
          'Kế thừa Ch {number}',
        );
      case 'panel':
        return t(
          'production.preTab.eraSourcePanel',
          { page: source.pageNumber, panel: source.panelNumber },
          'Trang {page} · Panel {panel}',
        );
      default:
        return t('production.preTab.eraSourceDefault', 'Mặc định');
    }
  };

  const statusLabel = (status: string): string => {
    const key = STATUS_KEY[status];
    return key ? t(`production.preTab.${key}`, status) : status;
  };

  return (
    <Panel
      title={t(
        'production.preTab.eraTitle',
        { locked: data.lockedCount, total: data.total },
        'Thời kỳ chương cần (đã khoá {locked}/{total})',
      )}
      className='col-span-full'
    >
      <table className='w-full text-xs text-left'>
        <thead className='text-studio-ink-subtle dark:text-stone-400'>
          <tr>
            <th scope='col' className='py-1.5 font-semibold'>
              {t('production.preTab.eraColName', 'Tên')}
            </th>
            <th scope='col' className='py-1.5 font-semibold'>
              {t('production.preTab.eraColEra', 'Thời kỳ')}
            </th>
            <th scope='col' className='py-1.5 font-semibold'>
              {t('production.preTab.eraColSource', 'Nguồn')}
            </th>
            <th scope='col' className='py-1.5 font-semibold'>
              {t('production.preTab.eraColStatus', 'Trạng thái')}
            </th>
          </tr>
        </thead>
        <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
          {data.rows.map((row) => (
            <tr key={row.key}>
              <td className='py-2 font-semibold text-studio-ink dark:text-stone-200'>{row.name}</td>
              <td className='py-2 text-studio-ink-muted dark:text-stone-300'>
                {row.era} v{row.version}
              </td>
              <td className='py-2 text-studio-ink-muted dark:text-stone-300'>
                {sourceLabel(row.source)}
              </td>
              <td className='py-2'>
                <Badge tone={STATUS_TONE[row.status] ?? 'neutral'} size='sm'>
                  {statusLabel(row.status)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
};
