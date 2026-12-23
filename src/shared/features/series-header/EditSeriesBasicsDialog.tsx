import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImageIcon } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { systemImageToFile, type SystemImage } from '@/shared/utils/systemImages';
import { Alert, Button, Field, Input, Modal, Textarea } from '@/shared/ui';
import { CoverPickerModal, UPLOAD_COVER_ID } from '@/shared/views/studio-overview/SeriesModals';

/**
 * COL-16: Writer có `canEditBasics` (không gian viết riêng, hoặc là nguyên tác của Series CoProduced)
 * chỉ sửa tên, mô tả, ảnh bìa. Thiết lập riêng của Studio (pipeline, ê-kíp, AI) vẫn của Producer.
 */
export const EditSeriesBasicsDialog: React.FC<{
  series: SeriesDto;
  isOpen: boolean;
  onClose: () => void;
  /** COL-01: không gian viết riêng chặn tải ảnh (409), nên không có nút đổi bìa. */
  allowCover?: boolean;
}> = ({ series, isOpen, onClose, allowCover = true }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(series.title);
  const [synopsis, setSynopsis] = useState(series.synopsis ?? '');
  const [saving, setSaving] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [savingCoverId, setSavingCoverId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['series', series.id] });
    void queryClient.invalidateQueries({ queryKey: SERIES_QUERY_KEYS.all(series.workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ['me', 'series'] });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await seriesService.updateSeries(series.id, {
        title: title.trim(),
        synopsis: synopsis.trim() || null,
        storyArc: series.storyArc ?? undefined,
        genre: series.genre,
        format: series.format,
        readingDirection: series.readingDirection,
      });
      refresh();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const saveCover = async (savingId: string, getFile: () => Promise<File>) => {
    setSavingCoverId(savingId);
    setError(null);
    try {
      await seriesService.setCover(series.id, await getFile());
      refresh();
      setCoverOpen(false);
    } catch (err) {
      setError((err as Error).message);
      setCoverOpen(false);
    } finally {
      setSavingCoverId(null);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen && !coverOpen}
        onClose={onClose}
        closeLabel={t('common.actions.close')}
        size='md'
        title={t('navigation.seriesHeader.editBasics.title')}
        data-testid='edit-series-basics-dialog'
        footer={
          <div className='flex justify-end gap-2'>
            <Button variant='secondary' size='sm' onClick={onClose}>
              {t('common.actions.cancel')}
            </Button>
            <Button
              variant='primary'
              size='sm'
              type='submit'
              form='edit-series-basics-form'
              disabled={!title.trim()}
              loading={saving}
              data-testid='series-basics-save'
            >
              {t('common.actions.save')}
            </Button>
          </div>
        }
      >
        <form id='edit-series-basics-form' className='space-y-4' onSubmit={save}>
          {error && <Alert tone='danger'>{error}</Alert>}
          <Field label={t('navigation.seriesHeader.editBasics.name')} required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              data-testid='series-basics-title'
            />
          </Field>
          <Field label={t('navigation.seriesHeader.editBasics.synopsis')}>
            <Textarea
              rows={4}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              data-testid='series-basics-synopsis'
            />
          </Field>
          {allowCover && (
            <Button
              variant='secondary'
              size='sm'
              leadingIcon={<ImageIcon aria-hidden='true' />}
              onClick={() => setCoverOpen(true)}
              data-testid='series-basics-cover'
            >
              {t('navigation.seriesHeader.editBasics.cover')}
            </Button>
          )}
        </form>
      </Modal>
      <CoverPickerModal
        series={coverOpen ? { id: series.id, title: series.title } : null}
        savingCoverId={savingCoverId}
        onClose={() => !savingCoverId && setCoverOpen(false)}
        onPickSystemCover={(img: SystemImage) =>
          void saveCover(img.id, () => systemImageToFile(img))
        }
        onUploadCover={(file) => void saveCover(UPLOAD_COVER_ID, () => Promise.resolve(file))}
      />
    </>
  );
};
