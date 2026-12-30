import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  X,
  Lock,
  History,
  GitCommit,
  Eye,
  Layers,
  Palette,
  Sparkles,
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
  MapPin,
  Wrench,
  Zap,
  Trash2,
  Star,
} from 'lucide-react';
import { BibleEntity, normalizeWorkspaceRole } from '@/types';
import {
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleConceptCommentDto,
  bibleService,
} from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Alert, Button, Card, CountChip, Drawer, Modal, Spinner, useEscapeKey } from '@/shared/ui';
import { isAiImageSeries } from '@/shared/features/ai-agents/aiImageFeature';
import { cn } from '@/lib/utils';
import { translate, useTranslation } from '@/lib/i18n';
import { useUploadLimit } from '@/hooks/useUploadLimit';
import { BibleStubAiDraftSection } from './BibleStubAiDraftSection';
import { formatDueDate } from './BibleDesignAssignment';
import { effectiveDesignAssignee, useSeriesArtists } from './bibleDesignAssignee';
import { getCategoryLabel } from './bibleCategory';
import {
  specCategoryOf,
  parseBibleDetails,
  parseArtistNoteSpecs,
  sanitizeArtistNotes,
} from './bibleSpec';
import type { BibleEntryUsageDto } from '@/services/bible.service';
import { ArtistEntryContext, ArtistEntryProgress } from './ArtistEntryPanels';
import { BibleConceptAiOrigin } from './BibleConceptAiOrigin';
import { buildBibleAuditLogs } from './bibleAuditLog';
import { getBibleRevisionPreview } from './bibleRevisionPreview';
import {
  type CharacterVariant,
  getRevisionVariantLabel,
  groupRevisionsIntoVariants,
} from './revisionVariants';

export type { CharacterVariant } from './revisionVariants';

/** Cột phải của màn bản vẽ: các mục nối nhau trong một khung, ngăn bằng đường kẻ mảnh. */
const SIDE_COLUMN =
  '@min-[56rem]/dossier:col-start-2 @min-[56rem]/dossier:border-l @min-[56rem]/dossier:border-studio-line-soft';
const SIDE_HEAD = 'px-4 pt-4 pb-2';

const LazyBibleModelSheetStudio = React.lazy(
  () => import('@/roles/artist/components/BibleModelSheetStudio'),
);

const getVariantIcon = (name?: string | null, category?: string | number) => {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('loc') || cat === '2') return <MapPin className='w-3.5 h-3.5 shrink-0' />;
  if (cat.includes('prop') || cat === '3') return <Wrench className='w-3.5 h-3.5 shrink-0' />;
  if (cat.includes('term') || cat.includes('lore') || cat === '4' || cat === '6') {
    return <FileText className='w-3.5 h-3.5 shrink-0' />;
  }
  if (cat.includes('style') || cat.includes('rule') || cat === '5') {
    return <Palette className='w-3.5 h-3.5 shrink-0' />;
  }

  const lower = (name || '').toLowerCase();
  if (
    lower.includes('biến hình') ||
    lower.includes('ma hóa') ||
    lower.includes('form') ||
    lower.includes('chiến đấu') ||
    lower.includes('awakening')
  ) {
    return <Zap className='w-3.5 h-3.5 shrink-0' />;
  }
  return <User className='w-3.5 h-3.5 shrink-0' />;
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
  const stageInputId = useId();
  const descriptionInputId = useId();
  const [stageName, setStageName] = useState('Mặc định');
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
      setStageName(entity.stageName?.trim() || 'Mặc định');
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
    const trimmedStageName = stageName.trim() || 'Mặc định';

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const updatedDto = await bibleService.defineBibleEntry(seriesId, entity.id, {
        name: entity.name,
        description: trimmedDescription,
        artistNotes: trimmedDescription,
        detailsJson: JSON.stringify({ artistNotes: trimmedDescription }),
        stageName: trimmedStageName,
        variantLabel: trimmedStageName,
      });
      await onDefined(entity, {
        description: trimmedDescription,
        subtitle: '',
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
      className='rounded-none border border-studio-ink max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10 [&_button]:rounded-none [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-studio-focus-ring'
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
            const merged =
              draftSub?.trim() && draftDesc?.trim()
                ? `${draftSub.trim()} — ${draftDesc.trim()}`
                : draftDesc?.trim() || draftSub?.trim() || '';
            setDescription(merged);
            setSubmitError(null);
          }}
        />

        <div>
          <span className='block text-xs font-semibold text-studio-ink-muted mb-1'>
            {t('bible.defineStub.nameLabel')}
          </span>
          <div
            data-testid='define-entity-name-readonly'
            className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none text-xs font-bold text-studio-ink-muted select-none cursor-not-allowed'
          >
            {entity.name}
          </div>
        </div>

        <div>
          <label
            htmlFor={stageInputId}
            className='block text-xs font-semibold text-studio-ink-muted mb-1'
          >
            {t('bible.addEntityModal.variantLabel')} <span className='text-studio-danger'>*</span>
          </label>
          <input
            id={stageInputId}
            name='stageName'
            type='text'
            maxLength={100}
            required
            value={stageName}
            disabled={isSubmitting}
            onChange={(e) => setStageName(e.target.value)}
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
            placeholder={t('bible.addEntityModal.variantPlaceholder')}
            data-testid='define-entity-stage-input'
            className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-none text-xs text-studio-ink placeholder:text-studio-ink-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent disabled:opacity-60'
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
            className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-none text-xs text-studio-ink placeholder:text-studio-ink-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent disabled:opacity-60'
          />
        </div>

        {submitError && (
          <Alert tone='danger' data-testid='define-stub-error'>
            {submitError}
          </Alert>
        )}

        <div className='flex items-center justify-end gap-2 pt-3 border-t border-studio-line-soft'>
          <button
            type='button'
            disabled={isSubmitting}
            onClick={onClose}
            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring px-3.5 py-1.5 rounded-none border border-studio-line-soft hover:bg-studio-hover text-studio-ink-muted text-xs font-semibold cursor-pointer disabled:opacity-50'
          >
            {t('bible.defineStub.cancel')}
          </button>
          <button
            type='submit'
            disabled={isSubmitting || !description.trim()}
            data-testid='save-define-stub-btn'
            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring px-4 py-1.5 rounded-none bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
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
  workspaceId?: string | null;
  workspaceRole?: string | null;
  currentUserId?: string;
  /** Series cho tác giả solo tự khoá Canon bản mình vẽ (AllowSoloCreatorReview, ngoại lệ BR-06). */
  allowSoloCreatorReview?: boolean;
  /** Mức AI sinh ảnh của bộ truyện (hiện nút AI vẽ model sheet khi bật). */
  aiImageLevel?: string | null;
  canCreateDraft?: boolean;
  canEndorse?: boolean;
  canRequestRework?: boolean;
  seriesId?: string;
  onClose: () => void;
  onOpenHistory: (entity: BibleEntity) => void;
  onOpenAddRevision: (
    entity: BibleEntity,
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
  /** Q53: Writer chọn thời kỳ Mặc định của mục. */
  onSetDefaultStage?: (entity: BibleEntity, stageName: string) => Promise<void>;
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
  workspaceId,
  workspaceRole,
  currentUserId,
  allowSoloCreatorReview = false,
  aiImageLevel,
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
  onSetDefaultStage,
  onSubmitConceptFile,
  onToggleCrowd,
  onRefreshBible,
  entities,
}) => {
  const { t, lang } = useTranslation();
  const referenceLimit = useUploadLimit('referenceImage');
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [aiModelSheetOpen, setAiModelSheetOpen] = useState(false);
  const aiModelSheetReasonId = useId();
  const [conceptDraft, setConceptDraft] = useState<{ file: File; target: string } | null>(null);
  const [isSubmittingConcept, setIsSubmittingConcept] = useState(false);
  const conceptFileInputRef = useRef<HTMLInputElement>(null);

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
  const effectiveWorkspaceId = useMemo(() => {
    if (workspaceId?.trim()) return workspaceId.trim();
    try {
      const rawWs = localStorage.getItem('activeWorkspace');
      const ws = rawWs ? JSON.parse(rawWs) : null;
      return ws?.id || ws?.workspaceId || null;
    } catch {
      return null;
    }
  }, [workspaceId]);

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
  const confirm = useConfirm();
  const [eraActionBusy, setEraActionBusy] = useState(false);

  // Q53: Writer xoá bản chưa chương/Panel nào dùng; BE trả 409 kèm danh sách chương nếu đang dùng.
  const handleDeleteRevision = async (rev: BibleEntryRevisionDto) => {
    if (!onDeleteRevision) return;
    const ok = await confirm({
      title: t('bible.detailModal.deleteRevisionConfirmTitle', {
        version: rev.versionNumber,
        era: getRevisionVariantLabel(rev),
      }),
      description: t('bible.detailModal.deleteRevisionConfirmDesc'),
      confirmLabel: t('bible.detailModal.deleteRevisionBtn'),
      variant: 'danger',
    });
    if (!ok) return;
    setEraActionBusy(true);
    try {
      await onDeleteRevision(entity, rev);
      setAllRevisions((prev) => prev.filter((r) => r.id !== rev.id));
      setSelectedVersionId(null);
    } catch {
      // SeriesBibleView đã báo lỗi (409 kèm chương đang dùng)
    } finally {
      setEraActionBusy(false);
    }
  };

  const handleSetDefaultStage = async (stageName: string) => {
    if (!onSetDefaultStage) return;
    setEraActionBusy(true);
    try {
      await onSetDefaultStage(entity, stageName);
    } catch {
      // SeriesBibleView đã báo lỗi
    } finally {
      setEraActionBusy(false);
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

  // Q53: thời kỳ Mặc định do BE trả (Writer chọn, hoặc thời kỳ tạo đầu tiên).
  const defaultVariantKey = useMemo(() => {
    const stage = rawEntry?.defaultStageName?.trim().toLowerCase();
    if (!stage) return variants[0]?.variantKey;
    return (
      variants.find(
        (variant) =>
          (variant.latestRevision.stageName ?? '').trim().toLowerCase() === stage ||
          variant.variantLabel.trim().toLowerCase() === stage,
      )?.variantKey ?? variants[0]?.variantKey
    );
  }, [variants, rawEntry?.defaultStageName]);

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

  // TASK-44.7: Artist khác người được giao bị chặn nộp. Editor giao ở tab Quản lý sản xuất.
  const { nameOf: artistNameOf } = useSeriesArtists(seriesId, isArtistUser);
  const entryAssignee = {
    assignedArtistUserId: rawEntry?.assignedArtistUserId ?? null,
    assignmentDueDate: rawEntry?.assignmentDueDate ?? null,
  };
  const designAssignee = effectiveDesignAssignee(entryAssignee, activeRevision);
  const designAssigneeName = designAssignee
    ? (artistNameOf(designAssignee.userId) ?? t('bible.assignDesign.unassigned'))
    : null;
  const artistBlockedReason =
    isArtistUser && designAssignee && currentUserId && designAssignee.userId !== currentUserId
      ? t('bible.assignDesign.notAssignee', { name: designAssigneeName ?? '' })
      : null;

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
      // Thời kỳ khác thời kỳ chính cũng đọc mô tả từ bản của nó; trước đây chỉ đọc khi chọn phiên bản,
      // nên thời kỳ "Trưởng thành" hiện mô tả của thời kỳ chính cạnh ghi chú của chính nó.
      rawEntry &&
      activeRevision &&
      (selectedVersionId || activeRevision.id !== rawEntry.effectiveRevision?.id)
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
  const auditLogs = useMemo(
    () =>
      buildBibleAuditLogs({
        revision: activeRevision,
        variantRevisions: activeVariant?.revisions,
        entryName: entity.name,
        entryCreatedAt: rawEntry?.createdAt,
        dateLocale,
        t,
      }),
    [activeRevision, activeVariant, rawEntry, entity.name, dateLocale, t],
  );

  const modalContainerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Workbench lives inside App Shell; Escape only navigates back when it is the topmost layer.
  useEscapeKey(true, () => {
    if (
      document.querySelector('[data-child-modal="true"]') ||
      document.querySelector('[role="dialog"]')
    ) {
      return;
    }
    onClose();
  });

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

  const isCrowdEntity = Boolean(entity.isCrowd ?? rawEntry?.isCrowd);
  const isCurrentVariantCanonLocked = activeRevision
    ? Boolean(activeRevision.isLocked) || activeRevision.reviewStatus === 'CanonLocked'
    : Boolean(entity.isLocked);
  const canShowAiModelSheetButton =
    isArtistUser &&
    Boolean(seriesId) &&
    isAiImageSeries(aiImageLevel) &&
    isVisualDesign &&
    !isStubEntity &&
    !isCrowdEntity;
  const aiModelSheetDisabledReason =
    artistBlockedReason ||
    (isCurrentVariantCanonLocked ? t('features.aiStudio.bible.locked') : null);

  useEffect(() => {
    setAiModelSheetOpen(false);
  }, [entity.id, canShowAiModelSheetButton]);

  const handleAiModelSheetUsed = async (updated?: BibleEntryRevisionDto) => {
    if (updated?.id) {
      setAllRevisions((current) => [
        updated,
        ...current.filter((revision) => revision.id !== updated.id),
      ]);
      if (currentConceptTarget.current === conceptTarget) {
        setSelectedVersionId(updated.id);
        setSelectedVariantKey(groupRevisionsIntoVariants([updated])[0].variantKey);
      }
    }
    onRefreshBible?.();
    if (seriesId && entity.id) {
      try {
        const revs = await bibleService.getEntryHistory(seriesId, entity.id);
        if (revs && revs.length > 0) setAllRevisions(revs);
      } catch {
        // Bỏ qua lỗi phụ khi đã gọi onRefreshBible
      }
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

  const notesInputId = useId();
  const [specDraft, setSpecDraft] = useState<string | null>(null);
  const [savingSpec, setSavingSpec] = useState(false);
  useEffect(() => {
    setSpecDraft(null);
  }, [activeRevision?.id]);
  const canInlineEditSpec =
    !isStubEntity &&
    isWriterUser &&
    !!onSaveSpecFields &&
    activeRevision?.reviewStatus !== 'CanonLocked';
  const showNotesSummary = isVisualDesign || isArtistUser;
  const ownDescription = (revisionPreview?.description ?? entity.description ?? '').trim();
  const artistNotes = sanitizeArtistNotes(variantAttributes.raw.artistNotes);
  const normalizedNotes = artistNotes.replace(/\s+/g, ' ');
  // Thời kỳ phụ tạo trước bản sửa 2026-12-11 mang mô tả chép từ thời kỳ khác (vd. "15 tuổi" của Mặc định
  // trong thời kỳ "Trưởng thành 23 tuổi"). Khi đó ghi chú của chính thời kỳ là mô tả đúng cho họa sĩ.
  const isInheritedDescription =
    normalizedNotes !== '' &&
    !!rawEntry &&
    !!activeVariant &&
    activeVariant.variantKey !== defaultVariantKey &&
    variants.some(
      (variant) =>
        variant.variantKey !== activeVariant.variantKey &&
        (getBibleRevisionPreview(rawEntry, variant.latestRevision).description ?? '')
          .trim()
          .replace(/\s+/g, ' ') === ownDescription.replace(/\s+/g, ' '),
    );
  const entryDescription = isInheritedDescription ? artistNotes : ownDescription;
  const normalizedDescription = entryDescription.replace(/\s+/g, ' ');
  const distinctNotes = normalizedDescription === normalizedNotes ? '' : artistNotes;
  const visualDna = !isHistoricalConcept ? (activeRevision?.visualDna?.trim() ?? '') : '';
  const showDescription =
    entryDescription && (!distinctNotes || !normalizedNotes.includes(normalizedDescription));
  const specDraftDirty = specDraft !== null && specDraft.trim() !== artistNotes;
  const handleSaveSpecDraft = async () => {
    if (!onSaveSpecFields || !specDraftDirty || specDraft === null || savingSpec) return;
    const attrs: Record<string, unknown> = { ...variantAttributes.raw };
    if (specDraft.trim()) attrs.artistNotes = specDraft.trim();
    else delete attrs.artistNotes;
    const activeVariantRevs = activeVariant?.revisions ?? [];
    const expected = activeVariantRevs.length
      ? Math.max(...activeVariantRevs.map((r) => r.versionNumber || 0))
      : (activeRevision?.versionNumber ?? 1);
    setSavingSpec(true);
    try {
      // Mô tả vốn chép từ ghi chú (định nghĩa mục, tạo thời kỳ chỉ có tên) thì đi theo ghi chú mới;
      // giữ mô tả cũ sẽ hiện hai tuổi mâu thuẫn (vd. thời kỳ "Trưởng thành" vẫn ghi "15 tuổi").
      const notesMirrorDescription =
        normalizedNotes !== '' && normalizedNotes === normalizedDescription;
      const ok = await onSaveSpecFields(
        {
          ...entity,
          description:
            notesMirrorDescription && specDraft.trim() ? specDraft.trim() : entryDescription,
        },
        attrs,
        (activeRevision?.stageName ?? '').trim(),
        expected,
        activeRevision?.id,
      );
      if (ok) setSpecDraft(null);
    } finally {
      setSavingSpec(false);
    }
  };

  const entrySummary = showNotesSummary ? (
    <div className='space-y-1.5' data-testid='bible-entry-summary'>
      {entity.subtitle && <p className='text-sm text-studio-ink-muted'>{entity.subtitle}</p>}
      {(entity.tags ?? []).filter((tag) => tag && tag !== entity.code).length > 0 && (
        <ul className='flex flex-wrap gap-1.5'>
          {(entity.tags ?? [])
            .filter((tag) => tag && tag !== entity.code)
            .map((tag) => (
              <li
                key={tag}
                className='border border-studio-line-soft px-2 py-0.5 text-xs text-studio-ink-muted'
              >
                {tag}
              </li>
            ))}
        </ul>
      )}
      {showDescription && (
        <p className='whitespace-pre-line break-words text-sm leading-relaxed text-studio-ink'>
          {entryDescription}
        </p>
      )}
    </div>
  ) : null;

  const revisionStatusLabel = (status?: string | null) =>
    status === 'CanonLocked'
      ? t('bible.detailModal.officialBadge')
      : status === 'ConceptSubmitted'
        ? t('bible.detailModal.pendingReview')
        : status === 'ReworkRequired'
          ? t('bible.detailModal.stepRework')
          : t('bible.detailModal.draftBadge');
  const revisionStatusTone = (status?: string | null) =>
    status === 'ReworkRequired' ? 'rework' : status === 'ConceptSubmitted' ? 'waiting' : 'todo';
  const isEmptyDraft = (rev: BibleEntryRevisionDto) =>
    (rev.reviewStatus ?? 'Draft') === 'Draft' && !rev.conceptImageUrl && !rev.referenceImageUrl;

  // Thẻ phiên bản dùng chung: cột bên ở màn đặc tả, cột nhận xét ở màn duyệt bản vẽ.
  const versionsCard = (
    <div
      className={cn(
        'flex min-w-0 flex-col',
        !isVisualDesign && 'border border-studio-line bg-studio-paper-pure xl:min-h-0',
      )}
      data-testid='bible-versions-card'
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2',
          isVisualDesign ? SIDE_HEAD : 'border-b border-studio-line-soft px-4 py-3',
        )}
      >
        <h3 className='min-w-0 truncate text-sm font-bold text-studio-ink'>
          {isVisualDesign
            ? t('bible.detailModal.versionsTitle')
            : t('bible.detailModal.versionsAndAudit')}
        </h3>
        {!isVisualDesign && (
          <button
            type='button'
            onClick={() => onOpenHistory(entity)}
            className='whitespace-nowrap shrink-0 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink px-2.5 py-1 rounded-none border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover transition cursor-pointer'
          >
            {t('bible.detailModal.historyQuickBtn', 'Lịch sử')}
          </button>
        )}
      </div>

      <div
        className={cn('flex min-h-0 flex-1 flex-col gap-2.5', isVisualDesign ? 'px-4 pb-4' : 'p-3')}
      >
        {/* Version list */}
        <div className='space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5 xl:max-h-36'>
          {activeVariant?.revisions && activeVariant.revisions.length > 0 ? (
            activeVariant.revisions.map((rev) => {
              const isSelected = rev.id === activeRevision?.id;
              const isCanon = rev.reviewStatus === 'CanonLocked';
              return (
                <button
                  type='button'
                  key={rev.id}
                  onClick={() => setSelectedVersionId(rev.id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-none border p-2.5 text-left text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent ${
                    isSelected
                      ? 'bg-studio-hover border-studio-line-control font-semibold'
                      : 'bg-studio-paper-pure border-studio-line-soft hover:border-studio-line'
                  }`}
                >
                  <div className='flex items-center gap-1.5 min-w-0 flex-wrap'>
                    <span className='font-mono font-bold text-studio-ink shrink-0'>
                      v{rev.versionNumber}
                    </span>
                    <StatusText
                      tone={
                        isCanon
                          ? 'done'
                          : rev.reviewStatus === 'ReworkRequired'
                            ? 'rework'
                            : 'waiting'
                      }
                    >
                      {' '}
                      {revisionStatusLabel(rev.reviewStatus)}
                    </StatusText>
                    {(rev.currentConceptVersionNumber || 0) > 1 && (
                      <span className='text-xs px-1.5 py-0.5 bg-studio-hover text-studio-ink-muted border border-studio-line-soft whitespace-nowrap'>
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

        {isWriterUser && !isStubEntity && activeRevision && activeVariant && (
          <div className='flex flex-wrap gap-1.5' data-testid='era-actions'>
            {onSetDefaultStage &&
              variants.length > 1 &&
              activeVariant.variantKey !== defaultVariantKey && (
                <button
                  type='button'
                  disabled={eraActionBusy}
                  onClick={() =>
                    void handleSetDefaultStage(
                      activeVariant.latestRevision.stageName ?? activeVariant.variantLabel,
                    )
                  }
                  data-testid='set-default-era-btn'
                  className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-none border border-studio-line bg-studio-paper-pure hover:bg-studio-hover text-xs font-semibold text-studio-ink transition cursor-pointer disabled:opacity-50'
                >
                  <Star className='w-3.5 h-3.5' />
                  {t('bible.detailModal.setDefaultEraBtn')}
                </button>
              )}
            {onDeleteRevision && allRevisions.length > 1 && (
              <button
                type='button'
                disabled={eraActionBusy}
                onClick={() => void handleDeleteRevision(activeRevision)}
                data-testid={`delete-revision-btn-${activeRevision.id}`}
                title={t('bible.detailModal.deleteRevisionTitle')}
                className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-none border border-studio-danger/30 bg-studio-paper-pure hover:bg-studio-danger-soft text-xs font-semibold text-studio-danger transition cursor-pointer disabled:opacity-50'
              >
                <Trash2 className='w-3.5 h-3.5' />
                {t('bible.detailModal.deleteRevisionVersionBtn', {
                  version: activeRevision.versionNumber,
                })}
              </button>
            )}
          </div>
        )}

        {activeRevision?.reviewStatus === 'CanonLocked' && (
          <div className='p-2.5 bg-studio-hover rounded-none border border-studio-line-soft/80 space-y-1.5 text-xs'>
            <div className='flex items-center justify-between'>
              <span className='font-bold text-studio-ink flex items-center gap-1.5'>
                <span
                  className={`w-2 h-2 rounded-none ${
                    activeRevision?.reviewStatus === 'CanonLocked'
                      ? 'bg-studio-ink'
                      : 'bg-studio-ink'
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
                  onClick={() => onOpenAddRevision(entity, false, undefined, false, true)}
                  className='w-full py-1.5 px-2 bg-studio-hover hover:bg-studio-track text-studio-ink border border-studio-line font-semibold text-xs rounded-none transition-all flex items-center justify-center gap-1.5 cursor-pointer mt-1'
                  title={t('bible.detailModal.newEraFromLockedTitle')}
                >
                  <Plus className='w-3 h-3' />
                  <span>{t('bible.detailModal.newEraFromLockedBtn')}</span>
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
                  className='p-2 rounded-none bg-studio-hover border border-studio-line-soft flex items-start justify-between gap-2 text-xs'
                >
                  <div className='min-w-0 space-y-0.5'>
                    <strong className='block truncate text-studio-ink'>{log.actor}</strong>
                    <span className='block line-clamp-2 text-studio-ink-muted'>{log.action}</span>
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
  );

  const artistStatusDot =
    lifecycleStatus === 'ReworkRequired'
      ? 'bg-studio-danger'
      : lifecycleStatus === 'CanonLocked'
        ? 'bg-studio-ink'
        : lifecycleStatus === 'ConceptSubmitted' || isHistoricalConcept
          ? 'bg-studio-line-strong'
          : 'bg-studio-accent';
  const canArtistDraw =
    isArtistUser &&
    Boolean(onSubmitConceptFile) &&
    !isStubEntity &&
    !isCurrentVariantCanonLocked &&
    !artistBlockedReason &&
    (revisionStatus === 'Draft' || revisionStatus === 'ReworkRequired');
  const canArtistResubmit =
    isArtistUser &&
    Boolean(onSubmitConceptFile) &&
    !isStubEntity &&
    !isCurrentVariantCanonLocked &&
    !artistBlockedReason &&
    revisionStatus === 'ConceptSubmitted';

  /** Trạng thái chỉ hiện một lần, ở đầu trang. */
  const statusStrip =
    isArtistUser && isVisualDesign ? (
      <div
        className='flex min-w-0 items-center gap-2 text-control font-semibold text-studio-ink'
        data-testid='bible-status-strip'
      >
        <span aria-hidden='true' className={cn('size-2 shrink-0', artistStatusDot)} />
        <span aria-current='step' data-testid='bible-artwork-status'>
          {artworkStatus.label}
        </span>
        {revisionStatus === 'CanonLocked' && activeRevision?.lockedAt && (
          <span className='font-normal text-studio-ink-muted'>
            · {new Date(activeRevision.lockedAt).toLocaleDateString(dateLocale)}
          </span>
        )}
      </div>
    ) : (
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2',
          isVisualDesign ? 'max-w-full' : 'justify-between border-y border-studio-line-soft py-2',
        )}
        data-testid='bible-status-strip'
      >
        <ol
          className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'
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
                  className={`flex size-6 items-center justify-center text-xs font-bold ${
                    done
                      ? 'bg-studio-ink text-studio-paper-pure'
                      : rework
                        ? 'bg-studio-danger text-studio-paper-pure'
                        : current
                          ? 'bg-studio-action text-studio-accent-ink'
                          : 'border border-studio-line text-studio-ink-muted'
                  }`}
                >
                  {done ? <Check className='size-3.5' aria-hidden='true' /> : i + 1}
                </span>
                <span
                  className={`text-control ${i === lifecycleIndex ? 'font-semibold text-studio-ink' : 'text-studio-ink-muted'}`}
                  data-testid={showArtworkLabel ? 'bible-artwork-status' : undefined}
                >
                  {showArtworkLabel
                    ? artworkStatus.label
                    : rework
                      ? t('bible.detailModal.stepRework')
                      : label}
                </span>
                {i < lifecycleSteps.length - 1 && (
                  <span className='w-5 h-px bg-studio-line-control' aria-hidden='true' />
                )}
              </li>
            );
          })}
        </ol>
        {!isVisualDesign && (
          <div className='flex items-center gap-1.5 flex-wrap text-xs'>
            <span className='font-semibold text-studio-ink'>{waitingFor}</span>
            {isMyTurn && (
              <StatusText tone='waiting'>
                {t('bible.detailModal.yourTurn', 'Đến lượt bạn')}
              </StatusText>
            )}
          </div>
        )}
      </div>
    );
  /** Một phiên bản thì thanh bước và lịch sử duyệt đã nói đủ. */
  const showVersions =
    (activeVariant?.revisions.length ?? 0) > 1 ||
    (activeRevision?.reviewStatus === 'CanonLocked' && effectiveCanCreateDraft && !isStubEntity) ||
    (isWriterUser && !isStubEntity && allRevisions.length > 1);
  const showVariants =
    variants.length > 1 ||
    (variants.length === 1 && effectiveCanCreateDraft && !isStubEntity && isWriterUser);

  const modalContent = (
    <section
      ref={modalContainerRef}
      className='max-sm:[&_button]:min-h-10! max-sm:[&_button]:min-w-10! max-sm:[&_input:not([type=checkbox])]:min-h-10! @container/dossier space-y-4 animate-in fade-in duration-150 motion-reduce:animate-none'
      aria-labelledby='bible-entity-title'
      data-testid='bible-entity-workbench'
    >
      {/* ================= HEADER: thanh công cụ gọn (Level 2 toolbar như các màn làm việc khác) ================= */}
      <header className='z-20 space-y-3' data-testid='bible-control-deck'>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-3'>
          <button
            ref={closeButtonRef}
            type='button'
            onClick={onClose}
            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring flex size-10 shrink-0 cursor-pointer items-center justify-center border border-studio-ink bg-studio-paper-pure text-studio-ink transition-colors hover:bg-studio-hover'
            title={t('bible.detailModal.backToBibleTitle', 'Quay lại danh sách Series Bible (Esc)')}
            aria-label={t('bible.detailModal.closeAria')}
          >
            <ArrowLeft className='w-4 h-4' />
          </button>
          {!isVisualDesign && !isArtistUser && (
            <div className='w-9 h-9 shrink-0 rounded-none overflow-hidden border border-studio-line-soft bg-studio-hover flex items-center justify-center'>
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
            <div className='flex items-center gap-2 min-w-0 flex-wrap'>
              <div className='flex items-center gap-2 flex-wrap empty:hidden'>
                {!isVisualDesign && !isArtistUser && (
                  <span className='font-mono text-xs font-semibold text-studio-ink-muted'>
                    {entity.code}
                  </span>
                )}
                {isStubEntity && (
                  <StatusText tone='waiting' data-testid='stub-badge-detail'>
                    {t('bible.defineStub.badge', 'Chưa định nghĩa')}
                  </StatusText>
                )}
                {entity.isCrowd && (
                  <StatusText
                    tone='done'
                    data-testid='crowd-badge-detail'
                    title={t('bible.crowd.help')}
                  >
                    {t('bible.crowd.badge')}
                  </StatusText>
                )}
              </div>
              <h2
                id='bible-entity-title'
                className='min-w-0 text-xl font-bold text-studio-ink break-words'
              >
                {entity.name}
              </h2>
              {entity.latestDraftVersionNumber != null && (
                <StatusText tone='waiting' data-testid='pending-draft-badge-detail'>
                  {t('bible.view.pendingDraftBadge', { n: entity.latestDraftVersionNumber })}
                </StatusText>
              )}
            </div>
            <p className='mt-0.5 text-control text-studio-ink-muted'>
              <span>{getCategoryLabel(entity.category)}</span>
              {(isVisualDesign || isArtistUser) &&
                (variants.length > 1 ||
                  (Boolean(activeVariant?.variantLabel) &&
                    !/^(mặc định|default)$/i.test(activeVariant!.variantLabel.trim()))) && (
                  <>
                    {' · '}
                    <span>
                      {activeVariant?.variantLabel || t('bible.detailModal.defaultVariant')}
                    </span>
                  </>
                )}
              {(isVisualDesign || isArtistUser) && Array.isArray(usages) && usages[0] && (
                <span>
                  {' · '}
                  {t('bible.detailModal.chapterContext', { number: usages[0].chapterNumber })}
                </span>
              )}
              {!isVisualDesign && !isArtistUser && entity.subtitle && (
                <span> · {entity.subtitle}</span>
              )}
            </p>
          </div>
          {isVisualDesign && statusStrip}
          <div className='flex flex-wrap items-center gap-2 empty:hidden'>
            {!isArtistUser && (
              <>
                {!isVisualDesign && (
                  <StatusText tone='waiting'>
                    {isProducerUser
                      ? t('bible.detailModal.roleProducer')
                      : isWriterUser
                        ? t('bible.detailModal.roleWriter')
                        : isEditorUser
                          ? t('bible.detailModal.roleEditor')
                          : t('bible.detailModal.roleViewer')}
                  </StatusText>
                )}
                {onToggleCrowd && (
                  <Button
                    size='sm'
                    variant='secondary'
                    leadingIcon={<Users aria-hidden='true' />}
                    onClick={() => onToggleCrowd(entity)}
                    data-testid='detail-toggle-crowd-btn'
                    title={
                      entity.isCrowd ? t('bible.crowd.markedTitle') : t('bible.crowd.setTitle')
                    }
                  >
                    {entity.isCrowd ? t('bible.crowd.markedLabel') : t('bible.crowd.setLabel')}
                  </Button>
                )}
                {!isVisualDesign && (
                  <button
                    type='button'
                    onClick={() => onOpenHistory(entity)}
                    className='whitespace-nowrap px-3.5 py-1.5 rounded-none bg-studio-paper-pure hover:bg-studio-hover text-studio-ink border border-studio-line-soft text-sm font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]'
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
                      className='px-3.5 py-1.5 rounded-none bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-sm font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]'
                    >
                      <Edit3 className='w-4 h-4' />
                      <span>{t('bible.defineStub.action')}</span>
                    </button>
                  ) : (
                    <span className='px-3 py-1.5 rounded-none bg-studio-hover border border-studio-line-soft text-studio-ink-muted text-xs font-medium flex items-center gap-1.5'>
                      <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      {t('bible.detailModal.readOnlyNotice')}
                    </span>
                  )
                ) : effectiveCanCreateDraft ? (
                  <Button
                    size='sm'
                    // Đang chờ duyệt thì nút chính là xác nhận bản vẽ; tạo bản nháp chỉ là việc phụ.
                    variant={
                      isVisualDesign && activeRevision?.reviewStatus === 'ConceptSubmitted'
                        ? 'secondary'
                        : 'primary'
                    }
                    leadingIcon={<GitCommit aria-hidden='true' />}
                    onClick={() => onOpenAddRevision(entity)}
                  >
                    {isProducer
                      ? t('bible.detailModal.createRevisionBtn')
                      : t('bible.detailModal.createDraftBtn')}
                  </Button>
                ) : (
                  !isVisualDesign && (
                    <span className='px-3 py-1.5 rounded-none bg-studio-hover border border-studio-line-soft text-studio-ink-muted text-xs font-medium flex items-center gap-1.5'>
                      <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      {isArtist
                        ? t('bible.detailModal.artistVariantsNotice')
                        : t('bible.detailModal.readOnlyNotice')}
                    </span>
                  )
                )}
              </>
            )}
          </div>
        </div>
        {!isVisualDesign && statusStrip}
      </header>

      {/* ================= WORKSPACE BODY CONTAINER ================= */}
      <div className='space-y-4'>
        {/* ================= TẦNG 1: THANH CHỌN BIẾN THỂ (VARIANT TABS / PILLS NGANG TRÊN CÙNG) ================= */}
        {showVariants && (
          <section
            data-testid='variant-selector'
            className='space-y-1'
            aria-label={
              entity.category === 'characters'
                ? t('bible.detailModal.characterErasTitle')
                : t('bible.detailModal.variantsTitle', 'Biến thể thiết kế')
            }
          >
            <p className='text-xs font-semibold text-studio-ink-muted'>
              {entity.category === 'characters'
                ? t('bible.detailModal.characterErasTitle')
                : t('bible.detailModal.variantsTitle', 'Biến thể thiết kế')}
            </p>
            <div className='flex flex-wrap items-end justify-between gap-x-4 border-b border-studio-line-soft'>
              {/* Xuống dòng thay vì cuộn ngang: khung cuộn từng sinh thêm thanh cuộn dọc vì tab đè 1px lên đường kẻ. */}
              <div className='flex min-w-0 flex-wrap items-end gap-x-6'>
                {variants.map((variant) => {
                  const vLabel = variant.variantLabel || t('bible.detailModal.defaultVariant');
                  const isActive = selectedVariantKey === variant.variantKey;
                  const isDefaultVariant = variant.variantKey === defaultVariantKey;
                  const variantIcon =
                    isDefaultVariant || isArtistUser
                      ? null
                      : getVariantIcon(vLabel, entity.category);
                  const isRedundantDefaultLabel = /^(mặc định|default)$/i.test(vLabel.trim());
                  const pendingDraftRev = variant.revisions.find(
                    (r) =>
                      r.reviewStatus !== 'CanonLocked' &&
                      ((r.versionNumber || 0) > 1 || variant.isLocked),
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
                      aria-pressed={isActive}
                      className={`focus-ring -mb-px flex min-h-11 max-w-full cursor-pointer items-center gap-2 border-b-2 text-sm transition-colors ${
                        isActive
                          ? 'border-studio-ink font-bold text-studio-ink'
                          : 'border-transparent text-studio-ink-muted hover:text-studio-ink'
                      }`}
                    >
                      {variantIcon && <span>{variantIcon}</span>}
                      <span className='min-w-0 break-words text-left'>{vLabel}</span>
                      {isDefaultVariant &&
                        variants.length > 1 &&
                        !isRedundantDefaultLabel &&
                        (isArtistUser ? (
                          <span
                            className='text-xs font-normal text-studio-ink-muted'
                            data-testid={`default-era-badge-${variant.variantKey}`}
                          >
                            · {t('bible.detailModal.defaultEraBadge')}
                          </span>
                        ) : (
                          <StatusText
                            tone='waiting'
                            data-testid={`default-era-badge-${variant.variantKey}`}
                          >
                            <Star className='w-3 h-3' />
                            {t('bible.detailModal.defaultEraBadge')}
                          </StatusText>
                        ))}

                      {variant.isLocked ? (
                        <span className='inline-flex items-center gap-1 text-xs font-medium text-studio-ink-muted'>
                          <Lock className='size-3.5' aria-hidden='true' />
                          {t('bible.detailModal.officialBadge')}
                        </span>
                      ) : (
                        <StatusText tone={revisionStatusTone(variant.latestRevision.reviewStatus)}>
                          {isVisualDesign && isEmptyDraft(variant.latestRevision)
                            ? t('bible.detailModal.noReferenceImage')
                            : revisionStatusLabel(variant.latestRevision.reviewStatus)}
                        </StatusText>
                      )}

                      {pendingDraftRev && variant.isLocked && !isArtistUser && (
                        <StatusText
                          tone='waiting'
                          title={t('bible.detailModal.draftVersionTooltip', {
                            version: pendingDraftRev.versionNumber || 2,
                            defaultValue: `Có bản nháp v${pendingDraftRev.versionNumber || 2}`,
                          })}
                        >
                          {t('bible.detailModal.draftBadge', 'Bản nháp')}{' '}
                          <span className='font-mono'>v{pendingDraftRev.versionNumber || 2}</span>
                        </StatusText>
                      )}
                    </button>
                  );
                })}
              </div>

              {effectiveCanCreateDraft && !isStubEntity && isWriterUser && (
                <button
                  type='button'
                  onClick={() => {
                    onOpenAddRevision(entity, false, undefined, false, true);
                  }}
                  data-testid='add-new-variant-btn'
                  className='focus-ring flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 text-control font-semibold text-studio-ink hover:underline'
                  title={t(
                    'bible.detailModal.createNewVariantTitle',
                    'Tạo biến thể mới (bắt đầu từ v1)',
                  )}
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>{t('bible.detailModal.createNewVariant', 'Thêm biến thể')}</span>
                </button>
              )}
            </div>
          </section>
        )}

        <div
          className={`grid grid-cols-1 items-start gap-3 min-w-0 ${
            isVisualDesign ? '' : 'xl:h-[calc(100dvh-12rem)] xl:min-h-[32rem] xl:items-stretch'
          } ${isArtistUser || isVisualDesign ? '' : 'xl:grid-cols-[minmax(0,1fr)_20rem]'}`}
        >
          {/* ================= SIDEBAR: ngữ cảnh kịch bản · phiên bản ================= */}
          {!isArtistUser && !isVisualDesign && (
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
                  className='flex min-w-0 flex-col overflow-hidden rounded-none border border-studio-line/80 bg-studio-paper-pure xl:min-h-0'
                  data-testid='bible-usages'
                >
                  <div className='flex items-center gap-1.5 rounded-none border-b border-studio-line-soft bg-studio-paper-pure px-4 py-3 text-sm font-bold text-studio-ink'>
                    <FileText className='w-4 h-4 text-studio-ink shrink-0' />
                    <span className='truncate'>{t('bible.detailModal.scriptAppearances')}</span>
                  </div>
                  <div className='min-h-0 p-3 xl:flex-1 xl:overflow-y-auto custom-scrollbar'>
                    {usages === null ? (
                      <p className='text-xs text-studio-ink-subtle'>
                        {t('bible.detailModal.loadingUsages')}
                      </p>
                    ) : usages === 'error' ? (
                      <p className='text-xs text-studio-danger'>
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
                            className='rounded-none border border-studio-line-soft/70 bg-studio-hover p-2 space-y-1'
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
                            <StatusText tone={u.isCanonSatisfied ? 'done' : 'todo'}>
                              {u.isCanonSatisfied
                                ? t('bible.detailModal.canonSatisfied')
                                : isVisualDesign
                                  ? t('bible.detailModal.notCanonLocked')
                                  : t('bible.detailModal.noEffectiveVersion')}
                            </StatusText>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              )}
              {!isVisualDesign && versionsCard}
            </aside>
          )}

          {/* ================= MAIN: trạng thái · Đặc tả | Bản vẽ · Phiên bản ================= */}
          <div
            className={cn(
              'order-1 min-w-0 space-y-4',
              !isVisualDesign &&
                'xl:grid xl:h-full xl:min-h-0 xl:grid-rows-[auto_minmax(0,1fr)] xl:gap-3 xl:space-y-0',
            )}
            data-testid='bible-workbench-primary'
          >
            <div
              className={
                activeRevision?.reviewStatus === 'CanonLocked' && !isStubEntity
                  ? 'text-studio-ink-muted'
                  : 'space-y-2 empty:hidden'
              }
              data-testid='detail-status-workflow-banner'
            >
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
              ) : activeRevision?.reviewStatus === 'ConceptSubmitted' && !isVisualDesign ? (
                <Alert tone='info' title={t('bible.detailModal.submittedAlertTitle')}>
                  {t('bible.detailModal.submittedAlertDetails', {
                    variant: activeVariant?.variantLabel || t('bible.detailModal.defaultVariant'),
                    version: activeRevision.versionNumber,
                  })}
                </Alert>
              ) : activeRevision?.reviewStatus === 'CanonLocked' &&
                !(isArtistUser && isVisualDesign) ? (
                // Trạng thái "Đã khoá Canon" đã có ở badge và stepper phía trên: ở đây chỉ còn lần sửa · ngày duyệt.
                <div className='flex min-w-0 flex-wrap items-center gap-2 text-xs text-studio-ink-muted'>
                  <CheckCircle2
                    className='h-4 w-4 shrink-0 text-studio-ink-muted'
                    aria-hidden='true'
                  />
                  <span className='font-semibold'>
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
            </div>

            <div
              className={cn(
                'grid min-w-0 grid-cols-1',
                isVisualDesign
                  ? 'border border-studio-ink bg-studio-paper-pure @min-[56rem]/dossier:grid-cols-[minmax(0,1fr)_24rem] @min-[56rem]/dossier:grid-rows-[auto_1fr]'
                  : 'min-h-0 items-start gap-3 xl:h-full xl:items-stretch',
              )}
            >
              {isVisualDesign && (
                <section
                  className='min-w-0 @min-[56rem]/dossier:col-start-1 @min-[56rem]/dossier:row-span-2 @min-[56rem]/dossier:row-start-1'
                  data-testid='bible-artwork-column'
                >
                  <div className='flex min-w-0 flex-col'>
                    {/* Artwork Header: Tab Turnaround vs Action / Expressions + Zoom button */}
                    <div className='flex min-h-12 flex-wrap items-center gap-2 border-b border-studio-line-soft px-4 py-2'>
                      <h3 className='min-w-0 text-sm font-bold text-studio-ink'>
                        {visualCardInfo.title}
                      </h3>

                      <div className='ml-auto flex flex-wrap items-center justify-end gap-2'>
                        {canShowAiModelSheetButton && (
                          <Button
                            variant='secondary'
                            size='sm'
                            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring min-h-10 rounded-none'
                            leadingIcon={<Sparkles className='h-3.5 w-3.5' aria-hidden='true' />}
                            disabled={Boolean(aiModelSheetDisabledReason)}
                            title={aiModelSheetDisabledReason ?? undefined}
                            aria-describedby={
                              aiModelSheetDisabledReason ? aiModelSheetReasonId : undefined
                            }
                            onClick={() => setAiModelSheetOpen(true)}
                            data-testid='bible-ai-sheet-open-btn'
                          >
                            {t('features.aiStudio.bible.openButton')}
                          </Button>
                        )}
                        {canArtistDraw && (
                          <Button
                            type='button'
                            size='sm'
                            variant={conceptFile ? 'secondary' : 'primary'}
                            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring min-h-10 rounded-none'
                            leadingIcon={<Upload className='h-3.5 w-3.5' />}
                            onClick={() => conceptFileInputRef.current?.click()}
                            data-testid={
                              revisionStatus === 'ReworkRequired'
                                ? 'detail-artist-rework-btn'
                                : 'detail-artist-upload-btn'
                            }
                          >
                            {t('bible.detailModal.chooseArtworkInline')}
                          </Button>
                        )}
                        {canArtistResubmit && (
                          <Button
                            type='button'
                            size='sm'
                            variant='secondary'
                            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring min-h-10 rounded-none'
                            leadingIcon={<RotateCcw className='h-3.5 w-3.5' />}
                            onClick={() => conceptFileInputRef.current?.click()}
                            data-testid='detail-artist-resubmit-btn'
                          >
                            {t('bible.detailModal.artistResubmitBtn', 'Nộp lại bản vẽ')}
                          </Button>
                        )}
                        {isArtistUser &&
                          artistBlockedReason &&
                          revisionStatus === 'ReworkRequired' && (
                            <Button
                              type='button'
                              size='sm'
                              variant='secondary'
                              className='max-sm:min-h-10 max-sm:min-w-10 focus-ring min-h-10 rounded-none'
                              disabled
                              title={artistBlockedReason}
                              data-testid='detail-artist-rework-btn'
                            >
                              <RotateCcw className='h-3.5 w-3.5' />
                              {t('bible.detailModal.artistReworkBtn', 'Nộp bản vẽ sửa đổi')}
                            </Button>
                          )}
                      </div>
                    </div>

                    <div className='relative space-y-3 p-4'>
                      {canShowAiModelSheetButton && aiModelSheetDisabledReason && (
                        <p
                          id={aiModelSheetReasonId}
                          data-testid='bible-ai-sheet-blocked-reason'
                          className='text-xs font-medium text-studio-ink'
                        >
                          {aiModelSheetDisabledReason}
                        </p>
                      )}
                      {isArtistUser &&
                        onSubmitConceptFile &&
                        !isStubEntity &&
                        !isCurrentVariantCanonLocked && (
                          <>
                            <input
                              ref={conceptFileInputRef}
                              type='file'
                              accept='image/png,image/jpeg,image/webp'
                              className='hidden'
                              onChange={(event) => selectConceptFile(event.target.files?.[0])}
                            />
                            {conceptFile && (
                              <div className='flex flex-col gap-2 rounded-none border border-studio-accent-border bg-studio-accent-soft px-3 py-2.5 sm:flex-row sm:items-center'>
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
                                    className='max-sm:min-h-10 max-sm:min-w-10 focus-ring px-3 py-1.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper-pure disabled:opacity-50'
                                  >
                                    {t('common.actions.cancel', 'Huỷ')}
                                  </button>
                                  <button
                                    type='button'
                                    onClick={() => void handleSubmitConceptFile()}
                                    disabled={isSubmittingConcept}
                                    className='inline-flex items-center gap-1.5 bg-studio-action px-3 py-1.5 text-xs font-bold text-studio-accent-ink hover:bg-studio-action-hover disabled:opacity-50'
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
                          {/* Một ảnh, một lần nộp thì tên ảnh chỉ lặp lại tiêu đề trang. */}
                          {(Boolean(conceptFile) ||
                            isHistoricalConcept ||
                            (!isArtistUser && (viewedConceptNumber ?? 0) > 1) ||
                            Boolean(entity.gallery?.length)) && (
                            <div className='flex min-w-0 items-center gap-2'>
                              <span className='truncate text-xs font-bold text-studio-ink'>
                                {artworkImageTitle || entity.name}
                              </span>
                              {viewedConceptNumber &&
                              (isHistoricalConcept || viewedConceptNumber > 1) ? (
                                <span className='px-1.5 py-0.5 text-xs font-semibold bg-studio-hover text-studio-ink-muted border border-studio-line-soft shrink-0'>
                                  {t('bible.detailModal.conceptIteration', {
                                    n: viewedConceptNumber,
                                  })}
                                </span>
                              ) : null}
                            </div>
                          )}
                          <button
                            type='button'
                            className='max-sm:min-h-10 max-sm:min-w-10 focus-ring group relative flex h-[clamp(18rem,58dvh,44rem)] w-full cursor-pointer items-center justify-center overflow-hidden bg-studio-hover p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
                            data-testid='artwork-preview'
                            onClick={() =>
                              onZoomImage({
                                url: artworkImageUrl,
                                title: artworkImageTitle || entity.name,
                              })
                            }
                            aria-label={t('bible.detailModal.zoomImageTitle', 'Phóng to ảnh')}
                            title={t('bible.detailModal.zoomToViewFull')}
                          >
                            <AuthenticatedImage
                              src={artworkImageUrl}
                              alt={artworkImageTitle || entity.name}
                              className='h-full w-full object-contain'
                              errorText={t('bible.detailModal.artworkLoadFailed')}
                              retryLabel={t('bible.detailModal.artworkRetry')}
                            />
                            <span
                              className='absolute right-3 top-3 rounded-none border border-studio-line-soft bg-studio-paper-pure/90 p-2 text-studio-ink-muted transition group-hover:bg-studio-paper-pure group-hover:text-studio-ink'
                              aria-hidden='true'
                            >
                              <Eye className='h-4 w-4' />
                            </span>
                          </button>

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
                                    className={`relative flex items-center gap-1.5 px-2 py-1 rounded-none border shrink-0 transition-all cursor-pointer ${
                                      selectedImageUrl === entity.imageUrl
                                        ? 'border-studio-line-control bg-studio-hover ring-1 ring-studio-line'
                                        : 'border-studio-line-soft hover:border-studio-line bg-studio-paper-pure'
                                    }`}
                                  >
                                    <div className='w-8 h-8 overflow-hidden shrink-0'>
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
                                    className={`relative flex items-center gap-1.5 px-2 py-1 rounded-none border shrink-0 transition-all cursor-pointer ${
                                      selectedImageUrl === img.url
                                        ? 'border-studio-line-control bg-studio-hover ring-1 ring-studio-line'
                                        : 'border-studio-line-soft hover:border-studio-line bg-studio-paper-pure'
                                    }`}
                                  >
                                    <div className='w-8 h-8 overflow-hidden shrink-0'>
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
                          className='flex min-h-56 items-center justify-center gap-2 rounded-none bg-studio-hover text-sm text-studio-ink-muted'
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
                                onOpenAddRevision(entity);
                              }
                            }
                          }}
                          className={`flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-none border-2 border-dashed p-6 text-center transition-all group ${
                            isDraggingOver
                              ? 'border-studio-line-control bg-studio-hover ring-4 ring-studio-line'
                              : 'border-studio-line hover:border-studio-line-control bg-studio-hover hover:bg-studio-hover'
                          }`}
                        >
                          <div className='w-14 h-14 rounded-none bg-studio-hover border border-studio-line flex items-center justify-center text-studio-ink-subtle group-hover:scale-105 group-hover:bg-studio-ink group-hover:text-studio-paper-pure transition-all'>
                            <Upload className='w-7 h-7' />
                          </div>
                          <div className='max-w-md'>
                            <div className='text-sm sm:text-base font-bold text-studio-ink'>
                              {t('bible.detailModal.noReferenceImage', 'Chưa có bản vẽ')}
                            </div>
                          </div>
                          {((isArtistUser && (canArtistDraw || canArtistResubmit)) ||
                            (!isArtistUser && !isWriterUser && effectiveCanCreateDraft)) &&
                            !isStubEntity && (
                              <div className='flex flex-col items-center gap-2 pt-2'>
                                {!isArtistUser && (
                                  <button
                                    type='button'
                                    disabled={Boolean(artistBlockedReason)}
                                    onClick={() => onOpenAddRevision(entity)}
                                    className='inline-flex items-center gap-2 px-6 py-2.5 border border-studio-line bg-studio-paper-pure hover:bg-studio-hover text-studio-ink rounded-none text-xs font-bold transition-all cursor-pointer active:scale-[0.98]'
                                    title={t(
                                      'bible.detailModal.uploadModelSheetTitle',
                                      'Chọn bản vẽ tham chiếu',
                                    )}
                                  >
                                    <Upload className='w-4 h-4' />
                                    <span>{t('bible.detailModal.uploadModelSheet')}</span>
                                  </button>
                                )}
                                <div className='flex items-center gap-1.5 text-xs text-studio-ink-subtle'>
                                  <span>
                                    {t(
                                      'bible.detailModal.dragDropOrPaste',
                                      'Kéo thả file ảnh vào đây hoặc nhấn',
                                    )}
                                  </span>
                                  <kbd className='px-1.5 py-0.5 bg-studio-track/80 border border-studio-line font-mono text-xs text-studio-ink-muted font-semibold'>
                                    Ctrl + V
                                  </kbd>
                                  <span>{t('bible.detailModal.toPaste', 'để dán')}</span>
                                </div>
                                {!isArtistUser && (
                                  <button
                                    type='button'
                                    onClick={() => onOpenAddRevision(entity)}
                                    className='inline-flex items-center gap-1.5 px-3 py-1 bg-studio-paper-pure hover:bg-studio-hover border border-studio-line-soft rounded-none text-xs font-medium text-studio-ink-muted transition-colors cursor-pointer mt-0.5'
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
                      <div>
                        <div className='flex flex-wrap items-center justify-end gap-2 empty:hidden'>
                          {/* Artist Actions: moved to the artwork header so each action appears once. */}

                          {/* Writer soft endorsement (Q20 bước 2) */}
                          {isWriterUser &&
                            !isProducerUser &&
                            !isHistoricalConcept &&
                            seriesId &&
                            activeRevision?.reviewStatus === 'ConceptSubmitted' && (
                              <Button
                                size='sm'
                                type='button'
                                disabled={isEndorsing}
                                aria-pressed={Boolean(activeRevision.writerEndorsement?.endorsed)}
                                onClick={() => void handleToggleEndorse(activeRevision)}
                                variant='secondary'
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
                              </Button>
                            )}

                          {/* Editor thấy Writer đã xác nhận tạo hình */}
                          {!isWriterUser &&
                            activeRevision?.reviewStatus === 'ConceptSubmitted' &&
                            activeRevision.writerEndorsement?.endorsed && (
                              <StatusText tone='done' data-testid='detail-writer-endorsed-badge'>
                                {t('review.bibleReview.writerEndorsedBadge', {
                                  version: activeRevision.versionNumber,
                                })}
                              </StatusText>
                            )}

                          {/* Editor Confirm (= Lock Canon) Action per Q20/Q22 */}
                          {isEditorUser &&
                            !isProducerUser &&
                            (!isEditorOwnSubmission || allowSoloCreatorReview) &&
                            !isHistoricalConcept &&
                            (entity.isVisualDesign ?? (isCharacter || isLocation || isProp)) &&
                            activeRevision &&
                            revisionStatus !== 'CanonLocked' && (
                              <Button
                                variant='primary'
                                size='sm'
                                type='button'
                                disabled={
                                  isLocking || activeRevision.reviewStatus === 'ReworkRequired'
                                }
                                onClick={() => void handleLock(activeRevision)}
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
                              </Button>
                            )}

                          {/* Request Rework Action (Writer + Editor + Producer per Q22) */}
                          {canRequestArtworkRework && activeRevision && selectedImageUrl && (
                            <Button
                              variant='danger'
                              size='sm'
                              type='button'
                              disabled={revisionStatus === 'CanonLocked' || isLocking}
                              onClick={() => handleRequestRework(activeRevision)}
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
                              <Palette aria-hidden='true' />
                              <span>
                                {t('bible.detailModal.reworkArtworkBtn', 'Yêu cầu vẽ lại')}
                              </span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* CONCEPT REVIEW: VERSIONS LIST (BIB-10 FE) */}
                      {conceptVersions.length > 1 && (
                        <div
                          className='mt-4 pt-3 border-t border-studio-line-soft/80 space-y-2'
                          data-testid='concept-versions-list'
                        >
                          <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold text-studio-ink-muted'>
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
                                  className={`px-3 py-1.5 rounded-none text-xs font-medium border shrink-0 transition-all cursor-pointer flex items-center gap-2 ${
                                    isSelected
                                      ? 'bg-studio-hover border-studio-line-soft text-studio-ink font-bold ring-1 ring-studio-line'
                                      : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:border-studio-line'
                                  }`}
                                  data-testid={`concept-version-item-${verNum}`}
                                >
                                  <span
                                    className={cn(
                                      'size-2 shrink-0',
                                      isArtistUser
                                        ? isSelected
                                          ? 'bg-studio-ink'
                                          : 'bg-studio-line-strong'
                                        : 'rounded-none bg-studio-accent',
                                    )}
                                  />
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
              <section
                className={cn(
                  'min-w-0',
                  isVisualDesign
                    ? SIDE_COLUMN
                    : isArtistUser
                      ? 'space-y-3 self-start'
                      : 'self-start xl:h-full xl:min-h-0',
                )}
                data-testid='bible-spec-column'
              >
                {/* CARD 1: THÔNG TIN ĐẶC TẢ THU GỌN (METADATA SPECS) — Artist chỉ đọc ghi chú nên giữ thẻ gọn */}
                <Card
                  className={cn(
                    'flex h-fit flex-col rounded-none shadow-none',
                    isVisualDesign
                      ? 'border-0 border-b border-studio-line-soft'
                      : 'border-studio-line',
                    !isVisualDesign && !isArtistUser && 'xl:h-full xl:min-h-0',
                  )}
                >
                  <div
                    className={cn(
                      'flex items-center justify-between gap-2',
                      isVisualDesign ? SIDE_HEAD : 'border-b border-studio-line-soft px-5 py-3',
                    )}
                  >
                    <h3 className='text-sm font-bold text-studio-ink'>{card1Title}</h3>
                    {isVisualDesign && isViewer && !isStubEntity && (
                      <StatusText tone='waiting'>
                        {t('bible.detailModal.readOnlyNotice')}
                      </StatusText>
                    )}
                  </div>

                  <div
                    className={
                      isVisualDesign
                        ? 'px-4 pb-4'
                        : 'p-4 sm:p-5 xl:min-h-0 xl:flex-1 xl:overflow-y-auto custom-scrollbar'
                    }
                  >
                    <div className='space-y-3'>
                      {entrySummary}
                      {!showNotesSummary && showDescription && (
                        <p className='whitespace-pre-line break-words text-sm leading-relaxed text-studio-ink-muted'>
                          {entryDescription}
                        </p>
                      )}
                      {specDraft === null ? (
                        <>
                          {distinctNotes && (
                            <div className='space-y-1 border-t border-studio-line-soft pt-3'>
                              <p className='text-xs font-semibold text-studio-ink-muted'>
                                {t('bible.detailModal.extraArtNotes')}
                              </p>
                              <p className='whitespace-pre-line break-words text-sm leading-relaxed text-studio-ink'>
                                {(() => {
                                  const parsed = parseArtistNoteSpecs(distinctNotes);
                                  return [
                                    ...parsed.items.map(({ label, value }) => label + ': ' + value),
                                    parsed.note,
                                  ]
                                    .filter(Boolean)
                                    .join('\n');
                                })()}
                              </p>
                            </div>
                          )}
                          {canInlineEditSpec && (
                            <Button
                              type='button'
                              size='sm'
                              variant='secondary'
                              leadingIcon={
                                artistNotes ? <Edit3 aria-hidden /> : <Plus aria-hidden />
                              }
                              onClick={() => setSpecDraft(artistNotes)}
                              data-testid='spec-edit-artistNotes'
                            >
                              {t(
                                artistNotes
                                  ? 'bible.detailModal.editArtNotes'
                                  : 'bible.detailModal.addArtNotes',
                              )}
                            </Button>
                          )}
                        </>
                      ) : (
                        canInlineEditSpec && (
                          <div className='min-w-0 space-y-2.5 border-t border-studio-line-soft pt-3'>
                            <label
                              htmlFor={notesInputId}
                              className='block text-sm font-semibold text-studio-ink'
                            >
                              {t('bible.detailModal.extraArtNotes')}
                            </label>
                            <p
                              id={notesInputId + '-hint'}
                              className='text-xs leading-relaxed text-studio-ink-muted'
                            >
                              {t('bible.detailModal.extraArtNotesHint')}
                            </p>
                            <textarea
                              id={notesInputId}
                              aria-describedby={notesInputId + '-hint'}
                              data-testid='spec-input-artistNotes'
                              autoFocus
                              disabled={savingSpec}
                              rows={4}
                              value={specDraft}
                              onChange={(event) => setSpecDraft(event.target.value)}
                              placeholder={t('bible.detailModal.extraArtNotesPlaceholder')}
                              className='block max-h-64 min-h-28 w-full min-w-0 resize-y rounded-none border border-studio-line bg-studio-paper-pure px-3 py-2.5 text-sm leading-relaxed placeholder:text-studio-ink-muted focus-visible:outline-2 focus-visible:outline-studio-accent disabled:opacity-60 [field-sizing:content]'
                            />
                            <div className='flex flex-wrap justify-end gap-2'>
                              <Button
                                type='button'
                                size='sm'
                                variant='ghost'
                                disabled={savingSpec}
                                onClick={() => setSpecDraft(null)}
                              >
                                {t('bible.detailModal.cancelSpecEdit')}
                              </Button>
                              <Button
                                type='button'
                                size='sm'
                                disabled={!specDraftDirty || savingSpec}
                                onClick={() => void handleSaveSpecDraft()}
                                data-testid='save-spec-inline-btn'
                              >
                                {t(
                                  savingSpec
                                    ? 'bible.detailModal.savingSpec'
                                    : 'bible.detailModal.saveArtNotes',
                                )}
                              </Button>
                            </div>
                          </div>
                        )
                      )}
                      {visualDna && (
                        <div
                          className='space-y-1 border-t border-studio-line-soft pt-3'
                          data-testid='bible-visual-dna'
                        >
                          <div className='flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5'>
                            <p className='text-xs font-semibold text-studio-ink-muted'>
                              {t('bible.detailModal.visualDnaTitle')}
                            </p>
                            <span className='text-xs text-studio-ink-subtle'>
                              {t('bible.detailModal.visualDnaHint')}
                            </span>
                          </div>
                          <p
                            lang='en'
                            className='break-words text-sm leading-relaxed text-studio-ink'
                          >
                            {visualDna}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
                {(isVisualDesign || isArtistUser) && (
                  <ArtistEntryContext
                    flat={isVisualDesign}
                    usages={usages}
                    seriesId={seriesId}
                    canOpenArtistChapter={isArtistUser}
                  />
                )}
              </section>

              {/* CONCEPT REVIEW: COMMENTS (BIB-10 FE) — cột phải, luôn hiện ô nhận xét */}
              {isVisualDesign && (
                <section
                  className={`min-w-0 border-t border-studio-line-soft ${SIDE_COLUMN} divide-y divide-studio-line-soft`}
                  data-testid='bible-comments-column'
                >
                  {selectedImageUrl && (
                    <div
                      id='concept-comments-section'
                      className='flex min-w-0 flex-col gap-2 p-4'
                      data-testid='concept-comments-section'
                      tabIndex={-1}
                    >
                      <div className='flex items-center justify-between'>
                        <div className='flex items-center gap-2'>
                          <h3 className='text-sm font-bold text-studio-ink'>
                            {t('bible.detailModal.conceptCommentsTitle', 'Nhận xét Concept Art')}
                          </h3>
                          {conceptComments.length > 0 && (
                            <CountChip>{conceptComments.length}</CountChip>
                          )}
                        </div>
                      </div>

                      {/* Comments List */}
                      {loadingComments ? (
                        <div className='py-4 text-center text-xs text-studio-ink-subtle'>
                          {t('bible.detailModal.loadingComments', 'Đang tải nhận xét...')}
                        </div>
                      ) : conceptComments.length === 0 ? (
                        <div className='text-control text-studio-ink-muted'>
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
                                className={`p-3 rounded-none border text-xs space-y-2 transition-all ${
                                  isResolved
                                    ? 'bg-studio-hover border-studio-line-soft text-studio-ink-subtle opacity-80'
                                    : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink'
                                }`}
                                data-testid={`concept-comment-${c.id}`}
                              >
                                <div className='flex items-center justify-between gap-2'>
                                  <div className='flex items-center gap-2 min-w-0'>
                                    <span className='font-bold text-studio-ink truncate'>
                                      {authorName}
                                    </span>
                                    {authorRole && (
                                      <StatusText tone='waiting'>
                                        {authorRole === 'WRITER'
                                          ? t('bible.detailModal.roleWriter')
                                          : authorRole === 'ARTIST'
                                            ? t('bible.detailModal.roleArtist')
                                            : authorRole === 'EDITOR'
                                              ? t('bible.detailModal.roleEditor')
                                              : t('bible.detailModal.roleViewer')}
                                      </StatusText>
                                    )}
                                    <span className='text-studio-ink-subtle font-mono text-xs'>
                                      {new Date(c.createdAt).toLocaleDateString('vi-VN')}
                                    </span>
                                  </div>
                                  <div className='flex items-center gap-1.5 shrink-0'>
                                    {isResolved && (
                                      <StatusText tone='done'>
                                        {t('bible.detailModal.resolvedBadge', 'Đã giải quyết')}
                                      </StatusText>
                                    )}
                                    {(isWriterUser || isEditorUser) && (
                                      <button
                                        type='button'
                                        onClick={() => void handleResolveComment(c.id, isResolved)}
                                        className='px-2 py-0.5 text-xs font-medium text-studio-ink-muted hover:text-studio-ink bg-studio-hover hover:bg-studio-track border border-studio-line-soft transition cursor-pointer'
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
                                        className='px-2 py-0.5 text-xs font-medium text-studio-ink-subtle hover:text-studio-ink bg-studio-hover hover:bg-studio-track border border-studio-line transition cursor-pointer flex items-center gap-1'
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
                                          className='bg-studio-hover p-2 rounded-none text-xs space-y-1'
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
                                      aria-label={t('bible.detailModal.replyPlaceholder')}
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
                                      className='min-w-0 flex-1 px-3 py-1.5 text-xs bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent'
                                      data-testid={`reply-input-${c.id}`}
                                    />
                                    <button
                                      type='button'
                                      disabled={submittingComment || !replyTextMap[c.id]?.trim()}
                                      onClick={() => void handleReplyComment(c.id)}
                                      className='flex shrink-0 cursor-pointer items-center gap-1 border border-studio-line bg-studio-paper-pure px-3 py-1.5 text-xs font-semibold text-studio-ink transition hover:bg-studio-hover disabled:opacity-50'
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
                            aria-label={t('bible.detailModal.newCommentPlaceholder')}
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
                            className='min-w-0 flex-1 px-3 py-2 text-xs bg-studio-hover hover:bg-studio-paper-pure border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent transition'
                            data-testid='create-concept-comment-input'
                          />
                          <button
                            type='button'
                            disabled={submittingComment || !newCommentText.trim()}
                            onClick={() => void handleCreateComment()}
                            className='shrink-0 px-3 py-2 border border-studio-line bg-studio-paper-pure hover:bg-studio-hover disabled:opacity-50 text-studio-ink text-xs font-bold rounded-none transition cursor-pointer flex items-center gap-1.5 active:scale-[0.98]'
                            data-testid='create-concept-comment-btn'
                          >
                            <Send className='w-3.5 h-3.5' />
                            <span>{t('bible.detailModal.sendComment', 'Gửi nhận xét')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {!isArtistUser && showVersions && versionsCard}
                  <BibleConceptAiOrigin
                    seriesId={seriesId}
                    entryId={entity.id}
                    revisionId={activeRevision?.id}
                    conceptEvent={viewedConcept ?? currentConcept ?? null}
                    fallbackImageUrl={
                      isHistoricalConcept
                        ? viewedConcept?.imageUrl || null
                        : activeRevision?.conceptImageUrl ||
                          activeRevision?.referenceImageUrl ||
                          (!rawEntry?.effectiveRevision ||
                          activeRevision?.id === rawEntry.effectiveRevision.id
                            ? savedArtworkUrl || null
                            : null)
                    }
                    isPreviewingLocalFile={Boolean(conceptFile)}
                    workspaceId={effectiveWorkspaceId}
                    entries={entities}
                  />
                  <ArtistEntryProgress
                    flat
                    onOpenHistory={isArtistUser ? undefined : () => onOpenHistory(entity)}
                    showNextStep={isArtistUser}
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
                  {/* Editor giao người vẽ ở tab Quản lý sản xuất; ở đây chỉ Artist xem ai được giao. */}
                  {isArtistUser && (designAssignee || artistBlockedReason) && (
                    <div className='space-y-2 p-4' data-testid='detail-design-assignment'>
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
                      {artistBlockedReason && (
                        <p
                          className='text-xs font-semibold text-studio-ink-muted'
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
      {canShowAiModelSheetButton && seriesId && (
        <Drawer
          isOpen={aiModelSheetOpen}
          onClose={() => setAiModelSheetOpen(false)}
          title={t('features.aiStudio.bible.drawerTitle', { name: entity.name })}
          closeLabel={t('common.actions.close')}
          size='lg'
          data-testid='bible-ai-sheet-drawer'
        >
          {aiModelSheetOpen && (
            <React.Suspense
              fallback={
                <div className='flex justify-center p-6'>
                  <Spinner size='md' />
                </div>
              }
            >
              <LazyBibleModelSheetStudio
                seriesId={seriesId}
                entryId={entity.id}
                entryName={entity.name}
                entryCategoryLabel={getCategoryLabel(entity.category)}
                entryDescription={ownDescription}
                variantLabel={activeVariant?.variantLabel ?? activeRevision?.stageName ?? undefined}
                targetRevisionId={activeRevision?.id ?? null}
                expectedVersionNumber={activeRevision?.versionNumber ?? null}
                reviewStatus={activeRevision?.reviewStatus ?? null}
                isLocked={isCurrentVariantCanonLocked}
                blockedReason={artistBlockedReason}
                onUsed={handleAiModelSheetUsed}
              />
            </React.Suspense>
          )}
        </Drawer>
      )}
    </>
  );

  return finalContent;
};
