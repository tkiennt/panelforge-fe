// Q23 (3) / Q24 (2): Writer đặt bản riêng của thực thể cho một hoặc nhiều Panel; lưu cùng lần Lưu kịch bản.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { Check, Layers, Plus, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button, Modal } from '@/shared/ui';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { PanelStageCast, PanelStageTarget } from './chapterCastStage';
import type { BibleEntryRevisionDto } from '@/services/bible.service';
import { EraStatusBadge } from './EraStatusBadge';
import { useEraStatusLabel } from './eraStatus';
import { NewEraForm, type NewEraFormValues } from './NewEraForm';

export interface PanelStageModalProps {
  isOpen: boolean;
  onClose: () => void;
  targets: PanelStageTarget[];
  entities: ChapterCastItemDto[];
  /** Bản riêng hiện có của Panel (gồm cả thay đổi chưa lưu). */
  currentStages: (key: string) => PanelStageCast[];
  onApply: (
    keys: string[],
    entryId: string,
    revisionId: string | null,
    createdStage?: PanelStageCast,
  ) => void;
  onCreateEra?: (entryId: string, values: NewEraFormValues) => Promise<BibleEntryRevisionDto>;
}

export const PanelStageModal: React.FC<PanelStageModalProps> = ({
  isOpen,
  onClose,
  targets,
  entities,
  currentStages,
  onApply,
  onCreateEra,
}) => {
  const { t } = useTranslation('production');
  const statusLabel = useEraStatusLabel();
  const groupId = useId();
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [entryId, setEntryId] = useState('');
  const [revisionId, setRevisionId] = useState('');
  const [showNewEraForm, setShowNewEraForm] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedKeys([]);
    setEntryId(entities.length === 1 ? entities[0].bibleEntryId : '');
    setRevisionId('');
    setShowNewEraForm(false);
  }, [isOpen, entities]);

  const entity = entities.find((e) => e.bibleEntryId === entryId);
  const revisionText = (rev: { variantLabel?: string | null; versionNumber?: number }) =>
    `${rev.variantLabel || t('production.cast.defaultVariant', 'Mặc định')} · v${rev.versionNumber ?? 1}`;
  const entityName = (id: string) => entities.find((e) => e.bibleEntryId === id)?.name ?? id;

  const targetsByPage = useMemo(() => {
    const groups = new Map<number, PanelStageTarget[]>();
    for (const target of targets) {
      const list = groups.get(target.pageNumber) ?? [];
      list.push(target);
      groups.set(target.pageNumber, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [targets]);

  const toggleKey = (key: string) =>
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );

  const allSelected = targets.length > 0 && selectedKeys.length === targets.length;
  const toggleAll = () => setSelectedKeys(allSelected ? [] : targets.map((target) => target.key));

  const apply = (rev: string | null, createdStage?: PanelStageCast) => {
    if (createdStage) {
      onApply(selectedKeys, entryId, rev, createdStage);
    } else {
      onApply(selectedKeys, entryId, rev);
    }
    onClose();
  };

  const canApply = selectedKeys.length > 0 && !!entryId;
  const selectedHasOverride =
    canApply &&
    selectedKeys.some((key) => currentStages(key).some((stage) => stage.bibleEntryId === entryId));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='xl'
      closeLabel={t('production.cast.close', 'Đóng')}
      title={t('production.cast.panelStageTitle', 'Đặt giai đoạn riêng cho Panel')}
      description={t(
        'production.cast.panelStageHint',
        'Chương sau không kế thừa bản theo Panel. Thay đổi được lưu cùng lần Lưu kịch bản.',
      )}
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <span className='text-xs text-studio-ink-subtle'>
            {selectedKeys.length > 0
              ? t('production.cast.selectedPanelsCount', {
                  count: selectedKeys.length,
                  defaultValue: `Đã chọn ${selectedKeys.length} Panel`,
                })
              : t('production.cast.selectPanelHint', 'Chọn ít nhất 1 Panel để gán')}
          </span>
          <div className='flex flex-wrap justify-end gap-2'>
            <Button size='sm' variant='ghost' onClick={onClose}>
              {t('production.cast.cancel', 'Huỷ')}
            </Button>
            {selectedHasOverride && (
              <Button size='sm' variant='danger' onClick={() => apply(null)}>
                {t('production.cast.clearPanelStage', 'Gỡ giai đoạn riêng')}
              </Button>
            )}
            <Button
              size='sm'
              variant='primary'
              disabled={!canApply || !revisionId}
              onClick={() => apply(revisionId)}
            >
              {t('production.cast.applyPanelStage', 'Áp dụng')}
            </Button>
          </div>
        </div>
      }
    >
      <div className='grid grid-cols-1 gap-4 md:grid-cols-12'>
        {/* Cột trái: Danh sách Trang & Panel */}
        <fieldset aria-labelledby={groupId} className='md:col-span-7 space-y-2'>
          <div className='flex items-center justify-between gap-2'>
            <legend
              id={groupId}
              className='text-xs font-semibold text-studio-ink-muted flex items-center gap-1.5'
            >
              <Layers className='h-3.5 w-3.5 text-studio-accent' aria-hidden='true' />
              {t('production.cast.selectPanel', 'Chọn Trang & Panel')}
            </legend>
            {targets.length > 0 && (
              <button
                type='button'
                onClick={toggleAll}
                className='text-xs font-medium text-studio-accent-text hover:underline cursor-pointer'
              >
                {allSelected
                  ? t('production.cast.deselectAll', 'Bỏ chọn tất cả')
                  : t('production.cast.selectAll', 'Chọn tất cả')}
              </button>
            )}
          </div>

          {targets.length === 0 ? (
            <p className='rounded-xl border border-dashed border-studio-line p-4 text-center text-xs text-studio-ink-subtle'>
              {t('production.cast.noPanelsSaved', 'Chương chưa có Panel đã lưu.')}
            </p>
          ) : (
            <div className='max-h-80 overflow-y-auto space-y-3 rounded-xl border border-studio-line-soft bg-studio-hover p-2.5 custom-scrollbar'>
              {targetsByPage.map(([pageNumber, pageTargets]) => (
                <div key={pageNumber} className='space-y-1.5'>
                  <div className='px-1 text-xs font-bold uppercase tracking-wider text-studio-ink-subtle'>
                    {`${t('production.cast.pageWord', 'Trang')} ${pageNumber}`}
                  </div>
                  <div className='space-y-1.5'>
                    {pageTargets.map((target) => {
                      const stages = currentStages(target.key);
                      const isChecked = selectedKeys.includes(target.key);
                      return (
                        <div
                          key={target.key}
                          className={`rounded-lg border p-2.5 text-xs transition-colors ${
                            isChecked
                              ? 'border-studio-accent bg-studio-accent-soft/25'
                              : 'border-studio-line-soft bg-studio-paper-pure hover:border-studio-line'
                          }`}
                        >
                          <label className='flex items-start gap-2.5 cursor-pointer'>
                            <input
                              type='checkbox'
                              className='mt-0.5 h-4 w-4 rounded text-studio-accent focus:ring-studio-accent cursor-pointer'
                              checked={isChecked}
                              onChange={() => toggleKey(target.key)}
                            />
                            <div className='min-w-0 flex-1 flex items-center justify-between gap-2'>
                              <span className='font-semibold text-studio-ink'>
                                {t(
                                  'production.cast.panelFormat',
                                  { panel: target.panelNumber },
                                  `Panel ${target.panelNumber}`,
                                )}
                              </span>
                              {target.direction && (
                                <span className='truncate text-xs text-studio-ink-subtle max-w-[220px]'>
                                  {target.direction}
                                </span>
                              )}
                            </div>
                          </label>
                          {stages.length > 0 && (
                            <div className='mt-1.5 pl-6 flex flex-wrap items-center gap-1.5'>
                              {stages.map((stage) => (
                                <span
                                  key={`${stage.bibleEntryId}-${stage.revisionId}`}
                                  className='inline-flex items-center gap-1 rounded-md border border-studio-line-soft bg-studio-hover px-1.5 py-0.5 text-xs text-studio-ink'
                                >
                                  <span className='font-medium'>
                                    {entityName(stage.bibleEntryId)} · {revisionText(stage)}
                                  </span>
                                  {stage.status && <EraStatusBadge status={stage.status} />}
                                  <button
                                    type='button'
                                    aria-label={`Gỡ ${entityName(stage.bibleEntryId)}`}
                                    onClick={() => onApply([target.key], stage.bibleEntryId, null)}
                                    className='ml-0.5 rounded p-0.5 text-studio-ink-subtle hover:bg-studio-danger-soft hover:text-studio-danger cursor-pointer'
                                  >
                                    <X className='h-3 w-3' aria-hidden='true' />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        {/* Cột phải: Chọn Nhân vật & Thời kỳ */}
        <div className='md:col-span-5 space-y-3'>
          <div className='space-y-1.5'>
            <span className='block text-xs font-semibold text-studio-ink-muted'>
              {t('production.cast.selectEntity', '1. Chọn nhân vật / thực thể')}
            </span>
            {entities.length === 0 ? (
              <p className='text-xs text-studio-ink-subtle'>
                {t(
                  'production.cast.noEntitiesInChapter',
                  'Chưa có tài liệu tham chiếu nào trong chương.',
                )}
              </p>
            ) : (
              <div
                className='flex flex-wrap gap-1.5'
                role='radiogroup'
                aria-label={t('production.cast.selectEntity', 'Tài liệu tham chiếu Series Bible')}
              >
                {entities.map((item) => {
                  const active = item.bibleEntryId === entryId;
                  return (
                    <button
                      key={item.bibleEntryId}
                      type='button'
                      role='radio'
                      aria-checked={active}
                      onClick={() => {
                        setEntryId(item.bibleEntryId);
                        setRevisionId('');
                        setShowNewEraForm(false);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                          : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink hover:border-studio-line'
                      }`}
                    >
                      <span>{item.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className='space-y-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='block text-xs font-semibold text-studio-ink-muted'>
                {t('production.cast.selectRevision', '2. Chọn thời kỳ / phiên bản')}
              </span>
              {entity && onCreateEra && (
                <button
                  type='button'
                  disabled={selectedKeys.length === 0}
                  onClick={() => setShowNewEraForm((v) => !v)}
                  className='inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer'
                >
                  <Plus className='h-3 w-3' aria-hidden='true' />
                  <span>
                    {t('production.cast.newEraOption', '+ Thời kỳ mới…').replace(/^\+\s*/, '')}
                  </span>
                </button>
              )}
            </div>

            {!entity ? (
              <p className='rounded-xl border border-dashed border-studio-line-soft p-3 text-xs text-studio-ink-subtle'>
                {t(
                  'production.cast.selectEntityFirst',
                  'Chọn một nhân vật ở trên để xem các thời kỳ.',
                )}
              </p>
            ) : entity.availableRevisions.length === 0 && !showNewEraForm ? (
              <p className='rounded-xl border border-dashed border-studio-line-soft p-3 text-xs text-studio-ink-subtle'>
                {t(
                  'production.cast.noRevisionsYet',
                  'Chưa có thời kỳ nào. Bấm "Thời kỳ mới…" để tạo nhanh.',
                )}
              </p>
            ) : (
              <div className='max-h-48 overflow-y-auto space-y-1.5 custom-scrollbar'>
                {entity.availableRevisions.map((rev) => {
                  const selected = rev.revisionId === revisionId && !showNewEraForm;
                  return (
                    <button
                      key={rev.revisionId}
                      type='button'
                      onClick={() => {
                        setRevisionId(rev.revisionId);
                        setShowNewEraForm(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-studio-accent bg-studio-accent-soft/40 text-studio-ink'
                          : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink hover:border-studio-line'
                      }`}
                    >
                      <div className='min-w-0 flex-1'>
                        <div className='flex items-center gap-1.5 font-semibold'>
                          {selected && (
                            <Check className='h-3.5 w-3.5 text-studio-accent shrink-0' />
                          )}
                          <span className='truncate'>{revisionText(rev)}</span>
                        </div>
                        <span className='text-xs text-studio-ink-subtle'>
                          {statusLabel(rev.status)}
                        </span>
                      </div>
                      <EraStatusBadge status={rev.status} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {showNewEraForm && entity && onCreateEra && (
            <NewEraForm
              onCancel={() => setShowNewEraForm(false)}
              onSubmit={async (values) => {
                const revision = await onCreateEra(entity.bibleEntryId, values);
                apply(revision.id, {
                  bibleEntryId: entity.bibleEntryId,
                  revisionId: revision.id,
                  entryName: entity.name,
                  variantLabel: revision.stageName ?? values.stageName,
                  versionNumber: revision.versionNumber,
                  status: revision.reviewStatus ?? 'Draft',
                });
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
};
