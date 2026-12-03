import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button, Modal } from '@/shared/ui';
import { chapterEditionService } from '@/services/chapter-edition.service';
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

/**
 * BR-34: Producer mở ấn bản dịch và giao Letterer phụ trách ngay trên cột Translate của bảng việc.
 * Chỉ hiện khi chương mở được ấn bản (chưa lưu trữ) và còn ngôn ngữ phát hành chưa mở.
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
  const [lang, setLang] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [due, setDue] = useState('');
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

  const start = () => {
    setLang(unopened[0]);
    setAssigneeId('');
    setDue('');
    setOpen(true);
  };

  const submit = async () => {
    if (!lang || !assigneeId) return;
    setBusy(true);
    try {
      await chapterEditionService.openEdition(chapter.id, lang, assigneeId, dueInputToIso(due));
      onShowToast?.(t('translationEdition.openedToast'), langName(lang));
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chapter', chapter.id, 'editions'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'translationTasks'] }),
      ]);
    } catch (err: any) {
      onShowToast?.(t('translationEdition.actionError'), err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant='ghost'
        size='sm'
        onClick={start}
        data-testid='assign-translation-btn'
        leadingIcon={<Globe aria-hidden='true' />}
      >
        {t('translationEdition.assignTranslationBtn')}
      </Button>

      {open && (
        <Modal
          isOpen
          onClose={() => setOpen(false)}
          title={t('translationEdition.openTitle', {
            lang: langName(lang),
            number: chapter.chapterNumber,
          })}
          closeLabel={t('translationEdition.cancel')}
          footer={
            <div className='flex justify-end gap-2'>
              <Button variant='ghost' size='sm' onClick={() => setOpen(false)}>
                {t('translationEdition.cancel')}
              </Button>
              <Button
                variant='primary'
                size='sm'
                disabled={!lang || !assigneeId || busy}
                loading={busy}
                onClick={() => void submit()}
                data-testid='assign-translation-confirm'
              >
                {t('translationEdition.openConfirm')}
              </Button>
            </div>
          }
        >
          <div className='space-y-3 text-xs text-stone-700'>
            <p>{t('translationEdition.openHint')}</p>
            {unopened.length > 1 && (
              <>
                <label className='block font-semibold' htmlFor='assign-translation-lang'>
                  {t('translationEdition.languageLabel')}
                </label>
                <select
                  id='assign-translation-lang'
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  className='h-9 w-full rounded-lg border border-stone-200 bg-white px-2 text-sm'
                >
                  {unopened.map((code) => (
                    <option key={code} value={code}>
                      {langName(code)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label className='block font-semibold' htmlFor='assign-translation-assignee'>
              {t('translationEdition.assigneeLabel')}
            </label>
            <select
              id='assign-translation-assignee'
              data-testid='assign-translation-assignee'
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className='h-9 w-full rounded-lg border border-stone-200 bg-white px-2 text-sm'
            >
              <option value=''>{t('translationEdition.assigneePlaceholder')}</option>
              {letterers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName}
                </option>
              ))}
            </select>
            <label className='block font-semibold' htmlFor='assign-translation-due'>
              {t('translationEdition.dueLabel')}
            </label>
            <input
              id='assign-translation-due'
              type='date'
              data-testid='assign-translation-due'
              value={due}
              min={localDate(new Date())}
              onChange={(e) => setDue(e.target.value)}
              className='h-9 w-full rounded-lg border border-stone-200 bg-white px-2 text-sm'
            />
          </div>
        </Modal>
      )}
    </>
  );
};
