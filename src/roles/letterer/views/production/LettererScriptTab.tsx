import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { chapterService, type ChapterDto, type ScriptVersionRow } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { elementService } from '@/services/element.service';
import type { TaskGridDto } from '@/types';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { classifyLetterTask } from '@/roles/letterer/lib/letterPageState';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';

type ScriptFilter = 'all' | 'art' | 'txt';
type LineKind = 'art' | 'sfx' | 'narration' | 'dialogue';
type PageProgress = 'done' | 'doing' | 'todo' | 'none';

const PROGRESS_TONE: Record<PageProgress, DashboardTone> = {
  done: 'ok',
  doing: 'doing',
  todo: 'todo',
  none: 'muted',
};

const lineKind = (row: ScriptVersionRow): LineKind | null => {
  switch (row.type) {
    case 'panel':
      return row.text?.trim() ? 'art' : null;
    case 'Action':
      return 'art';
    case 'Sfx':
      return 'sfx';
    case 'Narration':
      return 'narration';
    case 'Dialogue':
    case 'Thought':
      return 'dialogue';
    default:
      return null;
  }
};

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

export interface LettererScriptTabProps {
  chapter: ChapterDto;
  phase: ChapterProductionPhase;
  workspaceId: string;
  seriesId: string;
  taskGrid: TaskGridDto | null;
  currentUserId?: string;
  letterStageIds: string[];
}

/** L07 · Tab "Kịch bản" (chỉ xem) theo trang. */
export const LettererScriptTab: React.FC<LettererScriptTabProps> = ({
  chapter,
  phase,
  workspaceId,
  seriesId,
  taskGrid,
  currentUserId,
  letterStageIds,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isProduction = phase === 'production';

  const scriptQuery = useQuery({
    queryKey: ['script-working-copy', chapter.id],
    queryFn: () => chapterService.getScriptWorkingCopy(chapter.id),
  });
  const castQuery = useQuery({
    queryKey: ['chapter-cast', chapter.id],
    queryFn: () => chapterCastService.getChapterCast(chapter.id),
  });

  const rows = useMemo(() => scriptQuery.data?.rows ?? [], [scriptQuery.data]);
  const pageNumbers = useMemo(() => {
    const set = new Set<number>();
    for (const r of rows) if (r.page > 0) set.add(r.page);
    for (const p of taskGrid?.pages ?? []) set.add(p.pageNumber);
    return [...set].sort((a, b) => a - b);
  }, [rows, taskGrid?.pages]);

  const rawPage = Number(searchParams.get('page'));
  const page = pageNumbers.includes(rawPage) ? rawPage : (pageNumbers[0] ?? 1);
  const rawFilter = searchParams.get('f');
  const filter: ScriptFilter = rawFilter === 'art' || rawFilter === 'txt' ? rawFilter : 'all';

  const pageId = taskGrid?.pages.find((p) => p.pageNumber === page)?.id ?? null;
  const canOpenLetterDesk =
    isProduction &&
    Boolean(pageId && currentUserId) &&
    (taskGrid?.tasks ?? []).some((task) => {
      if (
        task.pageId !== pageId ||
        task.assigneeUserId !== currentUserId ||
        !letterStageIds.includes(task.pipelineStageId)
      )
        return false;
      const state = classifyLetterTask(task);
      return state !== null && state !== 'locked';
    });
  const snapshotQuery = useQuery({
    queryKey: ['page-snapshot', pageId],
    queryFn: () => elementService.fetchPageSnapshot(pageId ?? ''),
    enabled: isProduction && Boolean(pageId),
  });
  const placedLineIds = useMemo(
    () =>
      new Set(
        (snapshotQuery.data?.elements ?? [])
          .map((el) => el.scriptLineId)
          .filter((id): id is string => Boolean(id)),
      ),
    [snapshotQuery.data],
  );

  const progressByPage = useMemo(() => {
    const map = new Map<number, PageProgress>();
    const numberById = new Map((taskGrid?.pages ?? []).map((p) => [p.id, p.pageNumber]));
    const statuses = new Map<number, string[]>();
    for (const task of taskGrid?.tasks ?? []) {
      if (!task.pageId || task.status === 'Cancelled') continue;
      const n = numberById.get(task.pageId);
      if (n == null) continue;
      statuses.set(n, [...(statuses.get(n) ?? []), task.status]);
    }
    for (const n of pageNumbers) {
      const list = statuses.get(n);
      if (!list || list.length === 0) map.set(n, 'none');
      else if (list.every((s) => s === 'Approved')) map.set(n, 'done');
      else if (list.some((s) => s !== 'Unassigned' && s !== 'Assigned')) map.set(n, 'doing');
      else map.set(n, 'todo');
    }
    return map;
  }, [taskGrid, pageNumbers]);

  const panels = useMemo(() => {
    const groups = new Map<number, Array<{ row: ScriptVersionRow; kind: LineKind }>>();
    for (const row of rows) {
      if (row.page !== page) continue;
      const kind = lineKind(row);
      if (!kind) continue;
      const list = groups.get(row.panel) ?? [];
      list.push({ row, kind });
      groups.set(row.panel, list);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [rows, page]);

  const visiblePanels = panels
    .map(([panelNumber, items]) => ({
      panelNumber,
      items: items.filter(
        ({ kind }) => filter === 'all' || (filter === 'art' ? kind === 'art' : kind !== 'art'),
      ),
    }))
    .filter(({ items }) => items.length > 0);

  const pageStats = useMemo(() => {
    let lines = 0;
    let sfx = 0;
    for (const [, items] of panels) {
      for (const item of items) {
        if (item.kind === 'sfx') sfx += 1;
        else if (item.kind !== 'art') lines += 1;
      }
    }
    return { panels: panels.length, lines, sfx };
  }, [panels]);

  const pageCast = useMemo(() => {
    const entities = castQuery.data?.entities ?? [];
    const onPage = entities.filter((e) => e.mentions.some((m) => m.pageNumber === page));
    return {
      characters: onPage.filter((e) => toCategoryKey(e.category) === 'char'),
      related: onPage.filter((e) => toCategoryKey(e.category) !== 'char'),
    };
  }, [castQuery.data, page]);

  const setParam = (key: string, value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );

  if (scriptQuery.isLoading) {
    return (
      <div className='space-y-3'>
        <Skeleton className='h-9 w-full rounded-lg' />
        <div className='grid grid-cols-1 gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_320px]'>
          <Skeleton className='h-72 w-full rounded-xl' />
          <Skeleton className='h-72 w-full rounded-xl' />
        </div>
      </div>
    );
  }

  if (scriptQuery.isError) {
    return (
      <Alert
        tone='danger'
        title={t('production.lettererScript.error', 'Không tải được kịch bản')}
        action={
          <Button size='sm' variant='secondary' onClick={() => void scriptQuery.refetch()}>
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      >
        {errorText(scriptQuery.error)}
      </Alert>
    );
  }

  if (pageNumbers.length === 0) {
    return <EmptyState title={t('production.lettererScript.empty', 'Chương chưa có kịch bản.')} />;
  }

  const progressLabel: Record<PageProgress, string> = {
    done: t('production.lettererScript.progress.done', 'Xong mọi công đoạn'),
    doing: t('production.lettererScript.progress.doing', 'Đang làm'),
    todo: t('production.lettererScript.progress.todo', 'Chưa bắt đầu'),
    none: t('production.lettererScript.progress.none', 'Chưa sản xuất'),
  };
  const kindLabel: Record<LineKind, string> = {
    art: t('production.lettererScript.kind.art', 'Vẽ'),
    sfx: t('production.lettererScript.kind.sfx', 'SFX'),
    narration: t('production.lettererScript.kind.narration', 'Dẫn'),
    dialogue: t('production.lettererScript.kind.dialogue', 'Thoại'),
  };
  const pageIndex = pageNumbers.indexOf(page);
  const prevPage = pageIndex > 0 ? pageNumbers[pageIndex - 1] : null;
  const nextPage = pageIndex < pageNumbers.length - 1 ? pageNumbers[pageIndex + 1] : null;

  return (
    <div className='space-y-3'>
      <div
        className='flex flex-wrap gap-1.5'
        role='group'
        aria-label={t('production.lettererScript.pagesAria', 'Trang của chương')}
      >
        {pageNumbers.map((n) => {
          const progress = progressByPage.get(n) ?? 'none';
          const title = t(
            'production.lettererScript.pageTitle',
            { page: n, state: progressLabel[progress] },
            `Trang ${n} · ${progressLabel[progress]}`,
          );
          return (
            <button
              key={n}
              type='button'
              title={title}
              aria-label={title}
              aria-pressed={n === page}
              onClick={() => setParam('page', String(n))}
              className={cn(
                'flex min-h-10 w-10 flex-col items-center gap-1 rounded-md border bg-studio-paper-pure px-1 py-1 text-xs font-semibold text-studio-ink',
                n === page
                  ? 'border-orange-500'
                  : 'border-studio-line-soft/80 hover:border-studio-line',
              )}
            >
              {n}
              <span
                className={cn('h-1 w-full rounded-full', toneTokens[PROGRESS_TONE[progress]].dot)}
                aria-hidden='true'
              />
            </button>
          );
        })}
      </div>

      <div className='grid grid-cols-1 items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_320px]'>
        <section className='space-y-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
          <div className='flex flex-wrap items-start justify-between gap-2'>
            <div>
              <h3 className='text-sm font-bold text-studio-ink'>
                {t('production.lettererScript.pageHeading', { page }, `Trang ${page}`)}
              </h3>
              <p className='text-xs text-studio-ink-subtle'>
                {t(
                  'production.lettererScript.pageStats',
                  { panels: pageStats.panels, lines: pageStats.lines, sfx: pageStats.sfx },
                  `${pageStats.panels} khung · ${pageStats.lines} lời thoại · ${pageStats.sfx} SFX`,
                )}
              </p>
            </div>
            <SegTabs
              className='flex-wrap overflow-x-visible'
              aria-label={t('production.lettererScript.filterAria', 'Lọc dòng kịch bản')}
              value={filter}
              onChange={(id) => setParam('f', id)}
              items={[
                { id: 'all', label: t('production.lettererScript.filter.all', 'Tất cả') },
                { id: 'art', label: t('production.lettererScript.filter.art', 'Mô tả để vẽ') },
                { id: 'txt', label: t('production.lettererScript.filter.txt', 'Thoại & SFX') },
              ]}
            />
          </div>

          {isProduction && snapshotQuery.isError && (
            <Alert
              tone='warning'
              title={t(
                'production.lettererScript.snapshotError',
                'Không tải được bóng đã đặt trên trang',
              )}
              action={
                <Button size='sm' variant='secondary' onClick={() => void snapshotQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          )}

          {visiblePanels.length === 0 ? (
            <p className='text-xs text-studio-ink-subtle'>
              {panels.length > 0
                ? t('production.lettererScript.emptyFilter')
                : t('production.lettererScript.emptyPage', 'Trang này chưa có dòng kịch bản.')}
            </p>
          ) : (
            <div className='space-y-3'>
              {visiblePanels.map(({ panelNumber, items }) => (
                <div key={panelNumber} className='space-y-1.5'>
                  <h4 className='text-xs font-bold uppercase tracking-wide text-studio-ink-subtle'>
                    {t(
                      'production.lettererScript.panel',
                      { n: panelNumber },
                      `Khung ${panelNumber}`,
                    )}
                  </h4>
                  <ul className='space-y-1'>
                    {items.map(({ row, kind }) => {
                      const lineId = rowLineId(row);
                      const isPlaced = lineId ? placedLineIds.has(lineId) : false;
                      return (
                        <li
                          key={row.key}
                          className='flex items-start gap-2 text-xs text-studio-ink'
                        >
                          <span
                            className={cn(
                              'mt-0.5 shrink-0 rounded border px-1.5 font-semibold',
                              kind === 'art'
                                ? toneTokens.muted.chip
                                : kind === 'sfx'
                                  ? toneTokens.brand.chip
                                  : toneTokens.todo.chip,
                            )}
                          >
                            {kindLabel[kind]}
                          </span>
                          <span
                            className={cn(
                              'min-w-0 flex-1',
                              kind === 'art' && 'italic text-studio-ink-muted',
                              kind === 'sfx' && 'font-bold',
                            )}
                          >
                            {kind === 'dialogue' && row.label && (
                              <strong className='font-semibold'>{row.label}: </strong>
                            )}
                            {row.text}
                          </span>
                          {kind === 'sfx' &&
                            isProduction &&
                            !snapshotQuery.isLoading &&
                            !snapshotQuery.isError &&
                            pageId && (
                              <span
                                className={cn(
                                  'shrink-0',
                                  isPlaced ? toneTokens.ok.text : 'text-studio-ink-subtle',
                                )}
                              >
                                {isPlaced
                                  ? t('production.lettererScript.placed', '✓ đã đặt trên trang')
                                  : t('production.lettererScript.notPlaced', 'chưa đặt')}
                              </span>
                            )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className='flex flex-wrap items-center justify-between gap-2 border-t border-studio-line-soft/80 pt-3'>
            <Button
              size='sm'
              variant='ghost'
              disabled={prevPage == null}
              leadingIcon={<ChevronLeft className='size-4' aria-hidden='true' />}
              onClick={() => prevPage != null && setParam('page', String(prevPage))}
            >
              {prevPage != null
                ? t(
                    'production.lettererScript.pageHeading',
                    { page: prevPage },
                    `Trang ${prevPage}`,
                  )
                : t('production.lettererScript.prev', 'Trang trước')}
            </Button>
            {canOpenLetterDesk && (
              <Button
                size='sm'
                variant='primary'
                onClick={() =>
                  navigate(
                    buildLettererDeskUrl(workspaceId, seriesId, {
                      chapterId: chapter.id,
                      page,
                      from: 'script',
                    }),
                  )
                }
              >
                {t('production.lettererScript.letterPage', { page }, `Đặt chữ trang ${page}`)}
              </Button>
            )}
            <Button
              size='sm'
              variant='ghost'
              disabled={nextPage == null}
              trailingIcon={<ChevronRight className='size-4' aria-hidden='true' />}
              onClick={() => nextPage != null && setParam('page', String(nextPage))}
            >
              {nextPage != null
                ? t(
                    'production.lettererScript.pageHeading',
                    { page: nextPage },
                    `Trang ${nextPage}`,
                  )
                : t('production.lettererScript.next', 'Trang sau')}
            </Button>
          </div>
        </section>

        <section className='space-y-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
          <h3 className='text-sm font-bold text-studio-ink'>
            {t(
              'production.lettererScript.castTitle',
              { page },
              `Nhân vật & tham chiếu · trang ${page}`,
            )}
          </h3>
          {castQuery.isLoading ? (
            <div className='space-y-2'>
              <Skeleton className='h-10 w-full rounded-lg' />
              <Skeleton className='h-10 w-full rounded-lg' />
            </div>
          ) : castQuery.isError ? (
            <Alert
              tone='danger'
              title={t('production.lettererScript.castError', 'Không tải được nhân vật của chương')}
              action={
                <Button size='sm' variant='secondary' onClick={() => void castQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          ) : pageCast.characters.length === 0 && pageCast.related.length === 0 ? (
            <p className='text-xs text-studio-ink-subtle'>
              {t('production.lettererScript.noCast', 'Trang này không nhắc tới mục Bible nào.')}
            </p>
          ) : (
            <>
              <ul className='space-y-2'>
                {pageCast.characters.map((entity) => {
                  const canon = Boolean(
                    entity.isCanonLocked || entity.boundRevision?.isCanonLocked,
                  );
                  return (
                    <li
                      key={entity.bibleEntryId}
                      className='rounded-lg border border-studio-line-soft/80 p-2.5 text-xs'
                    >
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span className='font-semibold text-studio-ink'>{entity.name}</span>
                        {entity.boundRevision?.variantLabel && (
                          <span className='text-studio-ink-subtle'>
                            {entity.boundRevision.variantLabel}
                          </span>
                        )}
                        {entity.isStub ? (
                          <span
                            className={cn(
                              'rounded-full border px-1.5 font-semibold',
                              toneTokens.bad.chip,
                            )}
                            title={t(
                              'production.lettererScript.notInBible',
                              'Chưa có trong Series Bible',
                            )}
                          >
                            !
                          </span>
                        ) : (
                          !canon && (
                            <span
                              className={cn('rounded-full border px-1.5', toneTokens.warn.chip)}
                            >
                              {t('production.lettererScript.pendingCanon', 'chờ duyệt')}
                            </span>
                          )
                        )}
                      </div>
                      {entity.boundRevision?.summary && (
                        <p className='mt-1 text-studio-ink-muted'>{entity.boundRevision.summary}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {pageCast.related.length > 0 && (
                <div className='space-y-1.5'>
                  <p className='text-xs font-semibold text-studio-ink-muted'>
                    {t('production.lettererScript.relatedBible', 'Bible liên quan')}
                  </p>
                  <div className='flex flex-wrap gap-1.5'>
                    {pageCast.related.map((entity) => (
                      <span
                        key={entity.bibleEntryId}
                        title={entity.boundRevision?.summary ?? entity.code}
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-xs',
                          toneTokens.todo.chip,
                        )}
                      >
                        {entity.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
