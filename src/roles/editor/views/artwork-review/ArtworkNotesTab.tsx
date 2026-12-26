import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChangeRequestDto } from '@/types/pipeline';
import { crStatus, type CrStatus } from '@/shared/features/script-review/reviewModel';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { EmptyState } from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { changeRequestTone } from '../review-shared/statusTone';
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
        className={`border-b border-studio-line-soft py-3 ${activeId === cr.id ? 'bg-studio-hover' : ''}`}
      >
        <div className='flex items-start justify-between gap-2'>
          <button
            type='button'
            onClick={() => onSelect(cr.id)}
            className='text-left font-mono text-xs font-semibold text-studio-ink-muted hover:text-studio-accent-text hover:underline'
          >
            {label ? t('artworkReview.notes.region', { label }) : t('artworkReview.notes.whole')}
          </button>
          <StatusText tone={changeRequestTone(s)}>{t(`scriptReview.crStatus.${s}`)}</StatusText>
        </div>
        <p className='mt-1.5 text-sm leading-relaxed text-studio-ink'>{cr.description}</p>
        {cr.reason === 'AiDeviatesFromPreviousStage' && (
          <StatusText
            tone='rework'
            data-testid={`cr-reason-ai-deviates-${cr.id}`}
            className='mt-1.5'
          >
            {t('artworkReview.notes.aiDeviatesReason')}
          </StatusText>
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
          <p className='mt-2 border-l-2 border-studio-accent pl-2 text-xs text-studio-ink'>
            <span className='font-semibold'>{t('artworkReview.notes.assigneeObjection')}</span>{' '}
            {cr.objectionReason}
          </p>
        )}

        {canDecide && s === 'Resolved' && reasonFor?.id !== cr.id && (
          <div className='mt-2.5 flex gap-2'>
            <button
              type='button'
              disabled={busy}
              onClick={() => onVerify(cr)}
              className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink hover:bg-studio-hover disabled:opacity-50 max-lg:min-h-10'
            >
              {t('scriptReview.notes.verify')}
            </button>
            <button
              type='button'
              disabled={busy}
              onClick={() => setReasonFor({ id: cr.id, kind: 'reopen' })}
              className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink hover:bg-studio-hover disabled:opacity-50 max-lg:min-h-10'
            >
              {t('scriptReview.notes.reopen')}
            </button>
          </div>
        )}
        {canReject && reasonFor?.id !== cr.id && (
          <button
            type='button'
            disabled={busy}
            onClick={() => setReasonFor({ id: cr.id, kind: 'reject' })}
            className='mt-2.5 min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink hover:bg-studio-hover disabled:opacity-50 max-lg:min-h-10'
            title={t('artworkReview.notes.rejectTitle')}
          >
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
        <ul className='mt-2 border-t border-studio-line-soft'>{items.map(renderCr)}</ul>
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
            <span id='selected-panel-badge' className='text-xs text-studio-ink-muted'>
              {t('artworkReview.notes.selectedPanelBadge', { number: 1 })}
            </span>
          </div>
          <p className='mt-0.5 text-xs text-studio-ink-subtle'>
            {t('artworkReview.notes.draftsHint')}
          </p>
          <ul className='mt-2 border-t border-studio-line-soft'>
            {drafts.map((d, i) => (
              <li
                key={d.id}
                className={`border-b border-studio-line-soft py-3 ${activeId === d.id ? 'bg-studio-hover' : ''}`}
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
                    className='focus-ring cursor-pointer p-2 text-studio-ink-subtle hover:text-studio-danger'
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
                  className='mt-1.5 w-full resize-y border border-studio-line-control bg-studio-paper-pure px-2 py-1.5 text-sm text-studio-ink focus:border-studio-accent focus:outline-none'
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
            {showClosed && (
              <ul className='mt-2 border-t border-studio-line-soft'>{closed.map(renderCr)}</ul>
            )}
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
