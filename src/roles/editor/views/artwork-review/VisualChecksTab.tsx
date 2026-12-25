import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto, VisualConsistencyReportDto, VisualDeviationDto } from '@/types/pipeline';
import {
  OPEN_FINDING_STATUSES,
  deviationMatchesPage,
} from '@/shared/features/script-review/reviewModel';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { ImageViewerLightbox } from '@/shared/components/image-viewer/ImageViewerLightbox';
import { VisionFindingImages } from '@/shared/features/visual-consistency/VisionFindingImages';
import {
  isDeviationOnReplacedArtwork,
  type StageArtworkRef,
} from '@/shared/features/visual-consistency/replacedArtwork';
import { Alert, Button } from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { findingTone } from '../review-shared/statusTone';

export type VisualDecision = 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification';

const StaleFindingItem: React.FC<{
  finding: VisualDeviationDto;
  panelLabel: string | null;
  onPreview: (preview: { imageUrl: string; title: string }) => void;
}> = ({ finding: d, panelLabel, onPreview }) => {
  const { t } = useTranslation('review');
  const [isOpen, setIsOpen] = useState(false);

  return (
    <li
      data-testid={`visual-stale-${d.findingId}`}
      data-panel-id={d.panelId ?? undefined}
      className='border-b border-studio-line-soft py-2.5'
    >
      <details
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
        className='group space-y-2'
      >
        <summary className='focus-ring flex cursor-pointer list-none items-start justify-between gap-2 max-lg:min-h-10 [&::-webkit-details-marker]:hidden'>
          <div className='flex min-w-0 items-start gap-1.5'>
            <ChevronRight
              className='mt-0.5 size-3.5 shrink-0 text-studio-ink-subtle transition-transform group-open:rotate-90'
              aria-hidden='true'
            />
            <p className='min-w-0 text-sm font-semibold text-studio-ink'>
              {d.characterName}
              {panelLabel ? (
                <span className='ml-1 font-mono text-xs font-normal text-studio-ink-subtle'>
                  {panelLabel}
                </span>
              ) : null}
            </p>
          </div>
          <span className='inline-flex shrink-0 items-center gap-1.5 text-xs text-studio-ink-muted'>
            <span aria-hidden='true' className='size-2 bg-studio-ink-subtle' />
            {t('artworkReview.checks.staleVisualBadge')}
          </span>
        </summary>
        <div className='space-y-2 pl-5'>
          <p className='font-mono text-xs text-studio-ink-subtle'>
            {t('artworkReview.checks.similarity', {
              score: Math.round(d.similarityScore * 100),
              threshold: Math.round(d.threshold * 100),
            })}
          </p>
          <VisionFindingImages
            finding={d}
            enabled={isOpen}
            sheetLabel={t('artworkReview.checks.sheet')}
            artworkLabel={t('artworkReview.checks.oldArtwork')}
            onPreview={onPreview}
          />
          <p className='text-xs leading-relaxed text-studio-ink-muted'>{d.message}</p>
        </div>
      </details>
    </li>
  );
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
  /** Ảnh của công đoạn đang duyệt, để biết ảnh đã chấm có bị bản mới thay chưa. */
  stageArtworks?: ReadonlyArray<StageArtworkRef>;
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
  stageArtworks = [],
  canTriage,
  busy,
  triageConflict,
  onReload,
  onRun,
  onTriage,
}) => {
  const { t } = useTranslation('review');
  const [noteFor, setNoteFor] = useState<{ id: string; decision: VisualDecision } | null>(null);
  const [preview, setPreview] = useState<{ imageUrl: string; title: string } | null>(null);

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
        <Button size='sm' onClick={onRun} disabled={busy === 'visual'}>
          {busy === 'visual' ? t('scriptReview.checks.running') : t('artworkReview.checks.runAi')}
        </Button>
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
        <Alert
          tone='warning'
          data-testid='visual-triage-conflict'
          action={
            onReload && (
              <Button
                size='sm'
                variant='secondary'
                data-testid='visual-triage-reload-btn'
                onClick={onReload}
              >
                {t('scriptReview.common.retry')}
              </Button>
            )
          }
        >
          {triageConflict}
        </Alert>
      )}

      {open.length > 0 && (
        <ul className='border-t border-studio-line-soft'>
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
                className='border-b border-studio-line-soft py-3'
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
                  <StatusText tone={findingTone(severity)} className='shrink-0'>
                    {t(`scriptReview.severity.${severity}`, severity)}
                  </StatusText>
                </div>
                <p className='mt-1 font-mono text-xs text-studio-ink-muted'>
                  {t('artworkReview.checks.similarity', {
                    score: Math.round(d.similarityScore * 100),
                    threshold: Math.round(d.threshold * 100),
                  })}
                </p>
                {(d.characterSheetImageUrl || d.artworkUrl || d.assetReferenceId) && (
                  <div className='mt-2'>
                    <VisionFindingImages
                      finding={d}
                      sheetLabel={t('artworkReview.checks.sheet')}
                      artworkLabel={t(
                        isDeviationOnReplacedArtwork(d, stageArtworks)
                          ? 'artworkReview.checks.oldArtwork'
                          : 'artworkReview.checks.artwork',
                      )}
                      onPreview={setPreview}
                    />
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
                        className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover max-lg:min-h-10'
                      >
                        {t('scriptReview.checks.confirm')}
                      </button>
                    )}
                    <button
                      type='button'
                      onClick={() => setNoteFor({ id: d.findingId, decision: 'Rejected' })}
                      className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover max-lg:min-h-10'
                    >
                      {t('scriptReview.checks.notAnIssue')}
                    </button>
                    <button
                      type='button'
                      onClick={() => setNoteFor({ id: d.findingId, decision: 'Ignored' })}
                      className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover max-lg:min-h-10'
                    >
                      {t('scriptReview.checks.ignore')}
                    </button>
                    <button
                      type='button'
                      onClick={() =>
                        setNoteFor({ id: d.findingId, decision: 'NeedsClarification' })
                      }
                      className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover max-lg:min-h-10'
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
        <ul className='border-t border-studio-line-soft' data-testid='visual-checks-stale-list'>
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
              <StaleFindingItem
                key={d.findingId}
                finding={d}
                panelLabel={panelLabel}
                onPreview={setPreview}
              />
            );
          })}
        </ul>
      )}
      <ImageViewerLightbox
        isOpen={preview !== null}
        onClose={() => setPreview(null)}
        showCaptions
        slides={
          preview ? [{ src: preview.imageUrl, title: preview.title, alt: preview.title }] : []
        }
      />
    </div>
  );
};
