import React, { useId, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { Button, Field, Input, Modal, Textarea } from '@/shared/ui';

/**
 * Writer tạo Series ở không gian viết riêng bằng tên, thêm tóm tắt nếu muốn. Định dạng, hướng đọc, màu, thể loại do Producer đặt
 * khi Studio nhận truyện (COL-19). Mount khi mở, unmount khi đóng để ô nhập luôn trống.
 */
export const CreatePersonalSeriesModal: React.FC<{
  workspaceId: string;
  onClose: () => void;
  onCreated: (series: SeriesDto) => void;
}> = ({ workspaceId, onClose, onCreated }) => {
  const { t } = useTranslation();
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const title = name.trim();
    if (!title) {
      setError(t('workspace.personal.createSeries.nameRequired'));
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onCreated(
        await seriesService.createSeries(workspaceId, { title, synopsis: synopsis.trim() || null }),
      );
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
      nameRef.current?.focus();
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!saving}
      closeLabel={t('common.actions.close')}
      size='sm'
      title={t('workspace.personal.newSeries')}
      initialFocusRef={nameRef}
      data-testid='create-personal-series-dialog'
      footer={
        <>
          <Button variant='secondary' size='sm' onClick={onClose} disabled={saving}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant='primary' size='sm' type='submit' form={formId} loading={saving}>
            {t('workspace.personal.newSeries')}
          </Button>
        </>
      }
    >
      <form id={formId} className='space-y-4' onSubmit={submit} noValidate>
        <Field label={t('workspace.personal.createSeries.name')} error={error} required>
          <Input
            ref={nameRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder={t('workspace.personal.createSeries.namePlaceholder')}
            maxLength={150}
            autoComplete='off'
            aria-required='true'
            readOnly={saving}
          />
        </Field>
        <Field label={t('workspace.personal.createSeries.synopsis')}>
          <Textarea
            rows={4}
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            readOnly={saving}
          />
        </Field>
      </form>
    </Modal>
  );
};
