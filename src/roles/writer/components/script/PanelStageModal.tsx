// Q23 (3) / Q24 (2): Writer đặt bản riêng của thực thể cho một hoặc nhiều Panel; lưu cùng lần Lưu kịch bản.
import React, { useEffect, useId, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Button, Field, Modal, Select } from '@/shared/ui';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { PanelStageCast, PanelStageTarget } from './chapterCastStage';

export interface PanelStageModalProps {
  isOpen: boolean;
  onClose: () => void;
  targets: PanelStageTarget[];
  entities: ChapterCastItemDto[];
  /** Bản riêng hiện có của Panel (gồm cả thay đổi chưa lưu). */
  currentStages: (key: string) => PanelStageCast[];
  onApply: (keys: string[], entryId: string, revisionId: string | null) => void;
}

export const PanelStageModal: React.FC<PanelStageModalProps> = ({
  isOpen,
  onClose,
  targets,
  entities,
  currentStages,
  onApply,
}) => {
  const { t } = useTranslation('production');
  const groupId = useId();
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [entryId, setEntryId] = useState('');
  const [revisionId, setRevisionId] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedKeys([]);
    setEntryId('');
    setRevisionId('');
  }, [isOpen]);

  const entity = entities.find((e) => e.bibleEntryId === entryId);
  const revisionText = (rev: { variantLabel?: string | null; versionNumber?: number }) =>
    `${rev.variantLabel || t('production.cast.defaultVariant', 'Mặc định')} · v${rev.versionNumber ?? 1}`;
  const entityName = (id: string) => entities.find((e) => e.bibleEntryId === id)?.name ?? id;

  const toggleKey = (key: string) =>
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const apply = (rev: string | null) => {
    onApply(selectedKeys, entryId, rev);
    onClose();
  };

  const canApply = selectedKeys.length > 0 && !!entryId;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('production.cast.close', 'Đóng')}
      title={t('production.cast.panelStageTitle', 'Đặt giai đoạn riêng cho Panel')}
      description={t(
        'production.cast.panelStageHint',
        'Chương sau không kế thừa bản theo Panel. Thay đổi được lưu cùng lần Lưu kịch bản.',
      )}
      footer={
        <div className='flex flex-wrap justify-end gap-2'>
          <Button size='sm' variant='ghost' onClick={onClose}>
            {t('production.cast.cancel', 'Huỷ')}
          </Button>
          <Button size='sm' variant='danger' disabled={!canApply} onClick={() => apply(null)}>
            {t('production.cast.clearPanelStage', 'Gỡ giai đoạn riêng')}
          </Button>
          <Button
            size='sm'
            variant='primary'
            disabled={!canApply || !revisionId}
            onClick={() => apply(revisionId)}
          >
            {t('production.cast.applyPanelStage', 'Áp dụng')}
          </Button>
        </div>
      }
    >
      <div className='space-y-3'>
        <fieldset aria-labelledby={groupId} className='space-y-1.5'>
          <legend id={groupId} className='text-xs font-semibold text-studio-ink-muted'>
            {t('production.cast.selectPanel', 'Chọn Trang & Panel')}
          </legend>
          {targets.length === 0 ? (
            <p className='text-xs text-studio-ink-faint'>
              {t('production.cast.noPanelsSaved', 'Chương chưa có Panel đã lưu.')}
            </p>
          ) : (
            <div className='max-h-48 overflow-y-auto space-y-1 rounded-lg border border-studio-line-soft/80 p-2'>
              {targets.map((target) => {
                const stages = currentStages(target.key);
                return (
                  <label key={target.key} className='flex items-start gap-2 text-xs text-studio-ink cursor-pointer'>
                    <input
                      type='checkbox'
                      checked={selectedKeys.includes(target.key)}
                      onChange={() => toggleKey(target.key)}
                    />
                    <span>
                      {t('production.cast.pagePanelFormat', {
                        page: target.pageNumber,
                        panel: target.panelNumber,
                        defaultValue: `Trang ${target.pageNumber} · Panel ${target.panelNumber}`,
                      })}
                      {stages.length > 0 && (
                        <span className='text-studio-ink-subtle'>
                          {' '}
                          [{stages.map((s) => `${entityName(s.bibleEntryId)} · ${revisionText(s)}`).join(', ')}]
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <Field label={t('production.cast.selectEntity', 'Tài liệu tham chiếu Series Bible')}>
          <Select
            value={entryId}
            onChange={(e) => {
              setEntryId(e.target.value);
              setRevisionId('');
            }}
          >
            <option value=''>
              {t('production.cast.selectEntityPlaceholder', '-- Chọn tài liệu tham chiếu --')}
            </option>
            {entities.map((e) => (
              <option key={e.bibleEntryId} value={e.bibleEntryId}>
                {e.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label={t('production.cast.selectRevision', 'Bản tạo hình / Biến thể')}>
          <Select value={revisionId} disabled={!entity} onChange={(e) => setRevisionId(e.target.value)}>
            <option value=''>{t('production.cast.selectRevisionPlaceholder', '-- Chọn bản --')}</option>
            {entity?.availableRevisions.map((rev) => (
              <option key={rev.revisionId} value={rev.revisionId}>
                {`${revisionText(rev)} (${
                  rev.isCanonLocked
                    ? t('production.cast.lockedStatus', 'Đã khóa')
                    : t('production.cast.pendingStatus', 'Chờ khóa')
                })`}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
};
