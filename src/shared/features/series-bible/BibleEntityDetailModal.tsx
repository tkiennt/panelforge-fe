import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  X,
  Lock,
  History,
  GitCommit,
  Eye,
  Layers,
  Palette,
  CheckCircle2,
  MessageSquare,
  Plus,
  RotateCcw,
  Upload,
  ArrowLeft,
  User,
  FileText,
  Edit3,
  Send,
  CornerDownRight,
  Check,
  Users,
} from 'lucide-react';
import { BibleEntity, normalizeWorkspaceRole } from '@/types';
import {
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleConceptCommentDto,
  bibleService,
} from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert, Badge, Card, Modal, Spinner } from '@/shared/ui';
import { translate, useTranslation } from '@/lib/i18n';
import { useUploadLimit } from '@/hooks/useUploadLimit';
import { BibleStubAiDraftSection } from './BibleStubAiDraftSection';
import { BibleAssigneeRow, formatDueDate } from './BibleDesignAssignment';
import {
  effectiveDesignAssignee,
  useBibleDesignQueue,
  useSeriesArtists,
} from './bibleDesignAssignee';
import { getCategoryLabel } from './bibleCategory';
import {
  SPEC_SCHEMA,
  getFieldLabel,
  getFieldPlaceholder,
  specCategoryOf,
  parseBibleDetails,
  parseArtistNoteSpecs,
  sanitizeArtistNotes,
} from './bibleSpec';
import type { BibleEntryUsageDto } from '@/services/bible.service';
import { ArtistEntryContext, ArtistEntryProgress } from './ArtistEntryPanels';
import { getBibleRevisionPreview } from './bibleRevisionPreview';
import {
  type CharacterVariant,
  getRevisionVariantLabel,
  groupRevisionsIntoVariants,
} from './revisionVariants';

export type { CharacterVariant } from './revisionVariants';

const getVariantIcon = (name?: string | null, category?: string | number) => {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('loc') || cat === '2') return '🗺️';
  if (cat.includes('prop') || cat === '3') return '🗡️';
  if (cat.includes('term') || cat.includes('lore') || cat === '4' || cat === '6') return '📜';
  if (cat.includes('style') || cat.includes('rule') || cat === '5') return '🎨';

  const lower = (name || '').toLowerCase();
  if (
    lower.includes('nhỏ') ||
    lower.includes('bé') ||
    lower.includes('child') ||
    lower.includes('kid') ||
    lower.includes('thiếu nhi')
  ) {
    return '🧒';
  }
  if (
    lower.includes('lớn') ||
    lower.includes('trưởng thành') ||
    lower.includes('adult') ||
    lower.includes('thanh niên')
  ) {
    return '🧑';
  }
  if (lower.includes('già') || lower.includes('lão') || lower.includes('old')) {
    return '🧓';
  }
  if (
    lower.includes('biến hình') ||
    lower.includes('ma hóa') ||
    lower.includes('form') ||
    lower.includes('chiến đấu') ||
    lower.includes('awakening')
  ) {
    return '⚡';
  }
  return '👤';
};

export interface DefineStubModalProps {
  isOpen: boolean;
  entity: BibleEntity | null;
  seriesId?: string;
  isWriter: boolean;
  onClose: () => void;
  onDefined: (
    entity: BibleEntity,
    defined: { description: string; subtitle: string; dto?: BibleEntryDto },
  ) => void | Promise<void>;
  onShowToast: (title: string, desc: string) => void;
}

export const DefineStubModal: React.FC<DefineStubModalProps> = ({
  isOpen,
  entity,
  seriesId,
  isWriter,
  onClose,
  onDefined,
  onShowToast,
}) => {
  const { t } = useTranslation();
  const subtitleInputId = useId();
  const descriptionInputId = useId();
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const initializedEntityIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen || !entity) {
      initializedEntityIdRef.current = null;
      return;
    }
    if (initializedEntityIdRef.current !== entity.id) {
      initializedEntityIdRef.current = entity.id;
      setSubtitle(entity.subtitle || '');
      setDescription(entity.description || '');
      setSubmitError(null);
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  }, [isOpen, entity]);

  if (!isOpen || !entity) return null;

  const runSubmit = async () => {
    if (submittingRef.current || !seriesId) return;
    const trimmedDescription = description.trim();
    if (!trimmedDescription) return;
    const trimmedSubtitle = subtitle.trim();

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const updatedDto = await bibleService.defineBibleEntry(seriesId, entity.id, {
        name: entity.name,
        description: trimmedDescription,
        subtitle: trimmedSubtitle || undefined,
      });
      await onDefined(entity, {
        description: trimmedDescription,
        subtitle: trimmedSubtitle,
        dto: updatedDto,
      });
      onShowToast(
        t('bible.defineStub.successTitle'),
        t('bible.defineStub.successDesc', { name: entity.name }),
      );
      onClose();
    } catch (err: any) {
      const message =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        t('bible.defineStub.errorDesc');
      setSubmitError(message);
      onShowToast(t('bible.defineStub.errorTitle'), message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSubmit();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      dismissible={!isSubmitting}
      size='md'
      closeLabel={t('common.actions.close')}
      data-child-modal='true'
      title={t('bible.defineStub.modalTitle')}
      description={t('bible.defineStub.modalSubtitle')}
    >
      <form onSubmit={handleSubmit} className='space-y-4'>
        <BibleStubAiDraftSection
          seriesId={seriesId}
          entryId={entity.id}
          canUseAi={isWriter}
          onApplyDraft={({ description: draftDesc, subtitle: draftSub }) => {
            setDescription(draftDesc);
            if (draftSub) setSubtitle(draftSub);
            setSubmitError(null);
          }}
        />

        <div>
          <span className='block text-xs font-semibold text-studio-ink-muted mb-1'>
            {t('bible.defineStub.nameLabel')}
          </span>
          <div
            data-testid='define-entity-name-readonly'
            className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-lg text-xs font-bold text-studio-ink-muted select-none cursor-not-allowed'
          >
            {entity.name}
          </div>
        </div>

        <div>
          <label
            htmlFor={subtitleInputId}
            className='block text-xs font-semibold text-studio-ink-muted mb-1'
          >
            {t('bible.defineStub.subtitleLabel')}
          </label>
          <input
            id={subtitleInputId}
            name='subtitle'
            type='text'
            value={subtitle}
            disabled={isSubmitting}
            onChange={(e) => setSubtitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) {
                  e.preventDefault();
                  return;
                }
                e.preventDefault();
                void runSubmit();
              }
            }}
            placeholder={t('bible.defineStub.subtitlePlaceholder')}
            data-testid='define-entity-subtitle-input'
            className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-lg text-xs text-studio-ink placeholder:text-studio-ink-subtle focus:outline-none focus:border-studio-accent disabled:opacity-60'
          />
        </div>

        <div>
          <label
            htmlFor={descriptionInputId}
            className='block text-xs font-semibold text-studio-ink-muted mb-1'
          >
            {t('bible.defineStub.descriptionLabel')}
          </label>
          <textarea
            id={descriptionInputId}
            name='description'
            rows={4}
            required
            autoFocus
            value={description}
            disabled={isSubmitting}
            onChange={(e) => {
              setDescription(e.target.value);
              if (submitError) setSubmitError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) {
                  return;
                }
                e.preventDefault();
                void runSubmit();
              }
            }}
            placeholder={t('bible.defineStub.descriptionPlaceholder')}
            data-testid='define-entity-description-input'
            className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-lg text-xs text-studio-ink placeholder:text-studio-ink-subtle focus:outline-none focus:border-studio-accent disabled:opacity-60'
          />
        </div>

        {submitError && (
          <div
            role='alert'
            data-testid='define-stub-error'
            className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800'
          >
            {submitError}
          </div>
        )}

        <div className='flex items-center justify-end gap-2 pt-3 border-t border-studio-line-soft'>
          <button
            type='button'
            disabled={isSubmitting}
            onClick={onClose}
            className='px-3.5 py-1.5 rounded-lg border border-studio-line-soft hover:bg-studio-paper-warm text-studio-ink-muted text-xs font-semibold cursor-pointer disabled:opacity-50'
          >
            {t('bible.defineStub.cancel')}
          </button>
          <button
            type='submit'
            disabled={isSubmitting || !description.trim()}
            data-testid='save-define-stub-btn'
            className='px-4 py-1.5 rounded-lg bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed'
          >
            {isSubmitting ? (
              <Spinner size='sm' tone='current' />
            ) : (
              <CheckCircle2 className='w-3.5 h-3.5' />
            )}
            <span>{isSubmitting ? t('bible.defineStub.saving') : t('bible.defineStub.save')}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};

interface BibleEntityDetailModalProps {
  entity: BibleEntity;
  rawEntry?: BibleEntryDto;
  latestSavedRevision?: BibleEntryRevisionDto | null;
  initialRevisionId?: string;
  historyRefreshKey?: number;
  isProducer: boolean;
  isArtist?: boolean;
  isWriter?: boolean;
  isEditor?: boolean;
  workspaceRole?: string | null;
  currentUserId?: string;
  canCreateDraft?: boolean;
  canEndorse?: boolean;
  canRequestRework?: boolean;
  seriesId?: string;
  onClose: () => void;
  onOpenHistory: (entity: BibleEntity) => void;
  onOpenAddRevision: (
    entity: BibleEntity,
    supersede?: BibleEntryRevisionDto | null,
    fromQueue?: boolean,
    reworkFeedback?: string,
    isResubmit?: boolean,
    isNewVariant?: boolean,
  ) => void;
  onOpenDefineStub?: (entity: BibleEntity) => void;
  onDefinedStub?: () => void;
  onRequestRework?: (entity: BibleEntity, rev: BibleEntryRevisionDto) => void;
  onConfirmCanon?: (rev: BibleEntryRevisionDto) => Promise<BibleEntryRevisionDto | void>;
  onShowToast: (title: string, desc: string) => void;
  onZoomImage: (image: { url: string; title: string }) => void;
  onDeleteRevision?: (entity: BibleEntity, rev: BibleEntryRevisionDto) => Promise<void>;
  onSubmitConceptFile?: (
    entity: BibleEntity,
    revision: BibleEntryRevisionDto | null,
    file: File,
  ) => Promise<BibleEntryRevisionDto | boolean>;
  onToggleCrowd?: (entity: BibleEntity) => void;
  onRefreshBible?: () => void;
  /** Danh sách mục của Bible để chuyển nhanh sang mục cùng danh mục ở sidebar. */
  entities?: BibleEntity[];
  onSelectEntity?: (entity: BibleEntity) => void;
  /**
   * Lưu nhanh các trường đặc tả nhập trực tiếp: tạo bản nháp mới (append-only) với
   * expectedVersionNumber = phiên bản lớn nhất người dùng đang xem. Trả về true nếu lưu thành công.
   */
  onSaveSpecFields?: (
    entity: BibleEntity,
    attributes: Record<string, unknown>,
    variantLabel: string,
    expectedVersionNumber: number,
    targetRevisionId?: string,
  ) => Promise<boolean>;
}

export const BibleEntityDetailModal: React.FC<BibleEntityDetailModalProps> = ({
  entity,
  rawEntry,
  latestSavedRevision,
  initialRevisionId,
  historyRefreshKey,
  isProducer,
  isArtist = false,
  isWriter = false,
  isEditor = false,
  workspaceRole,
  currentUserId,
  canCreateDraft = true,
  canEndorse = false,
  canRequestRework = canEndorse,
  seriesId,
  onSaveSpecFields,
  onClose,
  onOpenHistory,
  onOpenAddRevision,
  onOpenDefineStub,
  onDefinedStub,
  onRequestRework,
  onConfirmCanon,
  onShowToast,
  onZoomImage,
  onDeleteRevision,
  onSubmitConceptFile,
  onToggleCrowd,
  onRefreshBible,
}) => {
  const { t, lang } = useTranslation();
  const referenceLimit = useUploadLimit('referenceImage');
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [activeArtTab, setActiveArtTab] = useState<'turnaround' | 'action'>('turnaround');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [conceptDraft, setConceptDraft] = useState<{ file: File; target: string } | null>(null);
  const [isSubmittingConcept, setIsSubmittingConcept] = useState(false);
  const conceptFileInputRef = useRef<HTMLInputElement>(null);

  // Request Info Changes state (Editor/Producer -> Writer)
  const [isRequestInfoOpen, setIsRequestInfoOpen] = useState(false);
  const [requestInfoField, setRequestInfoField] = useState<
    'desc' | 'name' | 'subtitle' | 'attributes' | 'all'
  >('desc');
  const [requestInfoNote, setRequestInfoNote] = useState('');
  const [submittingInfoRequest, setSubmittingInfoRequest] = useState(false);

  // Concept Review: Versions & Comments State (BIB-10 FE)
  const [selectedConceptEventId, setSelectedConceptEventId] = useState<string | null>(null);
  const [conceptComments, setConceptComments] = useState<BibleConceptCommentDto[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newCommentText, setNewCommentText] = useState('');
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  // Revisions & design variants state
  const entryRevisions = [rawEntry?.effectiveRevision, rawEntry?.pendingReviewRevision].filter(
    (revision): revision is BibleEntryRevisionDto => Boolean(revision),
  );
  const openingRevision = entryRevisions.find((revision) => revision.id === initialRevisionId);
  const appliedInitialRevision = useRef(openingRevision?.id);
  const [allRevisions, setAllRevisions] = useState<BibleEntryRevisionDto[]>(() => {
    return latestSavedRevision && latestSavedRevision.bibleEntryId === entity.id
      ? [latestSavedRevision]
      : [];
  });
  const [isLocking, setIsLocking] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(() => {
    return latestSavedRevision && latestSavedRevision.bibleEntryId === entity.id
      ? latestSavedRevision.id
      : (openingRevision?.id ?? null);
  });
  const [selectedVariantKey, setSelectedVariantKey] = useState<string>(() => {
    if (latestSavedRevision && latestSavedRevision.bibleEntryId === entity.id) {
      return `variant-${getRevisionVariantLabel(latestSavedRevision)
        .toLocaleLowerCase()
        .replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    }
    return openingRevision ? groupRevisionsIntoVariants([openingRevision])[0].variantKey : '';
  });

  useEffect(() => {
    if (latestSavedRevision && latestSavedRevision.bibleEntryId === entity.id) {
      setAllRevisions((prev) => {
        const filtered = prev.filter((r) => r.id !== latestSavedRevision.id);
        return [latestSavedRevision, ...filtered];
      });
      setSelectedVersionId(latestSavedRevision.id);
      setSelectedVariantKey(
        `variant-${getRevisionVariantLabel(latestSavedRevision)
          .toLocaleLowerCase()
          .replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      );
    }
  }, [latestSavedRevision, entity.id]);

  // User workspace role detection
  const currentRole = useMemo(() => {
    if (workspaceRole !== undefined) return normalizeWorkspaceRole(workspaceRole);
    try {
      const rawWs = localStorage.getItem('activeWorkspace');
      const ws = rawWs ? JSON.parse(rawWs) : null;
      return (
        normalizeWorkspaceRole(ws?.currentUserRole || ws?.role || ws?.userRole) ||
        normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      );
    } catch {
      return null;
    }
  }, [workspaceRole]);

  const isProducerUser = isProducer || currentRole === 'PRODUCER';
  const isArtistUser = isArtist || currentRole === 'ARTIST';
  const isEditorUser = isEditor || currentRole === 'EDITOR' || (!isProducerUser && canEndorse);
  const isWriterUser =
    Boolean(isWriter) ||
    currentRole === 'WRITER' ||
    (!isProducerUser && canCreateDraft && !isArtistUser && !isEditorUser);

  const effectiveCanCreateDraft = canCreateDraft || isWriterUser;
  // Khớp quyền ở server: Writer, Editor tạo nhận xét; Artist chỉ trả lời.
  const canComment = isWriterUser || isEditorUser;
  const canReply = canComment || isArtistUser;
  const [localDefinedForId, setLocalDefinedForId] = useState<string | null>(null);
  const [isLocalDefineOpen, setIsLocalDefineOpen] = useState(false);
  const [cancelingReplacementId, setCancelingReplacementId] = useState<string | null>(null);

  const handleCancelReplacement = async (rev: BibleEntryRevisionDto) => {
    if (!seriesId) return;
    setCancelingReplacementId(rev.id);
    try {
      await bibleService.cancelReplacement(seriesId, rev.id);
      setAllRevisions((prev) => prev.filter((r) => r.id !== rev.id));
      setSelectedVersionId(null);
      onRefreshBible?.();
      onShowToast(
        t('bible.detailModal.cancelReplacementSuccessTitle', 'Đã huỷ bản thay thế'),
        `v${rev.versionNumber}`,
      );
    } catch (err: any) {
      onShowToast(
        t('bible.detailModal.cancelReplacementErrorTitle', 'Không thể huỷ bản thay thế'),
        err?.message || '',
      );
    } finally {
      setCancelingReplacementId(null);
    }
  };
  const isStubEntity =
    localDefinedForId !== entity.id && Boolean(entity.isStub ?? rawEntry?.isStub);
  const canDefineStub = isStubEntity && isWriterUser && canCreateDraft;

  useEffect(() => {
    if (!seriesId || !entity.id) return;
    let active = true;
    bibleService
      .getEntryHistory(seriesId, entity.id)
      .then((revs) => {
        if (active && revs && revs.length > 0) {
          setAllRevisions(revs);
          const initialRevision =
            initialRevisionId && appliedInitialRevision.current !== initialRevisionId
              ? revs.find((revision) => revision.id === initialRevisionId)
              : null;
          if (initialRevision) {
            appliedInitialRevision.current = initialRevision.id;
            setSelectedVersionId(initialRevision.id);
            setSelectedVariantKey(
              `variant-${getRevisionVariantLabel(initialRevision)
                .toLocaleLowerCase()
                .replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            );
          }
        }
      })
      .catch((err) => {
        console.warn('Cannot fetch full revision history for entity:', err);
      });
    return () => {
      active = false;
    };
  }, [
    seriesId,
    entity.id,
    rawEntry?.effectiveRevision?.id,
    rawEntry?.effectiveRevision?.versionNumber,
    initialRevisionId,
    historyRefreshKey,
  ]);

  // Sidebar: chương nào trong kịch bản dùng mục này (cùng quy tắc Gate 1, BR-21)
  const [usages, setUsages] = useState<BibleEntryUsageDto[] | null | 'error'>(null);
  useEffect(() => {
    if (!seriesId || !entity.id) return;
    let active = true;
    setUsages(null);
    bibleService
      .getEntryUsages(seriesId, entity.id)
      .then((list) => active && setUsages(list || []))
      .catch(() => active && setUsages('error'));
    return () => {
      active = false;
    };
  }, [seriesId, entity.id]);

  const variants = useMemo(() => {
    const fallback = rawEntry?.effectiveRevision || null;
    const pending = rawEntry?.pendingReviewRevision;
    return groupRevisionsIntoVariants(
      pending ? [...allRevisions, pending] : allRevisions,
      fallback,
    );
  }, [allRevisions, rawEntry?.effectiveRevision, rawEntry?.pendingReviewRevision]);

  useEffect(() => {
    if (
      variants.length > 0 &&
      (!selectedVariantKey ||
        !variants.some((variant) => variant.variantKey === selectedVariantKey))
    ) {
      const eff = rawEntry?.effectiveRevision;
      const matching = eff
        ? variants.find((variant) => variant.revisions.some((revision) => revision.id === eff.id))
        : null;
      setSelectedVariantKey(
        matching ? matching.variantKey : variants[variants.length - 1].variantKey,
      );
    }
  }, [variants, rawEntry?.effectiveRevision, selectedVariantKey]);

  const activeVariant = useMemo(() => {
    return variants.find((variant) => variant.variantKey === selectedVariantKey) || variants[0];
  }, [variants, selectedVariantKey]);

  const activeRevision = useMemo(() => {
    if (selectedVersionId && activeVariant?.revisions) {
      const found = activeVariant.revisions.find((r) => r.id === selectedVersionId);
      if (found) return found;
    }
    const effective = rawEntry?.effectiveRevision;
    const currentEffective = activeVariant?.revisions.find(
      (revision) => revision.id === effective?.id,
    );
    return currentEffective ?? activeVariant?.latestRevision ?? effective ?? null;
  }, [selectedVersionId, activeVariant, rawEntry?.effectiveRevision]);

  const conceptVersions = useMemo(
    () => (activeRevision?.events ?? []).filter((event) => event.type === 'ConceptSubmitted'),
    [activeRevision?.events],
  );
  const currentConceptId = activeRevision?.currentConceptEventId ?? conceptVersions.at(-1)?.id;
  const currentConcept = conceptVersions.find((event) => event.id === currentConceptId);
  const viewedConcept = conceptVersions.find((event) => event.id === selectedConceptEventId);
  const isHistoricalConcept = Boolean(viewedConcept && viewedConcept.id !== currentConceptId);
  const conceptTarget = `${entity.id}:${activeVariant?.variantKey ?? ''}:${activeRevision?.id ?? ''}`;
  const conceptFile = conceptDraft?.target === conceptTarget ? conceptDraft.file : null;
  const currentConceptTarget = useRef(conceptTarget);
  useEffect(() => {
    currentConceptTarget.current = conceptTarget;
    setConceptDraft((current) => (current?.target === conceptTarget ? current : null));
    setSelectedConceptEventId(null);
    if (conceptFileInputRef.current) conceptFileInputRef.current.value = '';
  }, [conceptTarget]);

  // TASK-44.7: người vẽ được giao (cả mục / từng thời kỳ). Editor giao, Artist khác người được giao bị chặn nộp.
  const canAssignDesign = isEditorUser && !isProducerUser && Boolean(seriesId);
  const { artists: seriesArtists, nameOf: artistNameOf } = useSeriesArtists(
    seriesId,
    canAssignDesign || isArtistUser || isEditorUser,
  );
  const [entryAssignment, setEntryAssignment] = useState<{
    assignedArtistUserId: string | null;
    assignmentDueDate: string | null;
  } | null>(null);
  useEffect(() => setEntryAssignment(null), [entity.id, rawEntry?.assignedArtistUserId]);
  const entryAssignee = entryAssignment ?? {
    assignedArtistUserId: rawEntry?.assignedArtistUserId ?? null,
    assignmentDueDate: rawEntry?.assignmentDueDate ?? null,
  };
  const designAssignee = effectiveDesignAssignee(entryAssignee, activeRevision);
  // TASK-44.8 (Q-c): hạn chương đang chờ để Editor tham khảo cạnh ô hạn vẽ.
  const designQueue = useBibleDesignQueue(seriesId, canAssignDesign);
  const entryQueueItems = designQueue.filter((item) => item.entryId === entity.id);
  const eraQueueItems = entryQueueItems.filter((item) => item.revisionId === activeRevision?.id);
  const designAssigneeName = designAssignee
    ? (artistNameOf(designAssignee.userId) ?? t('bible.assignDesign.unassigned'))
    : null;
  const artistBlockedReason =
    isArtistUser && designAssignee && currentUserId && designAssignee.userId !== currentUserId
      ? t('bible.assignDesign.notAssignee', { name: designAssigneeName ?? '' })
      : null;

  const handleAssignDesign = async (
    revisionId: string | null,
    artistUserId: string | null,
    dueDate: string | null,
  ) => {
    if (!seriesId) return;
    try {
      const [result] = await bibleService.assignDesign(seriesId, [
        { entryId: entity.id, revisionId, artistUserId, dueDate },
      ]);
      const next = {
        assignedArtistUserId: result?.assignedArtistUserId ?? artistUserId,
        assignmentDueDate: result?.assignmentDueDate ?? (artistUserId ? dueDate : null),
      };
      if (revisionId) {
        setAllRevisions((prev) => {
          const base = prev.some((r) => r.id === revisionId)
            ? prev
            : activeRevision
              ? [activeRevision, ...prev]
              : prev;
          return base.map((r) => (r.id === revisionId ? { ...r, ...next } : r));
        });
      } else {
        setEntryAssignment(next);
      }
      onShowToast(t('bible.assignDesign.success'), entity.name);
      onRefreshBible?.();
    } catch (error) {
      onShowToast(
        t('errors.services.bible.assignDesignFailed'),
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  const selectConceptFile = useCallback(
    (file?: File | null) => {
      if (!file || isSubmittingConcept) return;
      if (artistBlockedReason) {
        onShowToast(t('bible.assignDesign.title'), artistBlockedReason);
        return;
      }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        onShowToast(
          t('bible.detailModal.invalidImageTitle', 'Tệp không hợp lệ'),
          t('bible.detailModal.invalidImageDesc', 'Chỉ hỗ trợ PNG, JPG hoặc WebP.'),
        );
        return;
      }
      if (file.size > referenceLimit.maxBytes) {
        onShowToast(
          t('bible.detailModal.invalidImageTitle', 'Tệp không hợp lệ'),
          t('bible.detailModal.imageTooLargeDesc', { max: referenceLimit.maxMb }),
        );
        return;
      }
      setSelectedConceptEventId(null);
      setConceptDraft({ file, target: conceptTarget });
    },
    [
      artistBlockedReason,
      conceptTarget,
      isSubmittingConcept,
      onShowToast,
      referenceLimit.maxBytes,
      referenceLimit.maxMb,
      t,
    ],
  );

  const clearConceptFile = () => {
    setConceptDraft(null);
    if (conceptFileInputRef.current) conceptFileInputRef.current.value = '';
  };

  const handleSubmitConceptFile = async () => {
    if (!conceptFile || !onSubmitConceptFile) return;
    setIsSubmittingConcept(true);
    try {
      const submitted = await onSubmitConceptFile(entity, activeRevision, conceptFile);
      if (submitted) {
        if (typeof submitted === 'object' && submitted.id) {
          setAllRevisions((current) => [
            submitted,
            ...current.filter((revision) => revision.id !== submitted.id),
          ]);
          if (currentConceptTarget.current === conceptTarget) {
            setSelectedVersionId(submitted.id);
            setSelectedVariantKey(groupRevisionsIntoVariants([submitted])[0].variantKey);
          }
        }
        if (currentConceptTarget.current === conceptTarget) clearConceptFile();
      }
    } finally {
      setIsSubmittingConcept(false);
    }
  };

  // Turnaround / Character Sheet Gallery Active View State
  const initialUrl = entity.imageUrl || (entity.gallery?.[0]?.url ?? '');
  const initialTitle = entity.imageUrl
    ? entity.name
    : entity.gallery?.[0]?.label
      ? `${entity.name} - ${entity.gallery[0].label}`
      : entity.name;
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>(initialUrl);
  const [selectedImageTitle, setSelectedImageTitle] = useState<string>(initialTitle);
  const [conceptPreview, setConceptPreview] = useState<{ file: File; url: string } | null>(null);

  useEffect(() => {
    if (!conceptFile) {
      setConceptPreview(null);
      return;
    }

    const reader = new FileReader();
    reader.onload = () =>
      setConceptPreview({ file: conceptFile, url: String(reader.result || '') });
    reader.readAsDataURL(conceptFile);
    return () => reader.abort();
  }, [conceptFile]);

  const savedArtworkUrl = isHistoricalConcept
    ? (viewedConcept?.imageUrl ?? '')
    : viewedConcept?.imageUrl || selectedImageUrl;
  const artworkImageUrl = conceptFile
    ? conceptPreview?.file === conceptFile
      ? conceptPreview?.url
      : ''
    : savedArtworkUrl;
  const artworkImageTitle = conceptFile?.name || selectedImageTitle;
  const showArtworkGallery =
    !conceptFile &&
    !isHistoricalConcept &&
    (!activeRevision || activeRevision.id === rawEntry?.effectiveRevision?.id);
  const viewedConceptNumber =
    !conceptFile &&
    (viewedConcept
      ? (viewedConcept.conceptVersionNumber ?? conceptVersions.indexOf(viewedConcept) + 1)
      : activeRevision?.currentConceptVersionNumber);
  const revisionPreview = useMemo(
    () =>
      rawEntry && activeRevision && selectedVersionId
        ? getBibleRevisionPreview(rawEntry, activeRevision)
        : null,
    [activeRevision, rawEntry, selectedVersionId],
  );

  useEffect(() => {
    const showCanonDto =
      !selectedVersionId && activeRevision?.id === rawEntry?.effectiveRevision?.id;
    let img = showCanonDto
      ? currentConcept?.imageUrl ||
        activeRevision?.conceptImageUrl ||
        activeRevision?.referenceImageUrl ||
        entity.imageUrl
      : currentConcept?.imageUrl ||
        activeRevision?.conceptImageUrl ||
        activeRevision?.referenceImageUrl;
    if (!img && !showCanonDto && activeRevision?.snapshotJson) {
      try {
        const snap = JSON.parse(activeRevision.snapshotJson);
        img =
          snap.ConceptImageUrl ||
          snap.conceptImageUrl ||
          snap.ReferenceImageUrl ||
          snap.referenceImageUrl;
      } catch {
        // ignore
      }
    }
    if (img) {
      setSelectedImageUrl(img);
      setSelectedImageTitle(
        showCanonDto
          ? entity.name
          : `${entity.name} - ${activeVariant?.variantLabel || 'Bản vẽ tạo hình'}`,
      );
    } else if (activeRevision && rawEntry && activeRevision.id !== rawEntry.effectiveRevision?.id) {
      setSelectedImageUrl('');
      setSelectedImageTitle(entity.name);
    } else {
      setSelectedImageUrl(entity.imageUrl || (entity.gallery?.[0]?.url ?? ''));
      setSelectedImageTitle(
        entity.imageUrl
          ? entity.name
          : entity.gallery?.[0]?.label
            ? `${entity.name} - ${entity.gallery[0].label}`
            : entity.name,
      );
    }
  }, [
    activeRevision,
    activeVariant?.variantLabel,
    currentConcept?.imageUrl,
    entity.imageUrl,
    entity.gallery,
    entity.name,
    rawEntry?.effectiveRevision?.id,
    selectedVersionId,
  ]);

  const fetchComments = async () => {
    if (!seriesId || !entity.id || !activeRevision?.id) {
      setConceptComments([]);
      return;
    }
    setLoadingComments(true);
    try {
      const comments = await bibleService.getConceptComments(
        seriesId,
        entity.id,
        activeRevision.id,
      );
      setConceptComments(comments || []);
    } catch {
      setConceptComments([]);
    } finally {
      setLoadingComments(false);
    }
  };

  useEffect(() => {
    void fetchComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesId, entity.id, activeRevision?.id]);

  const handleCreateComment = async () => {
    if (!canComment || !seriesId || !entity.id || !activeRevision?.id || !newCommentText.trim())
      return;
    setSubmittingComment(true);
    try {
      await bibleService.createConceptComment(seriesId, entity.id, activeRevision.id, {
        body: newCommentText.trim(),
        conceptEventId: viewedConcept?.id ?? currentConceptId ?? undefined,
      });
      setNewCommentText('');
      await fetchComments();
      onShowToast(t('bible.detailModal.commentSuccess'), t('bible.detailModal.commentSuccessDesc'));
    } catch (err: any) {
      onShowToast(
        t('bible.detailModal.commentError'),
        err.message || t('bible.detailModal.commentError'),
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleReplyComment = async (parentCommentId: string) => {
    const text = replyTextMap[parentCommentId]?.trim();
    if (!canReply || !seriesId || !entity.id || !activeRevision?.id || !text) return;
    setSubmittingComment(true);
    try {
      await bibleService.replyConceptComment(
        seriesId,
        entity.id,
        activeRevision.id,
        parentCommentId,
        { body: text },
      );
      setReplyTextMap((prev) => ({ ...prev, [parentCommentId]: '' }));
      setActiveReplyId(null);
      await fetchComments();
      onShowToast(t('bible.detailModal.replySuccess'), t('bible.detailModal.replySuccessDesc'));
    } catch (err: any) {
      onShowToast(
        t('bible.detailModal.replyError'),
        err.message || t('bible.detailModal.replyError'),
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleResolveComment = async (commentId: string, currentResolved: boolean) => {
    if (!seriesId || !entity.id || !activeRevision?.id) return;
    try {
      await bibleService.resolveConceptComment(
        seriesId,
        entity.id,
        activeRevision.id,
        commentId,
        !currentResolved,
      );
      await fetchComments();
      onShowToast(
        !currentResolved
          ? t('bible.detailModal.resolveComment')
          : t('bible.detailModal.reopenComment'),
        '',
      );
    } catch (err: any) {
      onShowToast(
        t('bible.detailModal.updateCommentError'),
        err.message || t('bible.detailModal.updateCommentErrorDesc'),
      );
    }
  };

  // Visual Diff: Previous Revision & Before/After Image Resolution
  const previousRevision = useMemo(() => {
    if (!activeVariant?.revisions || activeVariant.revisions.length <= 1) return null;
    const sorted = [...activeVariant.revisions].sort(
      (a, b) => (b.versionNumber || 0) - (a.versionNumber || 0),
    );
    const currentIndex = sorted.findIndex((r) => r.id === activeRevision?.id);
    if (currentIndex >= 0 && currentIndex < sorted.length - 1) {
      return sorted[currentIndex + 1];
    }
    return sorted[sorted.length - 1].id !== activeRevision?.id ? sorted[sorted.length - 1] : null;
  }, [activeVariant?.revisions, activeRevision?.id]);

  const beforeImageUrl = useMemo(() => {
    let prevImg = previousRevision?.conceptImageUrl || previousRevision?.referenceImageUrl;
    if (!prevImg && previousRevision?.snapshotJson) {
      try {
        const snap = JSON.parse(previousRevision.snapshotJson);
        prevImg =
          snap.ConceptImageUrl ||
          snap.conceptImageUrl ||
          snap.ReferenceImageUrl ||
          snap.referenceImageUrl;
      } catch {
        // ignore
      }
    }
    if (prevImg) return prevImg;
    if (entity.gallery?.[0]?.url && entity.gallery[0].url !== selectedImageUrl) {
      return entity.gallery[0].url;
    }
    return selectedImageUrl;
  }, [previousRevision, entity.gallery, selectedImageUrl]);

  const beforeVersionLabel = useMemo(() => {
    if (previousRevision) {
      return `v${previousRevision.versionNumber} (${previousRevision.reviewStatus || t('bible.detailModal.reviewStatusBefore', 'Trước')})`;
    }
    if (entity.gallery?.[0]?.url && entity.gallery[0].url !== selectedImageUrl) {
      return t('bible.detailModal.beforeDraft', 'Bản phác thảo (Before)');
    }
    return t('bible.detailModal.beforeDraft', 'Bản phác thảo (Before)');
  }, [previousRevision, entity.gallery, selectedImageUrl, t]);

  const afterVersionLabel = useMemo(() => {
    if (activeRevision) {
      return `v${activeRevision.versionNumber}${t('bible.detailModal.currentLabel', ' (Hiện tại)')}`;
    }
    return t('bible.detailModal.afterFinal', 'Bản hoàn thiện (After)');
  }, [activeRevision, t]);

  // Entity Category detection
  const normalizedCategory = useMemo(
    () => specCategoryOf(entity, rawEntry?.category),
    [entity, rawEntry?.category],
  );

  const isCharacter = normalizedCategory === 'character';
  const isLocation = normalizedCategory === 'location';
  const isProp = normalizedCategory === 'prop';
  const isVisualDesign = isCharacter || isLocation || isProp;
  const isTerminology = normalizedCategory === 'terminology';
  const isStyleRule = normalizedCategory === 'style';

  // Variant attributes parsing (No hardcoded mock defaults)
  const variantAttributes = useMemo(() => {
    let parsed: Record<string, any> = {};
    if (activeRevision?.snapshotJson) {
      try {
        const snap = JSON.parse(activeRevision.snapshotJson);
        parsed = snap.Attributes || snap.attributes || {};
        if (!parsed || Object.keys(parsed).length === 0) {
          if (snap.DetailsJson || snap.detailsJson) {
            const inner = JSON.parse(snap.DetailsJson || snap.detailsJson);
            parsed = inner.attributes || inner.Attributes || {};
          }
        }
      } catch {
        // ignore
      }
    }
    let rawDetailsObj: Record<string, any> = {};
    if (rawEntry?.detailsJson) {
      try {
        const details = JSON.parse(rawEntry.detailsJson);
        rawDetailsObj = details.attributes || details.Attributes || details || {};
      } catch {
        // ignore
      }
    }
    const parsedBibleDetails = parseBibleDetails(
      rawEntry?.detailsJson || activeRevision?.snapshotJson,
      { ...(entity.attributes || {}), ...rawDetailsObj, ...parsed },
    );
    const combined: Record<string, any> = {
      ...(entity.attributes || {}),
      ...rawDetailsObj,
      ...parsed,
      ...(activeRevision?.age ? { age: activeRevision.age } : {}),
      ...(activeRevision?.artistNotes ? { artistNotes: activeRevision.artistNotes } : {}),
      ...(parsedBibleDetails.age ? { age: parsedBibleDetails.age } : {}),
      ...(parsedBibleDetails.artistNotes ? { artistNotes: parsedBibleDetails.artistNotes } : {}),
    };
    if (revisionPreview && activeRevision?.id !== rawEntry?.effectiveRevision?.id) {
      combined.age = revisionPreview.age ?? '';
      combined.artistNotes = revisionPreview.artistNotes ?? '';
    }
    if (combined.artistNotes) {
      combined.artistNotes = sanitizeArtistNotes(combined.artistNotes);
    }

    return {
      raw: combined as Record<string, unknown>,
      // Character fields (No 17 tuổi or 178 cm fallbacks!)
      age: combined.age || combined['tuổi'] || combined['độ tuổi'] || '',
      height: combined.height || combined['chiều cao'] || combined['vóc dáng'] || '',
      appearance:
        combined.appearance ||
        combined.traits ||
        combined['đặc điểm'] ||
        combined['ngoại hình'] ||
        (isCharacter ? entity.description : '') ||
        '',
      mood: combined.mood || combined['bảng màu'] || '',
      costume: combined.costume || combined['trang phục'] || '',

      // Location fields
      environmentType:
        combined.environmentType ||
        combined.type ||
        combined['loại bối cảnh'] ||
        combined['địa hình'] ||
        entity.subtitle ||
        '',
      scale: combined.scale || combined['quy mô'] || combined['kích thước'] || '',
      atmosphere:
        combined.atmosphere ||
        combined.lighting ||
        combined['khí hậu'] ||
        combined['ánh sáng'] ||
        combined.mood ||
        '',
      architecture:
        combined.architecture ||
        combined['kiến trúc'] ||
        (isLocation ? entity.description : '') ||
        '',

      // Prop fields
      propType:
        combined.propType ||
        combined.type ||
        combined['loại đạo cụ'] ||
        combined['phân loại'] ||
        entity.subtitle ||
        '',
      sizeWeight:
        combined.sizeWeight ||
        combined.size ||
        combined['kích thước'] ||
        combined['trọng lượng'] ||
        '',
      material: combined.material || combined['chất liệu'] || combined['nguồn gốc'] || '',
      functionality:
        combined.functionality ||
        combined['công năng'] ||
        combined['cơ chế'] ||
        (isProp ? entity.description : '') ||
        '',

      // Terminology fields
      termType:
        combined.termType ||
        combined.type ||
        combined['lĩnh vực'] ||
        combined['phân loại'] ||
        entity.subtitle ||
        '',
      origin: combined.origin || combined['nguồn gốc'] || combined['xuất xứ'] || '',
      rules:
        combined.rules ||
        combined['quy luật'] ||
        combined['nguyên lý'] ||
        (isTerminology ? entity.description : '') ||
        '',
      plotImpact: combined.plotImpact || combined['tác động'] || combined['vai trò'] || '',

      // Style fields
      strictness: rawEntry?.strictCheck
        ? t('bible.detailModal.strictCheck', 'Khắt khe (Strict Check)')
        : t('bible.detailModal.standardCheck', 'Tiêu chuẩn'),
      colorPalette: combined.colorPalette || combined.palette || combined['bảng màu'] || '',
      lineArtRules:
        combined.lineArtRules ||
        combined['nét vẽ'] ||
        combined['quy chuẩn'] ||
        (isStyleRule ? entity.description : '') ||
        '',
      negativeConstraints:
        entity.negativeConstraints?.join(', ') ||
        combined.negativeConstraints ||
        combined['cấm kỵ'] ||
        '',
    };
  }, [
    activeRevision,
    entity,
    rawEntry,
    revisionPreview,
    isCharacter,
    isLocation,
    isProp,
    isTerminology,
    isStyleRule,
    t,
  ]);

  const card1Title = useMemo(() => {
    const variant = activeVariant?.variantLabel || t('bible.detailModal.defaultVariant');
    if (isVisualDesign || isArtistUser) return t('bible.detailModal.writerNotesTitle');
    if (isLocation) return t('bible.detailModal.card1TitleLocation', { variant });
    if (isProp) return t('bible.detailModal.card1TitleProp', { variant });
    if (isTerminology) return t('bible.detailModal.card1TitleTerminology', { variant });
    if (isStyleRule) return t('bible.detailModal.card1TitleStyle', { variant });
    return t('bible.detailModal.card1TitleCharacter', { variant });
  }, [
    isVisualDesign,
    isArtistUser,
    isLocation,
    isProp,
    isTerminology,
    isStyleRule,
    activeVariant,
    t,
  ]);

  const visualCardInfo = useMemo(() => {
    if (isLocation) {
      return {
        title: t('bible.detailModal.visualLocTitle'),
        badge: t('bible.detailModal.visualLocBadge'),
        subtitle: t('bible.detailModal.visualLocSubtitle'),
        tab1: t('bible.detailModal.visualLocTab1'),
        tab2: t('bible.detailModal.visualLocTab2'),
        emptyWriterPrompt: t('bible.detailModal.visualLocEmptyWriter'),
        emptyArtistPrompt: t('bible.detailModal.visualLocEmptyArtist'),
      };
    }
    if (isProp) {
      return {
        title: t('bible.detailModal.visualPropTitle'),
        badge: t('bible.detailModal.visualPropBadge'),
        subtitle: t('bible.detailModal.visualPropSubtitle'),
        tab1: t('bible.detailModal.visualPropTab1'),
        tab2: t('bible.detailModal.visualPropTab2'),
        emptyWriterPrompt: t('bible.detailModal.visualPropEmptyWriter'),
        emptyArtistPrompt: t('bible.detailModal.visualPropEmptyArtist'),
      };
    }
    if (isTerminology) {
      return {
        title: t('bible.detailModal.visualTermTitle'),
        badge: t('bible.detailModal.visualTermBadge'),
        subtitle: t('bible.detailModal.visualTermSubtitle'),
        tab1: t('bible.detailModal.visualTermTab1'),
        tab2: t('bible.detailModal.visualTermTab2'),
        emptyWriterPrompt: t('bible.detailModal.visualTermEmptyWriter'),
        emptyArtistPrompt: t('bible.detailModal.visualTermEmptyArtist'),
      };
    }
    if (isStyleRule) {
      return {
        title: t('bible.detailModal.visualStyleTitle'),
        badge: t('bible.detailModal.visualStyleBadge'),
        subtitle: t('bible.detailModal.visualStyleSubtitle'),
        tab1: t('bible.detailModal.visualStyleTab1'),
        tab2: t('bible.detailModal.visualStyleTab2'),
        emptyWriterPrompt: t('bible.detailModal.visualStyleEmptyWriter'),
        emptyArtistPrompt: t('bible.detailModal.visualStyleEmptyArtist'),
      };
    }
    return {
      title: t('bible.detailModal.visualCharTitle'),
      badge: t('bible.detailModal.visualCharBadge'),
      subtitle: t('bible.detailModal.visualCharSubtitle'),
      tab1: t('bible.detailModal.visualCharTab1'),
      tab2: t('bible.detailModal.visualCharTab2'),
      emptyWriterPrompt: t('bible.detailModal.visualCharEmptyWriter'),
      emptyArtistPrompt: t('bible.detailModal.visualCharEmptyArtist'),
    };
  }, [isLocation, isProp, isTerminology, isStyleRule, t]);

  // Dynamic Audit logs for SHA-256 Provenance & Revision Events
  const auditLogs = useMemo(() => {
    const list: Array<{ time: string; actor: string; action: string; hash: string }> = [];

    // Prioritize real chronological events from activeRevision.events if available
    if (activeRevision?.events && activeRevision.events.length > 0) {
      activeRevision.events.forEach((evt) => {
        let actionDesc = '';
        let actorDesc = t('bible.detailModal.actorSystem');
        switch (evt.type) {
          case 'Created':
            actorDesc = t('bible.detailModal.actorCreator');
            actionDesc = t('bible.detailModal.actionCreated', {
              version: activeRevision.versionNumber,
            });
            break;
          case 'ConceptSubmitted':
            actorDesc = t('bible.detailModal.actorArtist');
            actionDesc = `${t('bible.detailModal.actionConceptSubmitted')}${evt.comment ? `: "${evt.comment}"` : ''}`;
            break;
          case 'ReworkRequested':
            actorDesc = t('bible.detailModal.actorWriterEditor');
            actionDesc = `${t('bible.detailModal.actionReworkRequested')}${evt.comment ? `: "${evt.comment}"` : ''}`;
            break;
          case 'Endorsed':
            actorDesc = t('bible.detailModal.actorEditor');
            actionDesc = t('bible.detailModal.actionEndorsed');
            break;
          case 'Locked':
            actorDesc = t('bible.detailModal.actorEditor');
            actionDesc = t('bible.detailModal.actionLocked', {
              target: activeRevision.stageName || entity.name,
            });
            break;
          case 'Superseded':
            actorDesc = t('bible.detailModal.actorSystem');
            actionDesc = `${t('bible.detailModal.actionSuperseded')}${evt.comment ? `: "${evt.comment}"` : ''}`;
            break;
          case 'DraftOverwritten':
            actorDesc = t('bible.detailModal.actorWriterEditor');
            actionDesc = t('bible.detailModal.actionDraftOverwritten');
            break;
          default:
            actionDesc = t('bible.detailModal.actionDefaultEvent', { type: evt.type });
        }

        list.push({
          time: evt.createdAt
            ? new Date(evt.createdAt).toLocaleDateString(dateLocale)
            : t('bible.detailModal.timeNew'),
          actor: actorDesc,
          action: actionDesc,
          hash: '',
        });
      });
      return [...list].reverse();
    }

    if (activeVariant?.revisions) {
      activeVariant.revisions.forEach((rev) => {
        if (rev.reviewStatus === 'CanonLocked') {
          list.push({
            time: rev.lockedAt
              ? new Date(rev.lockedAt).toLocaleDateString(dateLocale)
              : t('bible.detailModal.timeApproved'),
            actor: t('bible.detailModal.actorEditor'),
            action: t('bible.detailModal.actionLocked', {
              target: `${rev.stageName || entity.name} (v${rev.versionNumber})`,
            }),
            hash: '',
          });
        }
        if (rev.reviewStatus === 'ConceptSubmitted') {
          list.push({
            time: rev.createdAt
              ? new Date(rev.createdAt).toLocaleDateString(dateLocale)
              : t('bible.detailModal.timeRecent'),
            actor: t('bible.detailModal.actorArtist'),
            action: t('bible.detailModal.actionConceptSubmittedVer', {
              version: rev.versionNumber,
            }),
            hash: '',
          });
        }
      });
    }
    if (list.length === 0) {
      list.push({
        time: rawEntry?.createdAt
          ? new Date(rawEntry.createdAt).toLocaleDateString(dateLocale)
          : t('bible.detailModal.timeCreated'),
        actor: t('bible.detailModal.actorSystem'),
        action: t('bible.detailModal.actionInitialLog'),
        hash: '',
      });
    }
    return list;
  }, [activeRevision, activeVariant, rawEntry, entity.name, dateLocale, t]);

  const modalContainerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Workbench lives inside App Shell; Escape only navigates back when no child dialog is open.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const hasOpenChildModal =
        document.querySelector('[data-child-modal="true"]') ||
        document.querySelector('[role="dialog"]');

      if (e.key === 'Escape') {
        if (hasOpenChildModal) {
          // Let the top child modal handle Escape instead of closing the entire workbench
          return;
        }
        e.preventDefault();
        onClose();
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Artist owns artwork submission; Writer owns the specification on the left.
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!isArtistUser || isStubEntity) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          e.preventDefault();
          selectConceptFile(items[i].getAsFile());
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isArtistUser, isStubEntity, selectConceptFile]);

  const handleRequestRework = (rev: BibleEntryRevisionDto) => {
    if (!isHistoricalConcept) onRequestRework?.(entity, rev);
  };

  // Q20 bước 2: Writer xác nhận mềm bản concept đang chờ, không chặn Editor khoá Canon.
  const [isEndorsing, setIsEndorsing] = useState(false);
  const handleToggleEndorse = async (rev: BibleEntryRevisionDto) => {
    if (!seriesId || isHistoricalConcept) return;
    const endorse = !rev.writerEndorsement?.endorsed;
    setIsEndorsing(true);
    try {
      const updated = await bibleService.endorseRevision(seriesId, rev.id, endorse);
      setAllRevisions((prev) => prev.map((r) => (r.id === rev.id ? { ...r, ...updated } : r)));
      onShowToast(
        endorse
          ? t('review.bibleReview.toast.endorsed')
          : t('review.bibleReview.toast.endorseRemoved'),
        entity.name,
      );
      onRefreshBible?.();
    } catch (error) {
      onShowToast(
        t('errors.services.bible.endorseRevisionFailed'),
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setIsEndorsing(false);
    }
  };

  const handleLock = async (rev: BibleEntryRevisionDto) => {
    if (!onConfirmCanon || isHistoricalConcept) return;
    setIsLocking(true);
    try {
      const updated = await onConfirmCanon(rev);
      if (updated) {
        setAllRevisions((prev) => [
          updated,
          ...prev.filter((revision) => revision.id !== updated.id),
        ]);
        if (currentConceptTarget.current === conceptTarget) setSelectedVersionId(updated.id);
      }
    } finally {
      setIsLocking(false);
    }
  };

  const getRequestInfoFieldShortLabel = (
    field: 'desc' | 'name' | 'subtitle' | 'attributes' | 'all',
  ) => {
    switch (field) {
      case 'name':
        return t('bible.detailModal.requestInfoFieldShortName');
      case 'subtitle':
        return t('bible.detailModal.requestInfoFieldShortSubtitle');
      case 'attributes':
        return t('bible.detailModal.requestInfoFieldShortAttributes');
      case 'all':
        return t('bible.detailModal.requestInfoFieldShortAll');
      default:
        return t('bible.detailModal.requestInfoFieldShortDesc');
    }
  };

  const handleSendRequestInfo = async () => {
    if (!seriesId || !requestInfoNote.trim()) return;
    setSubmittingInfoRequest(true);
    try {
      const targetRevId = activeRevision?.id || rawEntry?.effectiveRevision?.id;
      const fieldLabel = getRequestInfoFieldShortLabel(requestInfoField);
      const formattedBody = t('bible.detailModal.requestInfoCommentPrefix', {
        field: fieldLabel,
        note: requestInfoNote.trim(),
      });
      if (targetRevId) {
        await bibleService.createConceptComment(seriesId, entity.id, targetRevId, {
          body: formattedBody,
          conceptEventId: viewedConcept?.id ?? currentConceptId ?? undefined,
        });
        await fetchComments();
      }
      onShowToast(
        t('bible.detailModal.requestInfoSuccessTitle'),
        t('bible.detailModal.requestInfoSuccessDesc', { field: fieldLabel, name: entity.name }),
      );
      setIsRequestInfoOpen(false);
      setRequestInfoNote('');
    } catch (err: any) {
      onShowToast(
        t('bible.detailModal.requestInfoErrorTitle'),
        err?.message || t('bible.detailModal.requestInfoErrorDesc'),
      );
    } finally {
      setSubmittingInfoRequest(false);
    }
  };

  // Spec V2.6 §5.2: vòng đời của giai đoạn đang chọn và "bóng đang ở chân ai"
  const revisionStatus = activeRevision?.isLocked
    ? 'CanonLocked'
    : (activeRevision?.reviewStatus ?? 'Draft');
  const lifecycleStatus = conceptFile
    ? 'Draft'
    : isHistoricalConcept
      ? 'ConceptSubmitted'
      : revisionStatus;
  const lifecycleSteps = isVisualDesign
    ? [
        t('bible.detailModal.stepDraft'),
        t('bible.detailModal.stepConceptSubmitted'),
        t('bible.detailModal.stepCanonLocked'),
      ]
    : [t('bible.detailModal.stepDraft'), t('bible.detailModal.stepConfirmed')];
  const lifecycleIndex = isVisualDesign
    ? { Draft: 0, ConceptSubmitted: 1, ReworkRequired: 1, CanonLocked: 2 }[lifecycleStatus]
    : lifecycleStatus === 'Draft'
      ? 0
      : 1;
  const lifecycleDone = isVisualDesign
    ? lifecycleStatus === 'CanonLocked'
    : lifecycleStatus !== 'Draft';
  const artworkStatuses = {
    Draft: {
      tone: 'neutral',
      label: t(
        selectedImageUrl
          ? 'bible.detailModal.artworkReferenceUnsubmitted'
          : 'bible.detailModal.waitingArtistUpload',
      ),
    },
    ConceptSubmitted: { tone: 'warning', label: t('bible.detailModal.artworkSubmittedPending') },
    ReworkRequired: { tone: 'danger', label: t('bible.detailModal.stepRework') },
    CanonLocked: { tone: 'success', label: t('bible.detailModal.canonLockedBadge') },
  } as const;
  const artworkStatus = conceptFile
    ? { tone: 'info' as const, label: t('bible.detailModal.artworkPreviewUnsubmitted') }
    : isHistoricalConcept
      ? { tone: 'neutral' as const, label: t('bible.detailModal.artworkHistoricalSubmission') }
      : (artworkStatuses[revisionStatus] ?? artworkStatuses.Draft);
  const isViewer = !isProducerUser && !isWriterUser && !isEditorUser && !isArtistUser;
  const waitingFor = {
    Draft: isVisualDesign
      ? t('bible.detailModal.waitingDraftVisual')
      : t('bible.detailModal.waitingDraftNonVisual'),
    ConceptSubmitted: t('bible.detailModal.waitingConceptSubmitted'),
    ReworkRequired: t('bible.detailModal.waitingReworkRequired'),
    CanonLocked: t('bible.detailModal.waitingCanonLocked'),
  }[lifecycleStatus];
  const isMyTurn =
    (lifecycleStatus === 'Draft' && (isVisualDesign ? isArtistUser : canEndorse)) ||
    (lifecycleStatus === 'ConceptSubmitted' && canEndorse) ||
    (lifecycleStatus === 'ReworkRequired' && isArtistUser);
  const isEditorOwnSubmission = Boolean(
    isEditorUser && currentUserId && activeRevision?.artistUserId === currentUserId,
  );
  const canRequestArtworkRework =
    canRequestRework && !isEditorOwnSubmission && !isHistoricalConcept;

  // Nhập trực tiếp các trường đặc tả còn trống → lưu thành bản nháp mới (append-only).
  const [specDraft, setSpecDraft] = useState<Record<string, string>>({});
  const [savingSpec, setSavingSpec] = useState(false);
  useEffect(() => {
    setSpecDraft({});
    setEditingSpecKeys(new Set());
  }, [activeRevision?.id]);
  const canInlineEditSpec =
    !isStubEntity &&
    effectiveCanCreateDraft &&
    !!onSaveSpecFields &&
    activeRevision?.reviewStatus !== 'CanonLocked';
  const showNotesSummary = isVisualDesign || isArtistUser;
  const [editingSpecKeys, setEditingSpecKeys] = useState<Set<string>>(new Set());
  const specDraftDirty = Object.entries(specDraft).some(
    ([k, v]) => v.trim() !== String(variantAttributes.raw[k] ?? '').trim(),
  );
  const handleSaveSpecDraft = async () => {
    if (!onSaveSpecFields || !specDraftDirty || savingSpec) return;
    const attrs: Record<string, unknown> = { ...variantAttributes.raw };
    for (const [k, v] of Object.entries(specDraft)) {
      if (v.trim()) attrs[k] = v.trim();
      else delete attrs[k];
    }
    const activeVariantRevs = activeVariant?.revisions ?? [];
    const expected = activeVariantRevs.length
      ? Math.max(...activeVariantRevs.map((r) => r.versionNumber || 0))
      : (activeRevision?.versionNumber ?? 1);
    setSavingSpec(true);
    try {
      const ok = await onSaveSpecFields(
        entity,
        attrs,
        (activeRevision?.stageName ?? '').trim(),
        expected,
        activeRevision?.id,
      );
      if (ok) setSpecDraft({});
      setEditingSpecKeys(new Set());
    } finally {
      setSavingSpec(false);
    }
  };

  const entrySummary = showNotesSummary ? (
    <div className='space-y-1.5' data-testid='bible-entry-summary'>
      <p className='text-sm font-semibold text-studio-ink'>
        {entity.name}
        {entity.subtitle && (
          <span className='font-normal text-studio-ink-subtle'> · {entity.subtitle}</span>
        )}
      </p>
      {(entity.tags ?? []).filter((tag) => tag && tag !== entity.code).length > 0 && (
        <ul className='flex flex-wrap gap-1.5'>
          {(entity.tags ?? [])
            .filter((tag) => tag && tag !== entity.code)
            .map((tag) => (
              <li
                key={tag}
                className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2 py-0.5 text-xs text-studio-ink-muted'
              >
                {tag}
              </li>
            ))}
        </ul>
      )}
      {(() => {
        const desc = (revisionPreview?.description ?? entity.description)?.trim();
        if (!desc) return null;
        const notes = Object.values(variantAttributes.raw)
          .map((v) => String(v ?? ''))
          .join('\n');
        // Mô tả trùng ghi chú biên kịch thì không lặp lại.
        return notes.includes(desc) ? null : (
          <p className='whitespace-pre-line break-words text-sm leading-relaxed text-studio-ink-muted'>
            {desc}
          </p>
        );
      })()}
    </div>
  ) : null;

  const modalContent = (
    <section
      ref={modalContainerRef}
      className='@container/dossier space-y-3 rounded-2xl bg-studio-track/60 p-3 animate-in fade-in duration-150'
      aria-labelledby='bible-entity-title'
      data-testid='bible-entity-workbench'
    >
      {/* ================= HEADER: thanh công cụ gọn (Level 2 toolbar như các màn làm việc khác) ================= */}
      <header
        className={`z-20 border border-studio-line-soft bg-studio-paper-pure shadow-xs ${
          variants.length > 0 ? 'rounded-t-xl' : 'rounded-xl'
        }`}
        data-testid='bible-control-deck'
      >
        <div className='flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5'>
          <button
            type='button'
            onClick={onClose}
            className='w-9 h-9 shrink-0 rounded-lg border border-studio-line-soft flex items-center justify-center text-studio-ink-muted hover:text-studio-ink hover:border-stone-400 hover:bg-studio-hover transition-colors cursor-pointer'
            title={t('bible.detailModal.backToBibleTitle', 'Quay lại danh sách Series Bible (Esc)')}
            aria-label={t('bible.detailModal.backToBible', 'Series Bible')}
          >
            <ArrowLeft className='w-4 h-4' />
          </button>
          {!isVisualDesign && !isArtistUser && (
            <div className='w-9 h-9 shrink-0 rounded-lg overflow-hidden border border-studio-line-soft bg-studio-hover flex items-center justify-center'>
              {entity.imageUrl ? (
                <AuthenticatedImage
                  src={entity.imageUrl}
                  alt={entity.name}
                  className='w-full h-full object-cover'
                  data-testid='bible-header-thumb'
                />
              ) : (
                <span className='font-serif font-bold text-lg text-studio-ink'>
                  {(entity.name || '?').trim().charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          )}
          <div className='min-w-0 flex-1'>
            <nav
              className='flex items-center gap-1 text-xs text-studio-ink-subtle'
              aria-label='breadcrumb'
            >
              <button
                type='button'
                onClick={onClose}
                className='hover:text-studio-ink hover:underline cursor-pointer'
              >
                {isVisualDesign
                  ? t('bible.detailModal.designDossier')
                  : t('bible.detailModal.backToBible', 'Series Bible')}
              </button>
              <span aria-hidden='true'>/</span>
              <span>{getCategoryLabel(entity.category)}</span>
            </nav>
            <div className='flex items-center gap-2 min-w-0 flex-wrap'>
              <div className='flex items-center gap-2 flex-wrap'>
                {!isVisualDesign && !isArtistUser && (
                  <span className='font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-studio-hover text-studio-ink-muted border border-studio-line-soft'>
                    {entity.code}
                  </span>
                )}
                {isStubEntity && (
                  <span
                    data-testid='stub-badge-detail'
                    className='px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold flex items-center gap-1 shadow-2xs'
                  >
                    {t('bible.defineStub.badge', 'Chưa định nghĩa')}
                  </span>
                )}
                {entity.isCrowd && (
                  <span
                    data-testid='crowd-badge-detail'
                    className='px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center gap-1 shadow-2xs'
                    title={t('bible.crowd.help')}
                  >
                    <Users className='w-3.5 h-3.5 text-emerald-600' />
                    {t('bible.crowd.badge')}
                  </span>
                )}
              </div>
              <h2
                id='bible-entity-title'
                className='text-lg font-bold font-serif text-studio-ink tracking-tight truncate'
              >
                {entity.name}
              </h2>
              {entity.latestDraftVersionNumber != null && (
                <span
                  className='inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium'
                  data-testid='pending-draft-badge-detail'
                >
                  {t('bible.view.pendingDraftBadge', { n: entity.latestDraftVersionNumber })}
                </span>
              )}
              {(isVisualDesign || isArtistUser) && (
                <span className='text-sm text-studio-ink-subtle truncate'>
                  {activeVariant?.variantLabel || t('bible.detailModal.defaultVariant')}
                  {Array.isArray(usages) && usages[0]
                    ? ` · ${t('bible.detailModal.chapterContext', { number: usages[0].chapterNumber })}`
                    : ''}
                </span>
              )}
              {!isVisualDesign && !isArtistUser && entity.subtitle && (
                <span className='text-sm text-studio-ink-subtle truncate'>· {entity.subtitle}</span>
              )}
            </div>
          </div>
          <div className='flex items-center gap-2 flex-wrap'>
            {(isVisualDesign || isArtistUser) && (
              <Badge tone={artworkStatus.tone} data-testid='bible-artwork-status'>
                {artworkStatus.label}
              </Badge>
            )}
            {!isArtistUser && (
              <>
                {!isVisualDesign && (
                  <Badge icon={<User aria-hidden='true' />}>
                    {isProducerUser
                      ? t('bible.detailModal.roleProducer')
                      : isWriterUser
                        ? t('bible.detailModal.roleWriter')
                        : isEditorUser
                          ? t('bible.detailModal.roleEditor')
                          : t('bible.detailModal.roleViewer')}
                  </Badge>
                )}
                {onToggleCrowd && (
                  <button
                    type='button'
                    onClick={() => onToggleCrowd(entity)}
                    data-testid='detail-toggle-crowd-btn'
                    title={
                      entity.isCrowd ? t('bible.crowd.markedTitle') : t('bible.crowd.setTitle')
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1.5 border transition-all cursor-pointer shadow-sm ${
                      entity.isCrowd
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm'
                    }`}
                  >
                    <Users
                      className={`w-4 h-4 ${entity.isCrowd ? 'text-emerald-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {entity.isCrowd ? t('bible.crowd.markedLabel') : t('bible.crowd.setLabel')}
                    </span>
                  </button>
                )}
                {!isVisualDesign && (
                  <button
                    type='button'
                    onClick={() => onOpenHistory(entity)}
                    className='whitespace-nowrap px-3.5 py-1.5 rounded-lg bg-studio-paper-pure hover:bg-studio-paper-warm text-studio-ink border border-studio-line-soft text-sm font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-[0.98]'
                  >
                    <History className='w-4 h-4 text-studio-ink-subtle' />
                    <span>{t('bible.detailModal.historyBtn')}</span>
                  </button>
                )}
                {isStubEntity ? (
                  canDefineStub ? (
                    <button
                      type='button'
                      onClick={() => {
                        if (onOpenDefineStub) onOpenDefineStub(entity);
                        else setIsLocalDefineOpen(true);
                      }}
                      data-testid='detail-define-stub-btn'
                      className='px-3.5 py-1.5 rounded-lg bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-sm font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-[0.98]'
                    >
                      <Edit3 className='w-4 h-4' />
                      <span>{t('bible.defineStub.action')}</span>
                    </button>
                  ) : (
                    <span className='px-3 py-1.5 rounded-full bg-studio-hover border border-studio-line-soft text-studio-ink-muted text-xs font-medium flex items-center gap-1.5'>
                      <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      {t('bible.detailModal.readOnlyNotice')}
                    </span>
                  )
                ) : effectiveCanCreateDraft ? (
                  <button
                    type='button'
                    onClick={() => onOpenAddRevision(entity)}
                    className='px-3.5 py-1.5 rounded-lg bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-sm font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-[0.98]'
                  >
                    <GitCommit className='w-4 h-4' />
                    <span>
                      {isProducer
                        ? t('bible.detailModal.createRevisionBtn')
                        : t('bible.detailModal.createDraftBtn')}
                    </span>
                  </button>
                ) : (
                  !isVisualDesign && (
                    <span className='px-3 py-1.5 rounded-full bg-studio-hover border border-studio-line-soft text-studio-ink-muted text-xs font-medium flex items-center gap-1.5'>
                      <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      {isArtist
                        ? t('bible.detailModal.artistVariantsNotice')
                        : t('bible.detailModal.readOnlyNotice')}
                    </span>
                  )
                )}
              </>
            )}
            <button
              ref={closeButtonRef}
              type='button'
              onClick={onClose}
              className='p-1.5 rounded-full hover:bg-studio-track text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer'
              title={t('bible.detailModal.closeTitle', 'Đóng (Esc)')}
              aria-label={t('bible.detailModal.closeAria', 'Đóng cửa sổ chi tiết')}
            >
              <X className='w-4 h-4' />
            </button>
          </div>
        </div>
        <div
          className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 px-3 py-1.5 border-t border-studio-line-soft/80 bg-studio-paper-warm/70 ${
            variants.length === 0 ? 'rounded-b-xl' : ''
          }`}
          data-testid='bible-status-strip'
        >
          <ol
            className='flex items-center gap-1.5 overflow-x-auto'
            aria-label={t('bible.detailModal.lifecycleTitle', 'Vòng đời phiên bản')}
          >
            {lifecycleSteps.map((label, i) => {
              const done = lifecycleDone || i < lifecycleIndex;
              const current = !lifecycleDone && i === lifecycleIndex;
              const rework = current && lifecycleStatus === 'ReworkRequired';
              const showArtworkLabel = isVisualDesign && i === lifecycleIndex;
              return (
                <li
                  key={label}
                  className='flex items-center gap-2 shrink-0'
                  aria-current={i === lifecycleIndex ? 'step' : undefined}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : rework
                          ? 'bg-rose-600 text-white'
                          : current
                            ? 'bg-orange-500 text-white'
                            : 'bg-studio-hover text-studio-ink-subtle border border-studio-line-soft'
                    }`}
                  >
                    {done ? <CheckCircle2 className='w-3 h-3' /> : i + 1}
                  </span>
                  <span
                    className={`text-xs ${current ? 'font-semibold text-studio-ink' : 'text-studio-ink-subtle'}`}
                  >
                    {showArtworkLabel
                      ? artworkStatus.label
                      : rework
                        ? t('bible.detailModal.stepRework')
                        : label}
                  </span>
                  {i < lifecycleSteps.length - 1 && (
                    <span className='w-5 h-px bg-stone-300' aria-hidden='true' />
                  )}
                </li>
              );
            })}
          </ol>
          {!isVisualDesign && (
            <div className='flex items-center gap-1.5 flex-wrap text-xs'>
              <span className='font-semibold text-studio-ink'>{waitingFor}</span>
              {isMyTurn && (
                <span className='px-2.5 py-0.5 rounded-full bg-studio-hover text-studio-ink border border-studio-line text-xs font-semibold'>
                  {t('bible.detailModal.yourTurn', 'Đến lượt bạn')}
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      {/* ================= WORKSPACE BODY CONTAINER ================= */}
      <div className='space-y-4'>
        {/* ================= TẦNG 1: THANH CHỌN BIẾN THỂ (VARIANT TABS / PILLS NGANG TRÊN CÙNG) ================= */}
        {variants.length > 0 && (
          <section
            data-testid='variant-selector'
            className='-mt-3 flex flex-col justify-between gap-2 rounded-b-xl border border-t-0 border-studio-line-soft/90 bg-studio-paper-pure px-3 py-2 md:flex-row md:items-center'
            aria-label={
              entity.category === 'characters'
                ? t('bible.detailModal.characterErasTitle')
                : t('bible.detailModal.variantsTitle', 'Biến thể thiết kế')
            }
          >
            <div className='flex items-center gap-2 overflow-x-auto py-0.5 custom-scrollbar min-w-0'>
              <div className='flex items-center gap-1.5 text-xs font-bold text-studio-ink-muted uppercase tracking-wider mr-1 shrink-0'>
                <Layers className='w-4 h-4 text-studio-accent-hover' />
                <span>
                  {entity.category === 'characters'
                    ? t('bible.detailModal.characterErasTitle')
                    : t('bible.detailModal.variantsTitle', 'Biến thể thiết kế')}
                </span>
              </div>

              {variants.map((variant) => {
                const vLabel = variant.variantLabel || t('bible.detailModal.defaultVariant');
                const isActive = selectedVariantKey === variant.variantKey;
                const isDefaultVariant =
                  vLabel.toLowerCase().includes('chuẩn') ||
                  vLabel.toLowerCase().includes('mặc định') ||
                  vLabel.toLowerCase().includes('default');
                const variantIcon = isDefaultVariant
                  ? null
                  : getVariantIcon(vLabel, entity.category);
                const pendingDraftRev = variant.revisions.find(
                  (r) =>
                    r.reviewStatus !== 'CanonLocked' &&
                    ((r.versionNumber || 0) > 1 ||
                      r.supersedesRevisionId != null ||
                      variant.isLocked),
                );

                return (
                  <button
                    type='button'
                    key={variant.variantKey}
                    onClick={() => {
                      setSelectedVariantKey(variant.variantKey);
                      setSelectedVersionId(null);
                    }}
                    data-testid={`variant-tab-${variant.variantKey}`}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                      isActive
                        ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                        : 'bg-studio-paper-pure text-studio-ink-muted border-studio-line-soft hover:border-studio-line hover:bg-studio-paper-warm'
                    }`}
                  >
                    {variantIcon && <span>{variantIcon}</span>}
                    <span>{vLabel}</span>

                    {variant.isLocked ? (
                      <Badge tone='success' size='sm'>
                        <Lock className='w-2.5 h-2.5' />
                        {t('bible.detailModal.officialBadge', 'Đã khóa chuẩn')}
                      </Badge>
                    ) : (
                      <span
                        className={`text-xs px-1.5 py-px rounded font-medium border ${
                          isActive
                            ? 'bg-stone-800 text-stone-300 border-stone-700'
                            : 'bg-studio-hover text-studio-ink-muted border-studio-line-soft'
                        }`}
                      >
                        {t('bible.detailModal.draftBadge', 'Bản nháp')}
                      </span>
                    )}

                    {pendingDraftRev && (
                      <span
                        title={`Có bản nháp v${pendingDraftRev.versionNumber || 2}`}
                        className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800'
                      >
                        <span className='w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse' />
                        <span>Có bản nháp v{pendingDraftRev.versionNumber || 2}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {effectiveCanCreateDraft && !isStubEntity && isWriterUser && (
              <button
                type='button'
                onClick={() => {
                  onOpenAddRevision(entity, null, false, undefined, false, true);
                }}
                data-testid='add-new-variant-btn'
                className='px-3 py-1.5 border border-dashed border-studio-accent-hover hover:border-studio-accent-dark text-studio-accent-hover hover:text-studio-accent-text hover:bg-studio-accent-soft/50 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs'
                title={t(
                  'bible.detailModal.createNewVariantTitle',
                  'Tạo biến thể mới (bắt đầu từ v1)',
                )}
              >
                <Plus className='w-3.5 h-3.5' />
                <span>{t('bible.detailModal.createNewVariant', 'Thêm biến thể')}</span>
              </button>
            )}
          </section>
        )}

        <div
          className={`grid grid-cols-1 items-start gap-3 min-w-0 ${
            isVisualDesign ? '' : 'xl:h-[calc(100dvh-12rem)] xl:min-h-[32rem] xl:items-stretch'
          } ${isArtistUser || isVisualDesign ? '' : 'xl:grid-cols-[minmax(0,1fr)_20rem]'}`}
        >
          {/* ================= SIDEBAR: ngữ cảnh kịch bản · phiên bản ================= */}
          {!isArtistUser && (
            <aside
              aria-label={t('bible.detailModal.navSidebarAria', 'Điều hướng mục Series Bible')}
              className={
                isVisualDesign
                  ? 'order-2 flex w-full min-w-0 flex-col gap-3'
                  : 'order-2 flex w-full min-w-0 flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start xl:h-full xl:min-h-0 xl:grid-cols-1 xl:grid-rows-[minmax(0,0.65fr)_minmax(0,1.35fr)] xl:items-stretch'
              }
              data-testid='bible-workbench-sidebar'
            >
              {seriesId && !isVisualDesign && (
                <section
                  className='flex min-w-0 flex-col overflow-hidden rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm xl:min-h-0'
                  data-testid='bible-usages'
                >
                  <div className='flex items-center gap-1.5 relative rounded-t-xl border-b border-studio-line-soft bg-studio-paper-pure before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-orange-500 px-4 py-3 text-sm font-bold text-studio-ink'>
                    <FileText className='w-4 h-4 text-accent-dark shrink-0' />
                    <span className='truncate'>{t('bible.detailModal.scriptAppearances')}</span>
                  </div>
                  <div className='min-h-0 p-3 xl:flex-1 xl:overflow-y-auto custom-scrollbar'>
                    {usages === null ? (
                      <p className='text-xs text-studio-ink-subtle'>
                        {t('bible.detailModal.loadingUsages')}
                      </p>
                    ) : usages === 'error' ? (
                      <p className='text-xs text-rose-700'>
                        {t('bible.detailModal.loadUsagesError')}
                      </p>
                    ) : usages.length === 0 ? (
                      <p className='text-xs text-studio-ink-subtle'>
                        {t('bible.detailModal.noUsagesFound')}
                      </p>
                    ) : (
                      <ul className='space-y-1.5'>
                        {usages.map((u) => (
                          <li
                            key={u.chapterId}
                            className='rounded-lg border border-studio-line-soft/70 bg-studio-paper-warm/60 p-2 space-y-1'
                          >
                            <span className='block min-w-0'>
                              <span className='font-mono text-xs text-studio-ink-subtle mr-1.5'>
                                Ch.{u.chapterNumber}
                              </span>
                              <span className='text-sm font-medium text-studio-ink break-words'>
                                {u.chapterTitle || t('bible.detailModal.untitledChapter')}
                              </span>
                              <span className='block text-xs text-studio-ink-subtle'>
                                {t('bible.detailModal.lineCount', { count: u.lineCount })}
                                {u.isScriptFrozen ? t('bible.detailModal.scriptFrozen') : ''}
                              </span>
                            </span>
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                u.isCanonSatisfied
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}
                            >
                              {u.isCanonSatisfied
                                ? t('bible.detailModal.canonSatisfied')
                                : isVisualDesign
                                  ? t('bible.detailModal.notCanonLocked')
                                  : t('bible.detailModal.noEffectiveVersion')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              )}
              {/* CARD 2: PHIÊN BẢN & NHẬT KÝ SỬA ĐỔI (VERSION & AUDIT TRAIL GỘP CHUNG) */}
              <div className='flex min-w-0 flex-col overflow-hidden rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm xl:min-h-0'>
                <div className='flex items-center justify-between gap-2 relative rounded-t-xl border-b border-studio-line-soft bg-studio-paper-pure before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-orange-500 px-4 py-3'>
                  <div className='font-bold text-sm text-studio-ink flex items-center gap-1.5 min-w-0'>
                    <History className='w-4 h-4 text-accent-dark shrink-0' />
                    <span className='truncate'>
                      {t('bible.detailModal.versionsAndAudit', 'Phiên bản & Nhật ký')}
                    </span>
                  </div>
                  <button
                    type='button'
                    onClick={() => onOpenHistory(entity)}
                    className='whitespace-nowrap shrink-0 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink px-2.5 py-1 rounded-md border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm transition cursor-pointer'
                  >
                    {t('bible.detailModal.historyQuickBtn', 'Lịch sử')}
                  </button>
                </div>

                <div className='flex min-h-0 flex-1 flex-col gap-2.5 p-3'>
                  {/* Version list */}
                  <div className='space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5 xl:max-h-36'>
                    {activeVariant?.revisions && activeVariant.revisions.length > 0 ? (
                      activeVariant.revisions.map((rev) => {
                        const isSelected = rev.id === activeRevision?.id;
                        const isCanon = rev.reviewStatus === 'CanonLocked';
                        const isSuperseded = Boolean(
                          activeVariant?.revisions.some(
                            (other) =>
                              (other.versionNumber || 0) > (rev.versionNumber || 0) &&
                              other.reviewStatus === 'CanonLocked',
                          ),
                        );
                        return (
                          <button
                            type='button'
                            key={rev.id}
                            onClick={() => setSelectedVersionId(rev.id)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-2.5 text-left text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 ${
                              isSelected
                                ? 'bg-studio-hover border-stone-400 shadow-2xs font-semibold'
                                : 'bg-studio-paper-pure border-studio-line-soft hover:border-studio-line'
                            }`}
                          >
                            <div className='flex items-center gap-1.5 min-w-0 flex-wrap'>
                              <span className='font-mono font-bold text-studio-ink shrink-0'>
                                v{rev.versionNumber}
                              </span>
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full border whitespace-nowrap ${
                                  isCanon && !isSuperseded
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold'
                                    : isSuperseded
                                      ? 'bg-studio-hover text-studio-ink-subtle border-studio-line-soft'
                                      : rev.reviewStatus === 'ConceptSubmitted'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : rev.reviewStatus === 'ReworkRequired'
                                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                                          : 'bg-studio-hover text-studio-ink-muted border-studio-line-soft'
                                }`}
                              >
                                {isCanon && !isSuperseded
                                  ? t('bible.detailModal.officialBadge', 'Đã khóa chuẩn')
                                  : isSuperseded
                                    ? t('bible.detailModal.supersededBadge', 'Đã thay thế')
                                    : rev.reviewStatus === 'ConceptSubmitted'
                                      ? t('bible.detailModal.pendingReview', 'Chờ duyệt')
                                      : rev.reviewStatus === 'ReworkRequired'
                                        ? t('bible.detailModal.stepRework', 'Cần vẽ lại')
                                        : t('bible.detailModal.draftBadge', 'Bản nháp')}
                              </span>
                              {(rev.currentConceptVersionNumber || 0) > 1 && (
                                <span className='text-xs px-1.5 py-0.5 rounded bg-studio-hover text-studio-ink-muted border border-studio-line-soft whitespace-nowrap'>
                                  Bản vẽ lần {rev.currentConceptVersionNumber}
                                </span>
                              )}
                            </div>
                            <span className='text-xs text-studio-ink-subtle font-mono shrink-0 whitespace-nowrap'>
                              {new Date(rev.createdAt).toLocaleDateString(dateLocale)}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className='p-2 text-center text-xs text-studio-ink-subtle italic'>
                        {t('bible.detailModal.noRevisions')}
                      </div>
                    )}
                  </div>

                  {/* Active Version Immutability & Action */}
                  {activeRevision &&
                    activeRevision.supersedesRevisionId &&
                    !activeRevision.isLocked &&
                    activeRevision.reviewStatus === 'Draft' &&
                    isWriterUser &&
                    seriesId && (
                      <div className='p-2.5 bg-amber-50/80 rounded-xl border border-amber-200 space-y-2 text-xs'>
                        <p className='font-semibold text-amber-900'>
                          {t('bible.detailModal.supersedeDraftNotice', {
                            version: activeRevision.versionNumber,
                            defaultValue: `Đang soạn bản thay thế nháp v${activeRevision.versionNumber}.`,
                          })}
                        </p>
                        <button
                          type='button'
                          disabled={cancelingReplacementId === activeRevision.id}
                          onClick={() => void handleCancelReplacement(activeRevision)}
                          data-testid={`cancel-replacement-btn-${activeRevision.id}`}
                          className='w-full py-1.5 px-2 bg-studio-paper-pure hover:bg-rose-50 text-rose-700 border border-rose-300 font-semibold text-xs rounded-lg transition-all cursor-pointer disabled:opacity-50'
                        >
                          {cancelingReplacementId === activeRevision.id
                            ? t('bible.detailModal.cancelingReplacementBtn', 'Đang huỷ...')
                            : t('bible.detailModal.cancelReplacementBtn', 'Huỷ bản thay thế')}
                        </button>
                      </div>
                    )}

                  {activeRevision?.reviewStatus === 'CanonLocked' && (
                    <div className='p-2.5 bg-studio-paper-warm/80 rounded-xl border border-studio-line-soft/80 space-y-1.5 text-xs'>
                      <div className='flex items-center justify-between'>
                        <span className='font-bold text-studio-ink flex items-center gap-1.5'>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              activeRevision?.reviewStatus === 'CanonLocked'
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                            }`}
                          />
                          v{activeRevision?.versionNumber ?? 1} (
                          {activeRevision?.reviewStatus === 'CanonLocked'
                            ? t('bible.detailModal.officialBadge')
                            : activeRevision?.reviewStatus === 'ConceptSubmitted'
                              ? t('bible.detailModal.pendingReview')
                              : activeRevision?.reviewStatus === 'ReworkRequired'
                                ? t('bible.detailModal.stepRework')
                                : t('bible.detailModal.draftBadge')}
                          )
                        </span>
                        <span className='text-xs text-studio-ink-subtle font-medium'>
                          {activeRevision?.reviewStatus === 'CanonLocked'
                            ? t('bible.detailModal.immutable')
                            : t('bible.detailModal.editable')}
                        </span>
                      </div>

                      {activeRevision?.reviewStatus === 'CanonLocked' &&
                        effectiveCanCreateDraft &&
                        !isStubEntity && (
                          <button
                            type='button'
                            onClick={() => onOpenAddRevision(entity, activeRevision)}
                            className='w-full py-1.5 px-2 bg-studio-hover hover:bg-studio-track text-studio-ink border border-studio-line font-semibold text-xs rounded-lg transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer mt-1'
                            title={t('bible.detailModal.supersedeLockedTitle')}
                          >
                            <Plus className='w-3 h-3' />
                            <span>{t('bible.detailModal.supersedeLockedBtn')}</span>
                          </button>
                        )}
                    </div>
                  )}

                  {!isVisualDesign && (
                    <div className='flex min-h-0 flex-1 flex-col gap-2 pt-2 border-t border-studio-line-soft/80'>
                      <div className='font-bold text-xs uppercase tracking-wider text-studio-ink-muted flex items-center justify-between'>
                        <span>{t('bible.detailModal.changeHistoryTitle')}</span>
                        <span className='text-xs font-normal text-studio-ink-subtle'>
                          {t('bible.detailModal.eventCount', { count: auditLogs.length })}
                        </span>
                      </div>

                      <div className='space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-0.5 text-xs xl:max-h-none xl:flex-1'>
                        {auditLogs.map((log, i) => (
                          <div
                            key={i}
                            className='p-2 rounded-lg bg-studio-paper-warm border border-studio-line-soft flex items-start justify-between gap-2 text-xs'
                          >
                            <div className='min-w-0 space-y-0.5'>
                              <strong className='block truncate text-studio-ink'>
                                {log.actor}
                              </strong>
                              <span className='block line-clamp-2 text-studio-ink-muted'>
                                {log.action}
                              </span>
                            </div>
                            <span className='text-xs text-studio-ink-subtle shrink-0 font-medium'>
                              {log.time}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </aside>
          )}

          {/* ================= MAIN: trạng thái · Đặc tả | Bản vẽ · Phiên bản ================= */}
          <div
            className='order-1 min-w-0 space-y-3 xl:grid xl:h-full xl:min-h-0 xl:grid-rows-[auto_minmax(0,1fr)] xl:gap-3 xl:space-y-0'
            data-testid='bible-workbench-primary'
          >
            <div
              className={
                activeRevision?.reviewStatus === 'CanonLocked' && !isStubEntity
                  ? 'space-y-2 rounded-lg border border-studio-line-soft/80 bg-studio-paper-pure px-3 py-2'
                  : 'space-y-2'
              }
              data-testid='detail-status-workflow-banner'
            >
              {/* ================= SINGLE CONTEXTUAL STATUS ALERT (LUCIAN INLINE ALERT) ================= */}
              {isStubEntity ? (
                <Alert tone='warning' title={t('bible.defineStub.detailAlertTitle')}>
                  {canDefineStub
                    ? t('bible.defineStub.detailAlertDescWriter')
                    : t('bible.defineStub.detailAlertDescReadOnly')}
                </Alert>
              ) : activeRevision?.reviewStatus === 'ReworkRequired' ? (
                <Alert tone='warning' title={t('bible.detailModal.reworkAlertTitle')}>
                  {activeRevision.reworkFeedback || t('bible.detailModal.reworkAlertDefault')}
                </Alert>
              ) : activeRevision?.reviewStatus === 'ConceptSubmitted' ? (
                <Alert tone='info' title={t('bible.detailModal.submittedAlertTitle')}>
                  {t('bible.detailModal.submittedAlertDetails', {
                    variant: activeVariant?.variantLabel || t('bible.detailModal.defaultVariant'),
                    version: activeRevision.versionNumber,
                  })}
                </Alert>
              ) : activeRevision?.reviewStatus === 'CanonLocked' ? (
                // Trạng thái "Đã khoá Canon" đã có ở badge và stepper phía trên: ở đây chỉ còn lần sửa · ngày duyệt.
                <div className='flex min-w-0 flex-wrap items-center gap-2 text-xs text-studio-ink-muted'>
                  <CheckCircle2 className='h-4 w-4 shrink-0 text-emerald-600' aria-hidden='true' />
                  <span className='rounded border border-studio-line-soft bg-studio-paper-warm px-1.5 py-0.5 font-mono font-semibold text-studio-ink-muted'>
                    {t('bible.detailModal.revisionNumber', {
                      number: activeRevision.versionNumber,
                    })}
                  </span>
                  {activeRevision.lockedAt && (
                    <span className='font-medium'>
                      {t('bible.detailModal.approvedAt', {
                        date: new Date(activeRevision.lockedAt).toLocaleDateString(dateLocale),
                      })}
                    </span>
                  )}
                </div>
              ) : null}

              {isVisualDesign && (
                <div
                  className={`flex flex-col gap-2 px-1 py-1.5 sm:flex-row sm:items-center ${
                    activeRevision?.reviewStatus === 'CanonLocked'
                      ? 'border-t border-studio-line-soft/80'
                      : 'rounded-lg border border-studio-line-soft bg-studio-paper-pure px-3'
                  }`}
                  data-testid='writer-artist-handoff-bar'
                >
                  <div className='flex min-w-0 flex-1 items-center gap-2'>
                    <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-bold text-white'>
                      1
                    </span>
                    <div className='min-w-0'>
                      <p className='text-xs font-bold text-studio-ink'>
                        {t('bible.detailModal.writerSaveStep', 'Biên kịch · Đặc tả')}
                      </p>
                      <p className='truncate text-xs text-studio-ink-muted'>
                        {specDraftDirty
                          ? t('bible.detailModal.writerUnsavedStep', 'Chưa lưu')
                          : t('bible.detailModal.writerSavedStep', 'Đã lưu')}
                      </p>
                    </div>
                  </div>
                  <div className='hidden h-px w-8 bg-studio-track sm:block' aria-hidden='true' />
                  <div className='flex min-w-0 flex-1 items-center gap-2'>
                    <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-700'>
                      2
                    </span>
                    <div className='min-w-0'>
                      <p className='text-xs font-bold text-studio-ink'>
                        {t('bible.detailModal.artistSubmitStep', 'Họa sĩ · Bản vẽ')}
                      </p>
                      <p
                        className='break-words text-xs text-studio-ink-muted'
                        data-testid='bible-handoff-artwork-status'
                      >
                        {artworkStatus.label}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div
              className={`grid min-h-0 grid-cols-1 gap-3 items-start min-w-0 xl:h-full xl:items-stretch ${
                isVisualDesign
                  ? '@min-[48rem]/dossier:grid-cols-2 @min-[70rem]/dossier:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1fr)]'
                  : ''
              }`}
            >
              <section
                className={`min-w-0 self-start ${isVisualDesign || isArtistUser ? 'space-y-3' : 'xl:h-full xl:min-h-0'}`}
                data-testid='bible-spec-column'
              >
                {/* CARD 1: THÔNG TIN ĐẶC TẢ THU GỌN (METADATA SPECS) — Artist chỉ đọc ghi chú nên giữ thẻ gọn */}
                <Card
                  className={`flex h-fit flex-col border-studio-line/80 shadow-sm ${
                    isVisualDesign || isArtistUser ? '' : 'xl:h-full xl:min-h-0'
                  }`}
                >
                  <div className='flex items-center justify-between relative rounded-t-xl border-b border-studio-line-soft bg-studio-paper-pure before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-orange-500 px-5 py-3'>
                    <div className='font-bold text-base text-studio-ink flex items-center gap-1.5'>
                      <FileText className='w-4 h-4 text-accent-dark' />
                      <span>{card1Title}</span>
                    </div>
                    {isVisualDesign && isViewer && !isStubEntity && (
                      <Badge size='sm' icon={<Lock aria-hidden='true' />}>
                        {t('bible.detailModal.readOnlyNotice')}
                      </Badge>
                    )}
                  </div>

                  <div className='p-4 sm:p-5 xl:min-h-0 xl:flex-1 xl:overflow-y-auto custom-scrollbar'>
                    {showNotesSummary && (!canInlineEditSpec || isArtistUser) ? (
                      <div className='space-y-4 rounded-lg bg-studio-paper-warm px-4 py-4'>
                        {entrySummary}
                        {SPEC_SCHEMA[normalizedCategory]
                          .flatMap((group) => group.fields)
                          .map((field) => ({
                            field,
                            value: String(variantAttributes.raw[field.key] ?? '').trim(),
                          }))
                          .filter(({ value }) => value)
                          .map(({ field, value }) => (
                            <div key={field.key} className='space-y-1'>
                              <p className='text-xs font-semibold uppercase tracking-wide text-studio-ink-subtle'>
                                {getFieldLabel(field, t)}
                              </p>
                              <p
                                className={`whitespace-pre-line break-words text-sm leading-relaxed ${
                                  field.key === 'forbidden'
                                    ? 'font-medium text-rose-800'
                                    : 'text-studio-ink'
                                }`}
                              >
                                {field.key === 'artistNotes'
                                  ? (() => {
                                      const parsed = parseArtistNoteSpecs(value);
                                      return [
                                        ...parsed.items.map(
                                          (item) => `${item.label}: ${item.value}`,
                                        ),
                                        parsed.note,
                                      ]
                                        .filter(Boolean)
                                        .join('\n');
                                    })()
                                  : value}
                              </p>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div
                        className={
                          showNotesSummary
                            ? 'space-y-4 rounded-lg bg-studio-paper-warm p-4'
                            : 'space-y-5'
                        }
                      >
                        {entrySummary}
                        {SPEC_SCHEMA[normalizedCategory].map((group) => {
                          const rows = group.fields.map((field) => ({
                            field,
                            value: String(variantAttributes.raw[field.key] ?? '').trim(),
                          }));
                          const filled = rows.filter((r) => r.value);
                          const empty = rows.filter((r) => !r.value);
                          if (filled.length === 0 && !canInlineEditSpec) {
                            return null;
                          }
                          return (
                            <div key={group.key} className='space-y-2'>
                              {filled.length > 0 && (
                                <dl className='space-y-1.5'>
                                  {filled.map(({ field, value }) => {
                                    const isForbidden = field.key === 'forbidden';
                                    const fieldLabel = getFieldLabel(field, t);
                                    return (
                                      <div
                                        key={field.key}
                                        className={`grid grid-cols-1 gap-x-4 gap-y-2 px-3 py-2 ${
                                          isArtistUser
                                            ? 'items-start border-b border-studio-line-soft last:border-b-0'
                                            : field.key === 'artistNotes'
                                              ? 'items-start'
                                              : 'min-h-[52px] items-center sm:grid-cols-[150px_1fr]'
                                        } ${
                                          isForbidden
                                            ? 'bg-rose-50 border border-rose-200'
                                            : isArtistUser
                                              ? 'bg-studio-paper-pure'
                                              : 'rounded-lg bg-studio-paper-warm'
                                        }`}
                                      >
                                        <dt className='text-xs font-semibold uppercase tracking-wide text-studio-ink-subtle'>
                                          {fieldLabel}
                                        </dt>
                                        {editingSpecKeys.has(field.key) ? (
                                          <dd>
                                            {(() => {
                                              const props = {
                                                id: `spec-input-${field.key}`,
                                                'data-testid': `spec-input-${field.key}`,
                                                autoFocus: true,
                                                disabled: savingSpec,
                                                value: specDraft[field.key] ?? value,
                                                onChange: (
                                                  e: React.ChangeEvent<
                                                    HTMLInputElement | HTMLTextAreaElement
                                                  >,
                                                ) =>
                                                  setSpecDraft((prev) => ({
                                                    ...prev,
                                                    [field.key]: e.target.value,
                                                  })),
                                                className:
                                                  'w-full px-3 py-1.5 text-sm bg-studio-paper-pure border border-studio-line rounded-lg focus:outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-400/20 transition disabled:opacity-60',
                                              };
                                              return field.multiline ? (
                                                <textarea
                                                  {...props}
                                                  rows={field.key === 'artistNotes' ? 8 : 3}
                                                  className={`${props.className} ${
                                                    field.key === 'artistNotes'
                                                      ? 'min-h-44 resize-y leading-relaxed'
                                                      : 'min-h-24 resize-y'
                                                  }`}
                                                />
                                              ) : (
                                                <input {...props} type='text' />
                                              );
                                            })()}
                                          </dd>
                                        ) : (
                                          <dd className='flex min-w-0 items-start justify-between gap-2'>
                                            <span
                                              className={`min-w-0 flex-1 whitespace-pre-line break-words text-sm font-medium leading-relaxed ${
                                                isForbidden ? 'text-rose-800' : 'text-studio-ink'
                                              }`}
                                            >
                                              {value}
                                            </span>
                                            {canInlineEditSpec && (
                                              <button
                                                type='button'
                                                onClick={() =>
                                                  setEditingSpecKeys((prev) =>
                                                    new Set(prev).add(field.key),
                                                  )
                                                }
                                                data-testid={`spec-edit-${field.key}`}
                                                className='shrink-0 p-1 rounded-md text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-track transition cursor-pointer'
                                                title={t('bible.detailModal.editSpecBtn')}
                                                aria-label={`${t('bible.detailModal.editSpecBtn')} ${fieldLabel}`}
                                              >
                                                <Edit3 className='w-3.5 h-3.5' />
                                              </button>
                                            )}
                                          </dd>
                                        )}
                                      </div>
                                    );
                                  })}
                                </dl>
                              )}
                              {empty.length > 0 &&
                                (canInlineEditSpec ? (
                                  <div className='space-y-1.5'>
                                    {empty.map(({ field }) => {
                                      const inputId = `spec-input-${field.key}`;
                                      const fieldLabel = getFieldLabel(field, t);
                                      const common = {
                                        id: inputId,
                                        value: specDraft[field.key] ?? '',
                                        disabled: savingSpec,
                                        placeholder: getFieldPlaceholder(field, t) || fieldLabel,
                                        'data-testid': inputId,
                                        className:
                                          'w-full px-3 py-1.5 text-sm bg-studio-paper-pure border border-studio-line-soft rounded-lg placeholder:text-studio-ink-subtle hover:border-studio-line focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15 transition disabled:opacity-60',
                                      };
                                      const onChange = (
                                        e: React.ChangeEvent<
                                          HTMLInputElement | HTMLTextAreaElement
                                        >,
                                      ) =>
                                        setSpecDraft((prev) => ({
                                          ...prev,
                                          [field.key]: e.target.value,
                                        }));
                                      return (
                                        <div
                                          key={field.key}
                                          className='grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-x-4 gap-y-1 items-center min-h-[52px] px-3 py-2 rounded-lg bg-studio-paper-warm'
                                        >
                                          <label
                                            htmlFor={inputId}
                                            className='text-xs font-medium text-studio-ink-subtle'
                                          >
                                            {fieldLabel}
                                          </label>
                                          {field.multiline ? (
                                            <textarea
                                              {...common}
                                              rows={field.key === 'artistNotes' ? 8 : 3}
                                              onChange={onChange}
                                              className={`${common.className} ${
                                                field.key === 'artistNotes'
                                                  ? 'min-h-44 resize-y leading-relaxed'
                                                  : 'min-h-24 resize-y'
                                              }`}
                                            />
                                          ) : (
                                            <input
                                              {...common}
                                              type='text'
                                              onChange={onChange}
                                              onKeyDown={(e) => {
                                                if (e.key !== 'Enter' || e.nativeEvent.isComposing)
                                                  return;
                                                e.preventDefault();
                                                void handleSaveSpecDraft();
                                              }}
                                            />
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : null)}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {canInlineEditSpec && specDraftDirty && (
                      <div className='sticky bottom-3 flex items-center justify-end gap-2 pt-3 border-t border-studio-line-soft/80 bg-studio-paper-pure'>
                        <button
                          type='button'
                          disabled={savingSpec}
                          onClick={() => setSpecDraft({})}
                          className='px-3 py-1.5 rounded-lg text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover transition cursor-pointer disabled:opacity-50'
                        >
                          {t('bible.detailModal.cancelSpecEdit', 'Huỷ')}
                        </button>
                        <button
                          type='button'
                          disabled={savingSpec}
                          onClick={() => void handleSaveSpecDraft()}
                          data-testid='save-spec-inline-btn'
                          className='px-4 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-900 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5'
                        >
                          <Check className='w-3.5 h-3.5' />
                          {savingSpec
                            ? t('bible.detailModal.savingSpec', 'Đang lưu…')
                            : t('bible.detailModal.saveSpec', 'Lưu đặc tả')}
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
                {(isVisualDesign || isArtistUser) && (
                  <ArtistEntryContext
                    usages={usages}
                    seriesId={seriesId}
                    canOpenArtistChapter={isArtistUser}
                  />
                )}
              </section>

              {isVisualDesign && (
                <section
                  className='min-w-0 self-start space-y-3.5 xl:h-full xl:min-h-0'
                  data-testid='bible-artwork-column'
                >
                  <div className='flex h-fit flex-col overflow-hidden rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm xl:h-full xl:min-h-0'>
                    {/* Artwork Header: Tab Turnaround vs Action / Expressions + Zoom button */}
                    <div className='flex flex-wrap items-center gap-2 relative rounded-t-xl border-b border-studio-line-soft bg-studio-paper-pure before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-orange-500 px-5 py-3.5'>
                      <div className='flex min-w-fit shrink-0 items-center gap-2'>
                        <Palette className='w-4 h-4 text-studio-ink-subtle shrink-0' />
                        <span className='whitespace-nowrap font-bold text-sm sm:text-base text-studio-ink'>
                          {visualCardInfo.title}
                        </span>
                      </div>

                      <div className='ml-auto flex flex-wrap items-center justify-end gap-2'>
                        {isArtistUser && onSubmitConceptFile && !isStubEntity && (
                          <button
                            type='button'
                            onClick={() => conceptFileInputRef.current?.click()}
                            className='inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-studio-line bg-studio-paper-pure px-3 py-1.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
                          >
                            <Upload className='h-3.5 w-3.5' />
                            {t('bible.detailModal.chooseArtworkInline')}
                          </button>
                        )}
                        <div className='flex bg-studio-hover p-0.5 rounded-xl border border-studio-line-soft'>
                          <button
                            type='button'
                            onClick={() => setActiveArtTab('turnaround')}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                              activeArtTab === 'turnaround'
                                ? 'border border-studio-line-soft bg-studio-paper-pure text-studio-ink shadow-xs font-bold'
                                : 'border border-transparent text-studio-ink-subtle hover:text-studio-ink'
                            }`}
                          >
                            {visualCardInfo.tab1}
                          </button>
                          <button
                            type='button'
                            onClick={() => setActiveArtTab('action')}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                              activeArtTab === 'action'
                                ? 'border border-studio-line-soft bg-studio-paper-pure text-studio-ink shadow-xs font-bold'
                                : 'border border-transparent text-studio-ink-subtle hover:text-studio-ink'
                            }`}
                          >
                            {visualCardInfo.tab2}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className='relative space-y-3 p-4 sm:p-5'>
                      {isArtistUser && onSubmitConceptFile && !isStubEntity && (
                        <>
                          <input
                            ref={conceptFileInputRef}
                            type='file'
                            accept='image/png,image/jpeg,image/webp'
                            className='hidden'
                            onChange={(event) => selectConceptFile(event.target.files?.[0])}
                          />
                          {conceptFile && (
                            <div className='flex flex-col gap-2 rounded-lg border border-orange-200 bg-studio-accent-soft px-3 py-2.5 sm:flex-row sm:items-center'>
                              <div className='min-w-0 flex-1'>
                                <p className='truncate text-xs font-semibold text-studio-ink'>
                                  {conceptFile.name}
                                </p>
                                <p className='text-xs text-studio-ink-subtle'>
                                  {(conceptFile.size / 1024 / 1024).toFixed(1)} MB
                                </p>
                              </div>
                              <div className='flex items-center gap-2'>
                                <button
                                  type='button'
                                  onClick={clearConceptFile}
                                  disabled={isSubmittingConcept}
                                  className='rounded-full px-3 py-1.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper-pure disabled:opacity-50'
                                >
                                  {t('common.actions.cancel', 'Huỷ')}
                                </button>
                                <button
                                  type='button'
                                  onClick={() => void handleSubmitConceptFile()}
                                  disabled={isSubmittingConcept}
                                  className='inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50'
                                >
                                  {isSubmittingConcept ? (
                                    <Spinner size='sm' tone='current' />
                                  ) : (
                                    <Upload className='h-3.5 w-3.5' />
                                  )}
                                  {t('bible.detailModal.submitArtworkInline', 'Nộp bản vẽ')}
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* Hero Canvas Viewport (To, Rõ Ràng, Nổi Bật) */}
                      {artworkImageUrl ? (
                        <div className='space-y-3'>
                          <div className='flex items-center justify-between text-xs font-semibold text-studio-ink-muted'>
                            <div className='flex items-center gap-2 truncate max-w-[320px]'>
                              <span className='truncate text-xs font-bold text-studio-ink'>
                                {artworkImageTitle || entity.name}
                              </span>
                              {viewedConceptNumber &&
                              (isHistoricalConcept || viewedConceptNumber > 1) ? (
                                <span className='px-1.5 py-0.5 rounded text-xs font-semibold bg-studio-hover text-studio-ink-muted border border-studio-line-soft shrink-0'>
                                  {t('bible.detailModal.conceptIteration', {
                                    n: viewedConceptNumber,
                                  })}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div
                            className='group relative flex h-[clamp(14rem,32dvh,20rem)] w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-stone-700 bg-stone-800 p-4 shadow-inner'
                            data-testid='artwork-preview'
                            onClick={() =>
                              onZoomImage({
                                url: artworkImageUrl,
                                title: artworkImageTitle || entity.name,
                              })
                            }
                          >
                            <AuthenticatedImage
                              src={artworkImageUrl}
                              alt={artworkImageTitle || entity.name}
                              className='h-full w-full object-contain'
                              errorText={t('bible.detailModal.artworkLoadFailed')}
                              retryLabel={t('bible.detailModal.artworkRetry')}
                            />
                            <button
                              type='button'
                              onClick={(event) => {
                                event.stopPropagation();
                                onZoomImage({
                                  url: artworkImageUrl,
                                  title: artworkImageTitle || entity.name,
                                });
                              }}
                              className='absolute right-3 top-3 rounded-lg border border-studio-line-soft bg-studio-paper-pure/90 p-2 text-studio-ink-muted shadow-xs transition hover:bg-studio-paper-pure hover:text-studio-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40'
                              title={t('bible.detailModal.zoomImageTitle', 'Phóng to ảnh')}
                              aria-label={t('bible.detailModal.zoomImageTitle', 'Phóng to ảnh')}
                            >
                              <Eye className='h-4 w-4' />
                            </button>
                            <div className='absolute inset-0 flex items-center justify-center gap-1.5 bg-stone-900/35 text-xs font-semibold text-white opacity-0 backdrop-blur-[1px] transition-opacity group-hover:opacity-100'>
                              <Eye className='w-4 h-4' />
                              <span>
                                {t(
                                  'bible.detailModal.zoomToViewFull',
                                  'Bấm để phóng to xem đầy đủ',
                                )}
                              </span>
                            </div>
                          </div>

                          {/* Character Sheet Gallery Strip */}
                          {showArtworkGallery && entity.gallery && entity.gallery.length > 0 && (
                            <div className='space-y-1.5 pt-2 border-t border-studio-line-soft/80'>
                              <div className='flex items-center justify-between text-xs font-semibold text-studio-ink-muted'>
                                <span>
                                  {t(
                                    'bible.detailModal.anglesAndExpressions',
                                    { count: entity.gallery.length },
                                    `Góc nhìn & Biểu cảm (${entity.gallery.length}):`,
                                  )}
                                </span>
                                <span className='text-xs text-studio-ink-subtle'>
                                  {t('bible.detailModal.clickToChangeAngle', 'Bấm để đổi góc xem')}
                                </span>
                              </div>
                              <div className='flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar'>
                                {entity.imageUrl && (
                                  <button
                                    type='button'
                                    onClick={() => {
                                      setSelectedImageUrl(entity.imageUrl!);
                                      setSelectedImageTitle(
                                        `${entity.name} - ${t('bible.detailModal.frontView', 'Mặt chính diện')}`,
                                      );
                                    }}
                                    className={`relative flex items-center gap-1.5 px-2 py-1 rounded-lg border shrink-0 transition-all cursor-pointer ${
                                      selectedImageUrl === entity.imageUrl
                                        ? 'border-stone-400 bg-studio-hover ring-1 ring-stone-400/30'
                                        : 'border-studio-line-soft hover:border-studio-line bg-studio-paper-pure'
                                    }`}
                                  >
                                    <div className='w-8 h-8 rounded overflow-hidden shrink-0'>
                                      <AuthenticatedImage
                                        src={entity.imageUrl}
                                        alt={entity.name}
                                        className='w-full h-full object-cover'
                                      />
                                    </div>
                                    <span className='text-xs font-medium text-studio-ink'>
                                      {t('bible.detailModal.frontView', 'Mặt chính diện')}
                                    </span>
                                  </button>
                                )}
                                {entity.gallery.map((img, i) => (
                                  <button
                                    key={i}
                                    type='button'
                                    onClick={() => {
                                      setSelectedImageUrl(img.url);
                                      setSelectedImageTitle(
                                        `${entity.name} - ${img.label || t('bible.detailModal.angleNumber', { number: i + 1 }, `Góc ${i + 1}`)}`,
                                      );
                                    }}
                                    className={`relative flex items-center gap-1.5 px-2 py-1 rounded-lg border shrink-0 transition-all cursor-pointer ${
                                      selectedImageUrl === img.url
                                        ? 'border-stone-400 bg-studio-hover ring-1 ring-stone-400/30'
                                        : 'border-studio-line-soft hover:border-studio-line bg-studio-paper-pure'
                                    }`}
                                  >
                                    <div className='w-8 h-8 rounded overflow-hidden shrink-0'>
                                      <AuthenticatedImage
                                        src={img.url}
                                        alt={
                                          img.label ||
                                          `${entity.name} ${t('bible.detailModal.angleNumber', { number: i + 1 })}`
                                        }
                                        className='w-full h-full object-cover'
                                      />
                                    </div>
                                    <span className='text-xs font-medium text-studio-ink'>
                                      {img.label ||
                                        t(
                                          'bible.detailModal.angleNumber',
                                          { number: i + 1 },
                                          `Góc ${i + 1}`,
                                        )}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : conceptFile ? (
                        <div
                          role='status'
                          className='flex min-h-56 items-center justify-center gap-2 rounded-xl bg-studio-paper-warm text-sm text-studio-ink-muted'
                        >
                          <Spinner size='sm' />
                          {t('common.loading')}
                        </div>
                      ) : (
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (
                              !isWriterUser &&
                              (effectiveCanCreateDraft || isArtistUser) &&
                              !isStubEntity
                            )
                              setIsDraggingOver(true);
                          }}
                          onDragLeave={() => setIsDraggingOver(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsDraggingOver(false);
                            if (
                              !isWriterUser &&
                              (effectiveCanCreateDraft || isArtistUser) &&
                              !isStubEntity
                            ) {
                              if (isArtistUser) {
                                selectConceptFile(e.dataTransfer.files?.[0]);
                              } else {
                                onOpenAddRevision(entity, activeRevision);
                              }
                            }
                          }}
                          className={`flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center transition-all group ${
                            isDraggingOver
                              ? 'border-stone-400 bg-studio-hover shadow-inner ring-4 ring-stone-400/30'
                              : 'border-studio-line hover:border-stone-400 bg-studio-paper-warm/60 hover:bg-studio-hover'
                          }`}
                        >
                          <div className='w-14 h-14 rounded-2xl bg-studio-hover border border-studio-line flex items-center justify-center text-studio-ink-subtle group-hover:scale-105 group-hover:bg-stone-700 group-hover:text-white transition-all shadow-2xs'>
                            <Upload className='w-7 h-7' />
                          </div>
                          <div className='max-w-md'>
                            <div className='text-sm sm:text-base font-bold text-studio-ink'>
                              {t('bible.detailModal.noReferenceImage', 'Chưa có bản vẽ')}
                            </div>
                          </div>
                          {(isArtistUser || (!isWriterUser && effectiveCanCreateDraft)) &&
                            !isStubEntity && (
                              <div className='flex flex-col items-center gap-2 pt-2'>
                                <button
                                  type='button'
                                  disabled={Boolean(artistBlockedReason)}
                                  onClick={() => {
                                    if (isArtistUser) {
                                      conceptFileInputRef.current?.click();
                                    } else {
                                      onOpenAddRevision(entity, activeRevision);
                                    }
                                  }}
                                  className='inline-flex items-center gap-2 px-6 py-2.5 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-[0.98]'
                                  title={t(
                                    'bible.detailModal.uploadModelSheetTitle',
                                    'Chọn bản vẽ tham chiếu',
                                  )}
                                >
                                  <Upload className='w-4 h-4' />
                                  <span>{t('bible.detailModal.uploadModelSheet')}</span>
                                </button>
                                <div className='flex items-center gap-1.5 text-xs text-studio-ink-subtle'>
                                  <span>
                                    {t(
                                      'bible.detailModal.dragDropOrPaste',
                                      'Kéo thả file ảnh vào đây hoặc nhấn',
                                    )}
                                  </span>
                                  <kbd className='px-1.5 py-0.5 bg-studio-track/80 border border-studio-line rounded font-mono text-xs text-studio-ink-muted font-semibold'>
                                    Ctrl + V
                                  </kbd>
                                  <span>{t('bible.detailModal.toPaste', 'để dán')}</span>
                                </div>
                                {!isArtistUser && (
                                  <button
                                    type='button'
                                    onClick={() => onOpenAddRevision(entity)}
                                    className='inline-flex items-center gap-1.5 px-3 py-1 bg-studio-paper-pure hover:bg-studio-paper-warm border border-studio-line-soft rounded-lg text-xs font-medium text-studio-ink-muted transition-colors cursor-pointer mt-0.5'
                                  >
                                    <Edit3 className='w-3 h-3 text-studio-ink-subtle' />
                                    <span>
                                      {t(
                                        'bible.detailModal.editSpecOrNewVerArtist',
                                        'Tạo phiên bản mới để thêm ảnh',
                                      )}
                                    </span>
                                  </button>
                                )}
                              </div>
                            )}
                        </div>
                      )}

                      {/* ROLE ACTIONS BAR (FOCUSED & MINIMAL) */}
                      <div className='pt-2 border-t border-studio-line-soft flex flex-wrap items-center justify-between gap-2'>
                        {/* Status indicator on the left of action bar */}
                        <Badge tone={artworkStatus.tone} data-testid='bible-drawing-status'>
                          {artworkStatus.label}
                        </Badge>

                        <div className='flex items-center gap-2 flex-wrap ml-auto'>
                          {/* Artist Actions */}
                          {isArtistUser && (
                            <>
                              {activeRevision?.reviewStatus === 'ConceptSubmitted' && (
                                <button
                                  type='button'
                                  disabled={Boolean(artistBlockedReason)}
                                  title={artistBlockedReason ?? undefined}
                                  onClick={() => conceptFileInputRef.current?.click()}
                                  className='px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm hover:shadow transition-all cursor-pointer active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
                                  data-testid='detail-artist-resubmit-btn'
                                >
                                  <RotateCcw className='w-3.5 h-3.5' />
                                  <span>
                                    {t('bible.detailModal.artistResubmitBtn', '🔄 Nộp lại bản vẽ')}
                                  </span>
                                </button>
                              )}
                              {activeRevision?.reviewStatus === 'ReworkRequired' && (
                                <button
                                  type='button'
                                  disabled={Boolean(artistBlockedReason)}
                                  title={artistBlockedReason ?? undefined}
                                  onClick={() => conceptFileInputRef.current?.click()}
                                  className='px-3.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm hover:shadow transition-all cursor-pointer active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
                                  data-testid='detail-artist-rework-btn'
                                >
                                  <RotateCcw className='w-3.5 h-3.5' />
                                  <span>
                                    {t('bible.detailModal.artistReworkBtn', 'Nộp bản vẽ sửa đổi')}
                                  </span>
                                </button>
                              )}
                            </>
                          )}

                          {/* Writer soft endorsement (Q20 bước 2) */}
                          {isWriterUser &&
                            !isProducerUser &&
                            !isHistoricalConcept &&
                            seriesId &&
                            activeRevision?.reviewStatus === 'ConceptSubmitted' && (
                              <button
                                type='button'
                                disabled={isEndorsing}
                                aria-pressed={Boolean(activeRevision.writerEndorsement?.endorsed)}
                                onClick={() => void handleToggleEndorse(activeRevision)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60 ${
                                  activeRevision.writerEndorsement?.endorsed
                                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }`}
                                data-testid='detail-writer-endorse-btn'
                              >
                                <Check className='w-3.5 h-3.5' />
                                <span>
                                  {activeRevision.writerEndorsement?.endorsed
                                    ? t('review.bibleReview.endorsedToggleBtn', {
                                        version: activeRevision.versionNumber,
                                      })
                                    : t('review.bibleReview.endorseBtn')}
                                </span>
                              </button>
                            )}

                          {/* Editor thấy Writer đã xác nhận tạo hình */}
                          {!isWriterUser &&
                            activeRevision?.reviewStatus === 'ConceptSubmitted' &&
                            activeRevision.writerEndorsement?.endorsed && (
                              <Badge tone='success' data-testid='detail-writer-endorsed-badge'>
                                {t('review.bibleReview.writerEndorsedBadge', {
                                  version: activeRevision.versionNumber,
                                })}
                              </Badge>
                            )}

                          {/* Editor Confirm (= Lock Canon) Action per Q20/Q22 */}
                          {isEditorUser &&
                            !isProducerUser &&
                            !isEditorOwnSubmission &&
                            !isHistoricalConcept &&
                            (entity.isVisualDesign ?? (isCharacter || isLocation || isProp)) &&
                            activeRevision &&
                            revisionStatus !== 'CanonLocked' && (
                              <button
                                type='button'
                                disabled={
                                  isLocking || activeRevision.reviewStatus === 'ReworkRequired'
                                }
                                onClick={() => void handleLock(activeRevision)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs transition-all ${
                                  activeRevision.reviewStatus === 'ReworkRequired'
                                    ? 'bg-studio-track text-studio-ink-subtle cursor-not-allowed opacity-60'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer active:scale-[0.98]'
                                }`}
                                title={
                                  activeRevision.reviewStatus === 'ReworkRequired'
                                    ? t(
                                        'bible.detailModal.confirmAndLockReworkWarning',
                                        'Bản vẽ đang bị yêu cầu vẽ lại; cần Artist nộp lại concept trước khi duyệt',
                                      )
                                    : t(
                                        'bible.detailModal.confirmAndLockTitle',
                                        'Xác nhận thiết kế và khoá Canon',
                                      )
                                }
                                data-testid='detail-confirm-btn'
                              >
                                <span className='inline-flex items-center gap-1.5'>
                                  <CheckCircle2 className='w-3.5 h-3.5' />
                                  <span>
                                    {isLocking
                                      ? t('bible.detailModal.confirmingLock', 'Đang xác nhận...')
                                      : t(
                                          'bible.detailModal.confirmAndLockBtn',
                                          'Xác nhận & khoá Canon',
                                        )}
                                  </span>
                                </span>
                              </button>
                            )}

                          {/* Request Rework Action (Writer + Editor + Producer per Q22) */}
                          {canRequestArtworkRework && activeRevision && selectedImageUrl && (
                            <button
                              type='button'
                              disabled={revisionStatus === 'CanonLocked' || isLocking}
                              onClick={() => handleRequestRework(activeRevision)}
                              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-2xs transition-all ${
                                revisionStatus === 'CanonLocked'
                                  ? 'bg-studio-hover text-studio-ink-subtle border border-studio-line-soft cursor-not-allowed opacity-50'
                                  : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer active:scale-[0.98]'
                              }`}
                              title={
                                revisionStatus === 'CanonLocked'
                                  ? t(
                                      'bible.detailModal.reworkLockedNotice',
                                      'Phiên bản này đã khoá Canon, không thể yêu cầu vẽ lại.',
                                    )
                                  : t(
                                      'bible.detailModal.requestArtistRework',
                                      'Yêu cầu Artist chỉnh sửa lại bản vẽ',
                                    )
                              }
                              data-testid='detail-rework-btn'
                            >
                              <Palette className='w-3.5 h-3.5 text-rose-600' />
                              <span>
                                {t('bible.detailModal.reworkArtworkBtn', 'Yêu cầu vẽ lại')}
                              </span>
                            </button>
                          )}

                          {/* Request Info Changes (Editor + Producer) */}
                          {canComment && (isEditorUser || canEndorse) && (
                            <button
                              type='button'
                              disabled={isLocking}
                              onClick={() => {
                                setRequestInfoField('desc');
                                setRequestInfoNote('');
                                setIsRequestInfoOpen(true);
                              }}
                              className='px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-2xs transition-all bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 cursor-pointer active:scale-[0.98]'
                              title={t('bible.detailModal.requestInfoBtnTitle')}
                              data-testid='detail-request-info-btn'
                            >
                              <Edit3 className='w-3.5 h-3.5 text-amber-700' />
                              <span>{t('bible.detailModal.requestInfoBtn')}</span>
                            </button>
                          )}

                          {/* Canon locked status badge */}
                          {(activeRevision?.reviewStatus === 'CanonLocked' ||
                            !(entity.isVisualDesign ?? isCharacter)) && (
                            <div className='px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium flex items-center gap-1.5'>
                              <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                              <span>
                                {t(
                                  'bible.detailModal.referenceForCategory',
                                  { category: getCategoryLabel(entity.category) },
                                  `Tham chiếu ${getCategoryLabel(entity.category)}`,
                                )}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* CONCEPT REVIEW: VERSIONS LIST (BIB-10 FE) */}
                      {conceptVersions.length > 0 && (
                        <div
                          className='mt-4 pt-3 border-t border-studio-line-soft/80 space-y-2'
                          data-testid='concept-versions-list'
                        >
                          <div className='flex items-center justify-between text-xs font-bold text-studio-ink-muted'>
                            <div className='flex items-center gap-1.5'>
                              <History className='w-3.5 h-3.5 text-studio-ink-subtle' />
                              <span>
                                {t(
                                  'bible.detailModal.conceptSubmissions',
                                  { count: conceptVersions.length },
                                  `Các bản nộp Concept Art (${conceptVersions.length})`,
                                )}
                              </span>
                            </div>
                            <span className='text-studio-ink-subtle font-normal'>
                              {t(
                                'bible.detailModal.clickToReviewSubmissions',
                                'Nhấn để xem lại từng bản nộp',
                              )}
                            </span>
                          </div>
                          <div className='flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar'>
                            {conceptVersions.map((evt, idx) => {
                              const verNum = evt.conceptVersionNumber ?? idx + 1;
                              const isSelected = (viewedConcept?.id ?? currentConceptId) === evt.id;
                              return (
                                <button
                                  key={evt.id || idx}
                                  type='button'
                                  aria-pressed={isSelected}
                                  title={evt.comment || undefined}
                                  onClick={() => {
                                    clearConceptFile();
                                    setSelectedConceptEventId(evt.id || null);
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border shrink-0 transition-all cursor-pointer flex items-center gap-2 ${
                                    isSelected
                                      ? 'bg-studio-hover border-stone-500 text-studio-ink shadow-2xs font-bold ring-1 ring-stone-400/30'
                                      : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:border-studio-line'
                                  }`}
                                  data-testid={`concept-version-item-${verNum}`}
                                >
                                  <span className='w-2 h-2 rounded-full bg-orange-500' />
                                  <span>
                                    {t('bible.detailModal.conceptIteration', { n: verNum })}
                                  </span>
                                  <span className='text-studio-ink-subtle font-mono text-xs'>
                                    {evt.createdAt
                                      ? new Date(evt.createdAt).toLocaleDateString('vi-VN')
                                      : ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}
              {/* CONCEPT REVIEW: COMMENTS (BIB-10 FE) — cột phải, luôn hiện ô nhận xét */}
              {isVisualDesign && (
                <section
                  className='min-w-0 self-start space-y-3 @min-[48rem]/dossier:col-span-2 @min-[70rem]/dossier:col-span-1'
                  data-testid='bible-comments-column'
                >
                  {selectedImageUrl && (
                    <div
                      id='concept-comments-section'
                      className='flex min-w-0 flex-col gap-3 rounded-xl border border-studio-line-soft/90 bg-studio-paper-pure p-4 shadow-[0_2px_10px_-3px_rgba(23,23,23,0.06)]'
                      data-testid='concept-comments-section'
                      tabIndex={-1}
                    >
                      <div className='flex items-center justify-between'>
                        <div className='flex items-center gap-2 text-xs sm:text-sm font-bold text-studio-ink'>
                          <MessageSquare className='w-4 h-4 text-studio-ink-subtle' />
                          <span>
                            {t('bible.detailModal.conceptCommentsTitle', 'Nhận xét Concept Art')}
                          </span>
                          <span className='px-2 py-0.5 rounded-full bg-studio-hover text-studio-ink-muted text-xs font-semibold'>
                            {conceptComments.length}
                          </span>
                        </div>
                      </div>

                      {/* Comments List */}
                      {loadingComments ? (
                        <div className='py-4 text-center text-xs text-studio-ink-subtle'>
                          {t('bible.detailModal.loadingComments', 'Đang tải nhận xét...')}
                        </div>
                      ) : conceptComments.length === 0 ? (
                        <div className='p-3 text-center text-xs text-studio-ink-subtle italic bg-studio-paper-warm/60 rounded-xl border border-studio-line-soft/60'>
                          {t(
                            'bible.detailModal.noCommentsYet',
                            'Chưa có nhận xét nào cho bản vẽ này.',
                          )}
                        </div>
                      ) : (
                        <div className='space-y-2.5'>
                          {conceptComments.map((c) => {
                            const isResolved = Boolean(c.resolvedAt);
                            const authorName =
                              c.authorDisplayName?.trim() ||
                              c.authorName?.trim() ||
                              t('bible.detailModal.memberLabel', 'Thành viên');
                            const authorRole = normalizeWorkspaceRole(c.authorRole);
                            return (
                              <div
                                key={c.id}
                                className={`p-3 rounded-xl border text-xs space-y-2 transition-all ${
                                  isResolved
                                    ? 'bg-studio-paper-warm/70 border-studio-line-soft text-studio-ink-subtle opacity-80'
                                    : 'bg-studio-paper-pure border-studio-line-soft shadow-2xs text-studio-ink'
                                }`}
                                data-testid={`concept-comment-${c.id}`}
                              >
                                <div className='flex items-center justify-between gap-2'>
                                  <div className='flex items-center gap-2 min-w-0'>
                                    <span className='font-bold text-studio-ink truncate'>
                                      {authorName}
                                    </span>
                                    {authorRole && (
                                      <span className='whitespace-nowrap rounded-full bg-studio-hover px-1.5 py-0.5 text-xs font-semibold text-studio-ink-muted'>
                                        {authorRole === 'WRITER'
                                          ? t('bible.detailModal.roleWriter')
                                          : authorRole === 'ARTIST'
                                            ? t('bible.detailModal.roleArtist')
                                            : authorRole === 'EDITOR'
                                              ? t('bible.detailModal.roleEditor')
                                              : t('bible.detailModal.roleViewer')}
                                      </span>
                                    )}
                                    <span className='text-studio-ink-subtle font-mono text-xs'>
                                      {new Date(c.createdAt).toLocaleDateString('vi-VN')}
                                    </span>
                                  </div>
                                  <div className='flex items-center gap-1.5 shrink-0'>
                                    {isResolved && (
                                      <span className='inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200'>
                                        <Check className='w-3 h-3 text-emerald-600' />
                                        {t('bible.detailModal.resolvedBadge', 'Đã giải quyết')}
                                      </span>
                                    )}
                                    {(isWriterUser || isEditorUser) && (
                                      <button
                                        type='button'
                                        onClick={() => void handleResolveComment(c.id, isResolved)}
                                        className='px-2 py-0.5 text-xs font-medium text-studio-ink-muted hover:text-studio-ink bg-studio-hover hover:bg-studio-track rounded border border-studio-line-soft transition cursor-pointer'
                                        data-testid={`resolve-comment-btn-${c.id}`}
                                        title={
                                          isResolved
                                            ? t(
                                                'bible.detailModal.reopenCommentTitle',
                                                'Mở lại nhận xét',
                                              )
                                            : t(
                                                'bible.detailModal.resolveCommentTitle',
                                                'Đánh dấu đã giải quyết',
                                              )
                                        }
                                      >
                                        {isResolved
                                          ? t('bible.detailModal.reopenBtn', 'Mở lại')
                                          : t('bible.detailModal.resolveBtn', 'Giải quyết')}
                                      </button>
                                    )}
                                    {canReply && (
                                      <button
                                        type='button'
                                        onClick={() =>
                                          setActiveReplyId(activeReplyId === c.id ? null : c.id)
                                        }
                                        className='px-2 py-0.5 text-xs font-medium text-studio-ink-subtle hover:text-studio-ink bg-studio-hover hover:bg-studio-track rounded border border-studio-line transition cursor-pointer flex items-center gap-1'
                                        data-testid={`reply-comment-btn-${c.id}`}
                                      >
                                        <CornerDownRight className='w-3 h-3' />
                                        <span>{t('bible.detailModal.replyBtn', 'Trả lời')}</span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <p className='text-xs leading-relaxed text-studio-ink whitespace-pre-wrap'>
                                  {c.body}
                                </p>

                                {/* Nested Replies */}
                                {c.replies && c.replies.length > 0 && (
                                  <div className='pl-3 border-l-2 border-studio-line-soft space-y-1.5 pt-1 mt-1'>
                                    {c.replies.map((r) => {
                                      const replyAuthorName =
                                        r.authorDisplayName?.trim() ||
                                        r.authorName?.trim() ||
                                        t('bible.detailModal.memberLabel', 'Thành viên');
                                      return (
                                        <div
                                          key={r.id}
                                          className='bg-studio-paper-warm p-2 rounded-lg text-xs space-y-1'
                                        >
                                          <div className='flex items-center gap-2 text-xs text-studio-ink-subtle'>
                                            <span className='font-bold text-studio-ink'>
                                              {replyAuthorName}
                                            </span>
                                            <span className='font-mono'>
                                              {new Date(r.createdAt).toLocaleDateString('vi-VN')}
                                            </span>
                                          </div>
                                          <p className='text-studio-ink-muted'>{r.body}</p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Inline Reply Box */}
                                {canReply && activeReplyId === c.id && (
                                  <div className='pt-2 flex items-center gap-2'>
                                    <input
                                      type='text'
                                      value={replyTextMap[c.id] || ''}
                                      onChange={(e) =>
                                        setReplyTextMap((prev) => ({
                                          ...prev,
                                          [c.id]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                          if (
                                            e.nativeEvent?.isComposing ||
                                            (e as any).keyCode === 229
                                          )
                                            return;
                                          e.preventDefault();
                                          void handleReplyComment(c.id);
                                        }
                                      }}
                                      placeholder={t(
                                        'bible.detailModal.replyPlaceholder',
                                        'Viết câu trả lời...',
                                      )}
                                      className='min-w-0 flex-1 px-3 py-1.5 text-xs bg-studio-paper-warm border border-studio-line-soft rounded-lg focus:outline-none focus:ring-1 focus:ring-studio-accent'
                                      data-testid={`reply-input-${c.id}`}
                                    />
                                    <button
                                      type='button'
                                      disabled={submittingComment || !replyTextMap[c.id]?.trim()}
                                      onClick={() => void handleReplyComment(c.id)}
                                      className='shrink-0 px-3 py-1.5 bg-stone-800 hover:bg-stone-900 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1'
                                      data-testid={`submit-reply-btn-${c.id}`}
                                    >
                                      <Send className='w-3 h-3' />
                                      <span>{t('bible.detailModal.sendReply', 'Gửi')}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Add Comment Input */}
                      {canComment && (
                        <div className='pt-2 flex items-center gap-2'>
                          <input
                            type='text'
                            value={newCommentText}
                            onChange={(e) => setNewCommentText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                if (e.nativeEvent?.isComposing || (e as any).keyCode === 229)
                                  return;
                                e.preventDefault();
                                void handleCreateComment();
                              }
                            }}
                            placeholder={t(
                              'bible.detailModal.newCommentPlaceholder',
                              'Thêm nhận xét về bản vẽ Concept Art...',
                            )}
                            className='min-w-0 flex-1 px-3 py-2 text-xs bg-studio-paper-warm hover:bg-studio-paper-pure border border-studio-line-soft rounded-xl focus:outline-none focus:ring-1 focus:ring-studio-accent transition'
                            data-testid='create-concept-comment-input'
                          />
                          <button
                            type='button'
                            disabled={submittingComment || !newCommentText.trim()}
                            onClick={() => void handleCreateComment()}
                            className='shrink-0 px-3 py-2 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5 active:scale-[0.98]'
                            data-testid='create-concept-comment-btn'
                          >
                            <Send className='w-3.5 h-3.5' />
                            <span>{t('bible.detailModal.sendComment', 'Gửi nhận xét')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <ArtistEntryProgress
                    reviewStatus={revisionStatus}
                    reworkFeedback={activeRevision?.reworkFeedback}
                    viewing={conceptFile ? 'preview' : isHistoricalConcept ? 'history' : 'revision'}
                    hasAngles={Boolean(entity.gallery && entity.gallery.length > 0)}
                    anglesLabel={visualCardInfo.tab2}
                    auditLogs={auditLogs}
                    onUpload={
                      isArtistUser && onSubmitConceptFile && !isStubEntity
                        ? () => conceptFileInputRef.current?.click()
                        : undefined
                    }
                  />
                  {/* TASK-44.7: người vẽ được giao + Editor giao việc */}
                  {(designAssignee || canAssignDesign) && (
                    <div
                      className='space-y-2 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-3'
                      data-testid='detail-design-assignment'
                    >
                      <h3 className='text-sm font-bold text-studio-ink'>
                        {t('bible.assignDesign.title')}
                      </h3>
                      {designAssignee && (
                        <p
                          className='text-xs font-semibold text-studio-ink'
                          data-testid='detail-design-assignee'
                        >
                          {t('bible.assignDesign.assigneeChip', {
                            name: designAssigneeName ?? '',
                          })}
                          {designAssignee.dueDate
                            ? ` · ${t('bible.assignDesign.dueChip', { due: formatDueDate(designAssignee.dueDate) })}`
                            : ''}
                        </p>
                      )}
                      {canAssignDesign && (
                        <>
                          <BibleAssigneeRow
                            label={t('bible.assignDesign.entryLabel')}
                            artists={seriesArtists}
                            initialUserId={entryAssignee.assignedArtistUserId}
                            initialDueDate={entryAssignee.assignmentDueDate}
                            chapterDueItems={entryQueueItems}
                            testId='detail-assign-entry'
                            onSave={(artistUserId, dueDate) =>
                              handleAssignDesign(null, artistUserId, dueDate)
                            }
                          />
                          {activeRevision &&
                            !isHistoricalConcept &&
                            activeRevision.reviewStatus !== 'CanonLocked' && (
                              <BibleAssigneeRow
                                label={t('bible.assignDesign.eraLabel')}
                                hint={
                                  !activeRevision.assignedArtistUserId &&
                                  entryAssignee.assignedArtistUserId
                                    ? t('bible.assignDesign.eraFallback', {
                                        name:
                                          artistNameOf(entryAssignee.assignedArtistUserId) ?? '',
                                      })
                                    : null
                                }
                                artists={seriesArtists}
                                initialUserId={activeRevision.assignedArtistUserId}
                                initialDueDate={activeRevision.assignmentDueDate}
                                chapterDueItems={eraQueueItems}
                                testId='detail-assign-era'
                                onSave={(artistUserId, dueDate) =>
                                  handleAssignDesign(activeRevision.id, artistUserId, dueDate)
                                }
                              />
                            )}
                        </>
                      )}
                      {artistBlockedReason && (
                        <p
                          className='text-xs font-semibold text-amber-800'
                          data-testid='detail-artist-not-assignee'
                        >
                          {artistBlockedReason}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );

  const finalContent = (
    <>
      <div className='w-full'>{modalContent}</div>

      {/* REQUEST INFO CHANGE MODAL */}
      <Modal
        isOpen={isRequestInfoOpen}
        onClose={() => setIsRequestInfoOpen(false)}
        title={t('bible.detailModal.requestInfoModalTitle')}
        size='md'
        closeLabel={t('bible.view.closeBtn')}
        footer={
          <>
            <button
              type='button'
              onClick={() => setIsRequestInfoOpen(false)}
              className='px-3 py-1.5 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink'
            >
              {t('bible.detailModal.cancel')}
            </button>
            <button
              type='button'
              disabled={!requestInfoNote.trim() || submittingInfoRequest}
              onClick={handleSendRequestInfo}
              className='px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer'
              data-testid='submit-request-info-btn'
            >
              <Send className='w-3.5 h-3.5' />
              <span>{t('bible.detailModal.requestInfoSubmitBtn')}</span>
            </button>
          </>
        }
      >
        <div className='space-y-4 text-studio-ink'>
          <p className='text-xs text-studio-ink-muted leading-relaxed'>
            {t('bible.detailModal.requestInfoModalDescPrefix')}{' '}
            <strong className='font-bold text-studio-ink'>{entity.name}</strong>.
          </p>
          <div>
            <label className='block text-xs font-bold text-studio-ink-muted mb-1.5'>
              {t('bible.detailModal.requestInfoFieldLabel')}
            </label>
            <select
              value={requestInfoField}
              onChange={(e) =>
                setRequestInfoField(
                  e.target.value as 'desc' | 'name' | 'subtitle' | 'attributes' | 'all',
                )
              }
              className='w-full px-3 py-2 text-xs border border-studio-line rounded-lg bg-studio-paper-pure focus:outline-none focus:border-amber-500'
            >
              <option value='desc'>{t('bible.detailModal.requestInfoFieldDesc')}</option>
              <option value='name'>{t('bible.detailModal.requestInfoFieldName')}</option>
              <option value='subtitle'>{t('bible.detailModal.requestInfoFieldSubtitle')}</option>
              <option value='attributes'>
                {t('bible.detailModal.requestInfoFieldAttributes')}
              </option>
              <option value='all'>{t('bible.detailModal.requestInfoFieldAll')}</option>
            </select>
          </div>
          <div>
            <label className='block text-xs font-bold text-studio-ink-muted mb-1.5'>
              {t('bible.detailModal.requestInfoNoteLabel')}
            </label>
            <textarea
              rows={4}
              value={requestInfoNote}
              onChange={(e) => setRequestInfoNote(e.target.value)}
              placeholder={t('bible.detailModal.requestInfoNotePlaceholder')}
              className='w-full px-3 py-2 text-xs border border-studio-line rounded-lg bg-studio-paper-pure focus:outline-none focus:border-amber-500'
            />
          </div>
        </div>
      </Modal>

      {!onOpenDefineStub && (
        <DefineStubModal
          isOpen={isLocalDefineOpen}
          entity={entity}
          seriesId={seriesId}
          isWriter={canDefineStub}
          onClose={() => setIsLocalDefineOpen(false)}
          onDefined={async () => {
            setLocalDefinedForId(entity.id);
            onDefinedStub?.();
            if (seriesId) {
              try {
                const revs = await bibleService.getEntryHistory(seriesId, entity.id);
                if (revs && revs.length > 0) setAllRevisions(revs);
              } catch {
                // ignore
              }
            }
          }}
          onShowToast={onShowToast}
        />
      )}
    </>
  );

  return finalContent;
};
