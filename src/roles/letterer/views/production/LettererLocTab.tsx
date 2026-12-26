import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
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
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { useToast } from '@/shared/context/ToastContext';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';

const PAGE_STATE_TONE: Record<PageTranslationStatus, StatusTextTone> = {
  Approved: 'done',
  Submitted: 'waiting',
  ReworkRequired: 'rework',
  InProgress: 'todo',
  NotStarted: 'todo',
};
const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

interface EditionRowProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  languageCode: string;
  edition: ChapterEditionDto | null;
  task: EditionTaskDto;
}

const EditionRow: React.FC<EditionRowProps> = ({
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
  const tone =
    status === 'Draft'
      ? lastReviewComment
        ? 'rework'
        : 'todo'
      : status === 'InReview'
        ? 'waiting'
        : 'done';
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
    <article className='px-4 py-3 space-y-2'>
      <header className='flex flex-wrap items-center gap-3'>
        <strong className='text-sm text-studio-ink'>{getLanguageName(languageCode, lang)}</strong>
        <StatusText tone={tone}>{statusLabel}</StatusText>
        <div className='sm:ml-auto'>
          <Button size='sm' variant='secondary' onClick={() => navigate(deskUrl(nextPage))}>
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
        </div>
      </header>
      {(task.isLead || task.myPageNumbers.length > 0) && (
        <p className='flex flex-wrap items-center gap-x-2 text-xs text-studio-ink-muted'>
          {task.isLead && (
            <span className='font-semibold text-studio-ink'>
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
          <Skeleton className='h-2.5 w-full rounded-none' />
          <Skeleton className='h-4 w-3/4 rounded-none' />
        </div>
      ) : isBackendMissing ? (
        <Alert
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          tone='warning'
          title={t(
            'production.lettererLoc.backendMissing',
            'Chức năng nộp theo trang cần backend mới',
          )}
        />
      ) : isNotOpened ? (
        <Alert
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          tone='info'
          title={t('production.lettererLoc.notOpened', 'Ấn bản chưa được Producer mở.')}
        />
      ) : pagesQuery.isError ? (
        <Alert
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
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
          <ul className='max-h-64 divide-y divide-studio-line-soft overflow-y-auto'>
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
                  className='flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs hover:bg-studio-hover'
                >
                  <span className='min-w-0'>
                    <button
                      type='button'
                      className='focus-ring min-h-10 px-1 py-0.5 font-semibold text-studio-ink underline decoration-studio-line underline-offset-4 hover:text-studio-accent-text focus-visible:outline-studio-accent'
                      onClick={() => navigate(deskUrl(p.pageNumber))}
                    >
                      {t(
                        'production.lettererLoc.pageLabel',
                        { page: p.pageNumber },
                        `Trang ${p.pageNumber}`,
                      )}
                    </button>{' '}
                    {p.totalBalloons > 0 && (
                      <span className='text-studio-ink-subtle tabular-nums'>
                        {p.translatedBalloons}/{p.totalBalloons}
                      </span>
                    )}
                    {canSubmit && block && (
                      <span className='block text-studio-ink-muted'>{block}</span>
                    )}
                    {canSubmit && !block && p.hasHardOverflow && (
                      <span className='block text-studio-warning'>
                        {t('production.lettererLoc.blockOverflow', 'Còn bóng lố chữ')}
                      </span>
                    )}
                    {p.status === 'ReworkRequired' && p.reviewNote && (
                      <span className='block break-words text-studio-danger' title={p.reviewNote}>
                        {p.reviewNote}
                      </span>
                    )}
                  </span>
                  <span className='flex shrink-0 items-center gap-1.5'>
                    <StatusText
                      tone={
                        (status !== 'Draft' || !task.myPageNumbers.includes(p.pageNumber)) &&
                        PAGE_STATE_TONE[p.status] === 'todo'
                          ? 'waiting'
                          : PAGE_STATE_TONE[p.status]
                      }
                    >
                      {pageStateLabel[p.status]}
                    </StatusText>{' '}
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
          <p className='mt-1 whitespace-pre-line'>{lastReviewComment}</p>
        </div>
      )}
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
      <p className='py-2 text-sm text-studio-ink-muted'>
        {t('production.lettererLoc.emptyTitle', { n: chapter.chapterNumber })}
      </p>
    );
  }

  if (editionsQuery.isLoading) {
    return (
      <div className='divide-y divide-studio-line-soft border border-studio-ink bg-studio-paper-pure [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'>
        {myEditionTasks.map((task) => (
          <Skeleton key={task.editionId} className='h-16 w-full rounded-none' />
        ))}
      </div>
    );
  }

  const editions = editionsQuery.data ?? [];

  return (
    <div className='space-y-3'>
      {editionsQuery.isError && (
        <Alert
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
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
      <div className='divide-y divide-studio-line-soft border border-studio-ink bg-studio-paper-pure [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'>
        {myEditionTasks.map((task) => (
          <EditionRow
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
