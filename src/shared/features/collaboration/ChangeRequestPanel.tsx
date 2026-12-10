import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useState } from 'react';
import { Alert, Spinner } from '@/shared/ui';
import { AlertTriangle, CheckCircle2, Eye, MessageSquareWarning } from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import { useTranslation } from '@/lib/i18n';
import type { AssetReferenceDto, ChangeRequestDto, PanelDto, SubmissionDto } from '@/types';
import { describeRegion, errorMessage, isOverdue, isReviewerRole } from './collaborationRules';

interface ChangeRequestPanelProps {
  chapterId: string;
  changeRequests: ChangeRequestDto[];
  artworks?: AssetReferenceDto[];
  panels?: PanelDto[];
  submissions?: SubmissionDto[];
  userId?: string | null;
  workspaceRole?: string | null;
  onSelectChangeRequest?: (cr: ChangeRequestDto) => void;
  onChanged: () => void;
  onToast?: (title: string, desc: string) => void;
}

type Form = { id: string; kind: 'resolve' | 'reopen' | 'reject' | 'object' };

const STATUS_STYLE: Record<string, { labelKey: string; className: string }> = {
  Open: {
    labelKey: 'changeRequest.status.Open',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  Resolved: {
    labelKey: 'changeRequest.status.Resolved',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  Verified: {
    labelKey: 'changeRequest.status.Verified',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  Rejected: {
    labelKey: 'changeRequest.status.Rejected',
    className: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
  },
};

const FORM_LABEL: Record<
  Form['kind'],
  { placeholderKey: string; confirmKey: string; required: boolean }
> = {
  resolve: {
    placeholderKey: 'changeRequest.form.resolvePlaceholder',
    confirmKey: 'changeRequest.form.resolveConfirm',
    required: false,
  },
  reopen: {
    placeholderKey: 'changeRequest.form.reopenPlaceholder',
    confirmKey: 'changeRequest.form.reopenConfirm',
    required: true,
  },
  object: {
    placeholderKey: 'changeRequest.form.objectPlaceholder',
    confirmKey: 'changeRequest.form.objectConfirm',
    required: true,
  },
  reject: {
    placeholderKey: 'changeRequest.form.rejectPlaceholder',
    confirmKey: 'changeRequest.form.rejectConfirm',
    required: true,
  },
};

/**
 * Yêu cầu sửa của một việc (CF3 bước 7–9). Người chịu trách nhiệm bấm "Đã sửa"; Editor/Producer (khác người chịu trách nhiệm)
 * xác minh, mở lại hoặc đóng. Quyền thật do Backend kiểm, nút chỉ ẩn/hiện cho đúng người.
 */
export const ChangeRequestPanel: React.FC<ChangeRequestPanelProps> = ({
  chapterId,
  changeRequests,
  artworks = [],
  panels = [],
  submissions = [],
  userId,
  workspaceRole,
  onSelectChangeRequest,
  onChanged,
  onToast,
}) => {
  const { t, lang } = useTranslation('collaboration');
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [form, setForm] = useState<Form | null>(null);
  const [text, setText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (changeRequests.length === 0) return null;

  const reviewer = isReviewerRole(workspaceRole);

  const run = async (cr: ChangeRequestDto, action: () => Promise<unknown>, doneTitle: string) => {
    setBusyId(cr.id);
    setError(null);
    try {
      await action();
      onToast?.(doneTitle, cr.description);
      setForm(null);
      setText('');
      onChanged();
    } catch (err) {
      const msg = errorMessage(err, t('changeRequest.actionFailed'));
      setError(msg);
      onToast?.(t('changeRequest.cannotExecute'), msg);
    } finally {
      setBusyId(null);
    }
  };

  const openForm = (id: string, kind: Form['kind']) => {
    setForm({ id, kind });
    setText('');
    setError(null);
  };

  const confirm = (cr: ChangeRequestDto) => {
    if (!form) return;
    const value = text.trim();
    if (form.kind === 'resolve')
      return run(
        cr,
        () => assignmentService.resolveChangeRequest(chapterId, cr.id, value || undefined),
        t('changeRequest.resolvedToast'),
      );
    if (form.kind === 'reopen')
      return run(
        cr,
        () => assignmentService.reopenChangeRequest(chapterId, cr.id, value),
        t('changeRequest.reopenedToast'),
      );
    if (form.kind === 'object')
      return run(
        cr,
        () => assignmentService.objectChangeRequest(chapterId, cr.id, value),
        t('changeRequest.objectedToast'),
      );
    return run(
      cr,
      () => assignmentService.rejectChangeRequest(chapterId, cr.id, value),
      t('changeRequest.rejectedToast'),
    );
  };

  return (
    <div className='space-y-2' data-testid='change-request-panel'>
      <div className='flex items-center gap-1.5 text-xs font-bold text-studio-ink'>
        <MessageSquareWarning className='w-3.5 h-3.5 text-orange-600' />
        <span>{t('changeRequest.title', { count: changeRequests.length })}</span>
      </div>

      {error && (
        <Alert tone='danger' className='text-xs'>
          {error}
        </Alert>
      )}

      <ul className='space-y-2'>
        {changeRequests.map((cr) => {
          const st = String(cr.status);
          const style = STATUS_STYLE[st] ?? STATUS_STYLE.Open;
          const region = describeRegion(cr.regionJson);
          const isResponsible = !!userId && cr.responsibleUserId === userId;
          const isCreator = !!userId && cr.createdByUserId === userId;
          const isProducer = workspaceRole?.toLowerCase() === 'producer';
          const canReview = reviewer && !isResponsible;
          const canReject = st === 'Open' && !isResponsible && (isCreator || isProducer);
          const overdue = st === 'Open' && isOverdue(cr.dueDate);
          const active = form?.id === cr.id ? form : null;

          let targetArtwork: AssetReferenceDto | undefined;
          if (cr.assetReferenceId) {
            targetArtwork = artworks.find((a) => a.id === cr.assetReferenceId);
          } else if (cr.submissionId && submissions.length > 0) {
            const sub = submissions.find((s) => s.id === cr.submissionId);
            if (sub?.artworkReferenceIds?.length) {
              targetArtwork = artworks.find((a) => sub.artworkReferenceIds.includes(a.id));
            }
          }
          const targetVersion = targetArtwork?.versionNumber;
          const matchedPanel = cr.panelId ? panels.find((p) => p.id === cr.panelId) : null;

          return (
            <li
              key={cr.id}
              className='p-2.5 rounded-lg bg-studio-paper-pure border border-studio-line-soft/80 text-xs space-y-1.5'
            >
              <div className='flex items-start justify-between gap-2'>
                <div className='space-y-1 min-w-0'>
                  <p className='text-studio-ink font-medium leading-relaxed'>{cr.description}</p>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    {targetVersion != null && (
                      <span
                        data-testid={`cr-version-badge-${cr.id}`}
                        className='px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold'
                      >
                        {t('changeRequest.regionOnVersion', { version: targetVersion })}
                      </span>
                    )}
                    {matchedPanel && (
                      <span
                        data-testid={`cr-panel-badge-${cr.id}`}
                        className='px-1.5 py-0.5 rounded bg-studio-hover text-studio-ink-muted border border-studio-line-soft text-xs font-semibold'
                      >
                        {t('changeRequest.panelBadge', { number: matchedPanel.panelNumber })}
                      </span>
                    )}
                    {cr.reason === 'AiDeviatesFromPreviousStage' && (
                      <span
                        data-testid={`cr-reason-ai-deviates-${cr.id}`}
                        className='px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold'
                      >
                        {t('changeRequest.deviatesBadge')}
                      </span>
                    )}
                  </div>
                </div>
                <div className='flex items-center gap-1.5 shrink-0'>
                  {onSelectChangeRequest && (targetArtwork || cr.regionJson) && (
                    <button
                      type='button'
                      data-testid={`view-cr-on-artwork-${cr.id}`}
                      onClick={() => onSelectChangeRequest(cr)}
                      className='px-2 py-0.5 rounded bg-studio-accent-soft hover:bg-orange-100 text-orange-700 border border-orange-200 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors'
                      title={t('changeRequest.viewOnArtworkTooltip')}
                    >
                      <Eye className='w-3 h-3' />
                      <span>{t('changeRequest.viewOnArtwork')}</span>
                    </button>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded border font-semibold text-xs shrink-0 ${style.className}`}
                  >
                    {t(style.labelKey)}
                  </span>
                </div>
              </div>

              {(region || cr.dueDate) && (
                <div className='flex flex-wrap gap-x-3 text-studio-ink-subtle font-mono'>
                  {region && <span>{t('changeRequest.regionLabel', { region })}</span>}
                  {cr.dueDate && (
                    <span className={overdue ? 'text-red-600 font-bold' : ''}>
                      {t('changeRequest.dueLabel', {
                        date: formatWorkDeadline(cr.dueDate, lang),
                      })}
                      {overdue ? t('changeRequest.overdueSuffix') : ''}
                    </span>
                  )}
                </div>
              )}

              {cr.resolutionNote && (
                <p className='text-studio-ink-muted'>
                  <strong>{t('changeRequest.resolutionNote')}</strong> {cr.resolutionNote}
                </p>
              )}
              {cr.reviewerComment && (
                <p className='text-studio-ink-muted'>
                  <strong>{t('changeRequest.reviewerComment')}</strong> {cr.reviewerComment}
                </p>
              )}
              {cr.objectionReason && (
                <div className='p-2 rounded bg-amber-50 border border-amber-200 text-amber-900 text-xs'>
                  <span className='font-semibold'>{t('changeRequest.objectionReason')}</span>{' '}
                  {cr.objectionReason}
                  {cr.objectedAt && (
                    <span className='text-studio-ink-subtle ml-1'>
                      ({new Date(cr.objectedAt).toLocaleDateString(dateLocale)})
                    </span>
                  )}
                </div>
              )}

              {active ? (
                <div className='space-y-1.5 pt-1'>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={t(FORM_LABEL[active.kind].placeholderKey)}
                    rows={2}
                    aria-label={t(FORM_LABEL[active.kind].placeholderKey)}
                    className='w-full p-2 border border-studio-line-soft rounded-lg text-xs focus:outline-none focus:border-orange-500'
                  />
                  <div className='flex gap-2'>
                    <button
                      type='button'
                      onClick={() => void confirm(cr)}
                      disabled={
                        busyId === cr.id || (FORM_LABEL[active.kind].required && text.trim() === '')
                      }
                      className='px-2.5 py-1 rounded-lg bg-stone-900 text-white font-semibold disabled:opacity-40 cursor-pointer flex items-center gap-1 text-xs'
                    >
                      {busyId === cr.id && <Spinner size='xs' tone='current' />}
                      {t(FORM_LABEL[active.kind].confirmKey)}
                    </button>
                    <button
                      type='button'
                      onClick={() => setForm(null)}
                      className='px-2.5 py-1 rounded-lg border border-studio-line-soft text-studio-ink-muted font-semibold cursor-pointer text-xs'
                    >
                      {t('changeRequest.cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className='flex flex-wrap gap-2 pt-0.5'>
                  {st === 'Open' && isResponsible && (
                    <>
                      <button
                        type='button'
                        onClick={() => openForm(cr.id, 'resolve')}
                        className='px-2.5 py-1 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white font-semibold flex items-center gap-1 cursor-pointer'
                      >
                        <CheckCircle2 className='w-3 h-3' />
                        {t('changeRequest.markFixed')}
                      </button>
                      <button
                        type='button'
                        onClick={() => openForm(cr.id, 'object')}
                        className='px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold cursor-pointer'
                      >
                        {t('changeRequest.objectBtn')}
                      </button>
                    </>
                  )}
                  {st === 'Resolved' && canReview && (
                    <>
                      <button
                        type='button'
                        disabled={busyId === cr.id}
                        onClick={() =>
                          void run(
                            cr,
                            () => assignmentService.verifyChangeRequest(chapterId, cr.id),
                            t('changeRequest.verifiedToast'),
                          )
                        }
                        className='px-2.5 py-1 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white font-semibold disabled:opacity-50 cursor-pointer'
                      >
                        {t('changeRequest.verifyPass')}
                      </button>
                      <button
                        type='button'
                        onClick={() => openForm(cr.id, 'reopen')}
                        className='px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold cursor-pointer'
                      >
                        {t('changeRequest.reopenBtn')}
                      </button>
                    </>
                  )}
                  {canReject && (
                    <button
                      type='button'
                      onClick={() => openForm(cr.id, 'reject')}
                      className='px-2.5 py-1 rounded-lg border border-studio-line-soft hover:bg-studio-paper-warm text-studio-ink-muted font-semibold cursor-pointer'
                      title={t('changeRequest.rejectTitle')}
                    >
                      {t('changeRequest.rejectBtn')}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
