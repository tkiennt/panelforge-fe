import React, { useEffect, useId, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { useToast } from '@/shared/context/ToastContext';
import {
  dueInputToIso,
  formatPageRanges,
  isAssignConflict,
  localDate,
} from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { Alert, Button, ChoiceInput, Field, Input, Modal } from '@/shared/ui';
import type { LotDueChangePreviewDto, StageTaskLotDto } from '@/types/pipeline';
import { taskGridQueryKey } from './useChapterBoardTasks';

export const PREVIEW_DEBOUNCE_MS = 250;

function countWorkdaysDelta(
  fromIso: string,
  toIso: string,
  skipWeekends: boolean,
  holidayDates: ReadonlySet<string>,
): number {
  if (fromIso === toIso) return 0;
  const forward = toIso > fromIso;
  const start = new Date(`${forward ? fromIso : toIso}T00:00:00Z`);
  const end = new Date(`${forward ? toIso : fromIso}T00:00:00Z`);
  let count = 0;
  for (let d = new Date(start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const next = new Date(d);
    next.setUTCDate(next.getUTCDate() + 1);
    const day = next.getUTCDay();
    const key = next.toISOString().slice(0, 10);
    if ((skipWeekends && (day === 0 || day === 6)) || holidayDates.has(key)) continue;
    count++;
  }
  return forward ? count : -count;
}

export interface EditLotDueDialogProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  seriesId: string;
  lot: StageTaskLotDto;
  onSaved?: (updated: StageTaskLotDto) => void;
}

/** Hộp sửa hạn một lô việc (Plan 43 C3): xem trước khâu sau bị ảnh hưởng và cho chọn dời theo. */
export const EditLotDueDialog: React.FC<EditLotDueDialogProps> = ({
  isOpen,
  onClose,
  chapterId,
  seriesId,
  lot,
  onSaved,
}) => {
  const { t, lang } = useTranslation('workspace');
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const toast = useToast();
  const queryClient = useQueryClient();
  const formId = useId();

  const { data: workspace } = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => workspaceService.getWorkspaceById(workspaceId),
    enabled: Boolean(isOpen && workspaceId),
    staleTime: 60_000,
  });
  const { data: holidays = [] } = useQuery({
    queryKey: ['workspace', workspaceId, 'holidays'],
    queryFn: () => workspaceService.getHolidays(workspaceId),
    enabled: Boolean(isOpen && workspaceId),
    staleTime: 60_000,
  });
  const holidaySet = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);

  const initialDate = lot.dueDate ? localDate(new Date(lot.dueDate)) : '';
  const [dueDate, setDueDate] = useState(initialDate);
  const [shiftDownstream, setShiftDownstream] = useState(false);
  const [preview, setPreview] = useState<LotDueChangePreviewDto | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const resetDate = lot.dueDate ? localDate(new Date(lot.dueDate)) : '';
    setDueDate(resetDate);
    setShiftDownstream(false);
    setPreview(null);
    setPreviewError(null);
    setSaveError(null);
  }, [isOpen, lot.id, lot.dueDate]);

  useEffect(() => {
    if (!isOpen) return;
    if (!dueDate || dueDate === initialDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      setPreview(null);
      setPreviewError(null);
      return;
    }
    const newDueIso = dueInputToIso(dueDate);
    if (!newDueIso) return;

    let alive = true;
    const timer = window.setTimeout(() => {
      setPreviewError(null);
      assignmentService
        .previewLotDueChange(chapterId, lot.id, newDueIso)
        .then((res) => {
          if (alive) setPreview(res);
        })
        .catch((err: unknown) => {
          if (!alive) return;
          setPreview(null);
          setPreviewError(err instanceof Error ? err.message : String(err));
        });
    }, PREVIEW_DEBOUNCE_MS);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, dueDate, initialDate, chapterId, lot.id]);

  const deltaDays =
    initialDate && dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
      ? countWorkdaysDelta(initialDate, dueDate, workspace?.skipWeekends ?? true, holidaySet)
      : null;

  const shiftLabel =
    deltaDays !== null && deltaDays > 0
      ? t('taskBoard.lotDue.shiftDownstream', { count: deltaDays })
      : deltaDays !== null && deltaDays < 0
        ? t('taskBoard.lotDue.shiftDownstreamEarlier', { count: Math.abs(deltaDays) })
        : t('taskBoard.lotDue.shiftDownstreamNoDelta');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await assignmentService.updateStageTaskLot(chapterId, lot.id, {
        brief: lot.brief ?? null,
        dueDate: dueInputToIso(dueDate),
        clearDueDate: !dueDate,
        expectedRowVersion: lot.rowVersion,
        shiftDownstream,
      });
      await Promise.all(
        [
          taskGridQueryKey(chapterId),
          ['series', seriesId, 'activeTasks'],
          ['series', seriesId, 'progress'],
          ['series', seriesId, 'reviewStats'],
          ['series', seriesId, 'chapters'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      toast.success(t('taskBoard.lotDue.saved'));
      onSaved?.(updated);
      onClose();
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string } | null;
      if (isAssignConflict(error)) {
        await queryClient.invalidateQueries({ queryKey: taskGridQueryKey(chapterId) });
        setSaveError(t('taskBoard.lotDue.conflict'));
      } else {
        setSaveError(error?.message || t('taskBoard.lotDue.conflict'));
      }
    } finally {
      setSaving(false);
    }
  };

  const downstream = preview?.downstream ?? [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('taskBoard.lotDue.title')}
      closeLabel={t('taskBoard.drawer.close')}
      size='md'
      data-testid='edit-lot-due-dialog'
      footer={
        <div className='flex justify-end gap-2'>
          <Button variant='secondary' onClick={onClose} disabled={saving}>
            {t('taskBoard.lotDue.cancel')}
          </Button>
          <Button
            type='submit'
            form={formId}
            variant='primary'
            loading={saving}
            disabled={saving}
            data-testid='edit-lot-due-submit'
          >
            {t('taskBoard.lotDue.save')}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className='space-y-3.5'>
        <Field label={t('taskBoard.lotDue.dueLabel')}>
          <Input
            type='date'
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            data-testid='edit-lot-due-input'
          />
        </Field>

        {previewError && <Alert tone='danger'>{previewError}</Alert>}

        {downstream.length > 0 && (
          <div
            className='space-y-2.5 border-t border-studio-line-soft pt-3'
            data-testid='edit-lot-due-preview'
          >
            <h3 className='text-xs font-semibold text-studio-ink'>
              {t('taskBoard.lotDue.affectedHeading')}
            </h3>
            <ul className='space-y-1'>
              {downstream.map((item) => {
                const stage = workStageLabel(item.stageName, lang);
                const pages = item.pages.length > 0 ? formatPageRanges(item.pages, '') : '';
                const lineText = pages
                  ? t('taskBoard.lotDue.affectedLine', {
                      stage,
                      pages,
                      left: item.availableDaysAfter,
                      need: item.needDays,
                    })
                  : t('taskBoard.lotDue.affectedLineWholeChapter', {
                      stage,
                      left: item.availableDaysAfter,
                      need: item.needDays,
                    });
                return (
                  <li
                    key={item.lotId}
                    data-testid={`edit-lot-due-item-${item.lotId}`}
                    className={cn(
                      'text-xs',
                      item.availableDaysAfter <= 0
                        ? 'font-medium text-studio-danger'
                        : item.squeezed
                          ? 'font-medium text-studio-warning'
                          : 'text-studio-ink-muted',
                    )}
                  >
                    {lineText}
                  </li>
                );
              })}
            </ul>

            <label className='flex cursor-pointer items-center gap-2 text-xs text-studio-ink'>
              <ChoiceInput
                type='checkbox'
                checked={shiftDownstream}
                onChange={(event) => setShiftDownstream(event.target.checked)}
                data-testid='edit-lot-due-shift-downstream'
              />
              <span>{shiftLabel}</span>
            </label>

            {preview?.passesRelease === false && (
              <Alert tone='danger' data-testid='edit-lot-due-release-alert'>
                {preview.projectedFinish
                  ? t('taskBoard.lotDue.afterRelease', {
                      date: formatWorkDeadline(preview.projectedFinish, lang),
                    })
                  : t('taskBoard.lotDue.afterReleaseNoDate')}
              </Alert>
            )}
          </div>
        )}

        {saveError && <Alert tone='danger'>{saveError}</Alert>}
      </form>
    </Modal>
  );
};
