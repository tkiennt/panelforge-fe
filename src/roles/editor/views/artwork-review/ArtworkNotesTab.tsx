import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChangeRequestDto } from '@/types/pipeline';
import { crStatus, type CrStatus } from '@/shared/features/script-review/reviewModel';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { Badge, EmptyState } from '@/shared/ui';
import type { Box } from './artworkModel';

/** Vùng khoanh nháp; thành một ChangeRequest khi Editor trả bài (CF3 bước 7). */
export interface ArtworkDraft {
  id: string;
  box: Box;
  text: string;
  /** Phiên bản artwork thật; undefined với ảnh ghép (không có AssetReference riêng). */
  assetReferenceId?: string;
  panelIds: string[];
  layer: 'Artwork' | 'Lettering';
}

export const ArtworkNotesTab: React.FC<{
  drafts: ArtworkDraft[];
  changeRequests: ChangeRequestDto[];
  regionLabel: (crId: string) => string | null;
  activeId: string | null;
  onSelect: (id: string) => void;
  canDecide: boolean;
  busyId: string | null;
  currentUserId?: string | null;
  isProducer?: boolean;
  onDraftText: (id: string, text: string) => void;
  onDraftLayer: (id: string, layer: ArtworkDraft['layer']) => void;
  onDeleteDraft: (id: string) => void;
  onVerify: (cr: ChangeRequestDto) => void;
  onReopen: (cr: ChangeRequestDto, comment: string) => void;
  onReject: (cr: ChangeRequestDto, reason: string) => void;
}> = ({
  drafts,
  changeRequests,
  regionLabel,
  activeId,
  onSelect,
  canDecide,
  busyId,
  currentUserId,
  isProducer,
  onDraftText,
  onDraftLayer,
  onDeleteDraft,
  onVerify,
  onReopen,
  onReject,
}) => {
  const { t } = useTranslation('review');
  const [reasonFor, setReasonFor] = useState<{ id: string; kind: 'reopen' | 'reject' } | null>(
    null,
  );
  const [showClosed, setShowClosed] = useState(false);

  const byStatus = (s: CrStatus) => changeRequests.filter((c) => crStatus(c.status) === s);
  const closed = [...byStatus('Verified'), ...byStatus('Rejected')];

  const renderCr = (cr: ChangeRequestDto) => {
    const s = crStatus(cr.status);
    const busy = busyId === cr.id;
    const label = regionLabel(cr.id);
    const isResponsible = Boolean(currentUserId && cr.responsibleUserId === currentUserId);
    const isCreator = Boolean(currentUserId && cr.createdByUserId === currentUserId);
    const canReject =
      canDecide && s === 'Open' && !isResponsible && (isCreator || isProducer || !currentUserId);
    return (
      <li
        key={cr.id}
        className={`rounded-lg border bg-studio-paper-pure p-3 ${
          activeId === cr.id ? 'border-studio-accent-border' : 'border-studio-line-soft/80'
        }`}
      >
        <div className='flex items-start justify-between gap-2'>
          <button
            type='button'
            onClick={() => onSelect(cr.id)}
            className='text-left font-mono text-xs font-semibold text-studio-ink-muted hover:text-studio-accent-text hover:underline'
          >
            {label ? t('artworkReview.notes.region', { label }) : t('artworkReview.notes.whole')}
          </button>
          <Badge
            tone={
              s === 'Open'
                ? 'danger'
                : s === 'Resolved'
                  ? 'warning'
                  : s === 'Verified'
                    ? 'success'
                    : 'neutral'
            }
            size='sm'
          >
            {t(`scriptReview.crStatus.${s}`)}
          </Badge>
        </div>
        <p className='mt-1.5 text-sm leading-relaxed text-studio-ink'>{cr.description}</p>
        {cr.reason === 'AiDeviatesFromPreviousStage' && (
          <Badge
            tone='danger'
            size='sm'
            data-testid={`cr-reason-ai-deviates-${cr.id}`}
            className='mt-1.5'
          >
            {t('artworkReview.notes.aiDeviatesReason')}
          </Badge>
        )}
        {cr.resolutionNote && (
          <p className='mt-2 text-xs text-studio-ink-muted'>
            <span className='font-semibold text-studio-ink-muted'>
              {t('artworkReview.notes.assigneeReply')}
            </span>{' '}
            {cr.resolutionNote}
          </p>
        )}
        {cr.reviewerComment && (
          <p className='mt-1 text-xs text-studio-ink-muted'>
            <span className='font-semibold text-studio-ink-muted'>
              {t('scriptReview.notes.reviewerReply')}
            </span>{' '}
            {cr.reviewerComment}
          </p>
        )}
        {cr.objectionReason && (
          <p className='mt-2 rounded bg-studio-warning-soft p-2 text-xs text-studio-warning border border-studio-warning-line'>
            <span className='font-semibold text-studio-warning'>
              {t('artworkReview.notes.assigneeObjection')}
            </span>{' '}
            {cr.objectionReason}
          </p>
        )}

        {canDecide && s === 'Resolved' && reasonFor?.id !== cr.id && (
          <div className='mt-2.5 flex gap-2'>
            <button
              type='button'
              disabled={busy}
              onClick={() => onVerify(cr)}
              className='inline-flex items-center gap-1 rounded-full bg-studio-success px-3 py-1 text-xs font-semibold text-studio-paper-pure hover:opacity-90 disabled:opacity-50'
            >
              <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
              {t('scriptReview.notes.verify')}
            </button>
            <button
              type='button'
              disabled={busy}
              onClick={() => setReasonFor({ id: cr.id, kind: 'reopen' })}
              className='inline-flex items-center gap-1 rounded-full border border-studio-danger/30 bg-studio-paper-pure px-3 py-1 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft disabled:opacity-50'
            >
              <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
              {t('scriptReview.notes.reopen')}
            </button>
          </div>
        )}
        {canReject && reasonFor?.id !== cr.id && (
          <button
            type='button'
            disabled={busy}
            onClick={() => setReasonFor({ id: cr.id, kind: 'reject' })}
            className='mt-2.5 inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover disabled:opacity-50'
            title={t('artworkReview.notes.rejectTitle')}
          >
            <XCircle className='h-3.5 w-3.5' aria-hidden='true' />
            {t('scriptReview.notes.reject')}
          </button>
        )}
        {reasonFor?.id === cr.id && (
          <ReasonForm
            label={
              reasonFor.kind === 'reopen'
                ? t('artworkReview.notes.reopenReason')
                : t('scriptReview.notes.rejectReason')
            }
            confirmLabel={
              reasonFor.kind === 'reopen'
                ? t('scriptReview.notes.reopen')
                : t('scriptReview.notes.reject')
            }
            busy={busy}
            onCancel={() => setReasonFor(null)}
            onConfirm={(text) => {
              if (reasonFor.kind === 'reopen') onReopen(cr, text);
              else onReject(cr, text);
              setReasonFor(null);
            }}
          />
        )}
      </li>
    );
  };

  const section = (title: string, items: ChangeRequestDto[], hint?: string) =>
    items.length > 0 && (
      <section>
        <h3 className='text-sm font-semibold text-studio-ink'>
          {title} <span className='font-mono text-studio-ink-subtle'>({items.length})</span>
        </h3>
        {hint && <p className='mt-0.5 text-xs text-studio-ink-subtle'>{hint}</p>}
        <ul className='mt-2 space-y-2'>{items.map(renderCr)}</ul>
      </section>
    );

  return (
    <div className='space-y-5 p-4'>
      {drafts.length > 0 && (
        <section>
          <div className='flex items-center justify-between'>
            <h3 className='text-sm font-semibold text-studio-ink'>
              {t('scriptReview.notes.draftsTitle')}{' '}
              <span className='font-mono text-studio-ink-subtle'>({drafts.length})</span>
            </h3>
            <span
              id='selected-panel-badge'
              className='text-xs font-bold text-studio-accent-text bg-studio-accent-soft px-2 py-0.5 rounded border border-studio-accent-border'
            >
              {t('artworkReview.notes.selectedPanelBadge', { number: 1 })}
            </span>
          </div>
          <p className='mt-0.5 text-xs text-studio-ink-subtle'>
            {t('artworkReview.notes.draftsHint')}
          </p>
          <ul className='mt-2 space-y-2'>
            {drafts.map((d, i) => (
              <li
                key={d.id}
                className={`rounded-lg border border-l-2 border-l-orange-500 bg-studio-paper-pure p-3 ${
                  activeId === d.id ? 'border-studio-accent-border' : 'border-studio-accent-border'
                }`}
              >
                <div className='flex items-center justify-between gap-2'>
                  <button
                    type='button'
                    onClick={() => onSelect(d.id)}
                    className='font-mono text-xs font-semibold text-studio-ink-muted hover:text-studio-accent-text'
                  >
                    {t('artworkReview.notes.region', { label: `M${i + 1}` })}
                  </button>
                  <button
                    type='button'
                    onClick={() => onDeleteDraft(d.id)}
                    className='rounded-md p-1 text-studio-ink-subtle hover:bg-studio-danger-soft hover:text-studio-danger'
                    aria-label={t('scriptReview.notes.deleteDraft')}
                    title={t('scriptReview.notes.deleteDraft')}
                  >
                    <Trash2 className='h-3.5 w-3.5' />
                  </button>
                </div>
                <label
                  className='sr-only'
                  htmlFor={i === 0 ? 'panel-comment-input' : `draft-${d.id}`}
                >
                  {t('artworkReview.notes.describe')}
                </label>
                <textarea
                  id={i === 0 ? 'panel-comment-input' : `draft-${d.id}`}
                  value={d.text}
                  autoFocus={activeId === d.id && !d.text}
                  onChange={(e) => onDraftText(d.id, e.target.value)}
                  rows={2}
                  placeholder={t('scriptReview.composer.placeholder')}
                  className='mt-1.5 w-full resize-y rounded-md border border-studio-line-soft bg-studio-hover px-2 py-1.5 text-sm text-studio-ink focus:border-studio-accent focus:outline-none'
                />
                <fieldset className='mt-2'>
                  <legend className='text-xs font-semibold text-studio-ink-muted'>
                    {t('artworkReview.notes.layerLabel')}
                  </legend>
                  <div className='mt-1 flex gap-3'>
                    {(['Artwork', 'Lettering'] as const).map((layer) => (
                      <label
                        key={layer}
                        className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'
                      >
                        <input
                          type='radio'
                          name={`draft-layer-${d.id}`}
                          value={layer}
                          checked={d.layer === layer}
                          onChange={() => onDraftLayer(d.id, layer)}
                        />
                        {t(`artworkReview.notes.layer${layer}`)}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div id='panel-comments-list' className='space-y-4'>
        {section(
          t('artworkReview.notes.resolvedTitle'),
          byStatus('Resolved'),
          canDecide ? t('artworkReview.notes.resolvedHint') : undefined,
        )}
        {section(t('scriptReview.notes.openTitle'), byStatus('Open'))}

        {closed.length > 0 && (
          <section>
            <button
              type='button'
              onClick={() => setShowClosed((v) => !v)}
              aria-expanded={showClosed}
              className='text-sm font-semibold text-studio-ink-muted hover:text-studio-ink'
            >
              {t('scriptReview.notes.closedTitle')}{' '}
              <span className='font-mono text-studio-ink-subtle'>({closed.length})</span>
            </button>
            {showClosed && <ul className='mt-2 space-y-2'>{closed.map(renderCr)}</ul>}
          </section>
        )}
      </div>

      {drafts.length === 0 && changeRequests.length === 0 && (
        <EmptyState
          size='sm'
          title={canDecide ? t('artworkReview.notes.emptyCanDraw') : t('scriptReview.notes.empty')}
        />
      )}
    </div>
  );
};
