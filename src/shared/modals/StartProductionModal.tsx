import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from '@/lib/i18n';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Play, ShieldAlert } from 'lucide-react';
import { Modal } from '@/shared/ui';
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
import { bibleService } from '@/services/bible.service';
import { workspaceService } from '@/services/workspace.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { SeriesMemberDto, seriesService } from '@/services/series.service';
import { pipelineService, PipelineStageDto } from '@/services/pipeline.service';
import { seriesAssignableMembers } from '@/shared/lib/taskGridSelection';
import {
  fromApiSplitMode,
  gate1Stages,
  SplitMode,
  toApiSplitMode,
} from '@/shared/lib/gate1SplitPlan';
import { Gate1SplitPlanner, Gate1Workload, useGate1SplitPlan } from './Gate1SplitPlanner';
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
  const [members, setMembers] = useState<SeriesMemberDto[]>([]);
  const [pages, setPages] = useState<PageDto[]>([]);
  const [stages, setStages] = useState<PipelineStageDto[]>([]);
  const [releaseDate, setReleaseDate] = useState<string | null>(null);
  const [workload, setWorkload] = useState<Map<string, Gate1Workload>>(new Map());
  const pageNumbers = useMemo(() => pages.map((p) => p.pageNumber), [pages]);
  // ASG-09: chia việc theo mode Theo trang / Theo công đoạn / Kết hợp
  const [seriesDefaultMode, setSeriesDefaultMode] = useState<SplitMode | undefined>();
  const plan = useGate1SplitPlan(stages, pageNumbers, members, releaseDate, seriesDefaultMode);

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
  const [togglingCrowdId, setTogglingCrowdId] = useState<string | null>(null);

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
    setTogglingCrowdId(null);
    setOutdated(null);
    setManifestOutdated(null);
  }, []);

  useEffect(() => {
    if (!isOpen || !chapterId) return;

    let isMounted = true;
    setLoading(true);
    resetForm();

    Promise.all([
      chapterCastService.getChapterCast(chapterId).catch(() => null),
      chapterService.getScriptComments(chapterId).catch(() => []),
      workspaceId && seriesId
        ? Promise.all([
            workspaceService.getMembers(workspaceId),
            seriesService.getSeriesMembers(workspaceId, seriesId),
          ])
            .then(([workspaceMembers, seriesMembers]) =>
              // D10: người nhận theo vai trò trong series (Producer của Studio vẫn nhận được), khớp backend
              seriesAssignableMembers(workspaceMembers, seriesMembers).map(
                (m): SeriesMemberDto => ({
                  id: m.userId,
                  seriesId,
                  userId: m.userId,
                  fullName: m.fullName,
                  email: m.email,
                  avatarUrl: m.avatarUrl,
                  studioRole: String(m.role),
                  seriesRole: String(m.role),
                  joinedAt: m.joinedAt,
                  status: m.status,
                }),
              ),
            )
            .catch(() => [] as SeriesMemberDto[])
        : Promise.resolve([] as SeriesMemberDto[]),
      pageService.getPagesByChapter(chapterId).catch(() => []),
      seriesId
        ? Promise.resolve()
            .then(() => pipelineService.getPipelineStages(seriesId))
            .catch(() => [] as PipelineStageDto[])
        : Promise.resolve([] as PipelineStageDto[]),
      Promise.resolve()
        .then(() => chapterService.getChapterById(chapterId))
        .catch(() => null),
      seriesId
        ? Promise.resolve()
            .then(() => seriesService.getSeriesProgress(seriesId))
            .catch(() => null)
        : Promise.resolve(null),
      seriesId
        ? Promise.resolve()
            .then(() => seriesService.getSeriesById(seriesId))
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(
        ([
          castData,
          commentsData,
          membersData,
          pagesData,
          stagesData,
          chapterData,
          progress,
          seriesData,
        ]) => {
          if (!isMounted) return;

          setCast(castData);
          const unresolved = (commentsData || []).filter(
            (c) => !c.resolvedAt && !c.withdrawnAt,
          ).length;
          setOpenCommentsCount(unresolved);

          setMembers(membersData || []);

          const loadedPages = (pagesData || []).slice().sort((a, b) => a.pageNumber - b.pageNumber);
          setPages(loadedPages);
          setStages(gate1Stages(Array.isArray(stagesData) ? stagesData : []));
          setReleaseDate(chapterData?.targetReleaseDate ?? null);
          setSeriesDefaultMode(fromApiSplitMode(seriesData?.defaultSplitMode));
          setWorkload(
            new Map(
              (progress?.workload ?? []).map((w) => [
                w.userId,
                { open: w.open, overdue: w.overdue },
              ]),
            ),
          );
        },
      )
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t chỉ dùng cho thông báo lỗi; thêm vào sẽ tải lại và xoá phân công đang nhập khi đổi ngôn ngữ
  }, [isOpen, chapterId, workspaceId, seriesId, resetForm]);

  const isBibleBlocked = Boolean(cast?.gate && !cast.gate.canStart);

  const canSubmit = !loading && !submitting && !isBibleBlocked && plan.isValid && pages.length > 0;

  const handleQuickMarkCrowd = async (bibleEntryId: string) => {
    if (!seriesId || !bibleEntryId) return;
    setTogglingCrowdId(bibleEntryId);
    try {
      await bibleService.setBibleEntryCrowd(seriesId, bibleEntryId, true);
      const updatedCast = await chapterCastService.getChapterCast(chapterId).catch(() => null);
      if (updatedCast) {
        setCast(updatedCast);
      }
      setSubmitBlockers((prev) => {
        const remaining = prev.filter((b) => b.bibleEntryId !== bibleEntryId);
        if (remaining.length === 0) {
          setSubmitError(null);
        }
        return remaining;
      });
      onShowToast?.(
        t('seriesChaptersModal.startProductionModal.crowdMarkedTitle', 'Đã đánh dấu Quần chúng'),
        '',
      );
    } catch (err: any) {
      onShowToast?.(
        err?.message ||
          t(
            'seriesChaptersModal.startProductionModal.crowdMarkFailed',
            'Không thể đánh dấu Quần chúng',
          ),
        '',
      );
    } finally {
      setTogglingCrowdId(null);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmitBlockers([]);
    setManifestOutdated(null);

    try {
      const body: StartChapterProductionRequest = {
        stageAssignments: plan.assignments,
        splitMode: toApiSplitMode(plan.mode),
        ...(plan.saveAsSeriesDefault ? { saveSplitModeAsSeriesDefault: true } : {}),
        ...(plan.firstStageOnly ? { firstStageOnly: true } : {}),
        ...(expectedSubmittedVersionId ? { expectedSubmittedVersionId } : {}),
      };

      const result = await chapterService.startProduction(chapterId, body);
      const createdLots = Array.isArray(result?.lots) ? result.lots : [];
      void createdLots;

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
      size='lg'
      title={t(
        'seriesChaptersModal.startProductionModal.title',
        'Gate 1: Duyệt kịch bản & Bắt đầu sản xuất',
      )}
      closeLabel={t('seriesChaptersModal.startProductionModal.cancel', 'Đóng')}
    >
      <div className='bg-[#FCFBF8] border border-stone-200/90 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-150 overflow-hidden'>
        {/* Header summary */}
        <div className='px-5 py-3.5 bg-[#FAF8F5] border-b border-stone-200 flex items-center justify-between gap-3 shrink-0'>
          <div>
            <h3 className='text-sm font-bold text-stone-900 font-studio'>
              {t(
                'seriesChaptersModal.startProductionModal.title',
                'Gate 1: Duyệt kịch bản & Bắt đầu sản xuất',
              )}
            </h3>
            <p className='text-xs text-stone-500 font-sans'>
              {t('seriesChaptersModal.startProductionModal.subtitle', {
                number: chapterNumber ?? '',
                title: chapterTitle || '',
                defaultValue: `Chương ${chapterNumber ?? ''}${chapterTitle ? `: ${chapterTitle}` : ''}`,
              })}
            </p>
          </div>
        </div>

        {/* Modal content */}
        <div className='p-5 overflow-y-auto space-y-4 text-xs font-sans'>
          {loading ? (
            <div className='py-12 flex flex-col items-center justify-center gap-2 text-stone-500'>
              <Loader2 className='w-6 h-6 animate-spin text-[#F97316]' />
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
                  className='rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-rose-900'
                >
                  <div className='flex items-start gap-2.5'>
                    <ShieldAlert className='w-4 h-4 text-rose-600 mt-0.5 shrink-0' />
                    <div className='space-y-1 flex-1'>
                      <h4 className='font-bold text-xs text-rose-800'>
                        {t(
                          'seriesChaptersModal.startProductionModal.bibleGateBlocked',
                          'Series Bible chưa sẵn sàng (Chặn Gate 1)',
                        )}
                      </h4>
                      <p className='text-xs text-rose-700 leading-relaxed'>
                        {t(
                          'seriesChaptersModal.startProductionModal.bibleGateBlockedDesc',
                          'Cần khóa Canon cho các nhân vật/thực thể trước khi bắt đầu sản xuất tranh.',
                        )}
                      </p>
                      {cast?.gate?.blockers && cast.gate.blockers.length > 0 && (
                        <ul className='mt-2 space-y-1.5 text-xs bg-white/80 rounded-lg p-2.5 border border-rose-200'>
                          {cast.gate.blockers.map((b, idx) => (
                            <li
                              key={b.bibleEntryId || idx}
                              className='text-rose-800 font-medium flex items-center justify-between gap-2 flex-wrap'
                            >
                              <span className='font-mono'>
                                <span className='font-bold'>{b.entryName}</span>: {b.reason}
                                {b.sourceExplanation ? ` (${b.sourceExplanation})` : ''}
                              </span>
                              {b.bibleEntryId && seriesId && (
                                <button
                                  type='button'
                                  disabled={togglingCrowdId === b.bibleEntryId}
                                  onClick={() => void handleQuickMarkCrowd(b.bibleEntryId)}
                                  data-testid={`gate1-quick-crowd-${b.bibleEntryId}`}
                                  className='px-2 py-0.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-sans text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50'
                                >
                                  {t(
                                    'seriesChaptersModal.startProductionModal.markCrowdQuickBtn',
                                    'Đánh dấu Quần chúng',
                                  )}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  data-testid='gate1-bible-ready'
                  className='rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-center gap-2 text-emerald-800'
                >
                  <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' />
                  <span className='font-semibold text-xs'>
                    {t(
                      'seriesChaptersModal.startProductionModal.bibleGateReady',
                      'Series Bible sẵn sàng (Canon đã khóa)',
                    )}
                  </span>
                </div>
              )}

              {/* 2. Soft Open Comments Warning */}
              {openCommentsCount > 0 && (
                <div
                  role='alert'
                  data-testid='gate1-open-comments-warning'
                  className='rounded-xl border border-amber-200 bg-amber-50/80 p-3 flex items-start gap-2 text-amber-900'
                >
                  <AlertTriangle className='w-4 h-4 text-amber-600 mt-0.5 shrink-0' />
                  <span className='text-xs leading-relaxed'>
                    {t('seriesChaptersModal.startProductionModal.openCommentsWarning', {
                      count: openCommentsCount,
                      defaultValue: `Còn ${openCommentsCount} góp ý kịch bản chưa giải quyết (góp ý không chặn tiến độ).`,
                    })}
                  </span>
                </div>
              )}

              {/* Check if chapter has pages */}
              {pages.length === 0 && (
                <div
                  role='alert'
                  className='rounded-xl border border-rose-200 bg-rose-50 p-3 flex items-center gap-2 text-rose-800'
                >
                  <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
                  <span className='font-medium text-xs'>
                    {t(
                      'seriesChaptersModal.startProductionModal.noPagesWarning',
                      'Chương chưa có trang nào để phân công.',
                    )}
                  </span>
                </div>
              )}

              {/* 3. ASG-09: chia việc theo mode */}
              {pages.length > 0 && (
                <Gate1SplitPlanner
                  plan={plan}
                  stages={stages}
                  pageNumbers={pageNumbers}
                  members={members}
                  workload={workload}
                />
              )}

              {/* 5a. Q26: kịch bản đã có bản nộp mới hơn bản đang xem */}
              {outdated && (
                <div
                  role='alert'
                  data-testid='gate1-version-outdated'
                  className='rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900 space-y-3'
                >
                  <div className='flex items-start gap-2'>
                    <AlertTriangle className='w-4 h-4 text-amber-600 mt-0.5 shrink-0' />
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
                  className='rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 space-y-2.5'
                >
                  <div className='flex items-start gap-2'>
                    <AlertTriangle className='w-4 h-4 text-amber-600 mt-0.5 shrink-0' />
                    <div className='space-y-1 flex-1'>
                      <p className='font-bold text-xs text-amber-900 leading-relaxed'>
                        {t(
                          'seriesChaptersModal.startProductionModal.manifestOutdatedTitle',
                          'Series Bible của chương đã đổi sau khi Writer gửi duyệt.',
                        )}
                      </p>
                      <p className='text-xs text-amber-800 leading-relaxed'>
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
                      className='space-y-1.5 text-xs bg-white/85 rounded-lg p-2.5 border border-amber-200'
                    >
                      {manifestOutdated.changes.map((change, idx) => (
                        <li
                          key={`${change.bibleEntryId}-${change.panelId ?? 'chapter'}-${idx}`}
                          className='flex items-center justify-between gap-2 flex-wrap text-stone-800'
                        >
                          <div className='flex items-center gap-1.5 flex-wrap min-w-0'>
                            <span className='font-semibold text-stone-900'>
                              {change.entryName ||
                                t(
                                  'seriesChaptersModal.startProductionModal.manifestOutdatedUnknownEntry',
                                  'Mục Series Bible',
                                )}
                            </span>
                            {change.panelId ? (
                              <span
                                data-testid='gate1-manifest-change-panel'
                                className='px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 font-medium text-xs'
                              >
                                {formatManifestPanelScope(change.panelId)}
                              </span>
                            ) : (
                              <span className='text-xs text-stone-500'>
                                {t(
                                  'seriesChaptersModal.startProductionModal.manifestOutdatedChapterScope',
                                  'Cấp chương',
                                )}
                              </span>
                            )}
                          </div>
                          <span className='font-mono text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded px-1.5 py-0.5 shrink-0'>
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
                  className='rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-rose-900 space-y-2'
                >
                  <div className='flex items-start gap-2'>
                    <AlertCircle className='w-4 h-4 text-rose-600 mt-0.5 shrink-0' />
                    <span className='font-semibold text-xs leading-relaxed'>{submitError}</span>
                  </div>
                  {submitBlockers.length > 0 && (
                    <ul className='space-y-1.5 text-xs bg-white/80 rounded-lg p-2.5 border border-rose-200'>
                      {submitBlockers.map((b, idx) => (
                        <li
                          key={b.bibleEntryId || idx}
                          className='text-rose-800 font-medium flex items-center justify-between gap-2 flex-wrap'
                        >
                          <span className='font-mono'>
                            <span className='font-bold'>{b.entryName}</span>: {b.reason}
                            {b.sourceExplanation ? ` (${b.sourceExplanation})` : ''}
                          </span>
                          {b.bibleEntryId && seriesId && (
                            <button
                              type='button'
                              disabled={togglingCrowdId === b.bibleEntryId}
                              onClick={() => void handleQuickMarkCrowd(b.bibleEntryId)}
                              data-testid={`gate1-quick-crowd-${b.bibleEntryId}`}
                              className='px-2 py-0.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-sans text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50'
                            >
                              {t(
                                'seriesChaptersModal.startProductionModal.markCrowdQuickBtn',
                                'Đánh dấu Quần chúng',
                              )}
                            </button>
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

        {/* Footer */}
        <div className='px-5 py-3.5 bg-[#FAF8F5] border-t border-stone-200 flex items-center justify-end gap-2.5 shrink-0'>
          <button
            type='button'
            onClick={onClose}
            disabled={submitting}
            className='px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 font-semibold text-xs transition-studio disabled:opacity-50 cursor-pointer'
          >
            {t('seriesChaptersModal.startProductionModal.cancel', 'Xem lại')}
          </button>
          <button
            type='button'
            onClick={handleSubmit}
            disabled={!canSubmit}
            data-testid='gate1-submit-btn'
            className='px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs transition-studio flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer active:scale-98'
          >
            {submitting ? (
              <>
                <Loader2 className='w-3.5 h-3.5 animate-spin' />
                <span>
                  {t('seriesChaptersModal.startProductionModal.submittingBtn', 'Đang bắt đầu...')}
                </span>
              </>
            ) : (
              <>
                <Play className='w-3.5 h-3.5 text-orange-200' />
                <span>
                  {t('seriesChaptersModal.startProductionModal.submitBtn', 'Bắt đầu sản xuất')}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
