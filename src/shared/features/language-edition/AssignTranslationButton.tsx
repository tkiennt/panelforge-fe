import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Button, MemberSelect, Modal } from '@/shared/ui';
import { chapterEditionService, OpenEditionsError } from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
import type { ChapterDto } from '@/services/chapter.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { dueInputToIso, localDate } from '@/shared/lib/taskGridSelection';
import { canOpenEditionFor, isTranslationAssigneeRole } from './editionFlow';

export interface AssignTranslationButtonProps {
  workspaceId: string;
  seriesId: string;
  chapter: ChapterDto;
  originalLanguage: string;
  releaseLanguages: string[];
  onShowToast?: (title: string, desc: string) => void;
}

interface LanguageRow {
  checked: boolean;
  assigneeId: string;
  due: string;
}

/**
 * BR-34, TASK-56.3 (Q49b): Producer mở cùng lúc nhiều ấn bản dịch trên cột Translate của bảng việc,
 * mỗi ngôn ngữ có người dịch và hạn riêng. Chỉ hiện khi chương mở được ấn bản và còn ngôn ngữ chưa mở.
 */
export const AssignTranslationButton: React.FC<AssignTranslationButtonProps> = ({
  workspaceId,
  seriesId,
  chapter,
  originalLanguage,
  releaseLanguages,
  onShowToast,
}) => {
  const { t, lang: uiLang } = useTranslation('production');
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Record<string, LanguageRow>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const orig = originalLanguage.trim().toLowerCase();
  const targets = Array.from(
    new Set(releaseLanguages.map((l) => l.trim().toLowerCase()).filter((l) => l && l !== orig)),
  );
  const canOpen = canOpenEditionFor(chapter.status) && targets.length > 0;

  const editionsQuery = useQuery({
    queryKey: ['chapter', chapter.id, 'editions'],
    queryFn: () => chapterEditionService.getChapterEditions(chapter.id),
    enabled: canOpen,
    staleTime: 30 * 1000,
  });
  const opened = new Set(
    (editionsQuery.data ?? []).filter((e) => e.isOpened).map((e) => e.languageCode.toLowerCase()),
  );
  const unopened = targets.filter((l) => !opened.has(l));

  const membersQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'series', seriesId, 'members'],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: open,
    staleTime: 60 * 1000,
  });
  const letterers = (membersQuery.data ?? []).filter(
    (m) => isTranslationAssigneeRole(m.seriesRole) && m.status !== 'Pending',
  );

  if (!canOpen || !editionsQuery.isSuccess || unopened.length === 0) return null;

  const langName = (code: string) => formatContentLanguageName(code, uiLang);
  const selected = unopened.filter((code) => rows[code]?.checked);
  const ready = selected.length > 0 && selected.every((code) => rows[code].assigneeId);

  const updateRow = (code: string, patch: Partial<LanguageRow>) => {
    setRows((prev) => ({ ...prev, [code]: { ...prev[code], ...patch } }));
    setErrors(({ [code]: _cleared, ...rest }) => rest);
  };

  const start = () => {
    setRows(
      Object.fromEntries(
        unopened.map((code) => [code, { checked: unopened.length === 1, assigneeId: '', due: '' }]),
      ),
    );
    setErrors({});
    setOpen(true);
  };

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setErrors({});
    try {
      await chapterEditionService.openEditions(
        chapter.id,
        selected.map((code) => ({
          languageCode: code,
          assigneeUserId: rows[code].assigneeId,
          dueDate: dueInputToIso(rows[code].due),
        })),
      );
      onShowToast?.(t('translationEdition.openedToast'), selected.map(langName).join(', '));
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chapter', chapter.id, 'editions'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'translationTasks'] }),
      ]);
    } catch (err: any) {
      if (err instanceof OpenEditionsError && err.errors.length > 0) {
        setErrors(
          Object.fromEntries(err.errors.map((e) => [e.languageCode.toLowerCase(), e.error])),
        );
      } else {
        onShowToast?.(t('translationEdition.actionError'), err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant='secondary'
        className='rounded-none max-sm:min-h-10'
        size='sm'
        onClick={start}
        data-testid='assign-translation-btn'
        leadingIcon={<Globe aria-hidden='true' />}
      >
        {t('translationEdition.assignTranslationBtn')}
      </Button>

      {open && (
        <Modal
          className='rounded-none [&_button]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          isOpen
          onClose={() => setOpen(false)}
          title={t('translationEdition.openManyTitle', { number: chapter.chapterNumber })}
          closeLabel={t('translationEdition.cancel')}
          footer={
            <div className='flex justify-end gap-2'>
              <Button variant='ghost' size='sm' onClick={() => setOpen(false)}>
                {t('translationEdition.cancel')}
              </Button>
              <Button
                variant='primary'
                size='sm'
                disabled={!ready || busy}
                loading={busy}
                onClick={() => void submit()}
                data-testid='assign-translation-confirm'
              >
                {t('translationEdition.openConfirm')}
              </Button>
            </div>
          }
        >
          <div className='space-y-3 text-xs text-studio-ink-muted'>
            <p>{t('translationEdition.openHint')}</p>
            <p>{t('translationEdition.openManyHint')}</p>
            <ul className='divide-y divide-studio-line-soft'>
              {targets.map((code) => {
                const isOpened = opened.has(code);
                const row = rows[code];
                const error = errors[code];
                return (
                  <li
                    key={code}
                    data-testid={`assign-translation-row-${code}`}
                    className={`py-3 space-y-2 ${
                      error
                        ? 'border-studio-danger/30 bg-studio-danger-soft'
                        : 'border-studio-line-soft bg-studio-paper-pure'
                    }`}
                  >
                    <label className='flex min-h-10 items-center gap-2 font-semibold text-studio-ink'>
                      <input
                        type='checkbox'
                        data-testid={`assign-translation-lang-${code}`}
                        checked={isOpened || Boolean(row?.checked)}
                        disabled={isOpened}
                        onChange={(e) => updateRow(code, { checked: e.target.checked })}
                        className='w-3.5 h-3.5 accent-studio-accent'
                      />
                      <span>{langName(code)}</span>
                      {isOpened && (
                        <StatusText tone='done'>{t('translationEdition.openedTag')}</StatusText>
                      )}
                    </label>
                    {row?.checked && !isOpened && (
                      <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
                        <div>
                          <label
                            className='block font-semibold mb-1'
                            htmlFor={`assign-translation-assignee-${code}`}
                          >
                            {t('translationEdition.assigneeLabel')}
                          </label>
                          <MemberSelect
                            className='rounded-none max-sm:min-h-10'
                            id={`assign-translation-assignee-${code}`}
                            data-testid={`assign-translation-assignee-${code}`}
                            value={row.assigneeId}
                            onChange={(id) => updateRow(code, { assigneeId: id })}
                            members={letterers}
                            placeholder={t('translationEdition.assigneePlaceholder')}
                          />
                        </div>
                        <div>
                          <label
                            className='block font-semibold mb-1'
                            htmlFor={`assign-translation-due-${code}`}
                          >
                            {t('translationEdition.dueLabel')}
                          </label>
                          <input
                            id={`assign-translation-due-${code}`}
                            type='date'
                            data-testid={`assign-translation-due-${code}`}
                            value={row.due}
                            min={localDate(new Date())}
                            onChange={(e) => updateRow(code, { due: e.target.value })}
                            className='h-10 w-full rounded-none border border-studio-line-soft bg-studio-paper-pure px-2 text-sm'
                          />
                        </div>
                      </div>
                    )}
                    {error && (
                      <p role='alert' className='text-studio-danger'>
                        {error}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
};
