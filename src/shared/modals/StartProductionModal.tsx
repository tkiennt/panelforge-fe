import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { buildChapterProductionUrl, buildSeriesPath } from '@/app/routePaths';
import { Alert, Button, Field, LockedButton, Modal, Spinner, Textarea } from '@/shared/ui';
import { scriptPoolService, type ScriptPoolDto } from '@/services/scriptPool.service';
import { chapterList } from '@/shared/features/script-pool/chapterList';
import {
  chapterService,
  StartChapterProductionRequest,
  StartChapterProductionResultDto,
  ScriptVersionOutdatedDetails,
  ScriptManifestOutdatedDetails,
  ManifestBibleChangeDto,
} from '@/services/chapter.service';
import {
  chapterCastService,
  ChapterCastDto,
  ChapterCastBlockerDto,
} from '@/services/chapterCast.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';

export interface StartProductionModalProps {
  isOpen: boolean;
  workspaceId: string;
  seriesId: string;
  chapterId: string;
  chapterNumber?: number | string;
  chapterTitle?: string;
  /** Q26: bản kịch bản đã nộp Producer đang xem (chapter.lastSubmittedVersionId). Gửi kèm khi bắt đầu sản xuất. */
  expectedSubmittedVersionId?: string | null;
  onClose: () => void;
  onSuccess?: (result?: StartChapterProductionResultDto) => void;
  onShowToast?: (title: string, desc: string) => void;
  /** Q26: 409 SCRIPT_VERSION_OUTDATED → cha tải lại dữ liệu chương để Producer thấy bản mới. */
  onVersionOutdated?: () => void;
}

const noteLinkClass = 'focus-ring rounded font-semibold underline';

const CheckedItem: React.FC<React.LiHTMLAttributes<HTMLLIElement>> = ({ children, ...props }) => (
  <li className='flex items-center gap-2' {...props}>
    <CheckCircle2 className='size-4 shrink-0 text-studio-success' aria-hidden='true' />
    <span>{children}</span>
  </li>
);

export const StartProductionModal: React.FC<StartProductionModalProps> = ({
  isOpen,
  workspaceId,
  seriesId,
  chapterId,
  chapterNumber,
  chapterTitle,
  expectedSubmittedVersionId,
  onClose,
  onSuccess,
  onShowToast,
  onVersionOutdated,
}) => {
  const { t } = useTranslation('production');

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [cast, setCast] = useState<ChapterCastDto | null>(null);
  const [openCommentsCount, setOpenCommentsCount] = useState(0);
  const [pages, setPages] = useState<PageDto[]>([]);
  // MK-8/MK-9/PG-4: cảnh báo Gate 1 lấy từ dòng của chương trong Kho kịch bản
  const [pool, setPool] = useState<ScriptPoolDto | null>(null);
  const [outOfOrder, setOutOfOrder] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  // Q45: Series bật AI sinh ảnh thì Editor làm ảnh trên màn AI sinh ảnh, không có lưới giao việc

  // Inline submit error (409)
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitBlockers, setSubmitBlockers] = useState<ChapterCastBlockerDto[]>([]);
  // Q26: Writer đã nộp bản mới sau bản Producer đang xem → hiện thông báo và diff, Producer xác nhận lại
  const [outdated, setOutdated] = useState<{
    fromVersionId: string | null;
    versionNumber: number | null;
  } | null>(null);
  // D2: Series Bible của chương đổi sau khi Writer gửi duyệt (409 SCRIPT_MANIFEST_OUTDATED)
  const [manifestOutdated, setManifestOutdated] = useState<{
    changes: ManifestBibleChangeDto[];
    panelLabels: Record<string, { pageNumber?: number; panelNumber: number }>;
  } | null>(null);

  const castLookup = useMemo(() => {
    const panels = new Map<string, { pageNumber?: number; panelNumber: number }>();
    const revisions = new Map<string, { versionNumber: number; variantLabel?: string | null }>();
    for (const entity of cast?.entities ?? []) {
      if (entity.boundRevision) {
        revisions.set(entity.boundRevision.revisionId, {
          versionNumber: entity.boundRevision.versionNumber,
          variantLabel: entity.boundRevision.variantLabel,
        });
      }
      for (const rev of entity.availableRevisions ?? []) {
        revisions.set(rev.revisionId, {
          versionNumber: rev.versionNumber,
          variantLabel: rev.variantLabel,
        });
      }
      for (const pr of entity.panelRevisions ?? []) {
        panels.set(pr.panelId, { pageNumber: pr.pageNumber, panelNumber: pr.panelNumber });
        revisions.set(pr.revisionId, {
          versionNumber: pr.versionNumber,
          variantLabel: pr.variantLabel,
        });
      }
      for (const m of entity.mentions ?? []) {
        if (m.panelId && typeof m.panelNumber === 'number' && !panels.has(m.panelId)) {
          panels.set(m.panelId, {
            pageNumber: m.pageNumber ?? undefined,
            panelNumber: m.panelNumber,
          });
        }
      }
    }
    return { panels, revisions };
  }, [cast]);

  const resetForm = useCallback(() => {
    setSubmitError(null);
    setSubmitBlockers([]);
    setOutdated(null);
    setManifestOutdated(null);
    setReason('');
    setReasonError(null);
  }, []);

  useEffect(() => {
    if (!isOpen || !chapterId) return;

    let isMounted = true;
    setLoading(true);
    resetForm();

    Promise.all([
      chapterCastService.getChapterCast(chapterId).catch(() => null),
      chapterService.getScriptComments(chapterId).catch(() => []),
      pageService.getPagesByChapter(chapterId).catch(() => []),
      scriptPoolService.get(seriesId).catch(() => null),
    ])
      .then(([castData, commentsData, pagesData, poolData]) => {
        if (!isMounted) return;

        setPool(poolData);
        setOutOfOrder(
          poolData?.chapters.find((c) => c.chapterId === chapterId)?.outOfOrderChapterNumbers ?? [],
        );
        setCast(castData);
        const unresolved = (commentsData || []).filter(
          (c) => !c.resolvedAt && !c.withdrawnAt,
        ).length;
        setOpenCommentsCount(unresolved);
        setPages((pagesData || []).slice().sort((a, b) => a.pageNumber - b.pageNumber));
      })
      .catch((err) => {
        if (!isMounted) return;
        setSubmitError(err?.message || t('common.modals.startProduction.loadError'));
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t chỉ dùng cho thông báo lỗi; thêm vào sẽ tải lại khi đổi ngôn ngữ
  }, [isOpen, chapterId, seriesId, resetForm]);

  const isBibleBlocked = Boolean(cast?.gate && !cast.gate.canStart);

  const poolRow = pool?.chapters.find((c) => c.chapterId === chapterId);
  const hasWarning = (code: string) => poolRow?.gate1Warnings.some((w) => w.code === code);
  const crewMissing =
    Boolean(pool?.crewMissingArtist || pool?.crewMissingLetterer) ||
    hasWarning('CREW_MISSING_ARTIST_OR_LETTERER');
  const pageCountOff = Boolean(poolRow?.pageCountOffTarget && poolRow.targetPageCount != null);
  const reasonMissing = outOfOrder.length > 0 && !reason.trim();

  const lockedReason =
    loading || submitting
      ? undefined
      : pages.length === 0
        ? t('seriesChaptersModal.startProductionModal.lockedNoPages')
        : isBibleBlocked
          ? t('seriesChaptersModal.startProductionModal.lockedBible')
          : reasonMissing
            ? t('seriesChaptersModal.startProductionModal.lockedReason')
            : undefined;

  const canSubmit =
    !loading && !submitting && !isBibleBlocked && pages.length > 0 && !reasonMissing;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmitBlockers([]);
    setManifestOutdated(null);
    setReasonError(null);

    try {
      const body: StartChapterProductionRequest = expectedSubmittedVersionId
        ? { expectedSubmittedVersionId }
        : {};
      if (outOfOrder.length > 0) body.reason = reason.trim();

      const result = await chapterService.startProduction(chapterId, body);

      onShowToast?.(
        t('seriesChaptersModal.startProductionModal.toastSuccessTitle', 'Đã bắt đầu sản xuất'),
        t('seriesChaptersModal.startProductionModal.toastSuccessDesc', {
          number: chapterNumber ?? '',
          defaultValue: `Chương ${chapterNumber ?? ''} đã chuyển sang InProduction. Kịch bản đã được đóng băng.`,
        }),
      );

      onSuccess?.(result);
      onClose();
    } catch (err: any) {
      if (err?.code === 'VALIDATION_FAILED') {
        // Chương lệch thứ tự mà thiếu lý do (hoặc lý do quá 500 ký tự): báo lỗi tại ô lý do
        const numbers = err.details?.outOfOrderChapterNumbers;
        if (Array.isArray(numbers) && numbers.length > 0) setOutOfOrder(numbers);
        setReasonError(t('seriesChaptersModal.startProductionModal.reasonInvalid'));
        return;
      }
      if (err?.code === 'SCRIPT_VERSION_OUTDATED') {
        // Không tự gửi lại: báo Writer đã nộp bản mới, tải lại dữ liệu để Producer xem và xác nhận lần nữa
        const details: Partial<ScriptVersionOutdatedDetails> = err.details ?? {};
        setOutdated({
          fromVersionId: details.expectedSubmittedVersionId ?? expectedSubmittedVersionId ?? null,
          versionNumber: details.currentVersionNumber ?? null,
        });
        setManifestOutdated(null);
        setSubmitError(null);
        onVersionOutdated?.();
        return;
      }
      if (err?.code === 'SCRIPT_MANIFEST_OUTDATED') {
        // D2: Series Bible của chương đổi sau khi Writer gửi duyệt.
        // Giữ modal mở, không gọi onSuccess; hiển thị riêng khỏi SCRIPT_VERSION_OUTDATED và lỗi Bible chưa sẵn sàng.
        const details: Partial<ScriptManifestOutdatedDetails> =
          err.details ?? err.response?.data?.details ?? {};
        const changes = Array.isArray(details.changes) ? details.changes : [];
        setOutdated(null);
        setSubmitError(null);
        setSubmitBlockers([]);
        setManifestOutdated({ changes, panelLabels: {} });

        const resolveLabels = async () => {
          let activeCast = cast;
          const needsCastRefresh = changes.some(
            (c) =>
              (c.submittedRevisionId && !castLookup.revisions.has(c.submittedRevisionId)) ||
              (c.currentRevisionId && !castLookup.revisions.has(c.currentRevisionId)) ||
              (c.panelId && !castLookup.panels.has(c.panelId)),
          );
          if (needsCastRefresh) {
            const fresh = await chapterCastService.getChapterCast(chapterId).catch(() => null);
            if (fresh) {
              activeCast = fresh;
              setCast(fresh);
            }
          }
          const knownPanelIds = new Set<string>();
          for (const entity of activeCast?.entities ?? []) {
            for (const pr of entity.panelRevisions ?? []) knownPanelIds.add(pr.panelId);
            for (const m of entity.mentions ?? []) if (m.panelId) knownPanelIds.add(m.panelId);
          }
          const missingPanelIds = Array.from(
            new Set(
              changes
                .map((c) => c.panelId)
                .filter((id): id is string => Boolean(id) && !knownPanelIds.has(id)),
            ),
          );
          if (missingPanelIds.length === 0) return;
          const pageNumById = new Map(pages.map((p) => [p.id, p.pageNumber]));
          const results = await Promise.all(
            missingPanelIds.map((pid) =>
              panelService
                .getPanelById(pid)
                .then((panel) => ({ pid, panel }))
                .catch(() => ({ pid, panel: null })),
            ),
          );
          const nextLabels: Record<string, { pageNumber?: number; panelNumber: number }> = {};
          for (const { pid, panel } of results) {
            if (panel && typeof panel.panelNumber === 'number') {
              nextLabels[pid] = {
                pageNumber: pageNumById.get(panel.pageId),
                panelNumber: panel.panelNumber,
              };
            }
          }
          if (Object.keys(nextLabels).length > 0) {
            setManifestOutdated((prev) =>
              prev ? { ...prev, panelLabels: { ...prev.panelLabels, ...nextLabels } } : prev,
            );
          }
        };
        void resolveLabels();
        return;
      }
      const blockers = err.blockers || err.response?.data?.blockers || [];
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.data?.message ||
        err?.data?.error ||
        err?.message ||
        t('common.modals.startProduction.submitError');
      setSubmitError(msg);
      setSubmitBlockers(Array.isArray(blockers) ? blockers : []);
      if (err?.status === 409 || err?.response?.status === 409 || err?.code === 'CONFLICT') {
        onShowToast?.(msg, '');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const formatManifestRevision = (revisionId: string | null): string | null => {
    if (!revisionId) return null;
    const rev = castLookup.revisions.get(revisionId);
    if (!rev) return null;
    return rev.variantLabel
      ? `v${rev.versionNumber} (${rev.variantLabel})`
      : `v${rev.versionNumber}`;
  };

  const formatManifestChangeVersion = (change: ManifestBibleChangeDto): string => {
    const submitted = formatManifestRevision(change.submittedRevisionId);
    const current = formatManifestRevision(change.currentRevisionId);
    if (!change.submittedRevisionId && change.currentRevisionId) {
      return current
        ? t('seriesChaptersModal.startProductionModal.manifestOutdatedAddedVersion', {
            version: current,
            defaultValue: `Mới thêm (${current})`,
          })
        : t('seriesChaptersModal.startProductionModal.manifestOutdatedAdded', 'Mới thêm');
    }
    if (change.submittedRevisionId && !change.currentRevisionId) {
      return submitted
        ? t('seriesChaptersModal.startProductionModal.manifestOutdatedRemovedVersion', {
            version: submitted,
            defaultValue: `Đã gỡ (${submitted})`,
          })
        : t('seriesChaptersModal.startProductionModal.manifestOutdatedRemoved', 'Đã gỡ');
    }
    if (submitted && current) {
      return `${submitted} → ${current}`;
    }
    if (current) {
      return t('seriesChaptersModal.startProductionModal.manifestOutdatedChangedTo', {
        version: current,
        defaultValue: `Đổi sang ${current}`,
      });
    }
    return t(
      'seriesChaptersModal.startProductionModal.manifestOutdatedVersionChanged',
      'Đã đổi phiên bản',
    );
  };

  const formatManifestPanelScope = (panelId: string): string => {
    const info = castLookup.panels.get(panelId) ?? manifestOutdated?.panelLabels[panelId];
    if (info) {
      return info.pageNumber != null
        ? t('seriesChaptersModal.startProductionModal.manifestOutdatedPagePanel', {
            page: info.pageNumber,
            panel: info.panelNumber,
            defaultValue: `Trang ${info.pageNumber} · Panel ${info.panelNumber}`,
          })
        : t('seriesChaptersModal.startProductionModal.manifestOutdatedPanelOnly', {
            panel: info.panelNumber,
            defaultValue: `Panel ${info.panelNumber}`,
          });
    }
    return t(
      'seriesChaptersModal.startProductionModal.manifestOutdatedPanelVariant',
      'Biến thể theo Panel',
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      title={t('seriesChaptersModal.startProductionModal.title', { number: chapterNumber ?? '' })}
      description={
        <>
          {chapterTitle && <strong className='font-semibold'>{chapterTitle} · </strong>}
          {pages.length > 0
            ? t('seriesChaptersModal.startProductionModal.subtitle', { count: pages.length })
            : t('seriesChaptersModal.startProductionModal.subtitleNoPages')}
        </>
      }
      closeLabel={t('seriesChaptersModal.startProductionModal.cancel', 'Đóng')}
      footer={
        <>
          <Button onClick={onClose} disabled={submitting}>
            {t('seriesChaptersModal.startProductionModal.cancel')}
          </Button>
          <LockedButton
            variant='primary'
            onClick={handleSubmit}
            disabled={!canSubmit}
            lockedReason={lockedReason}
            reasonPlacement='before'
            data-testid='gate1-submit-btn'
          >
            {submitting ? (
              <>
                <Spinner size='xs' className='text-current' />
                {t('seriesChaptersModal.startProductionModal.submittingBtn')}
              </>
            ) : (
              t('seriesChaptersModal.startProductionModal.submitBtn')
            )}
          </LockedButton>
        </>
      }
    >
      <div className='space-y-4 text-xs font-sans'>
        {loading ? (
          <div className='py-12 flex flex-col items-center justify-center gap-2 text-studio-ink-subtle'>
            <Spinner size='md' tone='brand' />
            <p className='text-xs font-medium'>
              {t(
                'seriesChaptersModal.startProductionModal.loading',
                'Đang tải dữ liệu kiểm tra Gate 1...',
              )}
            </p>
          </div>
        ) : (
          <>
            {/* 1. Bible Gate Check */}
            {isBibleBlocked ? (
              <div
                role='alert'
                data-testid='gate1-bible-blockers'
                className='rounded-xl border border-studio-danger/30 bg-studio-danger-soft p-3.5 text-studio-danger'
              >
                <div className='flex items-start gap-2.5'>
                  <ShieldAlert className='w-4 h-4 text-studio-danger mt-0.5 shrink-0' />
                  <div className='space-y-1 flex-1'>
                    <h4 className='font-bold text-xs text-studio-danger'>
                      {t(
                        'seriesChaptersModal.startProductionModal.bibleGateBlocked',
                        'Series Bible chưa sẵn sàng (Chặn Gate 1)',
                      )}
                    </h4>
                    <p className='text-xs text-studio-danger leading-relaxed'>
                      {t(
                        'seriesChaptersModal.startProductionModal.bibleGateBlockedDesc',
                        'Cần khóa Canon cho các nhân vật/thực thể trước khi bắt đầu sản xuất tranh.',
                      )}
                    </p>
                    {cast?.gate?.blockers && cast.gate.blockers.length > 0 && (
                      <ul className='mt-2 space-y-1.5 text-xs bg-studio-paper-pure/80 rounded-lg p-2.5 border border-studio-danger/30'>
                        {cast.gate.blockers.map((b, idx) => (
                          <li
                            key={b.bibleEntryId || idx}
                            className='text-studio-danger font-medium flex items-center justify-between gap-2 flex-wrap'
                          >
                            <span className='font-mono'>
                              <span className='font-bold'>{b.entryName}</span>: {b.reason}
                              {b.sourceExplanation ? ` (${b.sourceExplanation})` : ''}
                            </span>
                            {b.bibleEntryId && (
                              <span className='text-xs font-sans font-semibold text-studio-warning shrink-0'>
                                {t(
                                  'seriesChaptersModal.startProductionModal.writerResolvesBlocker',
                                  'Writer gắn Bible hoặc đặt Quần chúng',
                                )}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <ul className='space-y-2.5 rounded-xl border border-studio-line bg-studio-hover p-3 text-sm text-studio-ink'>
                {poolRow?.lastSubmittedVersionNumber != null &&
                  !poolRow.failedChecks.some((check) => check.code === 'SCRIPT_HASH_SYNCED') && (
                    <CheckedItem>
                      {t('seriesChaptersModal.startProductionModal.checkVersion', {
                        version: poolRow.lastSubmittedVersionNumber,
                      })}
                    </CheckedItem>
                  )}
                <CheckedItem data-testid='gate1-bible-ready'>
                  {poolRow
                    ? t('seriesChaptersModal.startProductionModal.checkBible', {
                        locked: poolRow.bibleLocked,
                        total: poolRow.bibleTotal,
                      })
                    : t('seriesChaptersModal.startProductionModal.bibleGateReady')}
                </CheckedItem>
                {pages.length > 0 && (
                  <CheckedItem>
                    {t('seriesChaptersModal.startProductionModal.checkPages', {
                      count: pages.length,
                    })}
                  </CheckedItem>
                )}
              </ul>
            )}

            {outOfOrder.length > 0 && (
              <div data-testid='gate1-out-of-order' className='space-y-1.5'>
                <Field
                  label={t('seriesChaptersModal.startProductionModal.reasonLabel')}
                  hint={t('seriesChaptersModal.startProductionModal.outOfOrderWarning', {
                    chapters: chapterList(t, outOfOrder),
                  })}
                  error={reasonError}
                  counter={{ value: reason.length, max: 500 }}
                  required
                >
                  <Textarea
                    rows={3}
                    maxLength={500}
                    value={reason}
                    placeholder={t('seriesChaptersModal.startProductionModal.reasonHint')}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setReasonError(null);
                    }}
                    data-testid='gate1-reason'
                  />
                </Field>
              </div>
            )}

            {(openCommentsCount > 0 || crewMissing || pageCountOff) && (
              <Alert
                tone='warning'
                title={t('seriesChaptersModal.startProductionModal.notesTitle')}
              >
                <ul className='mt-1 list-disc space-y-1 pl-4'>
                  {openCommentsCount > 0 && (
                    <li data-testid='gate1-open-comments-warning'>
                      {t('seriesChaptersModal.startProductionModal.openCommentsWarning', {
                        count: openCommentsCount,
                      })}{' '}
                      <Link
                        className={noteLinkClass}
                        onClick={onClose}
                        to={buildChapterProductionUrl(workspaceId, seriesId, {
                          chapterId,
                          tab: 'script',
                        })}
                      >
                        {t('seriesChaptersModal.startProductionModal.viewComments')}
                      </Link>
                    </li>
                  )}
                  {crewMissing && (
                    <li data-testid='gate1-crew-warning'>
                      {t('seriesChaptersModal.startProductionModal.crewWarning')}{' '}
                      <Link
                        className={noteLinkClass}
                        onClick={onClose}
                        to={`${buildSeriesPath(workspaceId, seriesId, 'overview')}?crew=1`}
                      >
                        {t('seriesChaptersModal.startProductionModal.openCrew')}
                      </Link>
                    </li>
                  )}
                  {pageCountOff && (
                    <li data-testid='gate1-page-count-warning'>
                      {t('seriesChaptersModal.startProductionModal.pageCountWarning', {
                        pages: poolRow?.pageCount ?? 0,
                        target: poolRow?.targetPageCount ?? 0,
                      })}
                    </li>
                  )}
                </ul>
              </Alert>
            )}

            {/* Check if chapter has pages */}
            {pages.length === 0 && (
              <div
                role='alert'
                className='rounded-xl border border-studio-danger/30 bg-studio-danger-soft p-3 flex items-center gap-2 text-studio-danger'
              >
                <AlertCircle className='w-4 h-4 text-studio-danger shrink-0' />
                <span className='font-medium text-xs'>
                  {t(
                    'seriesChaptersModal.startProductionModal.noPagesWarning',
                    'Chương chưa có trang nào để phân công.',
                  )}
                </span>
              </div>
            )}

            {/* 3. Gate 1 không giao việc: Producer giao trên lưới sau khi bắt đầu */}
            {pages.length > 0 && (
              <div
                data-testid='gate1-assign-on-grid-note'
                className='rounded-xl border border-studio-line-soft bg-studio-hover p-3 flex items-start gap-2 text-studio-ink-muted'
              >
                <Info className='w-4 h-4 text-studio-ink-subtle mt-0.5 shrink-0' />
                <span className='text-xs leading-relaxed'>
                  {t('seriesChaptersModal.startProductionModal.assignOnGridNote', {
                    count: pages.length,
                  })}
                </span>
              </div>
            )}

            {/* 5a. Q26: kịch bản đã có bản nộp mới hơn bản đang xem */}
            {outdated && (
              <div
                role='alert'
                data-testid='gate1-version-outdated'
                className='rounded-xl border border-studio-warning-line bg-studio-warning-soft p-3.5 text-studio-warning space-y-3'
              >
                <div className='flex items-start gap-2'>
                  <AlertTriangle className='w-4 h-4 text-studio-warning mt-0.5 shrink-0' />
                  <div className='space-y-1'>
                    <p className='font-semibold text-xs leading-relaxed'>
                      {t('seriesChaptersModal.startProductionModal.versionOutdatedTitle', {
                        version: outdated.versionNumber ?? '?',
                        defaultValue: `Writer đã nộp kịch bản mới (v${outdated.versionNumber ?? '?'}).`,
                      })}
                    </p>
                    <p className='text-xs leading-relaxed'>
                      {t('seriesChaptersModal.startProductionModal.versionOutdatedDesc', {
                        defaultValue:
                          'Bản bạn đang xem đã cũ. Xem thay đổi bên dưới rồi xác nhận bắt đầu sản xuất lại.',
                      })}
                    </p>
                  </div>
                </div>
                <ScriptVersionDiff
                  chapterId={chapterId}
                  defaultFromId={outdated.fromVersionId}
                  defaultToId={null}
                />
              </div>
            )}

            {/* 5b. D2: Series Bible của chương đổi sau khi Writer gửi duyệt (409 SCRIPT_MANIFEST_OUTDATED) */}
            {manifestOutdated && (
              <div
                role='alert'
                data-testid='gate1-manifest-outdated'
                className='rounded-xl border border-studio-warning-line bg-studio-warning-soft p-3.5 text-studio-warning space-y-2.5'
              >
                <div className='flex items-start gap-2'>
                  <AlertTriangle className='w-4 h-4 text-studio-warning mt-0.5 shrink-0' />
                  <div className='space-y-1 flex-1'>
                    <p className='font-bold text-xs text-studio-warning leading-relaxed'>
                      {t(
                        'seriesChaptersModal.startProductionModal.manifestOutdatedTitle',
                        'Series Bible của chương đã đổi sau khi Writer gửi duyệt.',
                      )}
                    </p>
                    <p className='text-xs text-studio-warning leading-relaxed'>
                      {t(
                        'seriesChaptersModal.startProductionModal.manifestOutdatedDesc',
                        'Writer cần gửi duyệt lại kịch bản để Editor đọc và duyệt đúng bản thiết kế đang dùng trước khi bắt đầu sản xuất.',
                      )}
                    </p>
                  </div>
                </div>
                {manifestOutdated.changes.length > 0 && (
                  <ul
                    data-testid='gate1-manifest-outdated-list'
                    className='space-y-1.5 text-xs bg-studio-paper-pure/85 rounded-lg p-2.5 border border-studio-warning-line'
                  >
                    {manifestOutdated.changes.map((change, idx) => (
                      <li
                        key={`${change.bibleEntryId}-${change.panelId ?? 'chapter'}-${idx}`}
                        className='flex items-center justify-between gap-2 flex-wrap text-studio-ink'
                      >
                        <div className='flex items-center gap-1.5 flex-wrap min-w-0'>
                          <span className='font-semibold text-studio-ink'>
                            {change.entryName ||
                              t(
                                'seriesChaptersModal.startProductionModal.manifestOutdatedUnknownEntry',
                                'Mục Series Bible',
                              )}
                          </span>
                          {change.panelId ? (
                            <span
                              data-testid='gate1-manifest-change-panel'
                              className='px-1.5 py-0.5 rounded bg-studio-warning-soft text-studio-warning border border-studio-warning-line font-medium text-xs'
                            >
                              {formatManifestPanelScope(change.panelId)}
                            </span>
                          ) : (
                            <span className='text-xs text-studio-ink-subtle'>
                              {t(
                                'seriesChaptersModal.startProductionModal.manifestOutdatedChapterScope',
                                'Cấp chương',
                              )}
                            </span>
                          )}
                        </div>
                        <span className='font-mono text-xs text-studio-warning bg-studio-warning-soft border border-studio-warning-line rounded px-1.5 py-0.5 shrink-0'>
                          {formatManifestChangeVersion(change)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* 5. Inline 409 / Submit error display */}
            {submitError && (
              <div
                role='alert'
                data-testid='gate1-submit-error'
                className='rounded-xl border border-studio-danger/30 bg-studio-danger-soft p-3.5 text-studio-danger space-y-2'
              >
                <div className='flex items-start gap-2'>
                  <AlertCircle className='w-4 h-4 text-studio-danger mt-0.5 shrink-0' />
                  <span className='font-semibold text-xs leading-relaxed'>{submitError}</span>
                </div>
                {submitBlockers.length > 0 && (
                  <ul className='space-y-1.5 text-xs bg-studio-paper-pure/80 rounded-lg p-2.5 border border-studio-danger/30'>
                    {submitBlockers.map((b, idx) => (
                      <li
                        key={b.bibleEntryId || idx}
                        className='text-studio-danger font-medium flex items-center justify-between gap-2 flex-wrap'
                      >
                        <span className='font-mono'>
                          <span className='font-bold'>{b.entryName}</span>: {b.reason}
                          {b.sourceExplanation ? ` (${b.sourceExplanation})` : ''}
                        </span>
                        {b.bibleEntryId && (
                          <span className='text-xs font-sans font-semibold text-studio-warning shrink-0'>
                            {t(
                              'seriesChaptersModal.startProductionModal.writerResolvesBlocker',
                              'Writer gắn Bible hoặc đặt Quần chúng',
                            )}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
