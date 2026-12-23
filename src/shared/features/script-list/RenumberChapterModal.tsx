import React, { useEffect, useState } from 'react';
import { Alert, Button, Field, Input, Modal } from '@/shared/ui';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { parseChapterNumber } from './scriptListModel';

interface RenumberChapterModalProps {
  chapter: ChapterDto | null;
  onClose: () => void;
  onRenumbered: (chapter: ChapterDto) => void;
  /** Thêm ô tên chương, sửa cùng lúc với số. */
  withTitle?: boolean;
  /** 409: chương đã đổi ở nơi khác, danh sách cần tải lại để lần mở sau có phiên bản mới. */
  onConflict?: () => void;
}

/**
 * RDS-V20 / N2 (spec V3 §5.1): đổi số chương khi còn PreProduction. Tuyến trỏ số cũ không tự đổi,
 * nên khi BE trả danh sách tuyến thì giữ hộp thoại mở để Writer/Producer đọc rồi tự đóng.
 */
export const RenumberChapterModal: React.FC<RenumberChapterModalProps> = ({
  chapter,
  onClose,
  onRenumbered,
  withTitle = false,
  onConflict,
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [staleThreads, setStaleThreads] = useState<{
    oldNumber: number;
    threads: { threadId: string; title: string }[];
  } | null>(null);

  useEffect(() => {
    if (!chapter) return;
    setValue(String(chapter.chapterNumber));
    setTitle(chapter.title ?? '');
    setError(null);
    setSaveError(null);
    setStaleThreads(null);
  }, [chapter]);

  if (!chapter) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const number = parseChapterNumber(value);
    if (number === null) {
      setError(t('features.scriptList.create.numberMinError'));
      return;
    }
    if (number === chapter.chapterNumber && title.trim() === (chapter.title ?? '')) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    setSaveError(null);
    try {
      const { threadsPointingAtOldNumber, ...updated } = await chapterService.updateChapter(
        chapter.id,
        {
          chapterNumber: number,
          // PUT ghi đè cả tên và ngày phát hành: thiếu hai trường này là xoá mất.
          title: title.trim() || null,
          targetReleaseDate: chapter.targetReleaseDate ?? null,
          expectedChapterVersion: chapter.versionVector,
        },
      );
      onRenumbered({ ...chapter, ...updated });
      if (threadsPointingAtOldNumber?.length) {
        setStaleThreads({
          oldNumber: chapter.chapterNumber,
          threads: threadsPointingAtOldNumber,
        });
      } else {
        onClose();
      }
    } catch (err: any) {
      // Có hai ô thì lỗi máy chủ không gắn được vào riêng ô số chương.
      const showError = withTitle ? setSaveError : setError;
      showError(
        err?.message || t(`features.scriptList.renumber.${withTitle ? 'editFailed' : 'failed'}`),
      );
      if (err?.status === 409) onConflict?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size='sm'
      closeLabel={t('production.chapterManagement.close')}
      title={t(`features.scriptList.renumber.${withTitle ? 'editTitle' : 'title'}`, {
        n: chapter.chapterNumber,
      })}
      footer={
        staleThreads ? (
          <Button type='button' size='sm' variant='primary' onClick={onClose}>
            {t('production.chapterManagement.close')}
          </Button>
        ) : (
          <>
            <Button type='button' size='sm' variant='ghost' onClick={onClose}>
              {t('features.scriptList.create.cancel')}
            </Button>
            <Button
              type='submit'
              form='script-list-renumber-form'
              size='sm'
              variant='primary'
              disabled={saving}
            >
              {saving
                ? t('features.scriptList.renumber.saving')
                : t(withTitle ? 'common.actions.save' : 'features.scriptList.renumber.save')}
            </Button>
          </>
        )
      }
    >
      {staleThreads ? (
        <Alert
          tone='warning'
          title={t('features.scriptList.renumber.threadsWarn', { n: staleThreads.oldNumber })}
          data-testid='renumber-stale-threads'
        >
          <ul className='list-inside list-disc text-xs'>
            {staleThreads.threads.map((thread) => (
              <li key={thread.threadId}>{thread.title}</li>
            ))}
          </ul>
          <p className='mt-1 text-xs'>{t('features.scriptList.renumber.threadsNote')}</p>
        </Alert>
      ) : (
        <form id='script-list-renumber-form' className='space-y-4' onSubmit={handleSubmit}>
          {saveError && <Alert tone='danger'>{saveError}</Alert>}
          <Field
            label={t('production.chapterManagement.numberLabel')}
            required
            hint={error ? undefined : t('production.chapterManagement.numberWarn')}
            error={error ?? undefined}
          >
            <Input
              type='text'
              inputMode='decimal'
              required
              data-testid='renumber-chapter-input'
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              className='font-mono'
            />
          </Field>
          {withTitle && (
            <Field label={t('features.scriptList.create.titleLabel')}>
              <Input
                data-testid='edit-chapter-title-input'
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
          )}
        </form>
      )}
    </Modal>
  );
};
