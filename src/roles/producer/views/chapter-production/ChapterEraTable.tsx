import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { DataTable } from '@/shared/ui';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';
import type { ChapterEraRows, ChapterEraSource } from './chapterEraRows';

const STATUS_TONE: Record<string, StatusTextTone> = {
  Draft: 'waiting',
  ConceptSubmitted: 'todo',
  ReworkRequired: 'rework',
  CanonLocked: 'done',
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
      emphasis='frame'
      title={t(
        'production.preTab.eraTitle',
        { locked: data.lockedCount, total: data.total },
        'Thời kỳ chương cần (đã khoá {locked}/{total})',
      )}
      className='col-span-full'
    >
      <DataTable density='compact'>
        <thead>
          <tr>
            <th scope='col' className='font-semibold'>
              {t('production.preTab.eraColName', 'Tên')}
            </th>
            <th scope='col' className='font-semibold'>
              {t('production.preTab.eraColEra', 'Thời kỳ')}
            </th>
            <th scope='col' className='font-semibold'>
              {t('production.preTab.eraColSource', 'Nguồn')}
            </th>
            <th scope='col' className='font-semibold'>
              {t('production.preTab.eraColStatus', 'Trạng thái')}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.key}>
              <td className='py-2 font-semibold text-studio-ink'>{row.name}</td>
              <td className='py-2 text-studio-ink-muted'>
                {row.era} v{row.version}
              </td>
              <td className='py-2 text-studio-ink-muted'>{sourceLabel(row.source)}</td>
              <td className='py-2'>
                <StatusText
                  tone={STATUS_TONE[row.status] ?? 'waiting'}
                  className={row.status === 'ReworkRequired' ? 'text-studio-danger' : undefined}
                >
                  {statusLabel(row.status)}
                </StatusText>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </Panel>
  );
};
