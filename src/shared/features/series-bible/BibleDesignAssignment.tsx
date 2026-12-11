import React, { useEffect, useId, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  bibleService,
  type BibleDesignAssignmentDto,
  type BibleDesignQueueItemDto,
} from '@/services/bible.service';
import { formatDate } from '@/lib/format';
import { Alert, Button, Input, MemberSelect, Modal, type MemberOption } from '@/shared/ui';
import { chapterDueReference, useSeriesArtists } from './bibleDesignAssignee';

/**
 * TASK-44.7 (BE TASK-44.6): Editor giao người vẽ thiết kế Bible cho cả mục hoặc từng thời kỳ.
 * Người phụ trách thật = người giao riêng cho thời kỳ, nếu không có thì người giao cho cả mục.
 */

/** Ngày yyyy-MM-dd của BE là ngày lịch, định dạng theo UTC để không lệch một ngày. */
export const formatDueDate = (value: string) =>
  formatDate(value, { dateStyle: 'medium', timeZone: 'UTC' });

/** TASK-44.8 (Q-c): chương đang chờ và hạn sớm nhất của chúng, chỉ để Editor tham khảo khi đặt hạn. */
export const ChapterDueReference: React.FC<{
  items: ReadonlyArray<
    Pick<BibleDesignQueueItemDto, 'waitingChapterNumbers' | 'earliestWaitingDueDate'>
  >;
  testId?: string;
}> = ({ items, testId }) => {
  const { t } = useTranslation();
  const { chapterNumbers, earliestDueDate } = chapterDueReference(items);
  let text: string;
  if (chapterNumbers.length === 0) {
    text = t('bible.assignDesign.noWaitingChapter');
  } else {
    const chapters = chapterNumbers
      .map((number) => t('bible.assignDesign.chapterShort', { number }))
      .join(', ');
    text = earliestDueDate
      ? t('bible.assignDesign.chapterRef', { chapters, due: formatDueDate(earliestDueDate) })
      : t('bible.assignDesign.chapterRefNoDue', { chapters });
  }
  return (
    <span className='block text-xs text-studio-ink-subtle' data-testid={testId}>
      {text}
    </span>
  );
};

/** Một dòng giao: ô chọn Artist + ngày hạn + Lưu / Bỏ giao. */
export const BibleAssigneeRow: React.FC<{
  label: string;
  compact?: boolean;
  hint?: string | null;
  artists: MemberOption[];
  initialUserId?: string | null;
  initialDueDate?: string | null;
  disabled?: boolean;
  testId: string;
  /** Các mục/thời kỳ trong design-queue mà dòng này giao; có thì hiện hạn chương để tham khảo. */
  chapterDueItems?: BibleDesignQueueItemDto[];
  onSave: (artistUserId: string | null, dueDate: string | null) => Promise<void>;
}> = ({
  label,
  compact = false,
  hint,
  artists,
  initialUserId,
  initialDueDate,
  disabled,
  testId,
  chapterDueItems,
  onSave,
}) => {
  const { t } = useTranslation();
  const selectId = useId();
  const [userId, setUserId] = useState(initialUserId ?? '');
  const [dueDate, setDueDate] = useState(initialDueDate ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setUserId(initialUserId ?? '');
    setDueDate(initialDueDate ?? '');
  }, [initialUserId, initialDueDate]);

  const save = async (nextUser: string | null) => {
    setBusy(true);
    try {
      await onSave(nextUser, nextUser ? dueDate || null : null);
    } finally {
      setBusy(false);
    }
  };
  const changed = userId !== (initialUserId ?? '') || dueDate !== (initialDueDate ?? '');

  return (
    <div className='space-y-1.5' data-testid={testId}>
      <label
        htmlFor={selectId}
        className={compact ? 'sr-only' : 'block text-xs font-semibold text-studio-ink-muted'}
      >
        {label}
      </label>
      <div className='flex flex-wrap items-center gap-2'>
        <MemberSelect
          id={selectId}
          size='sm'
          className={compact ? 'min-w-32 flex-1' : 'min-w-40 flex-1'}
          members={artists}
          value={userId}
          onChange={setUserId}
          placeholder={t(
            compact ? 'bible.assignDesign.pickArtist' : 'bible.assignDesign.noAssignee',
          )}
          disabled={disabled || busy}
          data-testid={`${testId}-artist`}
        />
        <Input
          type='date'
          aria-label={t('bible.assignDesign.dueDate')}
          className='min-h-8 w-36 py-1 text-xs'
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          disabled={disabled || busy || !userId}
          data-testid={`${testId}-due`}
        />
        <Button
          size='sm'
          variant='primary'
          disabled={disabled || busy || !userId || !changed}
          onClick={() => void save(userId)}
          data-testid={`${testId}-save`}
        >
          {t('bible.assignDesign.save')}
        </Button>
        {initialUserId && (
          <Button
            size='sm'
            variant='ghost'
            disabled={disabled || busy}
            onClick={() => void save(null)}
            data-testid={`${testId}-clear`}
          >
            {t('bible.assignDesign.clear')}
          </Button>
        )}
      </div>
      {chapterDueItems && (
        <ChapterDueReference items={chapterDueItems} testId={`${testId}-chapter-due`} />
      )}
      {hint && <p className='text-xs text-studio-ink-subtle'>{hint}</p>}
    </div>
  );
};

/** Editor chọn nhiều mục/thời kỳ cần vẽ rồi giao một lần qua POST /bible/assignments. */
export const BibleAssignDesignModal: React.FC<{
  isOpen: boolean;
  seriesId: string;
  items: BibleDesignQueueItemDto[];
  onClose: () => void;
  onAssigned: (result: BibleDesignAssignmentDto[]) => void;
}> = ({ isOpen, seriesId, items, onClose, onAssigned }) => {
  const { t } = useTranslation();
  const { artists, isLoading } = useSeriesArtists(seriesId, isOpen);
  const rows = items;
  const rowKey = (row: BibleDesignQueueItemDto) => `${row.entryId}:${row.revisionId || ''}`;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [wholeEntry, setWholeEntry] = useState(false);
  const [artistId, setArtistId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const artistSelectId = useId();

  // Giao cả mục áp hạn cho mọi thời kỳ của mục, nên tham khảo hạn chương của tất cả thời kỳ đó.
  const chosenRows = rows.filter((row) => selected.has(rowKey(row)));
  const chosenEntryIds = new Set(chosenRows.map((row) => row.entryId));
  const dueReferenceItems = wholeEntry
    ? rows.filter((row) => chosenEntryIds.has(row.entryId))
    : chosenRows;

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const submit = async () => {
    const chosen = rows.filter((row) => selected.has(rowKey(row)));
    const payload = wholeEntry
      ? [...new Set(chosen.map((row) => row.entryId))].map((entryId) => ({
          entryId,
          revisionId: null,
          artistUserId: artistId,
          dueDate: dueDate || null,
        }))
      : chosen.map((row) => ({
          entryId: row.entryId,
          revisionId: row.revisionId || null,
          artistUserId: artistId,
          dueDate: dueDate || null,
        }));
    setBusy(true);
    setError(null);
    try {
      onAssigned(await bibleService.assignDesign(seriesId, payload));
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      closeLabel={t('bible.assignDesign.close')}
      title={t('bible.assignDesign.title')}
      description={t('bible.assignDesign.description')}
      data-testid='bible-assign-design-modal'
      footer={
        <div className='flex justify-end gap-2'>
          <Button variant='ghost' onClick={onClose} disabled={busy}>
            {t('bible.assignDesign.cancel')}
          </Button>
          <Button
            variant='primary'
            leadingIcon={<UserPlus className='size-4' />}
            disabled={busy || selected.size === 0 || !artistId}
            onClick={() => void submit()}
            data-testid='bible-assign-design-submit'
          >
            {t('bible.assignDesign.submit', { count: selected.size })}
          </Button>
        </div>
      }
    >
      <div className='space-y-3'>
        {error && <Alert tone='danger'>{error}</Alert>}
        {rows.length === 0 ? (
          <p className='text-sm text-studio-ink-muted'>{t('bible.assignDesign.empty')}</p>
        ) : (
          <ul className='max-h-72 divide-y divide-studio-line-soft overflow-y-auto rounded-lg border border-studio-line-soft'>
            {rows.map((row) => (
              <li key={rowKey(row)}>
                <label className='flex cursor-pointer items-center gap-3 px-3 py-2 text-sm'>
                  <input
                    type='checkbox'
                    checked={selected.has(rowKey(row))}
                    onChange={() => toggle(rowKey(row))}
                    data-testid={`bible-assign-row-${row.revisionId || row.entryId}`}
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate font-semibold text-studio-ink'>
                      {row.name}
                      {row.variantLabel || row.stageName
                        ? ` · ${row.variantLabel || row.stageName}`
                        : ''}
                    </span>
                    <span className='block text-xs text-studio-ink-subtle'>
                      {row.assignedArtistName
                        ? t('bible.assignDesign.current', {
                            name: row.assignedArtistName,
                            due: row.assignmentDueDate ? formatDueDate(row.assignmentDueDate) : '—',
                          })
                        : t('bible.assignDesign.unassigned')}
                    </span>
                    <ChapterDueReference
                      items={[row]}
                      testId={`bible-assign-chapter-due-${row.revisionId || row.entryId}`}
                    />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <label className='flex items-center gap-2 text-sm text-studio-ink'>
          <input
            type='checkbox'
            checked={wholeEntry}
            onChange={(e) => setWholeEntry(e.target.checked)}
            data-testid='bible-assign-whole-entry'
          />
          {t('bible.assignDesign.wholeEntry')}
        </label>
        <div className='flex flex-wrap items-end gap-2'>
          <div className='min-w-48 flex-1 space-y-1'>
            <label
              htmlFor={artistSelectId}
              className='block text-xs font-semibold text-studio-ink-muted'
            >
              {t('bible.assignDesign.artist')}
            </label>
            <MemberSelect
              id={artistSelectId}
              members={artists}
              value={artistId}
              onChange={setArtistId}
              placeholder={t('bible.assignDesign.pickArtist')}
              loading={isLoading}
              loadingLabel={t('bible.assignDesign.loadingArtists')}
              data-testid='bible-assign-artist'
            />
          </div>
          <Input
            type='date'
            aria-label={t('bible.assignDesign.dueDate')}
            className='w-40'
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            data-testid='bible-assign-due'
          />
        </div>
        {dueReferenceItems.length > 0 && (
          <ChapterDueReference items={dueReferenceItems} testId='bible-assign-chapter-due' />
        )}
      </div>
    </Modal>
  );
};
