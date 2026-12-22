import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  ShieldAlert,
  RotateCcw,
  AlertTriangle,
  Lightbulb,
  MessageSquare,
  Clock,
  Mail,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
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
import { Alert, Badge, Button, EmptyState, Modal, Spinner } from '@/shared/ui';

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
  const { t } = useTranslation();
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
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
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
    } catch (err: any) {
      onShowToast?.(
        t('common.modals.previewLinks.toastRevokeErrorTitle'),
        err?.response?.data?.error || t('common.modals.previewLinks.revokeErrorFallback'),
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
    } catch (err: any) {
      onShowToast?.(
        t('common.modals.previewLinks.toastTriageErrorTitle'),
        err?.response?.data?.error || t('common.modals.previewLinks.triageErrorFallback'),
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
    } catch (err: any) {
      onShowToast?.(
        t('common.modals.previewLinks.toastCrErrorTitle'),
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='xl'
      title={t('common.modals.previewLinks.modalTitle')}
      data-testid='preview-links-modal'
    >
      <div className='bg-studio-paper-pure rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl border border-studio-line-soft overflow-hidden text-xs text-studio-ink'>
        {/* Header */}
        <div className='px-6 py-4 border-b border-studio-line-soft flex items-center justify-between bg-studio-hover'>
          <div className='flex items-center gap-3'>
            <div className='w-9 h-9 rounded-xl bg-studio-accent-soft border border-studio-accent-border flex items-center justify-center text-studio-accent shadow-2xs'>
              <Share2 className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2'>
                <span className='px-2 py-0.5 rounded bg-[#171717] text-white font-mono text-xs font-bold'>
                  CF5 // PREVIEW &amp; FEEDBACK
                </span>
                <span className='text-xs text-studio-ink-subtle font-mono'>
                  {t('common.modals.previewLinks.headerSubtitle')}
                </span>
              </div>
              <h2 className='text-base font-bold text-studio-ink mt-0.5'>
                {`${t('common.modals.previewLinks.chapterHeading', { number: chapterNumber })}${chapterTitle ? `: ${chapterTitle}` : ''}`}
              </h2>
            </div>
          </div>

          <button
            type='button'
            onClick={onClose}
            className='w-8 h-8 rounded-lg hover:bg-studio-paper-pure border border-transparent hover:border-studio-line-soft flex items-center justify-center text-studio-ink-subtle hover:text-studio-ink transition-all cursor-pointer'
          >
            <X className='w-4 h-4' />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className='px-6 border-b border-studio-line-soft flex items-center gap-4 bg-studio-paper-pure font-semibold text-xs'>
          <button
            type='button'
            onClick={() => setActiveTab('links')}
            className={`py-3 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'links'
                ? 'border-studio-accent text-studio-accent'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink'
            }`}
            data-testid='tab-preview-links'
          >
            <Share2 className='w-4 h-4' />
            <span>{t('common.modals.previewLinks.tabLinks', { count: links.length })}</span>
          </button>

          <button
            type='button'
            onClick={() => {
              setActiveTab('feedback');
              void fetchFeedback();
            }}
            className={`py-3 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'feedback'
                ? 'border-studio-accent text-studio-accent'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink'
            }`}
            data-testid='tab-preview-feedback'
          >
            <MessageSquare className='w-4 h-4' />
            <span>{t('common.modals.previewLinks.tabFeedback', { count: feedbacks.length })}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className='p-6 overflow-y-auto flex-1 custom-scrollbar space-y-5'>
          {activeTab === 'links' && (
            <div className='space-y-5'>
              {/* Cảnh báo nếu chương chưa Approved */}
              {canManageLinks && !isApproved && (
                <div className='p-3.5 rounded-xl bg-studio-warning-soft border border-studio-warning-line text-studio-warning flex items-start gap-2.5'>
                  <AlertTriangle className='w-4 h-4 shrink-0 text-studio-warning mt-0.5' />
                  <div className='text-xs'>
                    <strong>{t('common.modals.previewLinks.br09NoteTitle')}</strong>{' '}
                    {t('common.modals.previewLinks.br09NoteBefore')}
                    <strong>{t('common.status.approved')}</strong>
                    {t('common.modals.previewLinks.br09NoteAfter')}
                  </div>
                </div>
              )}

              {/* Form tạo link mới (cho Producer) */}
              {canManageLinks && isApproved && (
                <form
                  onSubmit={handleCreateLink}
                  className='p-4 rounded-xl bg-studio-hover border border-studio-line-soft space-y-3'
                >
                  <div className='flex items-center gap-1.5 font-bold text-studio-ink'>
                    <Sparkles className='w-4 h-4 text-studio-accent' />
                    <span>{t('common.modals.previewLinks.createFormTitle')}</span>
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                    <div className='sm:col-span-2'>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('common.modals.previewLinks.recipientEmailLabel')}
                      </label>
                      <div className='relative'>
                        <Mail className='w-3.5 h-3.5 text-studio-ink-subtle absolute left-3 top-2.5' />
                        <input
                          type='email'
                          required
                          value={recipientEmail}
                          onChange={(e) => setRecipientEmail(e.target.value)}
                          placeholder={t('common.modals.previewLinks.recipientEmailPlaceholder')}
                          className='w-full pl-8 pr-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:outline-none focus:border-studio-accent'
                          data-testid='create-preview-email-input'
                        />
                      </div>
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('common.modals.previewLinks.expiresInHoursLabel')}
                      </label>
                      <div className='relative'>
                        <Clock className='w-3.5 h-3.5 text-studio-ink-subtle absolute left-3 top-2.5' />
                        <input
                          type='number'
                          min={1}
                          max={72}
                          value={expiresInHours}
                          onChange={(e) =>
                            setExpiresInHours(Math.min(72, parseInt(e.target.value) || 72))
                          }
                          className='w-full pl-8 pr-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs font-mono focus:outline-none focus:border-studio-accent'
                          data-testid='create-preview-hours-input'
                        />
                      </div>
                    </div>
                  </div>

                  <div className='flex justify-end pt-1'>
                    <button
                      type='submit'
                      disabled={creatingLink || !recipientEmail.trim()}
                      className='px-4 py-2 rounded-xl bg-studio-accent hover:bg-studio-accent-hover disabled:opacity-50 text-studio-accent-ink font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer'
                      data-testid='create-preview-link-btn'
                    >
                      {creatingLink ? (
                        <Spinner size='xs' className='text-current' />
                      ) : (
                        <Share2 className='w-3.5 h-3.5' />
                      )}
                      <span>{t('common.modals.previewLinks.createLinkBtn')}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Banner hiển thị link vừa tạo (Chỉ hiện MỘT lần) */}
              {createdLink && (
                <div
                  className='p-4 rounded-xl bg-studio-accent-soft/80 border border-studio-accent-border text-studio-accent-text space-y-2.5 animate-in fade-in duration-200'
                  data-testid='created-link-banner'
                >
                  <div className='flex items-center justify-between'>
                    <div className='font-bold flex items-center gap-1.5 text-studio-accent-text'>
                      <CheckCircle2 className='w-4 h-4 text-studio-accent-text' />
                      <span>{t('common.modals.previewLinks.createdBannerTitle')}</span>
                    </div>
                    <button
                      type='button'
                      onClick={() => setCreatedLink(null)}
                      className='text-studio-accent-text hover:text-studio-accent-text text-xs font-semibold underline cursor-pointer'
                    >
                      {t('common.modals.previewLinks.dismissBanner')}
                    </button>
                  </div>

                  <div className='p-2.5 bg-studio-paper-pure rounded-lg border border-studio-accent-border flex items-center justify-between gap-2'>
                    <span
                      className='font-mono text-xs text-studio-ink break-all select-all'
                      data-testid='created-preview-link-url'
                    >
                      {origin}/review/invite/{createdLink.token}
                    </span>
                    <button
                      type='button'
                      onClick={() => handleCopyLink(createdLink.token)}
                      className='px-3 py-1.5 rounded-lg bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer'
                      data-testid='copy-preview-link-btn'
                    >
                      {hasCopied ? (
                        <Check className='w-3.5 h-3.5' />
                      ) : (
                        <Copy className='w-3.5 h-3.5' />
                      )}
                      <span>
                        {hasCopied
                          ? t('common.modals.previewLinks.copiedLinkBtn')
                          : t('common.modals.previewLinks.copyLinkBtn')}
                      </span>
                    </button>
                  </div>

                  <div className='text-xs text-studio-warning bg-studio-warning-soft p-2.5 rounded-lg border border-studio-warning-line flex items-start gap-2'>
                    <AlertTriangle
                      className='w-4 h-4 shrink-0 mt-0.5 text-studio-warning'
                      aria-hidden='true'
                    />
                    <div>
                      <strong>{t('common.modals.previewLinks.securityWarningLabel')}</strong>{' '}
                      {t('common.modals.previewLinks.securityWarningText')}
                    </div>
                  </div>
                </div>
              )}

              {linksError !== null && (
                <Alert
                  tone='danger'
                  title={t(
                    'common.modals.previewLinks.linksLoadError',
                    'Không tải được danh sách link',
                  )}
                  action={
                    <Button size='sm' variant='secondary' onClick={() => void fetchLinks()}>
                      {t('common.retry', 'Thử lại')}
                    </Button>
                  }
                >
                  {linksError}
                </Alert>
              )}

              {/* Bảng danh sách liên kết đã tạo */}
              <div className='border border-studio-line-soft rounded-xl overflow-hidden'>
                <div className='p-3 bg-studio-hover border-b border-studio-line-soft flex items-center justify-between'>
                  <div className='font-bold text-xs text-studio-ink flex items-center gap-1.5'>
                    <span>{t('common.modals.previewLinks.linksTableTitle')}</span>
                  </div>
                  <button
                    type='button'
                    onClick={fetchLinks}
                    disabled={loadingLinks}
                    className='p-1 rounded hover:bg-studio-paper-pure text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer'
                    title={t('common.modals.previewLinks.reloadTitle')}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingLinks ? 'animate-spin text-studio-accent' : ''}`}
                    />
                  </button>
                </div>

                <table className='w-full text-left border-collapse text-xs'>
                  <thead className='bg-studio-hover border-b border-studio-line-soft font-mono text-xs text-studio-ink-subtle uppercase'>
                    <tr>
                      <th className='py-2.5 px-3'>{t('common.modals.previewLinks.colEmail')}</th>
                      <th className='py-2.5 px-3'>{t('common.modals.previewLinks.colStatus')}</th>
                      <th className='py-2.5 px-3'>{t('common.modals.previewLinks.colExpires')}</th>
                      <th className='py-2.5 px-3'>{t('common.modals.previewLinks.colAccess')}</th>
                      <th className='py-2.5 px-3'>
                        {t('common.modals.previewLinks.colLastAccess')}
                      </th>
                      <th className='py-2.5 px-3'>{t('common.modals.previewLinks.colFeedback')}</th>
                      <th className='py-2.5 px-3 text-right'>
                        {t('common.modals.previewLinks.colActions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {loadingLinks ? (
                      <tr>
                        <td colSpan={7} className='py-8 text-center text-studio-ink-subtle'>
                          <Spinner size='md' tone='brand' className='mx-auto mb-1' />
                          <span>{t('common.modals.previewLinks.loadingLinks')}</span>
                        </td>
                      </tr>
                    ) : links.length === 0 ? (
                      <tr>
                        <td colSpan={7} className='py-8 text-center text-studio-ink-subtle'>
                          {t('common.modals.previewLinks.emptyLinks')}
                        </td>
                      </tr>
                    ) : (
                      links.map((item) => {
                        const isExpired = new Date(item.expiresAt) < new Date();
                        const statusClass =
                          item.status === 'Active' && !isExpired
                            ? 'bg-studio-mint-soft text-studio-success border-studio-success/40'
                            : item.status === 'Revoked'
                              ? 'bg-studio-danger-soft text-studio-danger border-studio-danger/40'
                              : 'bg-studio-hover text-studio-ink-muted border-studio-line';
                        const statusLabel =
                          item.status === 'Active' && !isExpired
                            ? t('common.modals.previewLinks.statusActive')
                            : item.status === 'Revoked'
                              ? t('common.modals.previewLinks.statusRevoked')
                              : t('common.modals.previewLinks.statusExpired');

                        return (
                          <tr key={item.id} className='hover:bg-studio-hover transition-colors'>
                            <td className='py-2.5 px-3 font-medium text-studio-ink'>
                              {item.recipientEmail}
                            </td>
                            <td className='py-2.5 px-3 whitespace-nowrap'>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-xs font-mono font-bold ${statusClass}`}
                              >
                                {statusLabel}
                              </span>
                            </td>
                            <td className='py-2.5 px-3 whitespace-nowrap font-mono text-xs text-studio-ink-muted'>
                              {new Date(item.expiresAt).toLocaleString('vi-VN')}
                            </td>
                            <td className='py-2.5 px-3 font-mono text-xs text-studio-ink-muted'>
                              {item.accessCount} / {item.deniedCount}
                            </td>
                            <td className='py-2.5 px-3 font-mono text-xs text-studio-ink-subtle'>
                              {item.lastAccessAt
                                ? new Date(item.lastAccessAt).toLocaleString('vi-VN')
                                : t('common.modals.previewLinks.notViewedYet')}
                            </td>
                            <td className='py-2.5 px-3 font-mono text-xs font-bold text-studio-accent'>
                              {item.feedbackCount || 0}
                            </td>
                            <td className='py-2.5 px-3 text-right'>
                              {canManageLinks && item.status === 'Active' && !isExpired && (
                                <button
                                  type='button'
                                  onClick={() => handleRevokeLink(item.id)}
                                  disabled={revokingId === item.id}
                                  className='px-2 py-1 rounded bg-studio-danger-soft hover:bg-studio-danger-soft border border-studio-danger/40 text-studio-danger font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50'
                                  data-testid={`revoke-link-btn-${item.id}`}
                                >
                                  {revokingId === item.id
                                    ? t('common.modals.previewLinks.revokingBtn')
                                    : t('common.modals.previewLinks.revokeBtn')}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'feedback' && (
            <div className='space-y-4'>
              {/* Filter Bar */}
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-1.5'>
                  <span className='text-xs font-semibold text-studio-ink-subtle'>
                    {t('common.modals.previewLinks.filterStatusLabel')}
                  </span>
                  {(['ALL', 'New', 'Noted', 'NeedsChange'] as const).map((st) => (
                    <button
                      key={st}
                      type='button'
                      onClick={() => setFilterStatus(st)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        filterStatus === st
                          ? 'bg-[#171717] text-white border-[#171717]'
                          : 'bg-studio-paper-pure hover:bg-studio-hover border-studio-line-soft text-studio-ink-muted'
                      }`}
                      data-testid={`filter-feedback-${st}`}
                    >
                      {st === 'ALL'
                        ? t('common.modals.previewLinks.filterAll')
                        : st === 'New'
                          ? t('common.modals.previewLinks.filterNew')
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
                  className='p-1 rounded hover:bg-studio-hover text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer'
                  title={t('common.modals.previewLinks.reloadFeedbackTitle')}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingFeedback ? 'animate-spin text-studio-accent' : ''}`}
                  />
                </button>
              </div>

              {feedbackError !== null && (
                <Alert
                  tone='danger'
                  title={t(
                    'common.modals.previewLinks.feedbackLoadError',
                    'Không tải được phản hồi',
                  )}
                  action={
                    <Button size='sm' variant='secondary' onClick={() => void fetchFeedback()}>
                      {t('common.retry', 'Thử lại')}
                    </Button>
                  }
                >
                  {feedbackError}
                </Alert>
              )}

              {/* Feedback List */}
              {loadingFeedback ? (
                <div className='py-12 text-center text-studio-ink-subtle'>
                  <Spinner size='md' tone='brand' className='mx-auto mb-1' />
                  <span>{t('common.modals.previewLinks.loadingFeedback')}</span>
                </div>
              ) : feedbacks.length === 0 ? (
                <EmptyState
                  size='sm'
                  icon={<MessageSquare className='w-6 h-6' aria-hidden='true' />}
                  title={t('common.modals.previewLinks.emptyFeedbackTitle')}
                  description={t('common.modals.previewLinks.emptyFeedbackDesc')}
                />
              ) : (
                <div className='space-y-3'>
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
                      : (pageText ?? t('common.modals.previewLinks.wholeChapter'));
                    const artworkVersion = fb.artworkVersionNumber ?? undefined;

                    return (
                      <div
                        key={fb.id}
                        className='p-4 rounded-xl border border-studio-line-soft bg-studio-paper-pure space-y-3 hover:shadow-xs transition-shadow'
                        data-testid={`feedback-item-${fb.id}`}
                      >
                        <div className='flex items-center justify-between flex-wrap gap-2'>
                          <div className='flex items-center gap-2'>
                            <span className='px-2 py-0.5 rounded bg-studio-accent-soft border border-studio-accent-border text-studio-accent font-mono text-xs font-bold'>
                              {scopeLabel}
                            </span>
                            <span className='font-semibold text-studio-ink'>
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

                          <div className='flex items-center gap-2'>
                            <Badge
                              size='sm'
                              tone={
                                fb.status === 'New'
                                  ? 'warning'
                                  : fb.status === 'Noted'
                                    ? 'info'
                                    : 'danger'
                              }
                              data-testid={`feedback-status-${fb.id}`}
                            >
                              {fb.status === 'New'
                                ? t('common.modals.previewLinks.feedbackStatusNew')
                                : fb.status === 'Noted'
                                  ? t('common.modals.previewLinks.feedbackStatusNoted')
                                  : t('common.modals.previewLinks.feedbackStatusNeedsChange')}
                            </Badge>
                            <span className='text-xs text-studio-ink-subtle font-mono'>
                              {new Date(fb.createdAt).toLocaleString('vi-VN')}
                            </span>
                          </div>
                        </div>

                        {/* Nội dung phản hồi */}
                        <div className='p-3 bg-studio-hover border border-studio-line-soft rounded-lg text-xs text-studio-ink leading-relaxed'>
                          &ldquo;{fb.message}&rdquo;
                        </div>

                        {/* Ghi chú triage đã có */}
                        {fb.triageNote && (
                          <div className='text-xs text-[#555555] bg-studio-info/10 border border-studio-info/30 p-2.5 rounded-lg'>
                            <strong className='text-studio-info'>
                              {t('common.modals.previewLinks.triageNoteLabel')}
                            </strong>{' '}
                            {fb.triageNote}
                            {fb.triagedAt && (
                              <span className='text-xs text-studio-info font-mono ml-2'>
                                ({new Date(fb.triagedAt).toLocaleString('vi-VN')})
                              </span>
                            )}
                          </div>
                        )}

                        {/* Đã thành yêu cầu sửa (ô Lưới V3): không phân loại lại được (BE trả 409) */}
                        {Boolean(fb.changeRequestId || fb.stageTaskId) && (
                          <div
                            className='pt-2 border-t border-studio-line-soft flex items-center gap-1.5 text-xs text-studio-success'
                            data-testid={`feedback-cr-linked-${fb.id}`}
                          >
                            <CheckCircle2 className='w-3.5 h-3.5 text-studio-success' />
                            <span>
                              {fb.stageTaskId
                                ? t('common.modals.previewLinks.crLinkedGrid')
                                : t('common.modals.previewLinks.crLinkedLegacy')}
                            </span>
                          </div>
                        )}

                        {/* Triage Actions Form */}
                        {!fb.changeRequestId && !fb.stageTaskId && (
                          <div className='pt-2 border-t border-studio-line-soft flex flex-col sm:flex-row items-stretch sm:items-center gap-2'>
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
                              className='flex-1 px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:outline-none focus:border-studio-accent'
                              data-testid={`triage-note-input-${fb.id}`}
                            />

                            <div className='flex items-center gap-1.5 shrink-0'>
                              <button
                                type='button'
                                disabled={isTriaging}
                                onClick={() => handleTriage(fb.id, 'Noted')}
                                className='px-3 py-1.5 rounded-lg bg-studio-mint-soft hover:bg-studio-mint-soft border border-studio-success/40 text-studio-success font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50'
                                data-testid={`triage-noted-btn-${fb.id}`}
                              >
                                {t('common.modals.previewLinks.triageNotedBtn')}
                              </button>

                              <button
                                type='button'
                                disabled={isTriaging || !noteValue.trim()}
                                onClick={() => handleTriage(fb.id, 'NeedsChange')}
                                className='px-3 py-1.5 rounded-lg bg-studio-accent-soft hover:bg-studio-accent-soft border border-studio-accent-border text-studio-accent-text font-semibold text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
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
                            <div className='p-2.5 bg-studio-warning-soft border border-studio-warning-line rounded-lg flex items-center justify-between gap-3 text-studio-warning'>
                              <span className='text-xs inline-flex items-center gap-1.5'>
                                <Lightbulb
                                  className='w-3.5 h-3.5 shrink-0 text-studio-warning'
                                  aria-hidden='true'
                                />
                                <span>{t('common.modals.previewLinks.reopenHint')}</span>
                              </span>
                              <button
                                type='button'
                                onClick={() =>
                                  onReopenChapter(fb.triageNote || noteValue || fb.message)
                                }
                                className='px-3 py-1 rounded-lg bg-studio-warning hover:opacity-90 text-studio-paper-pure font-semibold text-xs flex items-center gap-1 shrink-0 transition-colors cursor-pointer shadow-2xs'
                                data-testid={`reopen-chapter-from-feedback-btn-${fb.id}`}
                              >
                                <RotateCcw className='w-3.5 h-3.5' />
                                <span>{t('common.modals.previewLinks.reopenBtn')}</span>
                              </button>
                            </div>
                          )}

                        {/* 5.7: chương đã mở lại → chuyển phản hồi thành yêu cầu sửa của một việc (ô Lưới V3) */}
                        {!fb.changeRequestId &&
                          !fb.stageTaskId &&
                          fb.status === 'NeedsChange' &&
                          isInProduction && (
                            <div className='p-2.5 bg-studio-accent-soft/70 border border-studio-accent-border rounded-lg flex flex-col sm:flex-row sm:items-center gap-2 text-studio-accent-text'>
                              <label
                                htmlFor={`cr-assignment-${fb.id}`}
                                className='text-xs shrink-0'
                              >
                                {t('common.modals.previewLinks.assignCrLabel')}
                              </label>
                              <select
                                id={`cr-assignment-${fb.id}`}
                                value={crAssignment[fb.id] || ''}
                                onChange={(e) =>
                                  setCrAssignment((prev) => ({ ...prev, [fb.id]: e.target.value }))
                                }
                                className='flex-1 min-w-0 px-2 py-1.5 bg-studio-paper-pure border border-studio-accent-border rounded-lg text-xs focus:outline-none focus:border-studio-accent'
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
                                className='px-3 py-1.5 rounded-lg bg-studio-accent hover:bg-studio-accent-hover disabled:opacity-50 text-studio-accent-ink font-semibold text-xs flex items-center gap-1 shrink-0 transition-colors cursor-pointer'
                                data-testid={`create-cr-from-feedback-btn-${fb.id}`}
                              >
                                {creatingCrId === fb.id && (
                                  <Spinner size='xs' className='text-current' />
                                )}
                                <span>{t('common.modals.previewLinks.createCrBtn')}</span>
                              </button>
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
      </div>
    </Modal>
  );
};
export default PreviewLinksModal;
