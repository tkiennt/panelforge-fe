// src/components/modals/SeriesPipelineModal.tsx
import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  ChevronUp,
  ChevronDown,
  Shield,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Clock,
  ArrowRight,
  Sparkles,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  pipelineService,
  SeriesPipelineDto,
  PipelineStageDto,
  PipelineRole,
  AiImageTool,
  AddPipelineStageRequest,
  UpdatePipelineStageRequest,
} from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { useTranslation } from '@/lib/i18n';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Modal, Spinner } from '@/shared/ui';

interface SeriesPipelineModalProps {
  isOpen: boolean;
  seriesId: string;
  seriesTitle: string;
  chapterId?: string;
  onClose: () => void;
  onShowToast?: (title: string, desc: string) => void;
  onPipelineChanged?: () => void;
}

const AVAILABLE_ROLES: PipelineRole[] = ['Producer', 'Artist', 'Letterer', 'Editor'];

const ROLE_COLORS: Record<string, string> = {
  Producer: 'bg-orange-100 text-orange-800 border-orange-200',
  Artist: 'bg-blue-100 text-blue-700 border-blue-200',
  Letterer: 'bg-pink-100 text-pink-700 border-pink-200',
  Editor: 'bg-amber-100 text-amber-700 border-amber-200',
};

export const SeriesPipelineModal: React.FC<SeriesPipelineModalProps> = ({
  isOpen,
  seriesId,
  seriesTitle,
  chapterId,
  onClose,
  onShowToast,
  onPipelineChanged,
}) => {
  const { t: tPipe } = useTranslation('pipeline');
  const { t } = useTranslation('production');
  const confirm = useConfirm();
  const [pipeline, setPipeline] = useState<SeriesPipelineDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State for Add / Edit Stage
  const [isEditing, setIsEditing] = useState(false);
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [stageName, setStageName] = useState('');
  const [stageSlug, setStageSlug] = useState('');
  const [stageColor, setStageColor] = useState('#F97316');
  const [stageRole, setStageRole] = useState<PipelineRole | ''>('Artist');
  const [isApprovalGate, setIsApprovalGate] = useState(false);
  const [estimatedDuration, setEstimatedDuration] = useState<number | ''>(2);
  const [isEnabled, setIsEnabled] = useState(true);
  const [stageTrack, setStageTrack] = useState<string>('');
  const [aiImageTool, setAiImageTool] = useState<AiImageTool>('None');
  const [editingOriginalAiTool, setEditingOriginalAiTool] = useState<AiImageTool>('None');
  const [aiPixelsInFinal, setAiPixelsInFinal] = useState(false);
  const [editingStageInitialOrTerminal, setEditingStageInitialOrTerminal] = useState(false);
  // BR-34 / quyết định 29/11: Pencil luôn có cổng Editor duyệt, BE cũng ép như vậy.
  const pencilGateLocked = stageSlug.trim().toLowerCase() === 'pencil';
  const [showAddForm, setShowAddForm] = useState(false);

  const fetchPipeline = async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await pipelineService.getSeriesPipeline(seriesId);
      setPipeline(data);
    } catch (err: any) {
      setError(err.message || t('producer.seriesPipelineModal.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchPipeline();
    }
    // Chỉ tải lại khi mở modal hoặc đổi Series; fetchPipeline được tạo lại mỗi render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, seriesId]);

  if (!isOpen) return null;

  const resetForm = () => {
    setIsEditing(false);
    setEditingStageId(null);
    setStageName('');
    setStageSlug('');
    setStageColor('#F97316');
    setStageRole('Artist');
    setIsApprovalGate(false);
    setEstimatedDuration(2);
    setIsEnabled(true);
    setStageTrack('');
    setAiImageTool('None');
    setEditingOriginalAiTool('None');
    setAiPixelsInFinal(false);
    setEditingStageInitialOrTerminal(false);
    setShowAddForm(false);
    setError(null);
  };

  const handleStartEdit = (stage: PipelineStageDto) => {
    setIsEditing(true);
    setEditingStageId(stage.id);
    setStageName(stage.name);
    setStageSlug(stage.slug);
    setStageColor(stage.colorCode || '#F97316');
    setStageRole(stage.allowedRole || '');
    setIsApprovalGate(stage.isApprovalGate);
    setEstimatedDuration(stage.estimatedDurationDays ?? '');
    setIsEnabled(stage.isEnabled !== false);
    setStageTrack(stage.track ? stage.track.trim().toUpperCase() : '');
    setAiImageTool(stage.aiImageTool ?? 'None');
    setEditingOriginalAiTool(stage.aiImageTool ?? 'None');
    setAiPixelsInFinal(Boolean(stage.aiPixelsInFinal));
    setEditingStageInitialOrTerminal(stage.isInitial || stage.isTerminal);
    setShowAddForm(true);
    setError(null);
  };

  const handleToggleStage = async (stage: PipelineStageDto) => {
    if (stage.isInitial || stage.isTerminal) {
      setError(t('producer.seriesPipelineModal.cannotDisableTerminalError'));
      return;
    }
    const prevPipeline = pipeline;
    const newEnabled = stage.isEnabled === false;
    setActionLoading(true);
    setError(null);
    setPipeline((prev) =>
      prev
        ? {
            ...prev,
            stages: prev.stages.map((s) =>
              s.id === stage.id ? { ...s, isEnabled: newEnabled } : s,
            ),
          }
        : prev,
    );
    try {
      const payload: UpdatePipelineStageRequest = {
        name: stage.name,
        colorCode: stage.colorCode,
        allowedRole: stage.allowedRole,
        isApprovalGate: stage.isApprovalGate,
        estimatedDurationDays: stage.estimatedDurationDays,
        isEnabled: newEnabled,
        track: stage.track ?? undefined,
      };
      const updated = await pipelineService.updateStage(seriesId, stage.id, payload);
      // BE tự chuyển cổng duyệt sang bước liền trước cùng nhánh khi tắt bước cuối có cổng (vd. Color → Ink)
      const newlyGated = updated.stages.filter(
        (s) => s.isApprovalGate && !pipeline?.stages.find((p) => p.id === s.id)?.isApprovalGate,
      );
      setPipeline(updated);
      onPipelineChanged?.();
      if (chapterId && typeof assignmentService?.getTaskGrid === 'function') {
        void assignmentService.getTaskGrid(chapterId).catch(() => {});
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pipeline:changed', { detail: { seriesId } }));
      }
      const toggleStatusText = newEnabled
        ? tPipe('pipelineConfig.toastStatusEnabled')
        : tPipe('pipelineConfig.toastStatusDisabled');
      const toggleDesc = tPipe('pipelineConfig.toastToggleDesc', {
        name: stage.name,
        status: toggleStatusText,
      });
      const gateMovedStages = newlyGated.map((s) => `"${s.name}"`).join(', ');
      const gateMovedSuffix =
        newlyGated.length > 0
          ? ` ${tPipe('pipelineConfig.toastGateMoved', {
              stages: gateMovedStages,
            })}`
          : '';
      onShowToast?.(
        newEnabled
          ? tPipe('pipelineConfig.toastEnabledTitle')
          : tPipe('pipelineConfig.toastDisabledTitle'),
        `${toggleDesc}${gateMovedSuffix}`,
      );
    } catch (err: any) {
      setPipeline(prevPipeline);
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.data?.message ||
        err?.data?.error ||
        err?.message ||
        t('producer.seriesPipelineModal.toggleError');
      setError(msg);
      onShowToast?.(msg, '');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageName.trim()) {
      setError(t('producer.seriesPipelineModal.stageNameRequired'));
      return;
    }

    const prevPipeline = pipeline;
    setActionLoading(true);
    setError(null);
    try {
      if (isEditing && editingStageId) {
        const payload: UpdatePipelineStageRequest = {
          name: stageName.trim(),
          colorCode: stageColor || null,
          allowedRole: (stageRole as PipelineRole) || null,
          isApprovalGate: isApprovalGate || pencilGateLocked,
          estimatedDurationDays: typeof estimatedDuration === 'number' ? estimatedDuration : null,
          isEnabled,
          track: stageTrack,
          aiImageTool,
          aiPixelsInFinal,
        };
        const updated = await pipelineService.updateStage(seriesId, editingStageId, payload);
        setPipeline(updated);
        onPipelineChanged?.();
        if (chapterId && typeof assignmentService?.getTaskGrid === 'function') {
          void assignmentService.getTaskGrid(chapterId).catch(() => {});
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pipeline:changed', { detail: { seriesId } }));
        }
        onShowToast?.(
          t('producer.seriesPipelineModal.updateSuccessTitle'),
          t('producer.seriesPipelineModal.updateSuccessDesc', { name: stageName.trim() }),
        );
      } else {
        const payload: AddPipelineStageRequest = {
          name: stageName.trim(),
          slug: stageSlug.trim() || undefined,
          colorCode: stageColor || undefined,
          allowedRole: (stageRole as PipelineRole) || undefined,
          isApprovalGate: isApprovalGate || pencilGateLocked,
          estimatedDurationDays:
            typeof estimatedDuration === 'number' ? estimatedDuration : undefined,
          aiImageTool,
          aiPixelsInFinal,
        };
        const updated = await pipelineService.addStage(seriesId, payload);
        setPipeline(updated);
        onPipelineChanged?.();
        if (chapterId && typeof assignmentService?.getTaskGrid === 'function') {
          void assignmentService.getTaskGrid(chapterId).catch(() => {});
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pipeline:changed', { detail: { seriesId } }));
        }
        onShowToast?.(
          t('producer.seriesPipelineModal.addSuccessTitle'),
          t('producer.seriesPipelineModal.addSuccessDesc', { name: stageName.trim() }),
        );
      }
      resetForm();
    } catch (err: any) {
      setPipeline(prevPipeline);
      if (
        isEditing &&
        editingStageId &&
        prevPipeline &&
        (err.code === 'CONFLICT' || err.status === 409)
      ) {
        const orig = prevPipeline.stages.find((s) => s.id === editingStageId);
        if (orig) {
          setIsEnabled(orig.isEnabled !== false);
          setStageTrack(orig.track ? orig.track.trim().toUpperCase() : '');
          setStageRole(orig.allowedRole || '');
        }
      }
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.data?.message ||
        err?.data?.error ||
        err?.message ||
        t('producer.seriesPipelineModal.actionFailed');
      setError(msg);
      if (err?.status === 409 || err?.response?.status === 409 || err?.code === 'CONFLICT') {
        onShowToast?.(msg, '');
      } else {
        onShowToast?.(t('producer.seriesPipelineModal.saveErrorTitle'), msg);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleMoveStage = async (index: number, direction: 'up' | 'down') => {
    if (!pipeline || !pipeline.stages) return;
    const prevPipeline = pipeline;
    const stages = [...pipeline.stages];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= stages.length) return;

    // Swap
    const temp = stages[index];
    stages[index] = stages[targetIndex];
    stages[targetIndex] = temp;

    const newOrderIds = stages.map((s) => s.id);
    setActionLoading(true);
    setError(null);
    setPipeline({
      ...pipeline,
      stages: stages.map((s, idx) => ({ ...s, stageOrder: idx + 1 })),
    });
    try {
      const updated = await pipelineService.reorderStages(seriesId, newOrderIds);
      setPipeline(updated);
      onShowToast?.(
        t('producer.seriesPipelineModal.reorderSuccessTitle'),
        t('producer.seriesPipelineModal.reorderSuccessDesc'),
      );
    } catch (err: any) {
      setPipeline(prevPipeline);
      const msg = err.message || t('producer.seriesPipelineModal.reorderError');
      setError(msg);
      onShowToast?.(t('producer.seriesPipelineModal.reorderError'), msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteStage = async (stage: PipelineStageDto) => {
    if (
      !(await confirm({
        title: t('producer.seriesPipelineModal.deleteConfirmTitle', { name: stage.name }),
        description: t('producer.seriesPipelineModal.deleteConfirmDesc'),
        confirmText: t('producer.seriesPipelineModal.deleteConfirmBtn'),
        cancelText: t('producer.seriesPipelineModal.keepBtn'),
        variant: 'danger',
      }))
    ) {
      return;
    }

    const prevPipeline = pipeline;
    setActionLoading(true);
    setError(null);
    try {
      const updated = await pipelineService.deleteStage(seriesId, stage.id);
      setPipeline(updated);
      onShowToast?.(
        t('producer.seriesPipelineModal.deleteSuccessTitle'),
        t('producer.seriesPipelineModal.deleteSuccessDesc', { name: stage.name }),
      );
    } catch (err: any) {
      setPipeline(prevPipeline);
      const rawMsg = err.message || t('producer.seriesPipelineModal.deleteError');
      const isConflict = err.code === 'CONFLICT' || err.status === 409;
      const hasDisableHint =
        /tắt công đoạn thay vì xoá|tắt công đoạn thay vì xóa|tắt thay vì|disable.*instead/i.test(
          rawMsg,
        );
      const msg =
        isConflict && !hasDisableHint
          ? `${rawMsg} ${t('producer.seriesPipelineModal.disableInsteadHint')}`
          : rawMsg;
      setError(msg);
      onShowToast?.(t('producer.seriesPipelineModal.deleteError'), msg);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='xl'
      title={t('producer.seriesPipelineModal.modalTitle')}
      description={`Series: ${seriesTitle}`}
      closeLabel={t('producer.seriesPipelineModal.closeLabel')}
      footer={
        <button
          type='button'
          onClick={onClose}
          className='px-4 py-2 bg-[#171717] hover:bg-black text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors'
        >
          {t('producer.seriesPipelineModal.closeBtn')}
        </button>
      }
    >
      {/* Modal dùng chung đã có tiêu đề, nút đóng và vùng cuộn: không lồng thêm khung/header riêng. */}
      <div className='space-y-6 text-xs'>
        {error && (
          <div className='p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-2.5'>
            <AlertTriangle className='w-4 h-4 shrink-0 mt-0.5' />
            <div className='space-y-1'>
              <div className='font-bold text-xs'>
                {t('producer.seriesPipelineModal.systemAlertTitle')}
              </div>
              <div className='text-xs leading-relaxed'>{error}</div>
            </div>
          </div>
        )}

        {loading ? (
          <div className='py-16 text-center text-studio-ink-subtle space-y-2'>
            <Spinner size='lg' tone='brand' className='mx-auto flex w-fit' />
            <p>{t('producer.seriesPipelineModal.loading')}</p>
          </div>
        ) : !pipeline ? (
          <div className='py-12 text-center text-studio-ink-subtle'>
            {t('producer.seriesPipelineModal.notFound')}
          </div>
        ) : (
          <>
            {/* Pipeline Overview Banner */}
            <div className='grid grid-cols-2 sm:grid-cols-4 gap-3'>
              <div className='bg-studio-paper-warm p-3 rounded-xl border border-studio-line-soft'>
                <div className='text-xs text-studio-ink-subtle uppercase font-mono'>
                  {t('producer.seriesPipelineModal.totalStagesLabel')}
                </div>
                <div className='text-lg font-bold text-studio-ink mt-0.5'>
                  {t('producer.seriesPipelineModal.stagesCount', {
                    count: pipeline.stages.length,
                  })}
                </div>
              </div>
              <div className='bg-studio-paper-warm p-3 rounded-xl border border-studio-line-soft'>
                <div className='text-xs text-studio-ink-subtle uppercase font-mono'>
                  {t('producer.seriesPipelineModal.approvalGatesLabel')}
                </div>
                <div className='text-lg font-bold text-studio-accent mt-0.5 flex items-center gap-1.5'>
                  <Shield className='w-4 h-4' />
                  <span>{pipeline.stages.filter((s) => s.isApprovalGate).length} Gate</span>
                </div>
              </div>
              <div className='bg-studio-paper-warm p-3 rounded-xl border border-studio-line-soft'>
                <div className='text-xs text-studio-ink-subtle uppercase font-mono'>
                  {t('producer.seriesPipelineModal.transitionsLabel')}
                </div>
                <div className='text-lg font-bold text-[#059669] mt-0.5 flex items-center gap-1.5'>
                  <ArrowRight className='w-4 h-4' />
                  <span>
                    {t('producer.seriesPipelineModal.transitionsCount', {
                      count: pipeline.transitions.length,
                    })}
                  </span>
                </div>
              </div>
              <div className='bg-studio-paper-warm p-3 rounded-xl border border-studio-line-soft'>
                <div className='text-xs text-studio-ink-subtle uppercase font-mono'>
                  {t('producer.seriesPipelineModal.autoTransitionLabel')}
                </div>
                <div className='text-xs font-semibold text-emerald-700 mt-1 flex items-center gap-1'>
                  <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                  <span>{tPipe('pipelineConfig.autoActive')}</span>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className='flex items-center justify-between pt-2'>
              <h3 className='font-bold text-sm text-studio-ink flex items-center gap-2'>
                <Layers className='w-4 h-4 text-studio-accent' />
                <span>{t('producer.seriesPipelineModal.stagesListTitle')}</span>
              </h3>
              {!showAddForm && (
                <button
                  type='button'
                  onClick={() => {
                    resetForm();
                    setShowAddForm(true);
                  }}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] hover:bg-black text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-xs'
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>{t('producer.seriesPipelineModal.addStageBtn')}</span>
                </button>
              )}
            </div>

            <div
              data-testid='pipeline-thumbnail-hint'
              className='rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900'
            >
              {t('producer.seriesPipelineModal.thumbnailHint')}
            </div>

            {/* Form Add / Edit */}
            {showAddForm && (
              <form
                onSubmit={handleSaveStage}
                className='p-4 bg-studio-accent-soft rounded-xl border border-studio-accent-border space-y-3.5 animate-in fade-in'
              >
                <div className='flex items-center justify-between border-b border-studio-accent-border/50 pb-2'>
                  <span className='font-bold text-xs text-studio-ink flex items-center gap-1.5'>
                    <Sparkles className='w-3.5 h-3.5 text-studio-accent' />
                    {isEditing
                      ? t('producer.seriesPipelineModal.editStageHeading', { name: stageName })
                      : t('producer.seriesPipelineModal.addStageHeading')}
                  </span>
                  <button
                    type='button'
                    onClick={resetForm}
                    className='text-studio-ink-subtle hover:text-studio-ink cursor-pointer'
                  >
                    <X className='w-4 h-4' />
                  </button>
                </div>

                <div className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3'>
                  <div>
                    <label className='block font-semibold text-studio-ink mb-1'>
                      {t('producer.seriesPipelineModal.stageNameLabel')}
                    </label>
                    <input
                      type='text'
                      required
                      value={stageName}
                      onChange={(e) => setStageName(e.target.value)}
                      placeholder={t('producer.seriesPipelineModal.stageNamePlaceholder')}
                      className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                    />
                  </div>

                  {!isEditing && (
                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPipelineModal.slugLabel')}
                      </label>
                      <input
                        type='text'
                        value={stageSlug}
                        onChange={(e) => setStageSlug(e.target.value)}
                        placeholder={t('producer.seriesPipelineModal.slugPlaceholder')}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 font-mono'
                      />
                    </div>
                  )}

                  <div>
                    <label className='block font-semibold text-studio-ink mb-1'>
                      {t('producer.seriesPipelineModal.allowedRoleLabel')}
                    </label>
                    <select
                      value={stageRole}
                      onChange={(e) => setStageRole(e.target.value as any)}
                      className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                    >
                      <option value=''>{t('producer.seriesPipelineModal.allMembersOption')}</option>
                      {AVAILABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className='block font-semibold text-studio-ink mb-1'>
                      {t('producer.seriesPipelineModal.colorLabel')}
                    </label>
                    <div className='flex items-center gap-2'>
                      <input
                        type='color'
                        value={stageColor}
                        onChange={(e) => setStageColor(e.target.value)}
                        className='w-7 h-7 rounded border border-studio-line-soft cursor-pointer'
                      />
                      <input
                        type='text'
                        value={stageColor}
                        onChange={(e) => setStageColor(e.target.value)}
                        className='flex-1 px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs font-mono focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                      />
                    </div>
                  </div>

                  <div>
                    <label className='block font-semibold text-studio-ink mb-1'>
                      {t('producer.seriesPipelineModal.durationLabel')}
                    </label>
                    <input
                      type='number'
                      min={1}
                      value={estimatedDuration}
                      onChange={(e) =>
                        setEstimatedDuration(e.target.value ? parseInt(e.target.value, 10) : '')
                      }
                      placeholder='2'
                      className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                    />
                  </div>

                  <div className='pt-5'>
                    <div className='flex items-center gap-2'>
                      <input
                        type='checkbox'
                        id='isApprovalGate'
                        checked={isApprovalGate || pencilGateLocked}
                        disabled={pencilGateLocked}
                        aria-describedby={pencilGateLocked ? 'pencilGateLockedHint' : undefined}
                        onChange={(e) => setIsApprovalGate(e.target.checked)}
                        className='w-4 h-4 accent-[#F97316] cursor-pointer disabled:cursor-not-allowed'
                      />
                      <label
                        htmlFor='isApprovalGate'
                        className='font-bold text-studio-ink cursor-pointer select-none'
                      >
                        {t('producer.seriesPipelineModal.approvalGateLabel')}
                      </label>
                    </div>
                    {pencilGateLocked && (
                      <p id='pencilGateLockedHint' className='mt-1 text-xs text-studio-ink-subtle'>
                        {t('producer.seriesPipelineModal.pencilGateLocked')}
                      </p>
                    )}
                  </div>

                  {isEditing && (
                    <div>
                      <label
                        htmlFor='stageTrackSelect'
                        className='block font-semibold text-studio-ink mb-1'
                      >
                        {t('producer.seriesPipelineModal.trackLabel')}
                      </label>
                      <select
                        id='stageTrackSelect'
                        value={stageTrack}
                        onChange={(e) => setStageTrack(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                      >
                        <option value=''>{t('producer.seriesPipelineModal.trackCommon')}</option>
                        <option value='A'>{t('producer.seriesPipelineModal.trackA')}</option>
                        <option value='B'>{t('producer.seriesPipelineModal.trackB')}</option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor='stageAiImageTool'
                      className='block font-semibold text-[#171717] mb-1'
                    >
                      {t('producer.seriesPipelineModal.aiImageToolLabel')}
                    </label>
                    {(() => {
                      const allNonNoneTools: AiImageTool[] = [
                        'TextToImage',
                        'LineArt',
                        'FlatColor',
                      ];
                      const availableTools =
                        pipeline.availableAiImageTools != null
                          ? pipeline.availableAiImageTools
                          : allNonNoneTools;
                      const toolLabel = (tool: AiImageTool) =>
                        tool === 'TextToImage'
                          ? t('producer.seriesPipelineModal.aiToolTextToImage')
                          : tool === 'LineArt'
                            ? t('producer.seriesPipelineModal.aiToolLineArt')
                            : t('producer.seriesPipelineModal.aiToolFlatColor');
                      const disabledAssignedTool =
                        isEditing &&
                        editingOriginalAiTool !== 'None' &&
                        !availableTools.includes(editingOriginalAiTool)
                          ? editingOriginalAiTool
                          : null;
                      return (
                        <select
                          id='stageAiImageTool'
                          data-testid='stage-ai-image-tool-select'
                          value={aiImageTool}
                          onChange={(e) => setAiImageTool(e.target.value as AiImageTool)}
                          className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs text-studio-ink focus:border-studio-accent outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35'
                        >
                          <option value='None'>
                            {t('producer.seriesPipelineModal.aiToolNone')}
                          </option>
                          {allNonNoneTools
                            .filter((tool) => availableTools.includes(tool))
                            .map((tool) => (
                              <option key={tool} value={tool}>
                                {toolLabel(tool)}
                              </option>
                            ))}
                          {disabledAssignedTool && (
                            <option value={disabledAssignedTool}>
                              {`${toolLabel(disabledAssignedTool)} (${t('producer.seriesPipelineModal.aiToolTemporarilyDisabled', 'đang tạm tắt')})`}
                            </option>
                          )}
                        </select>
                      );
                    })()}
                  </div>

                  <div className='flex flex-col justify-center gap-0.5 pt-4'>
                    <div className='flex items-center gap-2'>
                      <input
                        type='checkbox'
                        id='stageAiPixelsInFinal'
                        data-testid='stage-ai-pixels-final-checkbox'
                        checked={aiPixelsInFinal}
                        onChange={(e) => setAiPixelsInFinal(e.target.checked)}
                        className='w-4 h-4 accent-[#7C3AED] cursor-pointer'
                      />
                      <label
                        htmlFor='stageAiPixelsInFinal'
                        className='font-bold text-[#171717] cursor-pointer select-none'
                      >
                        {t('producer.seriesPipelineModal.aiPixelsInFinalLabel')}
                      </label>
                    </div>
                    <p className='text-xs text-[#737373]'>
                      {t('producer.seriesPipelineModal.aiPixelsInFinalHint')}
                    </p>
                  </div>

                  {isEditing && (
                    <div className='flex flex-col gap-1 pt-3 col-span-full border-t border-studio-accent-border/40'>
                      <div className='flex items-center gap-2'>
                        <input
                          type='checkbox'
                          id='stageIsEnabled'
                          disabled={editingStageInitialOrTerminal}
                          checked={isEnabled}
                          onChange={(e) => setIsEnabled(e.target.checked)}
                          className='w-4 h-4 accent-[#F97316] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
                        />
                        <label
                          htmlFor='stageIsEnabled'
                          className={`font-bold select-none cursor-pointer ${
                            editingStageInitialOrTerminal
                              ? 'text-studio-ink-subtle cursor-not-allowed'
                              : 'text-studio-ink'
                          }`}
                        >
                          {t('producer.seriesPipelineModal.enabledLabel')}
                        </label>
                        {editingStageInitialOrTerminal && (
                          <span className='text-xs text-studio-ink-subtle italic'>
                            ({t('producer.seriesPipelineModal.cannotDisableTerminalError')})
                          </span>
                        )}
                      </div>
                      <p className='text-xs text-studio-ink-subtle'>
                        {t('producer.seriesPipelineModal.enabledHint')}
                      </p>
                    </div>
                  )}
                </div>

                <div className='flex items-center justify-end gap-2 pt-2 border-t border-studio-accent-border/50'>
                  <button
                    type='button'
                    onClick={resetForm}
                    className='px-3 py-1.5 border border-studio-line-soft bg-studio-paper-pure rounded-lg font-medium text-studio-ink-muted hover:bg-studio-paper-warm'
                  >
                    {t('producer.seriesPipelineModal.cancelBtn')}
                  </button>
                  <button
                    type='submit'
                    disabled={actionLoading}
                    className='px-4 py-1.5 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50'
                  >
                    {actionLoading ? <Spinner size='sm' tone='current' /> : null}
                    <span>
                      {isEditing
                        ? t('producer.seriesPipelineModal.saveChangesBtn')
                        : t('producer.seriesPipelineModal.confirmAddBtn')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Stages List */}
            <div className='space-y-2'>
              {pipeline.stages.map((stage, idx) => (
                <div
                  key={stage.id}
                  className={`flex items-center justify-between p-3.5 rounded-xl border transition-all shadow-2xs group ${
                    stage.isEnabled === false
                      ? 'opacity-65 bg-studio-hover/90 border-dashed border-studio-line'
                      : 'bg-studio-paper-warm hover:bg-studio-paper-pure border-studio-line-soft hover:border-[#171717]'
                  }`}
                >
                  <div className='flex items-center gap-3'>
                    {/* Move Up/Down Controls */}
                    <div className='flex flex-col gap-0.5'>
                      <button
                        type='button'
                        disabled={idx === 0 || actionLoading}
                        onClick={() => handleMoveStage(idx, 'up')}
                        className='p-0.5 rounded hover:bg-studio-track disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed'
                        title={t('producer.seriesPipelineModal.moveUpTitle')}
                      >
                        <ChevronUp className='w-3.5 h-3.5' />
                      </button>
                      <button
                        type='button'
                        disabled={idx === pipeline.stages.length - 1 || actionLoading}
                        onClick={() => handleMoveStage(idx, 'down')}
                        className='p-0.5 rounded hover:bg-studio-track disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed'
                        title={t('producer.seriesPipelineModal.moveDownTitle')}
                      >
                        <ChevronDown className='w-3.5 h-3.5' />
                      </button>
                    </div>

                    {/* Stage Order Badge */}
                    <span className='w-6 h-6 rounded-full bg-[#171717] text-white flex items-center justify-center font-mono font-bold text-xs'>
                      {stage.stageOrder}
                    </span>

                    {/* Color Pill */}
                    <span
                      className='w-3 h-3 rounded-full shrink-0 border border-black/10'
                      style={{ backgroundColor: stage.colorCode || '#888888' }}
                    />

                    <div>
                      <div className='flex items-center gap-2'>
                        <span className='font-bold text-studio-ink text-sm'>{stage.name}</span>
                        <span className='text-xs font-mono text-studio-ink-subtle bg-studio-paper-pure px-1.5 py-0.2 rounded border border-studio-line-soft'>
                          slug: {stage.slug}
                        </span>
                        {stage.track?.trim() && (
                          <span
                            className={`px-1.5 py-0.2 rounded text-xs font-mono font-bold uppercase border ${
                              stage.track.trim().toUpperCase() === 'A'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                            }`}
                          >
                            {t('producer.seriesPipelineModal.trackBadge', {
                              track: stage.track.trim().toUpperCase(),
                            })}
                          </span>
                        )}
                        {stage.isEnabled === false && (
                          <span className='px-1.5 py-0.2 rounded bg-studio-track text-studio-ink-muted text-xs font-mono font-bold uppercase'>
                            {t('producer.seriesPipelineModal.disabledBadge')}
                          </span>
                        )}
                        {stage.isInitial && (
                          <span className='px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-xs font-mono font-bold uppercase'>
                            {t('producer.seriesPipelineModal.initialBadge')}
                          </span>
                        )}
                        {stage.isTerminal && (
                          <span className='px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 text-xs font-mono font-bold uppercase'>
                            {t('producer.seriesPipelineModal.terminalBadge')}
                          </span>
                        )}
                      </div>

                      <div className='flex items-center gap-3 mt-1 text-xs text-studio-ink-subtle'>
                        {stage.allowedRole ? (
                          <span
                            className={`px-2 py-0.5 rounded border text-xs font-semibold ${
                              ROLE_COLORS[stage.allowedRole] ||
                              'bg-studio-hover text-studio-ink-muted'
                            }`}
                          >
                            {t('producer.seriesPipelineModal.assignedRole', {
                              role: stage.allowedRole,
                            })}
                          </span>
                        ) : (
                          <span className='text-studio-ink-subtle text-xs font-mono'>
                            {t('producer.seriesPipelineModal.anyRole')}
                          </span>
                        )}

                        {stage.isApprovalGate && (
                          <span className='inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200'>
                            <Shield className='w-3 h-3 text-amber-600' />
                            {t('producer.seriesPipelineModal.approvalGateBadge')}
                          </span>
                        )}

                        {stage.aiImageTool &&
                          stage.aiImageTool !== 'None' &&
                          (() => {
                            const isToolDisabled =
                              pipeline.availableAiImageTools != null &&
                              !pipeline.availableAiImageTools.includes(stage.aiImageTool);
                            const label =
                              stage.aiImageTool === 'TextToImage'
                                ? t('producer.seriesPipelineModal.aiToolTextToImage')
                                : stage.aiImageTool === 'LineArt'
                                  ? t('producer.seriesPipelineModal.aiToolLineArt')
                                  : t('producer.seriesPipelineModal.aiToolFlatColor');
                            return (
                              <span
                                data-testid={`stage-ai-tool-badge-${stage.id}`}
                                className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded border ${
                                  isToolDisabled
                                    ? 'text-amber-800 bg-amber-50 border-amber-200'
                                    : 'text-violet-700 bg-violet-50 border-violet-200'
                                }`}
                              >
                                <Sparkles
                                  className={`w-3 h-3 ${isToolDisabled ? 'text-amber-600' : 'text-violet-600'}`}
                                />
                                {isToolDisabled
                                  ? `${label} (${t('producer.seriesPipelineModal.aiToolTemporarilyDisabled', 'đang tạm tắt')})`
                                  : label}
                              </span>
                            );
                          })()}

                        {stage.aiPixelsInFinal && (
                          <span
                            data-testid={`stage-ai-pixels-badge-${stage.id}`}
                            className='inline-flex items-center text-xs font-medium text-orange-800 bg-orange-50 px-2 py-0.5 rounded border border-orange-200'
                          >
                            {t('producer.seriesPipelineModal.aiPixelsInFinalBadge')}
                          </span>
                        )}

                        {stage.estimatedDurationDays ? (
                          <span className='flex items-center gap-1 text-xs font-mono'>
                            <Clock className='w-3 h-3 text-studio-ink-subtle' />
                            {t('producer.seriesPipelineModal.durationDays', {
                              days: stage.estimatedDurationDays,
                            })}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className='flex items-center gap-1'>
                    <button
                      type='button'
                      data-testid={`pipeline-toggle-stage-${stage.id}`}
                      disabled={stage.isInitial || stage.isTerminal || actionLoading}
                      onClick={() => handleToggleStage(stage)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed ${
                        stage.isEnabled === false
                          ? 'text-studio-ink-muted bg-studio-paper-warm border-studio-line hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300'
                          : 'text-emerald-700 bg-emerald-50/70 border-emerald-200 hover:text-studio-ink-muted hover:bg-studio-hover hover:border-studio-line'
                      }`}
                      title={
                        stage.isInitial || stage.isTerminal
                          ? t('producer.seriesPipelineModal.cannotDisableTerminalError')
                          : stage.isEnabled === false
                            ? t('producer.seriesPipelineModal.enableStageTitle')
                            : t('producer.seriesPipelineModal.disableStageTitle')
                      }
                    >
                      {stage.isEnabled === false ? (
                        <>
                          <EyeOff className='w-3.5 h-3.5' />
                          <span>{t('producer.seriesPipelineModal.enableBtn')}</span>
                        </>
                      ) : (
                        <>
                          <Eye className='w-3.5 h-3.5' />
                          <span>{t('producer.seriesPipelineModal.disableBtn')}</span>
                        </>
                      )}
                    </button>
                    <button
                      type='button'
                      onClick={() => handleStartEdit(stage)}
                      className='p-1.5 rounded-lg hover:bg-studio-hover text-studio-ink-muted hover:text-studio-ink transition-colors cursor-pointer'
                      title={t('producer.seriesPipelineModal.editStageTitle')}
                    >
                      <Edit2 className='w-3.5 h-3.5' />
                    </button>
                    <button
                      type='button'
                      disabled={stage.isInitial || stage.isTerminal || actionLoading}
                      onClick={() => handleDeleteStage(stage)}
                      className='p-1.5 rounded-lg hover:bg-red-50 text-studio-ink-subtle hover:text-red-600 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed transition-colors'
                      title={
                        stage.isInitial || stage.isTerminal
                          ? t('producer.seriesPipelineModal.cannotDisableTerminalError')
                          : t('producer.seriesPipelineModal.deleteStageTitle')
                      }
                    >
                      <Trash2 className='w-3.5 h-3.5' />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Transitions Flow Section */}
            <div className='mt-6 p-4 bg-studio-paper-warm rounded-xl border border-studio-line-soft space-y-3'>
              <h4 className='font-bold text-xs text-studio-ink flex items-center gap-1.5'>
                <RotateCcw className='w-3.5 h-3.5 text-studio-accent' />
                <span>
                  {t('producer.seriesPipelineModal.transitionsSectionTitle', {
                    count: pipeline.transitions.length,
                  })}
                </span>
              </h4>
              <p className='text-xs text-studio-ink-subtle'>
                {t('producer.seriesPipelineModal.transitionsSectionDesc')}
              </p>

              <div className='grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1'>
                {pipeline.transitions.map((tr) => {
                  const fromStage = pipeline.stages.find((s) => s.id === tr.fromStageId);
                  const toStage = pipeline.stages.find((s) => s.id === tr.toStageId);
                  return (
                    <div
                      key={tr.id}
                      className={`p-2 rounded-lg border text-xs flex items-center justify-between ${
                        tr.isBackwardTransition
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink'
                      }`}
                    >
                      <div className='flex items-center gap-1.5 font-medium truncate'>
                        <span className='font-bold truncate max-w-[90px]'>
                          {fromStage?.name || 'Unknown'}
                        </span>
                        <ArrowRight
                          className={`w-3 h-3 shrink-0 ${
                            tr.isBackwardTransition
                              ? 'text-rose-500 rotate-180'
                              : 'text-emerald-500'
                          }`}
                        />
                        <span className='font-bold truncate max-w-[90px]'>
                          {toStage?.name || 'Unknown'}
                        </span>
                      </div>
                      <div className='flex items-center gap-1 shrink-0'>
                        <span className='text-xs font-mono px-1 rounded bg-black/5'>
                          {tr.transitionName}
                        </span>
                        {tr.requiresComment && (
                          <span className='text-xs font-mono text-rose-600 font-bold'>
                            {t('producer.seriesPipelineModal.requiresReason')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
