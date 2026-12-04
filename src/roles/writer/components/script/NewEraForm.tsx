import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Field, Input, Textarea } from '@/shared/ui';

export interface NewEraFormValues {
  stageName: string;
  age?: string;
  artistNotes?: string;
}

export interface NewEraFormProps {
  onSubmit: (values: NewEraFormValues) => Promise<void>;
  onCancel: () => void;
}

export const NewEraForm: React.FC<NewEraFormProps> = ({ onSubmit, onCancel }) => {
  const { t } = useTranslation('production');
  const [stageName, setStageName] = useState('');
  const [age, setAge] = useState('');
  const [artistNotes, setArtistNotes] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = stageName.trim();
    if (!trimmedName) {
      setNameError(t('production.cast.newEraNameRequired', 'Tên thời kỳ là bắt buộc.'));
      return;
    }

    setNameError(null);
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        stageName: trimmedName,
        ...(age.trim() ? { age: age.trim() } : {}),
        ...(artistNotes.trim() ? { artistNotes: artistNotes.trim() } : {}),
      });
    } catch (error: any) {
      const serverMessage =
        error?.response?.data?.error ?? error?.response?.data?.message ?? error?.message;
      setSubmitError(
        serverMessage || t('production.cast.newEraCreateFailed', 'Không thể tạo thời kỳ mới.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      data-testid='new-era-form'
      onSubmit={submit}
      className='space-y-2 rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2.5'
    >
      <Field label={t('production.cast.newEraName', 'Tên thời kỳ')} required error={nameError}>
        <Input autoFocus value={stageName} onChange={(event) => setStageName(event.target.value)} />
      </Field>
      <Field label={t('production.cast.newEraAge', 'Tuổi')}>
        <Input value={age} onChange={(event) => setAge(event.target.value)} />
      </Field>
      <Field label={t('production.cast.newEraArtistNotes', 'Ghi chú cho Artist')}>
        <Textarea
          rows={2}
          value={artistNotes}
          onChange={(event) => setArtistNotes(event.target.value)}
        />
      </Field>
      {submitError && <Alert tone='danger'>{submitError}</Alert>}
      <div className='flex justify-end gap-1.5'>
        <Button size='sm' variant='ghost' disabled={submitting} onClick={onCancel}>
          {t('production.cast.cancel', 'Huỷ')}
        </Button>
        <Button size='sm' variant='primary' type='submit' loading={submitting}>
          {t('production.cast.newEraSave', 'Lưu')}
        </Button>
      </div>
    </form>
  );
};
