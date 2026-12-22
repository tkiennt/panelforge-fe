import React, { useMemo, useState } from 'react';
import { Languages } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import {
  chapterEditionService,
  EditionApiError,
  type ChapterEditionDto,
  type EditionTaskDto,
  type PageTranslationStatus,
  type PageTranslationStatusDto,
} from '@/services/chapter-edition.service';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import {
  getLangToken,
  getLanguageName,
  toneTokens,
  type DashboardTone,
} from '@/shared/ui/dashboard/statusTokens';
import { useToast } from '@/shared/context/ToastContext';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';

const PAGE_STATE_ORDER: PageTranslationStatus[] = [
  'Approved',
  'Submitted',
  'ReworkRequired',
  'InProgress',
  'NotStarted',
];

const PAGE_STATE_TONE: Record<PageTranslationStatus, DashboardTone> = {
  Approved: 'ok',
  Submitted: 'warn',
  ReworkRequired: 'bad',
  InProgress: 'doing',
  NotStarted: 'todo',
};

const editionTone = (edition: Pick<ChapterEditionDto, 'status' | 'lastReviewComment'>) => {
  if (edition.status === 'Draft') return edition.lastReviewComment ? 'bad' : 'doing';
  if (edition.status === 'InReview') return 'warn';
  return 'ok';
};

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

interface EditionCardProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  languageCode: string;
  edition: ChapterEditionDto | null;
  task: EditionTaskDto;
}

const EditionCard: React.FC<EditionCardProps> = ({
  chapter,
  workspaceId,
  seriesId,
  languageCode,
  edition,
  task,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busyPageId, setBusyPageId] = useState<string | null>(null);

  const pagesKey = ['edition-pages', chapter.id, languageCode];
  const pagesQuery = useQuery({
    queryKey: pagesKey,
    queryFn: () => chapterEditionService.getEditionPages(chapter.id, languageCode),
    retry: (count, err) =>
      !(err instanceof EditionApiError && (err.status === 404 || err.status === 409)) && count < 2,
  });
  const pages = useMemo(
    () => [...(pagesQuery.data ?? [])].sort((a, b) => a.pageNumber - b.pageNumber),
    [pagesQuery.data],
  );

  const status = edition?.status ?? task.status;
  const lastReviewComment = edition?.lastReviewComment ?? task.lastReviewComment;
  const tone = editionTone({ status, lastReviewComment });
  const statusLabel =
    status === 'Draft'
      ? lastReviewComment
        ? t('production.lettererLoc.status.rework', 'Editor yêu cầu sửa')
        : t('production.lettererLoc.status.draft', 'Đang dịch')
      : status === 'InReview'
        ? t('production.lettererLoc.status.inReview', 'Chờ Editor duyệt')
        : status === 'Published'
          ? t('production.lettererLoc.status.published', 'Đã phát hành')
          : t('production.lettererLoc.status.approved', 'Đã duyệt · chờ phát hành');

  const pageStateLabel: Record<PageTranslationStatus, string> = {
    Approved: t('production.lettererLoc.pageState.approved', 'Đã duyệt'),
    Submitted: t('production.lettererLoc.pageState.submitted', 'Chờ duyệt'),
    ReworkRequired: t('production.lettererLoc.pageState.rework', 'Cần sửa'),
    InProgress: t('production.lettererLoc.pageState.inProgress', 'Đang dịch'),
    NotStarted: t('production.lettererLoc.pageState.notStarted', 'Chưa dịch'),
  };

  const counts = useMemo(() => {
    const map = new Map<PageTranslationStatus, number>(PAGE_STATE_ORDER.map((s) => [s, 0]));
    for (const p of pages) map.set(p.status, (map.get(p.status) ?? 0) + 1);
    return map;
  }, [pages]);

  const nextPage =
    pages.find((p) => p.status === 'ReworkRequired')?.pageNumber ??
    pages.find((p) => p.status === 'InProgress')?.pageNumber ??
    pages.find((p) => p.status === 'NotStarted')?.pageNumber ??
    pages[0]?.pageNumber;
  const deskUrl = (page?: number | null) =>
    buildLettererDeskUrl(workspaceId, seriesId, {
      chapterId: chapter.id,
      page,
      lang: languageCode,
    });

  const submitBlockReason = (p: PageTranslationStatusDto): string | null => {
    if (p.translatedBalloons < p.totalBalloons)
      return t(
        'production.lettererLoc.blockUntranslated',
        { n: p.totalBalloons - p.translatedBalloons },
        `Còn ${p.totalBalloons - p.translatedBalloons} câu chưa dịch`,
      );
    return null;
  };

  const runPageAction = async (page: PageTranslationStatusDto, action: 'submit' | 'recall') => {
    setBusyPageId(page.pageId);
    try {
      if (action === 'submit') {
        await chapterEditionService.submitEditionPage(chapter.id, languageCode, page.pageId);
        toast.success(
          t(
            'production.lettererLoc.submitted',
            { page: page.pageNumber },
            `Đã nộp trang ${page.pageNumber}`,
          ),
        );
      } else {
        await chapterEditionService.recallEditionPage(chapter.id, languageCode, page.pageId);
        toast.success(
          t(
            'production.lettererLoc.recalled',
            { page: page.pageNumber },
            `Đã rút lại trang ${page.pageNumber}`,
          ),
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pagesKey }),
        queryClient.invalidateQueries({ queryKey: ['chapter-editions', chapter.id] }),
        queryClient.invalidateQueries({ queryKey: ['letterer-edition-tasks'] }),
      ]);
    } catch (err) {
      toast.danger(
        t('production.lettererLoc.actionFailed', 'Không thực hiện được'),
        errorText(err),
      );
    } finally {
      setBusyPageId(null);
    }
  };

  const pagesError = pagesQuery.error;
  const isBackendMissing = pagesError instanceof EditionApiError && pagesError.status === 404;
  const isNotOpened = pagesError instanceof EditionApiError && pagesError.status === 409;

  return (
    <article className='flex flex-col gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <span className='flex min-w-0 items-center gap-2 text-sm font-bold text-studio-ink'>
          <span
            className={cn('size-3 shrink-0 rounded-sm', getLangToken(languageCode).colorClass)}
            aria-hidden='true'
          />
          <span className='truncate'>{getLanguageName(languageCode, lang)}</span>
        </span>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold',
            toneTokens[tone].chip,
          )}
        >
          {statusLabel}
        </span>
      </header>

      {(task.isLead || task.myPageNumbers.length > 0) && (
        <p className='flex flex-wrap items-center gap-x-2 text-xs text-studio-ink-muted'>
          {task.isLead && (
            <span className='rounded-full border border-studio-accent-border bg-studio-accent-soft px-2 font-semibold text-studio-accent-text'>
              {t('production.lettererLoc.leadAssignee')}
            </span>
          )}
          <span>
            {task.myPageNumbers.length > 0
              ? t('production.lettererLoc.myPages', {
                  pages: formatPageRanges(task.myPageNumbers, ''),
                })
              : t('production.lettererLoc.allReassigned')}
          </span>
        </p>
      )}

      {pagesQuery.isLoading ? (
        <div className='space-y-2'>
          <Skeleton className='h-2.5 w-full rounded' />
          <Skeleton className='h-4 w-3/4 rounded' />
        </div>
      ) : isBackendMissing ? (
        <Alert
          tone='warning'
          title={t(
            'production.lettererLoc.backendMissing',
            'Chức năng nộp theo trang cần backend mới',
          )}
        />
      ) : isNotOpened ? (
        <Alert
          tone='info'
          title={t('production.lettererLoc.notOpened', 'Ấn bản chưa được Producer mở.')}
        />
      ) : pagesQuery.isError ? (
        <Alert
          tone='danger'
          title={t('production.lettererLoc.pagesError', 'Không tải được trạng thái theo trang')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void pagesQuery.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        >
          {errorText(pagesError)}
        </Alert>
      ) : pages.length > 0 ? (
        <div className='space-y-2'>
          <div className='flex h-2.5 w-full gap-0.5 overflow-hidden rounded bg-studio-hover'>
            {PAGE_STATE_ORDER.filter((s) => (counts.get(s) ?? 0) > 0).map((s) => (
              <span
                key={s}
                className={cn('h-full', toneTokens[PAGE_STATE_TONE[s]].dot)}
                style={{ width: `${((counts.get(s) ?? 0) / pages.length) * 100}%` }}
              />
            ))}
          </div>
          <p className='text-xs text-studio-ink-muted'>
            {PAGE_STATE_ORDER.filter((s) => (counts.get(s) ?? 0) > 0).map((s, idx) => (
              <React.Fragment key={s}>
                {idx > 0 && ' · '}
                <strong className='font-bold text-studio-ink'>{counts.get(s) ?? 0}</strong>{' '}
                {pageStateLabel[s]}
              </React.Fragment>
            ))}
          </p>
          <ul className='max-h-56 space-y-1 overflow-y-auto'>
            {pages.map((p) => {
              const block = submitBlockReason(p);
              const canSubmit =
                status === 'Draft' &&
                (p.status === 'NotStarted' ||
                  p.status === 'InProgress' ||
                  p.status === 'ReworkRequired');
              return (
                <li
                  key={p.pageId}
                  className='flex flex-wrap items-start justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs hover:bg-studio-hover'
                >
                  <span className='min-w-0'>
                    <button
                      type='button'
                      className='rounded px-1 py-0.5 font-semibold text-studio-ink underline decoration-studio-line underline-offset-4 hover:text-studio-accent-text focus-visible:outline-studio-accent'
                      onClick={() => navigate(deskUrl(p.pageNumber))}
                    >
                      {t(
                        'production.lettererLoc.pageLabel',
                        { page: p.pageNumber },
                        `Trang ${p.pageNumber}`,
                      )}
                    </button>{' '}
                    <span className='text-studio-ink-subtle tabular-nums'>
                      {p.translatedBalloons}/{p.totalBalloons}
                    </span>
                    {canSubmit && block && (
                      <span className='block text-studio-ink-muted'>{block}</span>
                    )}
                    {canSubmit && !block && p.hasHardOverflow && (
                      <span className={cn('block', toneTokens.warn.text)}>
                        {t('production.lettererLoc.blockOverflow', 'Còn bóng lố chữ')}
                      </span>
                    )}
                    {p.status === 'ReworkRequired' && p.reviewNote && (
                      <span
                        className={cn('block break-words', toneTokens.bad.text)}
                        title={p.reviewNote}
                      >
                        {p.reviewNote}
                      </span>
                    )}
                  </span>
                  <span className='flex shrink-0 items-center gap-1.5'>
                    <span
                      className={cn(
                        'rounded-full border px-1.5 text-xs',
                        toneTokens[PAGE_STATE_TONE[p.status]].chip,
                      )}
                    >
                      {pageStateLabel[p.status]}
                    </span>
                    {canSubmit && (
                      <Button
                        size='sm'
                        variant='secondary'
                        disabled={Boolean(block) || busyPageId !== null}
                        title={block ?? undefined}
                        loading={busyPageId === p.pageId}
                        onClick={() => void runPageAction(p, 'submit')}
                      >
                        {t(
                          'production.lettererLoc.submitPage',
                          { page: p.pageNumber },
                          `Nộp trang ${p.pageNumber}`,
                        )}
                      </Button>
                    )}
                    {status === 'Draft' && p.status === 'Submitted' && (
                      <Button
                        size='sm'
                        variant='ghost'
                        disabled={busyPageId !== null}
                        loading={busyPageId === p.pageId}
                        onClick={() => void runPageAction(p, 'recall')}
                      >
                        {t('production.lettererLoc.recallPage', 'Rút lại')}
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {status === 'Draft' && lastReviewComment && (
        <div className='border-l-4 border-studio-danger/30 bg-studio-danger-soft px-3 py-2 text-xs text-studio-ink'>
          <p className={cn('font-semibold', toneTokens.bad.text)}>
            {t('production.lettererLoc.status.rework', 'Editor yêu cầu sửa')}
          </p>
          <p className='mt-1 whitespace-pre-line'>{lastReviewComment}</p>
        </div>
      )}

      <Button
        className='mt-auto w-full'
        size='sm'
        variant={status === 'Draft' ? 'primary' : 'secondary'}
        onClick={() => navigate(deskUrl(nextPage))}
      >
        {status === 'Draft'
          ? nextPage != null
            ? t(
                'production.lettererLoc.openDeskAt',
                { page: nextPage },
                `Mở bàn dịch · Trang ${nextPage}`,
              )
            : t('production.lettererLoc.openDesk', 'Mở bàn dịch')
          : t('production.lettererLoc.viewTranslation', 'Xem bản dịch')}
      </Button>
    </article>
  );
};

export interface LettererLocTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  /** Ấn bản được giao cho người xem ở chương này (quyết định 15). */
  myEditionTasks: EditionTaskDto[];
}

/** L06 · Tab "Bản dịch": chỉ ấn bản mình được giao, trạng thái và nộp/rút theo trang. */
export const LettererLocTab: React.FC<LettererLocTabProps> = ({
  chapter,
  workspaceId,
  seriesId,
  myEditionTasks,
}) => {
  const { t } = useTranslation();
  const editionsQuery = useQuery({
    queryKey: ['chapter-editions', chapter.id],
    queryFn: () => chapterEditionService.getChapterEditions(chapter.id),
    enabled: myEditionTasks.length > 0,
  });

  if (myEditionTasks.length === 0) {
    return (
      <EmptyState
        className='border-solid bg-studio-hover'
        icon={<Languages aria-hidden='true' />}
        title={t(
          'production.lettererLoc.emptyTitle',
          { n: chapter.chapterNumber },
          `Bạn chưa được giao bản dịch nào ở Ch.${chapter.chapterNumber}.`,
        )}
        description={t(
          'production.lettererLoc.emptyDesc',
          'Producer tạo bản dịch sau khi chốt chương.',
        )}
      />
    );
  }

  if (editionsQuery.isLoading) {
    return (
      <div className='grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-3'>
        {myEditionTasks.map((task) => (
          <Skeleton key={task.editionId} className='h-56 w-full rounded-xl' />
        ))}
      </div>
    );
  }

  const editions = editionsQuery.data ?? [];

  return (
    <div className='space-y-3'>
      {editionsQuery.isError && (
        <Alert
          tone='warning'
          title={t('production.lettererLoc.editionsError', 'Không tải được bản dịch của chương')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void editionsQuery.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        >
          {errorText(editionsQuery.error)}
        </Alert>
      )}
      <div className='grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-3'>
        {myEditionTasks.map((task) => (
          <EditionCard
            key={task.editionId}
            chapter={chapter}
            workspaceId={workspaceId}
            seriesId={seriesId}
            languageCode={task.languageCode}
            edition={
              editions.find((ed) => ed.id === task.editionId) ??
              editions.find((ed) => ed.languageCode === task.languageCode) ??
              null
            }
            task={task}
          />
        ))}
      </div>
    </div>
  );
};
