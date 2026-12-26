import React, { useState, useEffect, useCallback, useId } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import {
  previewLinkService,
  PreviewLinkDto,
  CreatedPreviewLinkDto,
  PreviewFeedbackDto,
  PreviewFeedbackStatus,
} from '@/services/previewLink.service';
import { assignmentService } from '@/services/assignment.service';
import { pageService } from '@/services/page.service';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import { WorkspaceRole } from '@/types';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Modal, Spinner, Tabs } from '@/shared/ui';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';

export interface PreviewLinksModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  chapterNumber: number | string;
  chapterTitle?: string | null;
  chapterStatus?: string;
  workspaceRole?: WorkspaceRole | null;
  onReopenChapter?: (reason?: string) => Promise<void> | void;
  onShowToast?: (title: string, desc: string) => void;
}

const INPUT_CLASS =
  'w-full px-3 py-2 bg-studio-paper-pure border border-studio-line-control rounded-none text-xs text-studio-ink placeholder:text-studio-ink-faint focus:border-studio-ink focus-visible:outline-2 focus-visible:outline-studio-focus-ring focus-visible:outline-offset-0';

const SECONDARY_BTN_CLASS =
  'rounded-none border border-studio-ink bg-studio-paper-pure hover:bg-studio-hover text-studio-ink font-semibold text-xs px-3 py-1.5 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-ring';

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const PreviewLinksModal: React.FC<PreviewLinksModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  chapterNumber,
  chapterTitle,
  chapterStatus,
  workspaceRole,
  onReopenChapter,
  onShowToast,
}) => {
  const { t, lang } = useTranslation();
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const tabsIdPrefix = useId();
  const confirm = useConfirm();
  // BE: chỉ Producer tạo / thu hồi link; Editor xem link, phân loại phản hồi, chuyển thành yêu cầu sửa
  const canManageLinks = workspaceRole !== 'EDITOR';
  const [activeTab, setActiveTab] = useState<'links' | 'feedback'>(
    canManageLinks ? 'links' : 'feedback',
  );

  // Tab 1: Quản lý Link
  const [links, setLinks] = useState<PreviewLinkDto[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [creatingLink, setCreatingLink] = useState(false);
  const [createdLink, setCreatedLink] = useState<CreatedPreviewLinkDto | null>(null);
  const [hasCopied, setHasCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Tab 2: Phản hồi & Triage
  const [feedbacks, setFeedbacks] = useState<PreviewFeedbackDto[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | PreviewFeedbackStatus>('ALL');
  const [triageNotes, setTriageNotes] = useState<Record<string, string>>({});
  const [triagingId, setTriagingId] = useState<string | null>(null);

  // 5.7: phản hồi NeedsChange → yêu cầu sửa của một việc (ô Lưới V3 sau khi chương mở lại)
  const [taskGrid, setTaskGrid] = useState<TaskGridDto | null>(null);
  const [pages, setPages] = useState<Array<{ id: string; pageNumber: number }>>([]);
  const [crAssignment, setCrAssignment] = useState<Record<string, string>>({});
  const [creatingCrId, setCreatingCrId] = useState<string | null>(null);
  const isInProduction = chapterStatus === 'InProduction';

  const fetchLinks = useCallback(async () => {
    if (!chapterId) return;
    setLoadingLinks(true);
    setLinksError(null);
    try {
      const data = await previewLinkService.getPreviewLinks(chapterId);
      setLinks(data || []);
    } catch (err) {
      setLinksError(err instanceof Error && err.message ? err.message : '');
    } finally {
      setLoadingLinks(false);
    }
  }, [chapterId]);

  const fetchFeedback = useCallback(async () => {
    if (!chapterId) return;
    setLoadingFeedback(true);
    setFeedbackError(null);
    try {
      const statusParam = filterStatus === 'ALL' ? undefined : filterStatus;
      const data = await previewLinkService.getPreviewFeedback(chapterId, statusParam);
      setFeedbacks(data || []);
    } catch (err) {
      setFeedbackError(err instanceof Error && err.message ? err.message : '');
    } finally {
      setLoadingFeedback(false);
    }
  }, [chapterId, filterStatus]);

  useEffect(() => {
    if (isOpen) {
      fetchLinks();
    }
  }, [isOpen, fetchLinks]);

  useEffect(() => {
    if (isOpen) {
      fetchFeedback();
    }
  }, [isOpen, fetchFeedback]);

  useEffect(() => {
    if (!isOpen || !chapterId) {
      setPages([]);
      return;
    }
    Promise.resolve(pageService.getPagesByChapter?.(chapterId))
      .then((res) => setPages(res || []))
      .catch(() => setPages([]));
  }, [isOpen, chapterId]);

  useEffect(() => {
    if (!isOpen || !chapterId) return;
    Promise.resolve(assignmentService.getTaskGrid?.(chapterId))
      .then((res) => setTaskGrid(res || null))
      .catch(() => setTaskGrid(null));
  }, [isOpen, chapterId]);

  if (!isOpen) return null;

  const pageNumberById = new Map<string, number>();
  for (const p of pages) pageNumberById.set(p.id, p.pageNumber);
  for (const p of taskGrid?.pages ?? []) pageNumberById.set(p.id, p.pageNumber);

  const isApproved =
    chapterStatus === 'ChapterApproved' || chapterStatus === 'HandedOffAndPublished';

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapterId || !recipientEmail.trim()) return;

    setCreatingLink(true);
    try {
      const res = await previewLinkService.createPreviewLink(chapterId, {
        recipientEmail: recipientEmail.trim(),
        expiresInHours: Number(expiresInHours) || 72,
      });
      setCreatedLink(res);
      setRecipientEmail('');
      setHasCopied(false);
      onShowToast?.(
        t('common.modals.previewLinks.toastCreatedTitle'),
        t('common.modals.previewLinks.toastCreatedDesc'),
      );
      fetchLinks();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string; message?: string } } };
      const msg =
        e?.response?.data?.error ||
        e?.response?.data?.message ||
        t('common.modals.previewLinks.createErrorFallback');
      onShowToast?.(t('common.modals.previewLinks.toastCreateErrorTitle'), msg);
    } finally {
      setCreatingLink(false);
    }
  };

  const handleCopyLink = (token: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const fullUrl = `${origin}/review/invite/${token}`;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(fullUrl);
    }
    setHasCopied(true);
    onShowToast?.(
      t('common.modals.previewLinks.toastCopiedTitle'),
      t('common.modals.previewLinks.toastCopiedDesc'),
    );
    setTimeout(() => setHasCopied(false), 3000);
  };

  const handleRevokeLink = async (linkId: string) => {
    if (
      !(await confirm({
        title: t('common.modals.previewLinks.revokeConfirmTitle'),
        description: t('common.modals.previewLinks.revokeConfirmDesc'),
        confirmText: t('common.modals.previewLinks.revokeConfirmBtn'),
        cancelText: t('common.modals.previewLinks.revokeCancelBtn'),
        variant: 'warning',
      }))
    )
      return;
    setRevokingId(linkId);
    try {
      await previewLinkService.revokePreviewLink(chapterId, linkId);
      onShowToast?.(
        t('common.modals.previewLinks.toastRevokedTitle'),
        t('common.modals.previewLinks.toastRevokedDesc'),
      );
      fetchLinks();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      onShowToast?.(
        t('common.modals.previewLinks.toastRevokeErrorTitle'),
        e?.response?.data?.error || t('common.modals.previewLinks.revokeErrorFallback'),
      );
    } finally {
      setRevokingId(null);
    }
  };

  const handleTriage = async (feedbackId: string, decision: 'Noted' | 'NeedsChange') => {
    const note = triageNotes[feedbackId]?.trim() || '';
    if (decision === 'NeedsChange' && !note) {
      onShowToast?.(
        t('common.modals.previewLinks.toastNoteRequiredTitle'),
        t('common.modals.previewLinks.toastNoteRequiredDesc'),
      );
      return;
    }

    setTriagingId(feedbackId);
    try {
      const updated = await previewLinkService.triagePreviewFeedback(chapterId, feedbackId, {
        decision,
        note: note || undefined,
      });
      setFeedbacks((prev) => prev.map((f) => (f.id === feedbackId ? updated : f)));
      onShowToast?.(
        t('common.modals.previewLinks.toastTriagedTitle'),
        decision === 'NeedsChange'
          ? t('common.modals.previewLinks.toastTriagedNeedsChange')
          : t('common.modals.previewLinks.toastTriagedNoted'),
      );
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      onShowToast?.(
        t('common.modals.previewLinks.toastTriageErrorTitle'),
        e?.response?.data?.error || t('common.modals.previewLinks.triageErrorFallback'),
      );
    } finally {
      setTriagingId(null);
    }
  };

  const handleCreateChangeRequest = async (feedbackId: string, assignmentId: string) => {
    setCreatingCrId(feedbackId);
    try {
      const updated = await previewLinkService.createChangeRequestFromFeedback(
        chapterId,
        feedbackId,
        { assignmentId },
      );
      setFeedbacks((prev) => prev.map((f) => (f.id === feedbackId ? updated : f)));
      Promise.resolve(assignmentService.getTaskGrid?.(chapterId))
        .then((res) => setTaskGrid(res || null))
        .catch(() => {});
      onShowToast?.(
        updated.stageTaskId
          ? t('common.modals.previewLinks.toastCrGridTitle')
          : t('common.modals.previewLinks.toastCrTitle'),
        updated.stageTaskId
          ? t('common.modals.previewLinks.toastCrGridDesc')
          : t('common.modals.previewLinks.toastCrDesc'),
      );
    } catch (err: unknown) {
      const e = err as {
        response?: { data?: { error?: string; message?: string } };
        message?: string;
      };
      onShowToast?.(
        t('common.modals.previewLinks.toastCrErrorTitle'),
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          e?.message ||
          t('common.modals.previewLinks.tryAgainLater'),
      );
    } finally {
      setCreatingCrId(null);
    }
  };

  /** Ô Lưới V3 đã giao người làm (không lấy Unassigned/Cancelled vì BE trả 409), ưu tiên đúng trang của phản hồi. */
  const gridTaskOptions = (fb: PreviewFeedbackDto): StageTaskDto[] => {
    if (!taskGrid?.tasks?.length) return [];
    const stageOrder = new Map(taskGrid.stages.map((s) => [s.id, s.stageOrder]));
    return taskGrid.tasks
      .filter((t) => t.status !== 'Unassigned' && t.status !== 'Cancelled')
      .sort((a, b) => {
        const matchA = fb.pageId ? Number(a.pageId === fb.pageId) : Number(!a.pageId);
        const matchB = fb.pageId ? Number(b.pageId === fb.pageId) : Number(!b.pageId);
        if (matchA !== matchB) return matchB - matchA;
        const sa = stageOrder.get(a.pipelineStageId) ?? 999;
        const sb = stageOrder.get(b.pipelineStageId) ?? 999;
        if (sa !== sb) return sa - sb;
        return (
          (pageNumberById.get(a.pageId || '') ?? 0) - (pageNumberById.get(b.pageId || '') ?? 0)
        );
      });
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const chapterSubtitle = `${t('common.modals.previewLinks.chapterHeading', { number: chapterNumber })}${chapterTitle ? `: ${chapterTitle}` : ''}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='xl'
      title={t('common.modals.previewLinks.modalTitle')}
      description={chapterSubtitle}
      className='rounded-none border border-studio-ink max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input]:min-h-10 max-sm:[&_select]:min-h-10 [&_button]:rounded-none'
      data-testid='preview-links-modal'
    >
      <div className='text-xs text-studio-ink'>
        <div className='-mx-6 -mt-5 mb-5'>
          <Tabs
            idPrefix={tabsIdPrefix}
            aria-label={t('workspace.reader.preview.modalTabsAria')}
            value={activeTab}
            onChange={(id) => {
              const next = id as 'links' | 'feedback';
              setActiveTab(next);
              if (next === 'feedback') {
                void fetchFeedback();
              }
            }}
            className='w-full px-6 max-sm:gap-4 max-sm:px-4'
            items={[
              {
                id: 'links',
                label: t('workspace.reader.preview.modalTabLinks'),
                count: links.length > 0 ? links.length : undefined,
                testId: 'tab-preview-links',
              },
              {
                id: 'feedback',
                label: t('workspace.reader.preview.modalTabFeedback'),
                count: feedbacks.length > 0 ? feedbacks.length : undefined,
                testId: 'tab-preview-feedback',
              },
            ]}
          />
        </div>

        {activeTab === 'links' && (
          <div
            role='tabpanel'
            id={`${tabsIdPrefix}-panel-links`}
            aria-labelledby={`${tabsIdPrefix}-tab-links`}
            className='space-y-5'
          >
            {/* Cảnh báo nếu chương chưa Approved */}
            {canManageLinks && !isApproved && (
              <Alert
                tone='warning'
                className='rounded-none'
                title={t('common.modals.previewLinks.br09NoteTitle')}
              >
                {t('common.modals.previewLinks.br09NoteBefore')}
                <strong>{t('common.status.approved')}</strong>
                {t('common.modals.previewLinks.br09NoteAfter')}
              </Alert>
            )}

            {/* Form tạo link mới (cho Producer) */}
            {canManageLinks && isApproved && (
              <form
                onSubmit={handleCreateLink}
                className='border border-studio-ink bg-studio-paper-pure p-4 space-y-3'
              >
                <div className='font-semibold text-sm text-studio-ink'>
                  {t('common.modals.previewLinks.createFormTitle')}
                </div>

                <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                  <div className='sm:col-span-2'>
                    <label
                      htmlFor='preview-recipient-email'
                      className='block font-semibold text-studio-ink mb-1'
                    >
                      {t('common.modals.previewLinks.recipientEmailLabel')}
                    </label>
                    <input
                      id='preview-recipient-email'
                      type='email'
                      required
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      placeholder={t('common.modals.previewLinks.recipientEmailPlaceholder')}
                      className={INPUT_CLASS}
                      data-testid='create-preview-email-input'
                    />
                  </div>

                  <div>
                    <label
                      htmlFor='preview-expires-hours'
                      className='block font-semibold text-studio-ink mb-1'
                    >
                      {t('common.modals.previewLinks.expiresInHoursLabel')}
                    </label>
                    <input
                      id='preview-expires-hours'
                      type='number'
                      min={1}
                      max={72}
                      value={expiresInHours}
                      onChange={(e) =>
                        setExpiresInHours(Math.min(72, parseInt(e.target.value) || 72))
                      }
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                      data-testid='create-preview-hours-input'
                    />
                  </div>
                </div>

                <div className='flex justify-end pt-1'>
                  <Button
                    type='submit'
                    variant='primary'
                    size='sm'
                    loading={creatingLink}
                    disabled={creatingLink || !recipientEmail.trim()}
                    className='rounded-none'
                    data-testid='create-preview-link-btn'
                  >
                    {t('common.modals.previewLinks.createLinkBtn')}
                  </Button>
                </div>
              </form>
            )}

            {/* Banner hiển thị link vừa tạo (Chỉ hiện MỘT lần) */}
            {createdLink && (
              <div
                className='border border-studio-ink bg-studio-paper-warm p-4 space-y-3'
                data-testid='created-link-banner'
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='font-semibold text-studio-ink flex items-center gap-1.5'>
                    <CheckCircle2
                      className='size-4 text-studio-success shrink-0'
                      aria-hidden='true'
                    />
                    <span>{t('common.modals.previewLinks.createdBannerTitle')}</span>
                  </div>
                  <button
                    type='button'
                    onClick={() => setCreatedLink(null)}
                    className='text-xs font-medium text-studio-ink-muted hover:text-studio-ink underline underline-offset-2 cursor-pointer focus-ring'
                  >
                    {t('common.modals.previewLinks.dismissBanner')}
                  </button>
                </div>

                <div className='border border-studio-line bg-studio-paper-pure px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2'>
                  <span
                    className='font-mono text-xs text-studio-ink break-all select-all'
                    data-testid='created-preview-link-url'
                  >
                    {origin}/review/invite/{createdLink.token}
                  </span>
                  <button
                    type='button'
                    onClick={() => handleCopyLink(createdLink.token)}
                    className={SECONDARY_BTN_CLASS}
                    data-testid='copy-preview-link-btn'
                  >
                    {hasCopied ? (
                      <Check className='size-3.5' aria-hidden='true' />
                    ) : (
                      <Copy className='size-3.5' aria-hidden='true' />
                    )}
                    <span>
                      {hasCopied
                        ? t('common.modals.previewLinks.copiedLinkBtn')
                        : t('common.modals.previewLinks.copyLinkBtn')}
                    </span>
                  </button>
                </div>

                <div className='text-xs text-studio-ink-muted flex items-start gap-2'>
                  <AlertTriangle
                    className='size-4 shrink-0 mt-0.5 text-studio-warning'
                    aria-hidden='true'
                  />
                  <div>
                    <strong className='text-studio-ink'>
                      {t('common.modals.previewLinks.securityWarningLabel')}
                    </strong>{' '}
                    {t('common.modals.previewLinks.securityWarningText')}
                  </div>
                </div>
              </div>
            )}

            {linksError !== null && (
              <Alert
                tone='danger'
                className='rounded-none'
                title={t(
                  'common.modals.previewLinks.linksLoadError',
                  'Không tải được danh sách link',
                )}
                action={
                  <Button
                    size='sm'
                    variant='secondary'
                    className='rounded-none'
                    onClick={() => void fetchLinks()}
                  >
                    {t('common.retry', 'Thử lại')}
                  </Button>
                }
              >
                {linksError}
              </Alert>
            )}

            {/* Danh sách liên kết dạng dòng kẻ mảnh */}
            <div>
              <div className='flex items-center justify-between gap-2 border-b border-studio-ink pb-2'>
                <h3 className='font-semibold text-xs text-studio-ink'>
                  {t('common.modals.previewLinks.linksTableTitle')}
                </h3>
                <button
                  type='button'
                  onClick={fetchLinks}
                  disabled={loadingLinks}
                  aria-label={t('common.modals.previewLinks.reloadTitle')}
                  title={t('common.modals.previewLinks.reloadTitle')}
                  className='size-8 rounded-none border border-studio-line-control hover:border-studio-ink inline-flex items-center justify-center text-studio-ink-muted hover:text-studio-ink cursor-pointer disabled:opacity-45 focus-ring'
                >
                  <RefreshCw
                    className={`size-3.5 ${loadingLinks ? 'animate-spin text-studio-accent' : ''}`}
                    aria-hidden='true'
                  />
                </button>
              </div>

              {loadingLinks ? (
                <div className='py-8 text-center text-studio-ink-muted flex flex-col items-center gap-2'>
                  <Spinner size='md' tone='brand' />
                  <span>{t('common.modals.previewLinks.loadingLinks')}</span>
                </div>
              ) : links.length === 0 ? (
                <p className='py-8 text-center text-studio-ink-muted border-b border-studio-line-soft'>
                  {t('common.modals.previewLinks.emptyLinks')}
                </p>
              ) : (
                <ul className='divide-y divide-studio-line-soft border-b border-studio-line-soft'>
                  {links.map((item) => {
                    const isExpired = new Date(item.expiresAt) < new Date();
                    const isActive = item.status === 'Active' && !isExpired;
                    const statusTone: StatusTextTone = isActive
                      ? 'done'
                      : item.status === 'Revoked'
                        ? 'rework'
                        : 'waiting';
                    const statusLabel = isActive
                      ? t('common.modals.previewLinks.statusActive')
                      : item.status === 'Revoked'
                        ? t('common.modals.previewLinks.statusRevoked')
                        : t('common.modals.previewLinks.statusExpired');

                    return (
                      <li
                        key={item.id}
                        className='py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5'
                      >
                        <div className='min-w-0 flex-1 space-y-1'>
                          <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                            <span className='font-semibold text-xs text-studio-ink break-all'>
                              {item.recipientEmail}
                            </span>
                            <StatusText tone={statusTone}>{statusLabel}</StatusText>
                          </div>
                          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-studio-ink-muted tabular-nums'>
                            <span>
                              {t('common.modals.previewLinks.colExpires')}:{' '}
                              {formatDateTime(item.expiresAt, dateLocale)}
                            </span>
                            <span aria-hidden='true'>·</span>
                            <span>
                              {t('common.modals.previewLinks.colAccess')}: {item.accessCount} /{' '}
                              {item.deniedCount}
                            </span>
                            <span aria-hidden='true'>·</span>
                            <span>
                              {t('common.modals.previewLinks.colLastAccess')}:{' '}
                              {item.lastAccessAt
                                ? formatDateTime(item.lastAccessAt, dateLocale)
                                : t('common.modals.previewLinks.notViewedYet')}
                            </span>
                            {(item.feedbackCount || 0) > 0 && (
                              <>
                                <span aria-hidden='true'>·</span>
                                <span className='font-semibold text-studio-accent-text'>
                                  {t('workspace.reader.preview.modalTabFeedback')}:{' '}
                                  {item.feedbackCount}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {canManageLinks && isActive && (
                          <button
                            type='button'
                            onClick={() => handleRevokeLink(item.id)}
                            disabled={revokingId === item.id}
                            className='self-start sm:self-center rounded-none border border-studio-danger bg-studio-paper-pure hover:bg-studio-danger-soft text-studio-danger font-semibold text-xs px-3 py-1.5 inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-ring'
                            data-testid={`revoke-link-btn-${item.id}`}
                          >
                            {revokingId === item.id
                              ? t('common.modals.previewLinks.revokingBtn')
                              : t('common.modals.previewLinks.revokeBtn')}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'feedback' && (
          <div
            role='tabpanel'
            id={`${tabsIdPrefix}-panel-feedback`}
            aria-labelledby={`${tabsIdPrefix}-tab-feedback`}
            className='space-y-4'
          >
            {/* Filter Bar */}
            <div className='flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-studio-line-soft'>
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='text-xs font-semibold text-studio-ink-muted mr-1'>
                  {t('common.modals.previewLinks.filterStatusLabel')}
                </span>
                {(['ALL', 'New', 'Noted', 'NeedsChange'] as const).map((st) => (
                  <button
                    key={st}
                    type='button'
                    onClick={() => setFilterStatus(st)}
                    className={`px-2.5 py-1 rounded-none text-xs font-semibold border cursor-pointer focus-ring ${
                      filterStatus === st
                        ? 'bg-studio-ink text-studio-paper-pure border-studio-ink'
                        : 'bg-studio-paper-pure hover:bg-studio-hover border-studio-line-control text-studio-ink-muted hover:text-studio-ink'
                    }`}
                    data-testid={`filter-feedback-${st}`}
                  >
                    {st === 'ALL'
                      ? t('common.modals.previewLinks.filterAll')
                      : st === 'New'
                        ? t('workspace.reader.preview.modalFilterNew')
                        : st === 'Noted'
                          ? t('common.modals.previewLinks.filterNoted')
                          : t('common.modals.previewLinks.filterNeedsChange')}
                  </button>
                ))}
              </div>

              <button
                type='button'
                onClick={fetchFeedback}
                disabled={loadingFeedback}
                aria-label={t('common.modals.previewLinks.reloadFeedbackTitle')}
                title={t('common.modals.previewLinks.reloadFeedbackTitle')}
                className='size-8 rounded-none border border-studio-line-control hover:border-studio-ink inline-flex items-center justify-center text-studio-ink-muted hover:text-studio-ink cursor-pointer disabled:opacity-45 focus-ring'
              >
                <RefreshCw
                  className={`size-3.5 ${loadingFeedback ? 'animate-spin text-studio-accent' : ''}`}
                  aria-hidden='true'
                />
              </button>
            </div>

            {feedbackError !== null && (
              <Alert
                tone='danger'
                className='rounded-none'
                title={t('common.modals.previewLinks.feedbackLoadError', 'Không tải được phản hồi')}
                action={
                  <Button
                    size='sm'
                    variant='secondary'
                    className='rounded-none'
                    onClick={() => void fetchFeedback()}
                  >
                    {t('common.retry', 'Thử lại')}
                  </Button>
                }
              >
                {feedbackError}
              </Alert>
            )}

            {/* Feedback List */}
            {loadingFeedback ? (
              <div className='py-12 text-center text-studio-ink-muted flex flex-col items-center gap-2'>
                <Spinner size='md' tone='brand' />
                <span>{t('common.modals.previewLinks.loadingFeedback')}</span>
              </div>
            ) : feedbacks.length === 0 ? (
              <div className='py-10 text-center space-y-1 border-b border-studio-line-soft'>
                <p className='text-sm font-semibold text-studio-ink'>
                  {t('common.modals.previewLinks.emptyFeedbackTitle')}
                </p>
                <p className='text-xs text-studio-ink-muted'>
                  {t('common.modals.previewLinks.emptyFeedbackDesc')}
                </p>
              </div>
            ) : (
              <div className='divide-y divide-studio-line-soft border-b border-studio-line-soft'>
                {feedbacks.map((fb) => {
                  const noteValue = triageNotes[fb.id] || '';
                  const isTriaging = triagingId === fb.id;
                  const pageNum =
                    fb.pageNumber ?? (fb.pageId ? pageNumberById.get(fb.pageId) : undefined);
                  const pageText =
                    pageNum !== undefined
                      ? t('common.modals.previewLinks.pageNum', { number: pageNum })
                      : fb.pageId
                        ? t('common.modals.previewLinks.pageId', { id: fb.pageId.slice(0, 6) })
                        : null;
                  const panelNum = fb.panelNumber ?? undefined;
                  const panelText = fb.panelId
                    ? panelNum !== undefined
                      ? t('common.modals.previewLinks.panelNum', { number: panelNum })
                      : t('common.modals.previewLinks.panelNum', {
                          number: fb.panelId.slice(0, 6),
                        })
                    : null;
                  const scopeLabel = panelText
                    ? pageText
                      ? `${panelText} (${pageText})`
                      : panelText
                    : (pageText ?? t('common.modals.previewLinks.wholeChapterLower'));
                  const artworkVersion = fb.artworkVersionNumber ?? undefined;
                  const fbTone: StatusTextTone =
                    fb.status === 'New' ? 'todo' : fb.status === 'Noted' ? 'done' : 'rework';

                  return (
                    <div
                      key={fb.id}
                      className='py-4 space-y-3'
                      data-testid={`feedback-item-${fb.id}`}
                    >
                      <div className='flex items-start justify-between flex-wrap gap-2'>
                        <div className='flex flex-wrap items-center gap-2 min-w-0'>
                          <span className='px-1.5 py-0.5 border border-studio-line bg-studio-paper-warm text-studio-ink font-mono text-xs font-semibold'>
                            {scopeLabel}
                          </span>
                          <span className='font-semibold text-studio-ink break-all'>
                            {fb.reviewerName ? `${fb.reviewerName} · ` : ''}
                            {fb.recipientEmail}
                          </span>
                          {artworkVersion !== undefined && (
                            <span className='text-xs font-mono text-studio-ink-subtle'>
                              {t('common.modals.previewLinks.artworkVersion', {
                                version: artworkVersion,
                              })}
                            </span>
                          )}
                        </div>

                        <div className='flex items-center gap-3 shrink-0'>
                          <StatusText tone={fbTone} data-testid={`feedback-status-${fb.id}`}>
                            {fb.status === 'New'
                              ? t('common.modals.previewLinks.feedbackStatusNew')
                              : fb.status === 'Noted'
                                ? t('common.modals.previewLinks.feedbackStatusNoted')
                                : t('common.modals.previewLinks.feedbackStatusNeedsChange')}
                          </StatusText>
                          <span className='text-xs text-studio-ink-subtle tabular-nums'>
                            {formatDateTime(fb.createdAt, dateLocale)}
                          </span>
                        </div>
                      </div>

                      {/* Nội dung phản hồi */}
                      <p className='text-xs text-studio-ink leading-relaxed whitespace-pre-wrap break-words'>
                        {fb.message}
                      </p>

                      {/* Ghi chú triage đã có */}
                      {fb.triageNote && (
                        <p className='text-xs text-studio-ink-muted leading-relaxed'>
                          <span className='font-semibold text-studio-ink mr-1.5'>
                            {t('common.modals.previewLinks.triageNoteLabel')}
                          </span>
                          <span>{fb.triageNote}</span>
                          {fb.triagedAt && (
                            <span className='tabular-nums ml-2 text-studio-ink-subtle'>
                              · {formatDateTime(fb.triagedAt, dateLocale)}
                            </span>
                          )}
                        </p>
                      )}

                      {/* Đã thành yêu cầu sửa (ô Lưới V3): không phân loại lại được (BE trả 409) */}
                      {Boolean(fb.changeRequestId || fb.stageTaskId) && (
                        <div className='pt-1' data-testid={`feedback-cr-linked-${fb.id}`}>
                          <StatusText tone='done'>
                            {fb.stageTaskId
                              ? t('common.modals.previewLinks.crLinkedGrid')
                              : t('common.modals.previewLinks.crLinkedLegacy')}
                          </StatusText>
                        </div>
                      )}

                      {/* Triage Actions Form */}
                      {!fb.changeRequestId && !fb.stageTaskId && (
                        <div className='flex flex-col sm:flex-row items-stretch sm:items-center gap-2'>
                          <input
                            type='text'
                            value={noteValue}
                            onChange={(e) =>
                              setTriageNotes((prev) => ({ ...prev, [fb.id]: e.target.value }))
                            }
                            placeholder={
                              fb.status === 'NeedsChange'
                                ? t('common.modals.previewLinks.triagePlaceholderRequired')
                                : t('common.modals.previewLinks.triagePlaceholderOptional')
                            }
                            className={`${INPUT_CLASS} flex-1`}
                            data-testid={`triage-note-input-${fb.id}`}
                          />

                          <div className='flex flex-wrap items-center gap-2 shrink-0'>
                            <button
                              type='button'
                              disabled={isTriaging}
                              onClick={() => handleTriage(fb.id, 'Noted')}
                              className={SECONDARY_BTN_CLASS}
                              data-testid={`triage-noted-btn-${fb.id}`}
                            >
                              {t('workspace.reader.preview.modalTriageNoted')}
                            </button>

                            <button
                              type='button'
                              disabled={isTriaging || !noteValue.trim()}
                              onClick={() => handleTriage(fb.id, 'NeedsChange')}
                              className={SECONDARY_BTN_CLASS}
                              title={
                                !noteValue.trim()
                                  ? t('common.modals.previewLinks.triageNeedsChangeTitleDisabled')
                                  : t('common.modals.previewLinks.triageNeedsChangeTitleEnabled')
                              }
                              data-testid={`triage-needschange-btn-${fb.id}`}
                            >
                              {t('common.modals.previewLinks.triageNeedsChangeBtn')}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Gợi ý mở lại chương khi phản hồi là NeedsChange (chỉ chương Approved mới mở lại được) */}
                      {!fb.changeRequestId &&
                        !fb.stageTaskId &&
                        (fb.status === 'NeedsChange' || noteValue) &&
                        isApproved &&
                        onReopenChapter && (
                          <div className='border border-studio-line bg-studio-paper-warm px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2'>
                            <span className='text-xs text-studio-ink-muted'>
                              {t('common.modals.previewLinks.reopenHint')}
                            </span>
                            <button
                              type='button'
                              onClick={() =>
                                onReopenChapter(fb.triageNote || noteValue || fb.message)
                              }
                              className={SECONDARY_BTN_CLASS}
                              data-testid={`reopen-chapter-from-feedback-btn-${fb.id}`}
                            >
                              <RotateCcw className='size-3.5' aria-hidden='true' />
                              <span>{t('common.modals.previewLinks.reopenBtn')}</span>
                            </button>
                          </div>
                        )}

                      {/* 5.7: chương đã mở lại → chuyển phản hồi thành yêu cầu sửa của một việc (ô Lưới V3) */}
                      {!fb.changeRequestId &&
                        !fb.stageTaskId &&
                        fb.status === 'NeedsChange' &&
                        isInProduction && (
                          <div className='border border-studio-line bg-studio-paper-warm p-3 space-y-2'>
                            <label
                              htmlFor={`cr-assignment-${fb.id}`}
                              className='block text-xs font-semibold text-studio-ink'
                            >
                              {t('common.modals.previewLinks.assignCrLabel')}
                            </label>
                            <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
                              <select
                                id={`cr-assignment-${fb.id}`}
                                value={crAssignment[fb.id] || ''}
                                onChange={(e) =>
                                  setCrAssignment((prev) => ({ ...prev, [fb.id]: e.target.value }))
                                }
                                className={`${INPUT_CLASS} flex-1 min-w-0`}
                                data-testid={`cr-assignment-select-${fb.id}`}
                              >
                                <option value=''>
                                  {t('common.modals.previewLinks.selectTaskPlaceholder')}
                                </option>
                                {gridTaskOptions(fb).map((task) => {
                                  const waiting =
                                    task.status === 'Submitted' || task.status === 'UnderReview';
                                  const stg = taskGrid?.stages.find(
                                    (s) => s.id === task.pipelineStageId,
                                  );
                                  const pageNum = task.pageId
                                    ? pageNumberById.get(task.pageId)
                                    : undefined;
                                  const lot = task.lotId
                                    ? taskGrid?.lots.find((l) => l.id === task.lotId)
                                    : null;
                                  const stageLabel = stg
                                    ? `${stg.stageOrder}. ${stg.name}`
                                    : t('common.modals.previewLinks.stageFallback');
                                  const pageLabel = pageNum
                                    ? t('common.modals.previewLinks.pageNum', { number: pageNum })
                                    : task.pageId
                                      ? t('common.modals.previewLinks.pageId', {
                                          id: task.pageId.slice(0, 6),
                                        })
                                      : t('common.modals.previewLinks.wholeChapterLower');
                                  const rolePrefix = lot?.assignedRole
                                    ? `${lot.assignedRole} · `
                                    : '';
                                  return (
                                    <option key={task.id} value={task.id} disabled={waiting}>
                                      {t('common.modals.previewLinks.gridPrefix')} {rolePrefix}
                                      {stageLabel} · {pageLabel} (
                                      {waiting
                                        ? t('common.modals.previewLinks.waitingReview')
                                        : task.status === 'Approved'
                                          ? t('common.modals.previewLinks.approvedReopen')
                                          : task.status}
                                      )
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type='button'
                                disabled={!crAssignment[fb.id] || creatingCrId === fb.id}
                                onClick={() =>
                                  handleCreateChangeRequest(fb.id, crAssignment[fb.id])
                                }
                                className={SECONDARY_BTN_CLASS}
                                data-testid={`create-cr-from-feedback-btn-${fb.id}`}
                              >
                                {creatingCrId === fb.id && (
                                  <Spinner size='xs' className='text-current' />
                                )}
                                <span>{t('common.modals.previewLinks.createCrBtn')}</span>
                              </button>
                            </div>
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
export default PreviewLinksModal;
