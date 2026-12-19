import React, { useMemo } from 'react';
import { Bot, Info, Layers, ShieldCheck, User } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import type { ProvenanceReportResponse } from '@/services/aiAgents.service';
import { Badge, type BadgeProps } from '@/shared/ui';
import { InputFreshnessBadge } from '@/shared/components/InputFreshnessBadge';
import {
  buildArtworkProvenanceRows,
  type ArtworkProvenanceInputRef,
  type ArtworkProvenanceRow,
} from './artworkProvenanceRules';

export interface ArtworkProvenanceTableProps {
  report: ProvenanceReportResponse;
  selectedRevisionId?: string;
  onSelectRevision: (revisionId: string) => void;
}

const KNOWN_AI_SOURCES = new Set([
  'AiDraft',
  'AiThumbnail',
  'AiDownload',
  'AiBackground',
  'NoAiDetected',
  'Unassessed',
]);

function formatActor(val: string | null, userFallback: (id: string) => string): string {
  if (!val) return '—';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)) {
    return userFallback(val.slice(0, 8));
  }
  return val;
}

function originTone(origin: ArtworkProvenanceRow['origin']): {
  tone: NonNullable<BadgeProps['tone']>;
  icon: React.ReactNode;
} {
  switch (origin) {
    case 'AI':
      return { tone: 'ai', icon: <Bot className='h-3.5 w-3.5' aria-hidden='true' /> };
    case 'Human':
      return { tone: 'success', icon: <User className='h-3.5 w-3.5' aria-hidden='true' /> };
    case 'NoAiDetected':
      return { tone: 'neutral', icon: <ShieldCheck className='h-3.5 w-3.5' aria-hidden='true' /> };
    case 'Unassessed':
      return { tone: 'warning', icon: <Info className='h-3.5 w-3.5' aria-hidden='true' /> };
  }
}

/**
 * Bảng trang × công đoạn cho các ảnh Artwork đang được chọn trong báo cáo nguồn gốc.
 * Bấm một dòng sẽ chọn revision tương ứng ở phần truy vết phía dưới.
 */
export const ArtworkProvenanceTable: React.FC<ArtworkProvenanceTableProps> = ({
  report,
  selectedRevisionId,
  onSelectRevision,
}) => {
  const { t, lang } = useTranslation('features');
  const rows = useMemo(() => buildArtworkProvenanceRows(report), [report]);
  const locale = LOCALE_MAP[lang];

  const sourceLabel = (row: ArtworkProvenanceRow) => {
    if (row.aiSource && KNOWN_AI_SOURCES.has(row.aiSource)) {
      return t(`provenance.report.aiSources.${row.aiSource}`);
    }
    switch (row.origin) {
      case 'AI':
        return t('provenance.report.originAi');
      case 'Human':
        return t('provenance.report.originHuman');
      case 'NoAiDetected':
        return t('provenance.report.originNoAiDetected');
      case 'Unassessed':
        return t('provenance.report.originUnassessed');
    }
  };

  const pageLabel = (row: ArtworkProvenanceRow) => {
    const base =
      row.pageNumber !== null ? t('provenance.report.pageLabel', { number: row.pageNumber }) : '—';
    if (row.draftKind === 'Patch' || row.patchPanelNumber !== null) {
      const patch =
        row.patchPanelNumber !== null
          ? t('provenance.report.draftKinds.PatchWithPanel', { number: row.patchPanelNumber })
          : t('provenance.report.draftKinds.Patch');
      return `${base} · ${patch}`;
    }
    if (row.panelNumber !== null) {
      return `${base}${t('provenance.report.panelNumberSuffix', { number: row.panelNumber })}`;
    }
    if (row.draftKind === 'Page') {
      return `${base} · ${t('provenance.report.draftKinds.Page')}`;
    }
    return base;
  };

  const decisionLabel = (row: ArtworkProvenanceRow) => {
    if (!row.decision) return t('provenance.report.artworkTable.noDecision');
    if (row.decision.autoApproved) return t('provenance.report.artworkTable.autoApproved');
    const statusText =
      row.decision.status === 'Approved'
        ? t('provenance.report.artworkTable.approvedStatus')
        : t('provenance.report.artworkTable.rejectedStatus');
    const actor = formatActor(row.decision.decidedBy, (id) => t('provenance.userFallback', { id }));
    return actor === '—' ? statusText : `${actor} · ${statusText}`;
  };

  const inputLabel = (inp: ArtworkProvenanceInputRef) => {
    if (inp.stage && inp.versionNumber !== null) {
      const base = `${inp.stage} v${inp.versionNumber}`;
      return inp.panelNumber !== null
        ? `${base}${t('provenance.report.panelNumberSuffix', { number: inp.panelNumber })}`
        : base;
    }
    return inp.label;
  };

  return (
    <section
      className='space-y-2.5 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-4 shadow-soft-xs'
      data-testid='artwork-provenance-table-section'
    >
      <div className='flex items-center justify-between gap-2 border-b border-studio-line-soft pb-2.5'>
        <div className='flex items-center gap-2'>
          <Layers className='h-4 w-4 text-orange-600' aria-hidden='true' />
          <h4 id='artwork-provenance-table-title' className='text-xs font-bold text-studio-ink'>
            {t('provenance.report.artworkTable.title')}
          </h4>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className='py-4 text-center text-xs text-studio-ink-subtle'>
          {t('provenance.report.artworkTable.empty')}
        </p>
      ) : (
        <div
          tabIndex={0}
          role='region'
          aria-labelledby='artwork-provenance-table-title'
          aria-label={t('provenance.report.artworkTable.regionAria')}
          className='max-w-full overflow-x-auto rounded-lg border border-studio-line-soft'
        >
          <table className='w-full min-w-[54rem] border-collapse text-left text-xs'>
            <thead className='border-b border-studio-line-soft bg-studio-paper-warm text-studio-ink-muted'>
              <tr>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.page')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.stage')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.source')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.model')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.inputs')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.decision')}
                </th>
                <th scope='col' className='whitespace-nowrap px-2.5 py-2 font-semibold'>
                  {t('provenance.report.artworkTable.columns.timestamp')}
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-studio-line-soft'>
              {rows.map((row) => {
                const isSelected = selectedRevisionId === row.revisionId;
                const badgeMeta = originTone(row.origin);
                const label = pageLabel(row);
                const formattedTime = row.timestamp
                  ? formatDateTime(row.timestamp, undefined, locale) || row.timestamp
                  : '—';

                const inputLabel = (inp: ArtworkProvenanceInputRef) => {
                  if (inp.stage && inp.versionNumber !== null) {
                    const base = `${inp.stage} v${inp.versionNumber}`;
                    return inp.panelNumber !== null
                      ? `${base}${t('provenance.report.panelNumberSuffix', { number: inp.panelNumber })}`
                      : base;
                  }
                  return inp.label;
                };

                return (
                  <tr
                    key={row.revisionId}
                    data-testid={`artwork-provenance-row-${row.revisionId}`}
                    onClick={() => onSelectRevision(row.revisionId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-studio-accent-soft/60'
                        : 'bg-studio-paper-pure hover:bg-studio-paper-warm/70'
                    }`}
                  >
                    <td className='whitespace-nowrap px-2.5 py-2 font-semibold text-studio-ink'>
                      <button
                        type='button'
                        aria-pressed={isSelected}
                        aria-label={t('provenance.report.artworkTable.selectRowAria', { label })}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectRevision(row.revisionId);
                        }}
                        className='focus-ring cursor-pointer rounded text-left underline-offset-2 hover:underline'
                      >
                        {label}
                      </button>
                    </td>
                    <td className='whitespace-nowrap px-2.5 py-2 text-studio-ink'>
                      {row.stage ?? '—'}
                    </td>
                    <td className='whitespace-nowrap px-2.5 py-2'>
                      <Badge tone={badgeMeta.tone} size='sm' icon={badgeMeta.icon}>
                        {sourceLabel(row)}
                      </Badge>
                    </td>
                    <td className='min-w-[10rem] max-w-[16rem] break-words px-2.5 py-2 font-mono text-studio-ink-muted'>
                      {row.origin === 'AI' && row.model ? row.model : '—'}
                    </td>
                    <td className='max-w-[14rem] px-2.5 py-2 text-studio-ink-muted'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        {row.inputs.length > 0 ? (
                          <span className='inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5'>
                            {row.inputs.map((inp, idx) => (
                              <span
                                key={inp.id}
                                title={inp.title}
                                className='inline-block max-w-full truncate align-middle'
                              >
                                {inputLabel(inp)}
                                {idx < row.inputs.length - 1 ? ',' : ''}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span>—</span>
                        )}
                        <InputFreshnessBadge freshness={row.inputFreshness} />
                      </div>
                    </td>
                    <td className='whitespace-nowrap px-2.5 py-2 text-studio-ink'>
                      {decisionLabel(row)}
                    </td>
                    <td className='whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-studio-ink-subtle'>
                      {formattedTime}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
