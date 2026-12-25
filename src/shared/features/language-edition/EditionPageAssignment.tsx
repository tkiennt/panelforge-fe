import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, RotateCcw, UserRound, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, MemberSelect } from '@/shared/ui';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';
import { cn } from '@/lib/utils';
import {
  chapterEditionService,
  type PageTranslationStatus,
  type PageTranslationStatusDto,
} from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { editionPagesKey, isTranslationAssigneeRole } from './editionFlow';

const STATE_TONE: Record<PageTranslationStatus, StatusTextTone> = {
  NotStarted: 'waiting',
  InProgress: 'waiting',
  Submitted: 'waiting',
  Approved: 'done',
  ReworkRequired: 'rework',
};

/** Trang đang chờ duyệt hoặc đã duyệt giữ người đã làm (BE trả 409 nếu đổi). */
const isLocked = (p: PageTranslationStatusDto) =>
  p.status === 'Submitted' || p.status === 'Approved';

export interface EditionPageAssignmentProps {
  workspaceId: string;
  seriesId: string;
  chapterId: string;
  lang: string;
  leadName?: string | null;
  /** Producer và ấn bản đang Draft / chờ duyệt: chọn trang và đổi người được. */
  canAssign: boolean;
  /** Series bật ảnh AI: Editor cũng được chia trang dịch. */
  aiSeries?: boolean;
  onShowToast?: (title: string, desc: string) => void;
}

/**
 * Producer chia trang của một ấn bản dịch cho nhiều Letterer. Mỗi trang một người dịch; trang chưa chia thuộc
 * người phụ trách chính. Trang đang chờ duyệt / đã duyệt bị khoá vì bản nộp thuộc người đã làm.
 */
export const EditionPageAssignment: React.FC<EditionPageAssignmentProps> = ({
  workspaceId,
  seriesId,
  chapterId,
  lang,
  leadName,
  canAssign,
  aiSeries = false,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigneeId, setAssigneeId] = useState('');
  const lastClicked = useRef<number | null>(null);

  const pagesQuery = useQuery({
    queryKey: editionPagesKey(chapterId, lang),
    queryFn: () => chapterEditionService.getEditionPages(chapterId, lang),
    refetchInterval: 15_000,
  });
  const membersQuery = useQuery({
    queryKey: ['series-members', workspaceId, seriesId],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: canAssign,
  });
  const letterers = useMemo(
    () =>
      (membersQuery.data ?? []).filter(
        (m) => isTranslationAssigneeRole(m.seriesRole, aiSeries) && m.status !== 'Pending',
      ),
    [membersQuery.data, aiSeries],
  );

  const pages = useMemo(() => pagesQuery.data ?? [], [pagesQuery.data]);

  const people = useMemo(() => {
    const byUser = new Map<
      string,
      { name: string; isLead: boolean; pages: PageTranslationStatusDto[] }
    >();
    for (const p of pages) {
      const key = p.assigneeUserId ?? '';
      const entry = byUser.get(key) ?? {
        name: p.assigneeName ?? t('translationEdition.pages.unassigned'),
        isLead: p.isLeadAssignee,
        pages: [],
      };
      entry.isLead = entry.isLead || p.isLeadAssignee;
      entry.pages.push(p);
      byUser.set(key, entry);
    }
    return [...byUser.entries()].sort(([, a], [, b]) => Number(b.isLead) - Number(a.isLead));
  }, [pages, t]);

  const assign = useMutation({
    mutationFn: (target: string | null) =>
      chapterEditionService.assignEditionPages(chapterId, lang, [...selected], target),
    onSuccess: (_, target) => {
      const n = selected.size;
      const name = target
        ? (letterers.find((m) => m.userId === target)?.fullName ?? '')
        : (leadName ?? '');
      onShowToast?.(t('translationEdition.pages.assignedToast', { n, name }), '');
      setSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: editionPagesKey(chapterId, lang) });
      void queryClient.invalidateQueries({ queryKey: ['letterer-edition-tasks'] });
    },
    onError: (err: Error) => {
      onShowToast?.(t('translationEdition.actionError'), err.message);
      void queryClient.invalidateQueries({ queryKey: editionPagesKey(chapterId, lang) });
    },
  });

  const toggle = (index: number, shift: boolean) => {
    const page = pages[index];
    if (!canAssign || isLocked(page)) return;
    const anchor = shift ? lastClicked.current : null;
    lastClicked.current = index;
    setSelected((prev) => {
      const next = new Set(prev);
      if (anchor !== null) {
        const [from, to] = [anchor, index].sort((a, b) => a - b);
        const turnOn = !prev.has(page.pageId);
        for (const p of pages.slice(from, to + 1)) {
          if (isLocked(p)) continue;
          if (turnOn) next.add(p.pageId);
          else next.delete(p.pageId);
        }
      } else if (next.has(page.pageId)) {
        next.delete(page.pageId);
      } else {
        next.add(page.pageId);
      }
      return next;
    });
  };

  const selectPeople = (list: PageTranslationStatusDto[]) =>
    setSelected(new Set(list.filter((p) => !isLocked(p)).map((p) => p.pageId)));

  if (pagesQuery.isLoading) {
    return <p className='text-xs text-studio-ink-subtle'>{t('translationEdition.loading')}</p>;
  }
  if (pagesQuery.isError) {
    return (
      <Alert
        className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        tone='danger'
        action={
          <Button size='sm' variant='secondary' onClick={() => void pagesQuery.refetch()}>
            {t('translationEdition.pages.retry')}
          </Button>
        }
      >
        {t('translationEdition.pages.loadError')}
      </Alert>
    );
  }
  if (pages.length === 0) {
    return (
      <p className='text-xs text-studio-ink-subtle'>{t('translationEdition.pages.noPages')}</p>
    );
  }

  const lockedCount = pages.filter(isLocked).length;
  const approvedCount = pages.filter((page) => page.status === 'Approved').length;

  return (
    <section
      className='space-y-3 [&_button]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
      data-testid='edition-page-assignment'
    >
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums'>
        {approvedCount > 0 && (
          <strong>
            {t('producerTranslation.progress', {
              approved: approvedCount,
              pages: pages.length,
              percent: Math.round((approvedCount / pages.length) * 100),
            })}
          </strong>
        )}
        {Object.entries(STATE_TONE).map(([status, tone]) => {
          const count = pages.filter((page) => page.status === status).length;
          return count && status !== 'Approved' ? (
            <StatusText key={status} tone={tone}>
              {t(`producerTranslation.pageStates.${status}`)} {count}
            </StatusText>
          ) : null;
        })}
      </div>
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        <h3 className='flex items-center gap-1.5 text-sm font-bold text-studio-ink'>
          <Users className='h-4 w-4 text-studio-ink-subtle' aria-hidden='true' />
          {t('translationEdition.pages.title')}
        </h3>
        <p className='text-xs text-studio-ink-subtle'>
          {t('translationEdition.pages.hint', { lead: leadName ?? '—' })}
        </p>
      </div>

      <ul className='flex flex-wrap gap-2' aria-label={t('translationEdition.pages.peopleAria')}>
        {people.map(([userId, person]) => {
          const done = person.pages.filter((p) => p.status === 'Approved').length;
          return (
            <li key={userId || 'none'}>
              <button
                type='button'
                disabled={!canAssign}
                onClick={() => selectPeople(person.pages)}
                title={canAssign ? t('translationEdition.pages.selectPersonHint') : undefined}
                data-testid={`edition-person-${userId || 'none'}`}
                className='inline-flex items-center gap-1.5 focus-ring min-h-10 max-w-full flex-wrap border border-studio-line-soft bg-studio-paper-pure px-3 py-1 text-xs text-studio-ink-muted enabled:cursor-pointer enabled:hover:border-studio-accent-border disabled:cursor-default'
              >
                <UserRound className='h-3.5 w-3.5 text-studio-ink-subtle' aria-hidden='true' />
                <span className='font-semibold text-studio-ink'>{person.name}</span>
                {person.isLead && (
                  <span className='text-studio-ink-subtle'>
                    · {t('translationEdition.pages.lead')}
                  </span>
                )}
                <span className='text-studio-ink-subtle'>
                  ·{' '}
                  {t('translationEdition.pages.personPages', {
                    pages: formatPageRanges(
                      person.pages.map((p) => p.pageNumber),
                      '',
                    ),
                  })}
                </span>
                {done > 0 && (
                  <span className='font-mono text-studio-ink-subtle'>
                    {done}/{person.pages.length}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <ul
        className='divide-y divide-studio-line-soft border-y border-studio-line'
        aria-label={t('translationEdition.pages.gridAria')}
      >
        {pages.map((p, index) => {
          const locked = isLocked(p);
          const isSelected = selected.has(p.pageId);
          return (
            <li key={p.pageId}>
              <button
                type='button'
                aria-pressed={canAssign ? isSelected : undefined}
                disabled={!canAssign || locked || assign.isPending}
                onClick={(e) => toggle(index, e.shiftKey)}
                data-testid={`edition-page-tile-${p.pageNumber}`}
                title={locked ? t('translationEdition.pages.lockedHint') : undefined}
                className={cn(
                  'focus-ring grid min-h-11 w-full grid-cols-[5rem_minmax(0,1fr)_auto] items-center gap-2 border-l-2 bg-studio-paper-pure px-2.5 py-2 text-left text-xs',
                  isSelected ? 'border-studio-accent bg-studio-accent-soft' : 'border-transparent',
                  canAssign && !locked && 'cursor-pointer hover:border-studio-accent-border',
                  locked && 'bg-studio-hover',
                )}
              >
                <span className='flex items-center justify-between gap-1'>
                  <span className='font-bold text-studio-ink'>
                    {t('translationEdition.pages.pageLabel', { n: p.pageNumber })}
                  </span>
                  {locked && (
                    <Lock className='h-3.5 w-3.5 text-studio-ink-subtle' aria-hidden='true' />
                  )}
                </span>
                <span className='truncate text-studio-ink-muted'>
                  {p.assigneeName ?? t('translationEdition.pages.unassigned')}
                </span>
                <StatusText tone={STATE_TONE[p.status]}>
                  {t(`translationEdition.pages.state.${p.status}`)}
                </StatusText>
              </button>
            </li>
          );
        })}
      </ul>

      {canAssign && lockedCount > 0 && (
        <p className='text-xs text-studio-ink-subtle'>
          {t('translationEdition.pages.lockedNote', { n: lockedCount })}
        </p>
      )}

      {canAssign && selected.size > 0 && (
        <div
          className='flex flex-wrap items-center gap-2 border-t border-studio-ink px-3 py-2'
          data-testid='edition-page-assign-bar'
        >
          <span className='text-xs font-semibold text-studio-ink'>
            {t('translationEdition.pages.selected', { n: selected.size })}
          </span>
          <MemberSelect
            aria-label={t('translationEdition.pages.assigneeLabel')}
            data-testid='edition-page-assignee-select'
            size='sm'
            className='w-auto min-w-0 max-w-full sm:min-w-44 rounded-none max-sm:min-h-10'
            value={assigneeId}
            onChange={setAssigneeId}
            members={letterers}
            loading={membersQuery.isLoading}
            loadingLabel={t('translationEdition.loading')}
            placeholder={t('translationEdition.assigneePlaceholder')}
          />
          <Button
            size='sm'
            variant='secondary'
            disabled={!assigneeId || assign.isPending}
            loading={assign.isPending}
            onClick={() => assign.mutate(assigneeId)}
            data-testid='edition-page-assign-confirm'
          >
            {t('translationEdition.pages.assignBtn', { n: selected.size })}
          </Button>
          <Button
            size='sm'
            variant='ghost'
            disabled={assign.isPending}
            onClick={() => assign.mutate(null)}
            leadingIcon={<RotateCcw aria-hidden='true' />}
          >
            {t('translationEdition.pages.toLeadBtn')}
          </Button>
          <Button size='sm' variant='ghost' onClick={() => setSelected(new Set())}>
            {t('translationEdition.pages.clear')}
          </Button>
        </div>
      )}
      {membersQuery.isError && canAssign && (
        <p className='text-xs text-studio-danger'>{t('translationEdition.pages.membersError')}</p>
      )}
    </section>
  );
};
