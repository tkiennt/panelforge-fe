import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  seriesService,
  type ReviewerLockPolicy,
  type SeriesDto,
  type SlaPreset,
} from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { useToast } from '@/shared/context/ToastContext';
import { Button, Field, Modal, SelectMenu, type SelectMenuOption } from '@/shared/ui';

const SLA_PRESETS: SlaPreset[] = ['Weekly', 'BiWeekly', 'Monthly'];
const REVIEWER_LOCK_POLICIES: ReviewerLockPolicy[] = ['SeriesScoped', 'ChapterScoped'];

/**
 * Plan 43 (B4): cài đặt nhịp nhắc việc (SWS-D17) và phạm vi khoá người đã duyệt (SWS-D15)
 * của Series. Chỉ Producer mở từ thanh tiêu đề Series.
 */
export const SeriesSchedulePolicyDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  series?: Pick<SeriesDto, 'reviewerLockPolicy' | 'slaPreset' | 'workspaceId'>;
}> = ({ isOpen, onClose, seriesId, series }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { error: toastError } = useToast();
  const [slaPreset, setSlaPreset] = useState<SlaPreset>(series?.slaPreset ?? 'Monthly');
  const [reviewerLockPolicy, setReviewerLockPolicy] = useState<ReviewerLockPolicy>(
    series?.reviewerLockPolicy ?? 'SeriesScoped',
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSlaPreset(series?.slaPreset ?? 'Monthly');
    setReviewerLockPolicy(series?.reviewerLockPolicy ?? 'SeriesScoped');
  }, [isOpen, series?.slaPreset, series?.reviewerLockPolicy]);

  const slaOptions: SelectMenuOption[] = SLA_PRESETS.map((preset) => ({
    value: preset,
    label: t(`production.schedulePolicy.slaOptions.${preset}`),
    description: t(`production.schedulePolicy.slaOptions.${preset}Desc`),
  }));

  const lockOptions: SelectMenuOption[] = REVIEWER_LOCK_POLICIES.map((policy) => ({
    value: policy,
    label: t(`production.schedulePolicy.reviewerLockOptions.${policy}`),
    description: t(`production.schedulePolicy.reviewerLockOptions.${policy}Desc`),
  }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await seriesService.setSchedulePolicy(seriesId, { reviewerLockPolicy, slaPreset });
      await queryClient.invalidateQueries({ queryKey: SERIES_QUERY_KEYS.detail(seriesId) });
      if (series?.workspaceId) {
        void queryClient.invalidateQueries({ queryKey: SERIES_QUERY_KEYS.all(series.workspaceId) });
      }
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      toastError(t('production.schedulePolicy.saveError'), message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      title={t('production.schedulePolicy.title')}
      closeLabel={t('common.actions.close')}
      data-testid='series-schedule-policy-dialog'
      footer={
        <div className='flex justify-end gap-2'>
          <Button variant='secondary' size='sm' onClick={onClose} disabled={saving}>
            {t('common.actions.cancel')}
          </Button>
          <Button
            variant='primary'
            size='sm'
            type='submit'
            form='series-schedule-policy-form'
            loading={saving}
            data-testid='schedule-policy-save'
          >
            {t('common.actions.save')}
          </Button>
        </div>
      }
    >
      <form id='series-schedule-policy-form' className='space-y-4' onSubmit={save}>
        <Field label={t('production.schedulePolicy.slaLabel')}>
          <SelectMenu
            value={slaPreset}
            onChange={(next) => setSlaPreset(next as SlaPreset)}
            options={slaOptions}
            disabled={saving}
            data-testid='schedule-policy-sla'
          />
        </Field>
        <Field label={t('production.schedulePolicy.reviewerLockLabel')}>
          <SelectMenu
            value={reviewerLockPolicy}
            onChange={(next) => setReviewerLockPolicy(next as ReviewerLockPolicy)}
            options={lockOptions}
            disabled={saving}
            data-testid='schedule-policy-reviewer-lock'
          />
        </Field>
      </form>
    </Modal>
  );
};
