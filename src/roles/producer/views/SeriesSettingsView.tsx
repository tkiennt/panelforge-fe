import React, { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sliders,
  Share2,
  Layers,
  AlertCircle,
  ArrowRight,
  RotateCw,
  Sparkles,
  Globe,
  HardDrive,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { ProducerSharedHeader } from '@/shared/features/production-workspace/ProducerSharedHeader';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Badge, EmptyState, Alert, ProgressBar, Spinner, ConfirmDialog } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import { seriesService, type AiImageLevel, type AiReviewMode } from '@/services/series.service';
import { AiImageSeriesSwitch } from '@/shared/features/ai-agents/AiImageSeriesSwitch';
import { chapterService } from '@/services/chapter.service';
import { workspaceService } from '@/services/workspace.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';
import { getLanguageToken } from '../lib/langTokens';
import { useContentLanguages } from '@/services/language.service';
import { SeriesPipelineModal } from '../modals/SeriesPipelineModal';
import { SeriesPresetsModal } from '../modals/SeriesPresetsModal';
import { PreviewLinksModal } from '../modals/PreviewLinksModal';
import { SeriesTranslationSettingsPanel } from '../components/SeriesTranslationSettingsPanel';
import {
  ProducerTranslationQuota,
  TRANSLATION_QUOTA_ANCHOR,
} from '../components/ProducerTranslationQuota';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';

export interface SeriesSettingsViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

export const SeriesSettingsView: React.FC<SeriesSettingsViewProps> = () => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { t, lang } = useTranslation('production');
  const { t: tf } = useTranslation('features');
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [isPipelineModalOpen, setIsPipelineModalOpen] = useState(false);
  const [isPresetsModalOpen, setIsPresetsModalOpen] = useState(false);
  const [isPreviewLinksModalOpen, setIsPreviewLinksModalOpen] = useState(false);
  const [selectedPreviewChapterId, setSelectedPreviewChapterId] = useState<string>('');
  const [confirmResetAiModelPin, setConfirmResetAiModelPin] = useState(false);

  // 1. Fetch series info
  const {
    data: series,
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // 2. Fetch chapters to count active production chapters
  const { data: chaptersData } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  // 3. Fetch pipeline stages
  const {
    data: pipelineStages = [],
    isLoading: isPipelineLoading,
    isError: isPipelineError,
    refetch: refetchPipeline,
  } = useQuery<PipelineStageDto[]>({
    queryKey: ['series', seriesId, 'pipeline-stages'],
    queryFn: () => pipelineService.getPipelineStages(seriesId),
    enabled: Boolean(seriesId),
  });

  // 4. Fetch storage from pending adapter, fallback to workspace usage
  const { data: storageData } = useQuery({
    queryKey: ['series', seriesId, 'storage'],
    queryFn: () => revenuePendingAdapter.getSeriesStorage(seriesId),
    enabled: Boolean(seriesId),
  });

  const { data: workspaceUsage } = useQuery({
    queryKey: ['workspace', workspaceId, 'usage'],
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId),
    enabled: Boolean(workspaceId) && !storageData,
  });

  // Compute active chapters count (ChapterStatus: InProduction)
  const chaptersList = chaptersData?.items || [];
  const sortedChapters = [...chaptersList].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const activeChaptersCount = sortedChapters.filter((c) => c.status === 'InProduction').length;

  const originalLang = (series?.originalLanguage || 'vi').toLowerCase();
  const releaseLangs = (series?.releaseLanguages || []).map((l) => l.toLowerCase());
  const languagesQuery = useContentLanguages();
  const otherLanguages = (languagesQuery.data ?? []).filter(
    (l) => !l.isOriginal && l.code !== originalLang,
  );
  const languageName = (code: string) =>
    languagesQuery.data?.find((l) => l.code === code)?.nativeName ?? code.toUpperCase();
  const currentAiImageLevel: AiImageLevel = series?.aiImageLevel ?? 'Off';
  const currentAiReviewMode: AiReviewMode = series?.aiReviewMode ?? 'HoldForReview';

  // Mutation to update Series AI review mode at non-gate steps (TASK-425.40, Producer)
  const updateAiReviewModeMutation = useMutation({
    mutationFn: (nextMode: AiReviewMode) => {
      if (!series) throw new Error(t('producer.seriesSettings.loadError'));
      return seriesService.updateSeries(seriesId, {
        title: series.title,
        synopsis: series.synopsis ?? undefined,
        storyArc: series.storyArc ?? undefined,
        readingDirection: series.readingDirection,
        pipelineDefinitionId: series.pipelineDefinitionId ?? undefined,
        genre: series.genre,
        format: series.format,
        releaseScheduleJson: series.releaseScheduleJson ?? undefined,
        isCompleted: series.isCompleted,
        allowSoloCreatorReview: series.allowSoloCreatorReview,
        aiImageLevel: series.aiImageLevel ?? undefined,
        aiReviewMode: nextMode,
      });
    },
    onSuccess: (updated, nextMode) => {
      const resolvedMode = updated?.aiReviewMode ?? nextMode;
      queryClient.setQueryData(['series', seriesId], (prev: unknown) =>
        prev && typeof prev === 'object' ? { ...prev, aiReviewMode: resolvedMode } : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['series', seriesId] });
      const modeLabel =
        resolvedMode === 'PassWithMark'
          ? t('producer.seriesSettings.aiReviewModePassTitle', 'Cho qua kèm dấu AI')
          : t('producer.seriesSettings.aiReviewModeHoldTitle', 'Giữ chờ duyệt ngay (mặc định)');
      showToast(
        t('producer.seriesSettings.aiReviewModeSavedToast', { mode: modeLabel }),
        undefined,
        { tone: 'success' },
      );
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        t('producer.seriesSettings.aiReviewModeSaveError', 'Không thể lưu chế độ duyệt ảnh AI'),
        msg,
        { tone: 'danger' },
      );
    },
  });

  // Mutation to reset pinned AI image model for Series (TASK-425.34, Producer)
  const resetAiModelPinMutation = useMutation({
    mutationFn: () => {
      if (!series) throw new Error(t('producer.seriesSettings.loadError'));
      return seriesService.updateSeries(seriesId, {
        title: series.title,
        synopsis: series.synopsis ?? undefined,
        storyArc: series.storyArc ?? undefined,
        readingDirection: series.readingDirection,
        pipelineDefinitionId: series.pipelineDefinitionId ?? undefined,
        genre: series.genre,
        format: series.format,
        releaseScheduleJson: series.releaseScheduleJson ?? undefined,
        isCompleted: series.isCompleted,
        allowSoloCreatorReview: series.allowSoloCreatorReview,
        aiImageLevel: series.aiImageLevel ?? undefined,
        aiReviewMode: series.aiReviewMode ?? undefined,
        resetAiImageModelPin: true,
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['series', seriesId], (prev: unknown) =>
        prev && typeof prev === 'object'
          ? {
              ...prev,
              aiImageProvider: updated?.aiImageProvider ?? null,
              aiImageModel: updated?.aiImageModel ?? null,
              aiImageFallbackModel: updated?.aiImageFallbackModel ?? null,
            }
          : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['series', seriesId] });
      showToast(
        'Đã bỏ ghim model ảnh AI',
        'Ảnh AI kế tiếp sẽ ghim theo model hiện tại của Studio (phong cách có thể đổi).',
        { tone: 'success' },
      );
    },
    onError: (err: unknown) => {
      showToast('Không thể bỏ ghim model ảnh AI', err instanceof Error ? err.message : '', {
        tone: 'danger',
      });
    },
  });

  // Mutation to update Series AI image generation level (TASK-425.10, Producer)
  const updateAiLevelMutation = useMutation({
    mutationFn: (nextLevel: AiImageLevel) => {
      if (!series) throw new Error(t('producer.seriesSettings.loadError'));
      return seriesService.updateSeries(seriesId, {
        title: series.title,
        synopsis: series.synopsis ?? undefined,
        storyArc: series.storyArc ?? undefined,
        readingDirection: series.readingDirection,
        pipelineDefinitionId: series.pipelineDefinitionId ?? undefined,
        genre: series.genre,
        format: series.format,
        releaseScheduleJson: series.releaseScheduleJson ?? undefined,
        isCompleted: series.isCompleted,
        allowSoloCreatorReview: series.allowSoloCreatorReview,
        aiImageLevel: nextLevel,
      });
    },
    onSuccess: (updated, nextLevel) => {
      const resolvedLevel = updated?.aiImageLevel ?? nextLevel;
      queryClient.setQueryData(['series', seriesId], (prev: unknown) =>
        prev && typeof prev === 'object' ? { ...prev, aiImageLevel: resolvedLevel } : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['series', seriesId] });
      const levelLabel =
        resolvedLevel === 'Off'
          ? t('features.aiStudio.switch.off')
          : t('features.aiStudio.switch.on');
      showToast(t('producer.seriesSettings.aiLevelSavedToast', { level: levelLabel }), undefined, {
        tone: 'success',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        t('producer.seriesSettings.aiLevelSaveError', 'Không thể lưu mức AI sinh ảnh'),
        msg,
        { tone: 'danger' },
      );
    },
  });

  // Mutation to update release languages (BR-34)
  const updateLanguagesMutation = useMutation({
    mutationFn: (newLanguages: string[]) =>
      seriesService.updateSeriesLanguages(seriesId, originalLang, newLanguages),
    onSuccess: (_, newLanguages) => {
      queryClient.setQueryData(['series', seriesId], (prev: unknown) => {
        if (!prev || typeof prev !== 'object') return prev;
        return {
          ...prev,
          releaseLanguages: newLanguages,
        };
      });
      queryClient.invalidateQueries({ queryKey: ['series', seriesId] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        t('producer.seriesSettings.saveLanguageError', 'Không thể lưu ngôn ngữ phát hành'),
        msg,
        {
          tone: 'danger',
        },
      );
    },
  });

  const handleToggleLanguage = (code: string) => {
    const isCurrentlySelected = releaseLangs.includes(code);
    const updated = isCurrentlySelected
      ? releaseLangs.filter((l) => l !== code)
      : [...releaseLangs, code];

    const name = languageName(code);
    updateLanguagesMutation.mutate(updated, {
      onSuccess: () => {
        if (isCurrentlySelected) {
          showToast(t('producer.seriesSettings.langRemovedToast', { lang: name }), undefined, {
            tone: 'neutral',
          });
        } else {
          showToast(t('producer.seriesSettings.langAddedToast', { lang: name }), undefined, {
            tone: 'success',
          });
        }
      },
    });
  };

  // Storage metrics (Item 1: null thì "—", nếu adapter không có thì lấy workspaceUsage)
  const hasSeriesStorage = Boolean(
    storageData && (storageData.usedGb != null || storageData.quotaGb != null),
  );
  const usedGb: number | null = hasSeriesStorage
    ? (storageData?.usedGb ?? null)
    : workspaceUsage?.storage?.used != null
      ? Number((workspaceUsage.storage.used / (1024 * 1024 * 1024)).toFixed(1))
      : null;
  const quotaGb: number | null = hasSeriesStorage
    ? (storageData?.quotaGb ?? null)
    : workspaceUsage?.storage?.quota != null
      ? Number((workspaceUsage.storage.quota / (1024 * 1024 * 1024)).toFixed(0))
      : null;
  const isStudioStorage = !hasSeriesStorage && workspaceUsage?.storage != null;

  const isAlmostFull =
    usedGb !== null && quotaGb !== null && quotaGb > 0 && usedGb / quotaGb >= 0.8;
  const storageRatioPct =
    usedGb !== null && quotaGb !== null && quotaGb > 0
      ? Math.min(100, Math.round((usedGb / quotaGb) * 100))
      : 0;

  const activePreviewChapter =
    sortedChapters.find((c) => c.id === selectedPreviewChapterId) || sortedChapters[0];

  const isLoading = isSeriesLoading || isPipelineLoading;

  const { hash } = useLocation();
  useEffect(() => {
    if (isLoading || hash !== `#${TRANSLATION_QUOTA_ANCHOR}`) return;
    document.getElementById(TRANSLATION_QUOTA_ANCHOR)?.scrollIntoView({ block: 'start' });
  }, [hash, isLoading]);

  return (
    <div
      className='w-full min-h-screen bg-studio-canvas dark:bg-stone-900 font-sans text-studio-ink dark:text-stone-100 flex flex-col min-w-0'
      data-testid='series-settings-view'
    >
      <ProducerSharedHeader
        mode='series'
        hideBackLink
        workspaceId={workspaceId}
        seriesId={seriesId}
        seriesTitle={series?.title}
        seriesFormat={series?.format}
        subtitle={t(
          'producer.seriesSettings.subtitle',
          'Cấu hình quy trình, ngôn ngữ và lưu trữ series',
        )}
        actionCta={
          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={() => setIsPresetsModalOpen(true)}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 hover:bg-studio-paper-warm dark:hover:bg-stone-700 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 shadow-2xs cursor-pointer transition-colors'
            >
              <Sliders className='w-3.5 h-3.5' />
              <span>{t('producer.seriesSettings.presetsBtn', 'Quy chuẩn chữ')}</span>
            </button>
            {sortedChapters.length > 0 && (
              <div className='flex items-center gap-1.5'>
                <select
                  aria-label={t(
                    'producer.seriesSettings.selectChapterPreview',
                    'Chọn chương xem trước',
                  )}
                  value={activePreviewChapter?.id || ''}
                  onChange={(e) => setSelectedPreviewChapterId(e.target.value)}
                  className='px-2.5 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 shadow-2xs cursor-pointer'
                >
                  {sortedChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {t(
                        'producer.seriesSettings.chapterOption',
                        {
                          num: ch.chapterNumber,
                          title: ch.title ? ` - ${ch.title}` : '',
                        },
                        `Chương ${ch.chapterNumber}${ch.title ? ` - ${ch.title}` : ''}`,
                      )}
                    </option>
                  ))}
                </select>
                <button
                  type='button'
                  onClick={() => setIsPreviewLinksModalOpen(true)}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 hover:bg-studio-paper-warm dark:hover:bg-stone-700 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 shadow-2xs cursor-pointer transition-colors'
                >
                  <Share2 className='w-3.5 h-3.5' />
                  <span>{t('producer.seriesSettings.previewLinksBtn', 'Liên kết xem trước')}</span>
                </button>
              </div>
            )}
          </div>
        }
      />

      <div className='py-6 flex flex-col flex-1 overflow-y-auto max-w-[1640px] mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-5'>
        {isLoading ? (
          <div className='py-12 flex flex-col items-center justify-center text-sm text-studio-ink-faint gap-2'>
            <Spinner size='md' tone='muted' />
            <span>{t('common.loading', 'Đang tải dữ liệu...')}</span>
          </div>
        ) : isSeriesError ? (
          <div className='p-6 text-center text-rose-600 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-800'>
            <AlertCircle className='w-5 h-5 mx-auto mb-2 text-rose-500' />
            <p className='text-sm font-semibold'>
              {t('producer.seriesSettings.loadError', 'Không thể tải cấu hình series')}
            </p>
            <button
              type='button'
              onClick={() => refetchSeries()}
              className='mt-3 px-3 py-1.5 text-xs font-semibold bg-studio-paper-pure rounded-lg border border-studio-line cursor-pointer shadow-2xs'
            >
              {t('common.retry', 'Thử lại')}
            </button>
          </div>
        ) : (
          <div className='space-y-5 max-w-5xl'>
            {/* Panel 1: Quy trình sản xuất */}
            <Panel
              icon={Layers}
              title={t('producer.seriesSettings.pipelineTitle', 'Quy trình sản xuất')}
              note={t('producer.seriesSettings.pipelineNote', 'công đoạn của mỗi trang')}
              className='p-5 space-y-4'
            >
              {isPipelineError ? (
                <div className='space-y-2'>
                  <Alert tone='danger'>
                    {t(
                      'producer.seriesSettings.pipelineError',
                      'Không thể tải công đoạn quy trình',
                    )}
                  </Alert>
                  <button
                    type='button'
                    onClick={() => refetchPipeline()}
                    className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft hover:bg-studio-paper-warm cursor-pointer'
                  >
                    <RotateCw className='w-3.5 h-3.5' />
                    <span>{t('common.retry', 'Thử lại')}</span>
                  </button>
                </div>
              ) : pipelineStages.length === 0 ? (
                <EmptyState
                  title={t('producer.seriesSettings.pipelineEmpty', 'Chưa có công đoạn quy trình')}
                  description={t(
                    'producer.seriesSettings.pipelineEmptyDesc',
                    'Chưa thiết lập quy trình sản xuất cho series này.',
                  )}
                />
              ) : (
                <div className='flex flex-wrap items-center gap-2 pt-1'>
                  {pipelineStages.map((stage, idx) => (
                    <React.Fragment key={stage.id}>
                      <span className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800'>
                        <span>{workStageLabel(stage.name, lang)}</span>
                        {stage.aiImageTool && stage.aiImageTool !== 'None' && (
                          <span className='inline-flex items-center gap-0.5 rounded bg-violet-100 px-1 py-0.2 text-xs font-semibold text-violet-800'>
                            <Sparkles className='w-2.5 h-2.5' aria-hidden='true' />
                            {tf(`aiAgents.aiImage.tool${stage.aiImageTool}`, stage.aiImageTool)}
                          </span>
                        )}
                      </span>
                      {idx === 0 && (
                        <>
                          <ArrowRight className='w-3.5 h-3.5 text-studio-ink-faint' />
                          <Badge tone='success'>
                            {t('producer.seriesSettings.layoutApprovalGate', 'Editor duyệt bố cục')}
                          </Badge>
                        </>
                      )}
                      <ArrowRight className='w-3.5 h-3.5 text-studio-ink-faint' />
                    </React.Fragment>
                  ))}
                  <Badge tone='success'>
                    {t('producer.seriesSettings.finalApprovalGate', 'Editor duyệt trang cuối')}
                  </Badge>
                </div>
              )}

              <div className='flex items-center justify-between pt-3 border-t border-studio-line-soft dark:border-stone-800'>
                <p className='text-xs text-studio-ink-subtle max-w-xl'>
                  {t(
                    'producer.seriesSettings.pipelineDisclaimer',
                    { count: activeChaptersCount },
                    'Thay đổi áp dụng cho chương bắt đầu sản xuất sau đó; {count} chương đang sản xuất giữ quy trình hiện tại.',
                  )}
                </p>
                <button
                  type='button'
                  onClick={() => setIsPipelineModalOpen(true)}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-700 shadow-2xs cursor-pointer transition-colors'
                >
                  <Layers className='w-3.5 h-3.5' />
                  <span>{t('producer.seriesSettings.editPipelineBtn', 'Chỉnh sửa quy trình')}</span>
                </button>
              </div>
            </Panel>

            {/* Panel 1b: Mức AI sinh ảnh (TASK-425.10) */}
            <Panel
              icon={Sparkles}
              title={t('producer.seriesSettings.aiImageTitle', 'Mức AI sinh ảnh')}
              note={t(
                'producer.seriesSettings.aiImageNote',
                'áp dụng cho toàn bộ Series (Producer cài đặt)',
              )}
              className='p-5 space-y-3'
            >
              {/* TASK-425.33 & 425.34: Thông tin gói dữ liệu khoá sinh ảnh + model đang ghim */}
              <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-[#FAF9F5] px-3.5 py-2.5 text-xs'>
                <div
                  data-testid='series-ai-key-policy'
                  className='flex flex-wrap items-center gap-2 text-stone-700'
                >
                  <span className='font-semibold text-stone-900'>
                    {t('producer.seriesSettings.aiKeyPolicyLabel')}
                  </span>
                  <Badge
                    size='sm'
                    tone={
                      series?.aiImageKeyDataUse === 'PaidNoTraining'
                        ? 'success'
                        : series?.aiImageKeyDataUse === 'FreeMayTrain'
                          ? 'warning'
                          : 'neutral'
                    }
                    title={
                      series?.aiImageKeyDataUse === 'PaidNoTraining'
                        ? t('seriesSettings.aiKeyPaidDesc', 'Gói trả phí (không huấn luyện)')
                        : series?.aiImageKeyDataUse === 'FreeMayTrain'
                          ? t('seriesSettings.aiKeyFreeDesc', 'Gói miễn phí (có thể huấn luyện)')
                          : t('seriesSettings.aiKeyUnsetDesc', 'Admin chưa khai báo')
                    }
                  >
                    {series?.aiImageKeyDataUse === 'PaidNoTraining'
                      ? t('seriesSettings.aiKeyPaidShort', 'Gói trả phí')
                      : series?.aiImageKeyDataUse === 'FreeMayTrain'
                        ? t('seriesSettings.aiKeyFreeShort', 'Gói miễn phí')
                        : t('seriesSettings.aiKeyUnsetShort', 'Chưa khai báo')}
                  </Badge>
                  {series?.aiImageKeyLogRetentionDays != null && (
                    <span className='text-stone-600'>
                      · Lưu log: <strong>{series.aiImageKeyLogRetentionDays} ngày</strong>
                    </span>
                  )}
                </div>

                <div
                  data-testid='series-ai-model-pin'
                  className='flex flex-wrap items-center gap-2 text-stone-700'
                >
                  {series?.aiImageModel ? (
                    <>
                      <span>
                        Model đã ghim:{' '}
                        <strong className='font-mono text-stone-900'>{series.aiImageModel}</strong>
                        {series.aiImageFallbackModel && (
                          <span className='text-stone-500'>
                            {' '}
                            (dự phòng:{' '}
                            <span className='font-mono'>{series.aiImageFallbackModel}</span>)
                          </span>
                        )}
                      </span>
                      <button
                        type='button'
                        data-testid='series-reset-ai-model-pin-btn'
                        disabled={resetAiModelPinMutation.isPending}
                        title={t('producer.seriesSettings.unpinModelTitle')}
                        onClick={() => setConfirmResetAiModelPin(true)}
                        className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50'
                      >
                        {t('producer.seriesSettings.unpinModelBtn')}
                      </button>
                    </>
                  ) : (
                    <span className='text-stone-500'>
                      Model ảnh: chưa ghim (sẽ tự ghim ở ảnh AI đầu tiên)
                    </span>
                  )}
                </div>
              </div>
              {/* Q45 (Plan 19): một công tắc ở cấp Series thay cho 3 mức của luồng Artist cũ */}
              <AiImageSeriesSwitch
                checked={currentAiImageLevel === 'DraftPerStep'}
                studioAiEnabled={workspaceUsage?.aiEnabled}
                adminDisabled={series?.aiImageDisabledByAdmin === true}
                disabled={updateAiLevelMutation.isPending}
                onChange={(next) => updateAiLevelMutation.mutate(next ? 'DraftPerStep' : 'Off')}
              />
              {currentAiImageLevel === 'SuggestOnly' && (
                <p
                  data-testid='series-ai-legacy-suggest'
                  className='text-xs text-amber-800 dark:text-amber-300'
                >
                  {t('features.aiStudio.switch.legacySuggest')}
                </p>
              )}

              {/* Công tắc chế độ duyệt ảnh AI ở bước không cổng (TASK-425.40) */}
              <div className='pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2.5'>
                <div className='flex flex-wrap items-baseline justify-between gap-2'>
                  <h4 className='text-xs font-bold text-stone-900 dark:text-stone-100'>
                    {t(
                      'producer.seriesSettings.aiReviewModeTitle',
                      'Duyệt ảnh AI ở bước không cổng',
                    )}
                  </h4>
                  <span className='text-xs text-stone-500'>
                    {t(
                      'producer.seriesSettings.aiReviewModeNote',
                      'áp dụng khi bài nộp ở bước không bật cổng duyệt có ảnh AI',
                    )}
                  </span>
                </div>
                <div
                  role='radiogroup'
                  aria-label={t(
                    'producer.seriesSettings.aiReviewModeTitle',
                    'Duyệt ảnh AI ở bước không cổng',
                  )}
                  data-testid='series-ai-review-mode-group'
                  className='grid grid-cols-1 md:grid-cols-2 gap-3'
                >
                  {(
                    [
                      {
                        value: 'HoldForReview' as AiReviewMode,
                        title: t(
                          'producer.seriesSettings.aiReviewModeHoldTitle',
                          'Giữ chờ duyệt ngay (mặc định)',
                        ),
                        desc: t(
                          'producer.seriesSettings.aiReviewModeHoldDesc',
                          'Ô có ảnh AI ở bước không cổng được giữ lại chờ Editor duyệt trước khi mở bước sau (có thể duyệt gộp cả chương).',
                        ),
                      },
                      {
                        value: 'PassWithMark' as AiReviewMode,
                        title: t(
                          'producer.seriesSettings.aiReviewModePassTitle',
                          'Cho qua kèm dấu AI',
                        ),
                        desc: t(
                          'producer.seriesSettings.aiReviewModePassDesc',
                          'Ô tự chuyển sang bước sau và gắn dấu AI nếu phía sau còn cổng duyệt; Editor xác nhận gộp dấu AI trước khi duyệt cổng kế tiếp.',
                        ),
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = currentAiReviewMode === opt.value;
                    return (
                      <label
                        key={opt.value}
                        data-testid={`ai-review-mode-${opt.value}`}
                        className={`flex flex-col gap-1.5 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                          selected
                            ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-950/30 ring-1 ring-violet-400/50'
                            : 'border-studio-line-card bg-studio-paper-pure hover:bg-studio-paper-warm/70'
                        }`}
                      >
                        <span className='flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-stone-100'>
                          <input
                            type='radio'
                            name='series-ai-review-mode'
                            value={opt.value}
                            checked={selected}
                            disabled={updateAiReviewModeMutation.isPending}
                            onChange={() => {
                              if (opt.value !== currentAiReviewMode) {
                                updateAiReviewModeMutation.mutate(opt.value);
                              }
                            }}
                            className='w-4 h-4 accent-violet-600 cursor-pointer'
                          />
                          <span>{opt.title}</span>
                        </span>
                        <span className='text-xs leading-relaxed text-stone-600 dark:text-stone-400'>
                          {opt.desc}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </Panel>

            <div className='grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch'>
              {/* Panel 2: Ngôn ngữ phát hành */}
              <Panel
                icon={Globe}
                title={t('producer.seriesSettings.languagesTitle', 'Ngôn ngữ phát hành')}
                note={t('producer.seriesSettings.languagesOriginalNote', {
                  lang: languageName(originalLang),
                })}
                className='p-5 flex flex-col'
              >
                <div className='flex-1 flex flex-col justify-between gap-4'>
                  <div className='flex flex-wrap items-center gap-x-5 gap-y-3 pt-1'>
                    {otherLanguages.map(({ code, nativeName }) => {
                      const token = getLanguageToken(code);
                      const isChecked = releaseLangs.includes(code);

                      return (
                        <label
                          key={code}
                          className='inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-studio-ink dark:text-stone-200'
                        >
                          <input
                            type='checkbox'
                            checked={isChecked}
                            onChange={() => handleToggleLanguage(code)}
                            disabled={updateLanguagesMutation.isPending}
                            className='w-4 h-4 rounded-sm border-studio-line accent-orange-600 focus:ring-orange-500/20 cursor-pointer'
                          />
                          <span className={`w-2.5 h-2.5 rounded-full ${token.bgClass}`} />
                          <span>{nativeName}</span>
                        </label>
                      );
                    })}
                  </div>

                  <p className='text-xs text-studio-ink-subtle pt-3 border-t border-studio-line-soft dark:border-stone-800'>
                    {t(
                      'producer.seriesSettings.languagesDisclaimer',
                      'Chương đã chốt có thể tạo bản dịch cho các ngôn ngữ này (mục Đa ngôn ngữ trong Sản xuất chương).',
                    )}
                  </p>
                </div>
              </Panel>

              {/* Panel 3: Lưu trữ ảnh */}
              <Panel
                icon={HardDrive}
                title={t('producer.seriesSettings.storageTitle', 'Lưu trữ ảnh')}
                note={
                  isStudioStorage
                    ? t('producer.seriesSettings.storageStudioNote', 'Dung lượng studio')
                    : series?.title
                }
                className='p-5 flex flex-col'
              >
                <div className='flex-1 flex flex-col justify-between gap-3'>
                  <div className='space-y-3'>
                    <div className='flex items-baseline justify-between'>
                      <div className='flex items-baseline gap-1.5'>
                        <span className='text-xl font-bold text-studio-ink dark:text-stone-100 font-mono'>
                          {usedGb !== null ? `${usedGb} GB` : '—'}
                        </span>
                        <span className='text-xs text-studio-ink-subtle font-mono'>
                          {quotaGb !== null ? `/ ${quotaGb} GB` : ''}
                        </span>
                      </div>
                      {quotaGb !== null && isAlmostFull && (
                        <Badge tone='warning'>
                          {t('producer.seriesSettings.storageAlmostFull', 'Sắp đầy')}
                        </Badge>
                      )}
                    </div>

                    {quotaGb !== null && (
                      <ProgressBar
                        value={storageRatioPct}
                        max={100}
                        tone={isAlmostFull ? 'warning' : 'info'}
                        label={t('producer.seriesSettings.storageTitle', 'Lưu trữ ảnh')}
                      />
                    )}
                  </div>

                  <p className='text-xs text-studio-ink-subtle pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                    {t(
                      'producer.seriesSettings.storageHint',
                      'Dung lượng lưu trữ phục vụ bản thảo, tranh hoàn thiện và các bản xuất của series.',
                    )}
                  </p>
                </div>
              </Panel>
            </div>

            <SeriesTranslationSettingsPanel key={seriesId} seriesId={seriesId} />

            <div id={TRANSLATION_QUOTA_ANCHOR} className='scroll-mt-4'>
              <ProducerTranslationQuota workspaceId={workspaceId} />
            </div>
            {/* Panel 4: Hạn mức & chi phí AI sinh ảnh của Series (TASK-425.20) */}
            {seriesId && <AiImageUsagePanel scope='series' seriesId={seriesId} />}
          </div>
        )}
      </div>

      {/* Modals */}
      {isPipelineModalOpen && (
        <SeriesPipelineModal
          isOpen={isPipelineModalOpen}
          seriesId={seriesId}
          seriesTitle={series?.title || ''}
          onClose={() => setIsPipelineModalOpen(false)}
          onShowToast={showToast}
          onPipelineChanged={() => {
            refetchPipeline();
          }}
        />
      )}

      {isPresetsModalOpen && (
        <SeriesPresetsModal
          isOpen={isPresetsModalOpen}
          seriesId={seriesId}
          seriesTitle={series?.title || ''}
          onClose={() => setIsPresetsModalOpen(false)}
          onShowToast={showToast}
        />
      )}

      {isPreviewLinksModalOpen && activePreviewChapter && (
        <PreviewLinksModal
          isOpen={isPreviewLinksModalOpen}
          onClose={() => setIsPreviewLinksModalOpen(false)}
          chapterId={activePreviewChapter.id}
          chapterNumber={activePreviewChapter.chapterNumber}
          chapterTitle={activePreviewChapter.title || ''}
          chapterStatus={activePreviewChapter.status}
          onShowToast={showToast}
        />
      )}
      <ConfirmDialog
        isOpen={confirmResetAiModelPin}
        variant='danger'
        title={t('producer.seriesSettings.unpinModelConfirmTitle')}
        description={t('producer.seriesSettings.unpinModelTitle')}
        confirmLabel={t('producer.seriesSettings.unpinModelBtn')}
        cancelLabel={t('common.actions.cancel')}
        closeLabel={t('common.actions.close')}
        confirmDisabled={resetAiModelPinMutation.isPending}
        onCancel={() => setConfirmResetAiModelPin(false)}
        onConfirm={() => {
          setConfirmResetAiModelPin(false);
          resetAiModelPinMutation.mutate();
        }}
      />
    </div>
  );
};
