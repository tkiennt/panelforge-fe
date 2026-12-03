import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto, VisualConsistencyReportDto, VisualDeviationDto } from '@/types/pipeline';
import {
  OPEN_FINDING_STATUSES,
  deviationMatchesPage,
} from '@/shared/features/script-review/reviewModel';
import { ReasonForm } from '@/shared/components/ReasonForm';

export type VisualDecision = 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification';

const SEVERITY_BADGE: Record<string, string> = {
  Blocking: 'bg-rose-50 text-rose-800 border-rose-200',
  Warning: 'bg-amber-50 text-amber-800 border-amber-200',
  Info: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
};

/**
 * Nhất quán hình ảnh với character sheet đã khoá (CF3, phiếu V1.2): hệ thống nêu độ lệch, người quyết (BR-02, BR-21).
 * Chỉ hiện độ lệch của trang đang duyệt để Editor không phải lọc cả chương.
 */
export const VisualChecksTab: React.FC<{
  report: VisualConsistencyReportDto | null;
  pageId: string | null;
  panels?: Pick<PanelDto, 'id' | 'panelNumber' | 'readingOrder' | 'pageId'>[];
  panelId?: string | null;
  canTriage: boolean;
  busy: string | null;
  triageConflict?: string | null;
  onReload?: () => void;
  onRun: () => void;
  onTriage: (d: VisualDeviationDto, decision: VisualDecision, note?: string) => void;
}> = ({
  report,
  pageId,
  panels,
  panelId,
  canTriage,
  busy,
  triageConflict,
  onReload,
  onRun,
  onTriage,
}) => {
  const { t } = useTranslation('review');
  const [noteFor, setNoteFor] = useState<{ id: string; decision: VisualDecision } | null>(null);

  const panelById = new Map((panels ?? []).map((p) => [p.id, p]));
  const panelIdSet = new Set(panelById.keys());
  const deviations = (report?.deviations ?? []).filter(
    (d) => d.isDeviation && deviationMatchesPage(d, pageId, panelIdSet, panelId),
  );
  const open = deviations.filter((d) => OPEN_FINDING_STATUSES.includes(String(d.status)));
  const stale = deviations.filter((d) => String(d.status) === 'Stale');

  return (
    <div className='space-y-4 p-4'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-sm font-semibold text-studio-ink'>{t('artworkReview.checks.title')}</h3>
        <button
          type='button'
          onClick={onRun}
          disabled={busy === 'visual'}
          className='inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
        >
          <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
          {busy === 'visual' ? t('scriptReview.checks.running') : t('artworkReview.checks.runAi')}
        </button>
      </div>
      <p className='text-xs text-studio-ink-subtle'>
        {!report
          ? t('artworkReview.checks.notRun')
          : t('artworkReview.checks.summary', {
              open: open.length,
              threshold: Math.round(report.threshold * 100),
            })}
      </p>

      {triageConflict && (
        <div
          role='alert'
          data-testid='visual-triage-conflict'
          className='flex items-start justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900'
        >
          <span className='min-w-0 flex-1'>{triageConflict}</span>
          {onReload && (
            <button
              type='button'
              data-testid='visual-triage-reload-btn'
              onClick={onReload}
              className='shrink-0 rounded-full border border-amber-400 bg-white px-2.5 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100'
            >
              {t('scriptReview.common.retry')}
            </button>
          )}
        </div>
      )}

      {open.length > 0 && (
        <ul className='space-y-2'>
          {open.map((d) => {
            const severity = String(d.severity);
            const matchedPanel = d.panelId ? panelById.get(d.panelId) : undefined;
            const resolvedPanelNumber =
              matchedPanel?.panelNumber ?? matchedPanel?.readingOrder ?? d.panelNumber ?? null;
            const panelLabel =
              resolvedPanelNumber != null
                ? t('artworkReview.checks.panel', { number: resolvedPanelNumber })
                : d.panelId
                  ? t('artworkReview.checks.panel', { number: `#${d.panelId.slice(0, 8)}` })
                  : null;
            return (
              <li
                key={d.findingId}
                data-panel-id={d.panelId ?? undefined}
                className='rounded-lg border border-studio-line-soft/80 border-l-2 border-l-violet-500 bg-studio-paper-pure p-3'
              >
                <div className='flex items-start justify-between gap-2'>
                  <p className='text-sm font-semibold text-studio-ink'>
                    {d.characterName}
                    {panelLabel ? (
                      <span
                        data-panel-id={d.panelId ?? undefined}
                        className='ml-1 font-mono text-xs font-normal text-studio-ink-subtle'
                      >
                        {panelLabel}
                      </span>
                    ) : null}
                  </p>
                  <span
                    className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${
                      SEVERITY_BADGE[severity] ?? SEVERITY_BADGE.Info
                    }`}
                  >
                    {t(`scriptReview.severity.${severity}`, severity)}
                  </span>
                </div>
                <p className='mt-1 font-mono text-xs text-studio-ink-muted'>
                  {t('artworkReview.checks.similarity', {
                    score: Math.round(d.similarityScore * 100),
                    threshold: Math.round(d.threshold * 100),
                  })}
                </p>
                {(d.characterSheetImageUrl || d.artworkUrl) && (
                  <div className='mt-2 grid grid-cols-2 gap-2'>
                    {[
                      { url: d.characterSheetImageUrl, label: t('artworkReview.checks.sheet') },
                      { url: d.artworkUrl, label: t('artworkReview.checks.artwork') },
                    ].map((img) => (
                      <figure key={img.label} className='text-center'>
                        {img.url ? (
                          <img
                            src={img.url}
                            alt={img.label}
                            className='h-24 w-full rounded border border-studio-line-soft bg-studio-paper-warm object-contain'
                          />
                        ) : (
                          <div className='h-24 rounded border border-dashed border-studio-line' />
                        )}
                        <figcaption className='mt-1 text-xs text-studio-ink-subtle'>
                          {img.label}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
                <p className='mt-2 text-sm leading-relaxed text-studio-ink'>{d.message}</p>
                {String(d.status) !== 'Open' && (
                  <p className='mt-1 text-xs text-studio-ink-subtle'>
                    {t(`scriptReview.findingStatus.${String(d.status)}`, String(d.status))}
                    {d.triageNote ? ` · ${d.triageNote}` : ''}
                  </p>
                )}

                {canTriage && noteFor?.id !== d.findingId && (
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {String(d.status) !== 'Confirmed' && (
                      <button
                        type='button'
                        onClick={() => onTriage(d, 'Confirmed')}
                        className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-0.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
                      >
                        {t('scriptReview.checks.confirm')}
                      </button>
                    )}
                    <button
                      type='button'
                      onClick={() => setNoteFor({ id: d.findingId, decision: 'Rejected' })}
                      className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-0.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
                    >
                      {t('scriptReview.checks.notAnIssue')}
                    </button>
                    <button
                      type='button'
                      onClick={() => setNoteFor({ id: d.findingId, decision: 'Ignored' })}
                      className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-0.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
                    >
                      {t('scriptReview.checks.ignore')}
                    </button>
                    <button
                      type='button'
                      onClick={() =>
                        setNoteFor({ id: d.findingId, decision: 'NeedsClarification' })
                      }
                      className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-0.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
                    >
                      {t('scriptReview.checks.clarify')}
                    </button>
                  </div>
                )}
                {noteFor?.id === d.findingId && (
                  <ReasonForm
                    tone='neutral'
                    label={
                      noteFor.decision === 'Ignored'
                        ? t('scriptReview.checks.ignoreReason')
                        : noteFor.decision === 'Rejected'
                          ? t('scriptReview.checks.rejectReason')
                          : t('artworkReview.checks.clarifyQuestion')
                    }
                    confirmLabel={
                      noteFor.decision === 'Ignored'
                        ? t('scriptReview.checks.ignore')
                        : noteFor.decision === 'Rejected'
                          ? t('scriptReview.checks.notAnIssue')
                          : t('scriptReview.checks.clarify')
                    }
                    onCancel={() => setNoteFor(null)}
                    onConfirm={(note) => {
                      onTriage(d, noteFor.decision, note);
                      setNoteFor(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {stale.length > 0 && (
        <ul className='space-y-2' data-testid='visual-checks-stale-list'>
          {stale.map((d) => {
            const matchedPanel = d.panelId ? panelById.get(d.panelId) : undefined;
            const resolvedPanelNumber =
              matchedPanel?.panelNumber ?? matchedPanel?.readingOrder ?? d.panelNumber ?? null;
            const panelLabel =
              resolvedPanelNumber != null
                ? t('artworkReview.checks.panel', { number: resolvedPanelNumber })
                : d.panelId
                  ? t('artworkReview.checks.panel', { number: `#${d.panelId.slice(0, 8)}` })
                  : null;
            return (
              <li
                key={d.findingId}
                data-testid={`visual-stale-${d.findingId}`}
                data-panel-id={d.panelId ?? undefined}
                className='rounded-lg border border-stone-200 border-l-2 border-l-amber-400 bg-stone-50/70 p-3 opacity-75 space-y-1'
              >
                <div className='flex items-start justify-between gap-2'>
                  <p className='text-sm font-semibold text-stone-800'>
                    {d.characterName}
                    {panelLabel ? (
                      <span className='ml-1 font-mono text-xs font-normal text-stone-500'>
                        {panelLabel}
                      </span>
                    ) : null}
                  </p>
                  <span className='whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800'>
                    {t('artworkReview.checks.staleVisualBadge')}
                  </span>
                </div>
                <p className='font-mono text-xs text-stone-500'>
                  {t('artworkReview.checks.similarity', {
                    score: Math.round(d.similarityScore * 100),
                    threshold: Math.round(d.threshold * 100),
                  })}
                </p>
                <p className='text-xs leading-relaxed text-stone-700'>{d.message}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
