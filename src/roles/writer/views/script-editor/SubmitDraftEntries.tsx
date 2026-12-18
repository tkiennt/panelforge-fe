import { useState } from 'react';
import { Alert, Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { chapterCastService, type ChapterCastItemDto } from '@/services/chapterCast.service';
import { DefineStubModal } from '@/shared/features/series-bible/BibleEntityDetailModal';
import type { BibleEntity } from '@/types/bible';

interface SubmitDraftEntriesProps {
  entries: ChapterCastItemDto[];
  seriesId?: string;
  onChanged: () => void;
  notify: (title: string, desc: string) => void;
}

/** Mục Bible khác còn chặn bắt đầu sản xuất; chỉ báo trước, không chặn gửi duyệt. */
export function SubmitGateBlockers({
  blockers,
}: {
  blockers: { entryName: string; reason: string }[];
}) {
  const { t } = useTranslation();
  return (
    <Alert tone='warning' title={t('production.scriptStudio.lifecycle.submitGateWarningTitle')}>
      <ul className='mt-1 list-disc space-y-1 pl-4 text-xs'>
        {blockers.map((b, i) => (
          <li key={i}>
            <strong>{b.entryName}</strong>: {b.reason}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

/**
 * Q21-V3: gửi duyệt vẫn được khi còn mục nháp chưa định nghĩa, nhưng Gate 1 chặn khoá kịch bản.
 * Hộp xác nhận gửi duyệt liệt kê từng mục kèm "Định nghĩa" (hộp định nghĩa có sẵn) và "Quần chúng";
 * xử lý xong thì mục rời danh sách, nút Gửi duyệt không bị khoá.
 */
export function SubmitDraftEntries({
  entries,
  seriesId,
  onChanged,
  notify,
}: SubmitDraftEntriesProps) {
  const { t } = useTranslation();
  const [remaining, setRemaining] = useState(entries);
  const [defining, setDefining] = useState<BibleEntity | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (remaining.length === 0) return null;

  const drop = (entryId: string) => {
    setRemaining((list) => list.filter((e) => e.bibleEntryId !== entryId));
    onChanged();
  };

  const markCrowd = async (entry: ChapterCastItemDto) => {
    if (!seriesId) return;
    setBusyId(entry.bibleEntryId);
    try {
      await chapterCastService.setBibleEntryCrowd(seriesId, entry.bibleEntryId, true);
      drop(entry.bibleEntryId);
    } catch (err: any) {
      notify(t('production.cast.crowdUpdateFailed'), err?.message ?? '');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Alert
      tone='warning'
      title={t('production.scriptStudio.lifecycle.submitDraftWarning')}
      data-testid='submit-draft-entries'
    >
      <ul className='mt-1 space-y-1.5'>
        {remaining.map((entry) => (
          <li
            key={entry.bibleEntryId}
            className='flex flex-wrap items-center justify-between gap-2 text-xs'
            data-testid={`submit-draft-entry-${entry.bibleEntryId}`}
          >
            <span className='font-semibold text-studio-ink'>{entry.name}</span>
            <span className='flex gap-1.5'>
              <Button
                size='sm'
                variant='secondary'
                disabled={busyId !== null}
                onClick={() =>
                  setDefining({
                    id: entry.bibleEntryId,
                    code: entry.code,
                    name: entry.name,
                    category: entry.category as BibleEntity['category'],
                    description: '',
                  })
                }
              >
                {t('bible.defineStub.action')}
              </Button>
              <Button
                size='sm'
                variant='ghost'
                disabled={busyId !== null}
                onClick={() => void markCrowd(entry)}
              >
                {t('bible.crowd.badge')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <DefineStubModal
        isOpen={defining !== null}
        entity={defining}
        seriesId={seriesId}
        isWriter
        onClose={() => setDefining(null)}
        onDefined={(entity) => drop(entity.id)}
        onShowToast={notify}
      />
    </Alert>
  );
}
