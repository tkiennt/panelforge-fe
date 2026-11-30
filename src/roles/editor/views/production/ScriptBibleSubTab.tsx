import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterCastDto, ChapterCastItemDto } from '@/services/chapterCast.service';
import type { SeriesBibleDto } from '@/services/bible.service';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
import { BibleEntryReviewPanel } from '@/roles/editor/views/series/BibleEntryReviewPanel';

type CategoryKey = 'char' | 'loc' | 'prop' | 'term' | 'style' | 'plot';

const CATEGORY_ORDER: CategoryKey[] = ['char', 'loc', 'prop', 'term', 'style', 'plot'];

const CATEGORY_BY_ENUM: Record<string, CategoryKey> = {
  character: 'char',
  location: 'loc',
  prop: 'prop',
  terminology: 'term',
  stylerule: 'style',
  plotfact: 'plot',
};

export const toCategoryKey = (category: string | number): CategoryKey =>
  CATEGORY_BY_ENUM[String(category).toLowerCase()] ?? 'term';

const isCanon = (item: ChapterCastItemDto) =>
  Boolean(item.isCanonLocked || item.boundRevision?.isCanonLocked);

export interface ScriptBibleSubTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
  cast: ChapterCastDto | null;
  isCastLoading: boolean;
  castError: unknown;
  onRetryCast: () => void;
  bible: SeriesBibleDto | null;
  isBibleLoading: boolean;
  bibleError: unknown;
  onRetryBible: () => void;
  /** Mục được chọn từ tên nhân vật trong kịch bản. */
  focusEntryId?: string | null;
}

export const ScriptBibleSubTab: React.FC<ScriptBibleSubTabProps> = ({
  chapter,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
  cast,
  isCastLoading,
  castError,
  onRetryCast,
  bible,
  isBibleLoading,
  bibleError,
  onRetryBible,
  focusEntryId,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const items = useMemo(() => (cast?.entities ?? []).filter((e) => !e.isCrowd), [cast]);
  const entryById = useMemo(() => new Map((bible?.entries ?? []).map((e) => [e.id, e])), [bible]);

  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, ChapterCastItemDto[]>();
    for (const key of CATEGORY_ORDER) map.set(key, []);
    for (const item of items) map.get(toCategoryKey(item.category))!.push(item);
    return map;
  }, [items]);

  const focusCategory = focusEntryId
    ? items.find((i) => i.bibleEntryId === focusEntryId)?.category
    : undefined;
  const [category, setCategory] = useState<CategoryKey>(
    focusCategory !== undefined ? toCategoryKey(focusCategory) : 'char',
  );
  const list = byCategory.get(category) ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(focusEntryId ?? null);

  useEffect(() => {
    if (focusEntryId) {
      const item = items.find((i) => i.bibleEntryId === focusEntryId);
      if (item) {
        setCategory(toCategoryKey(item.category));
        setSelectedId(focusEntryId);
      }
    }
  }, [focusEntryId, items]);

  const selected =
    list.find((i) => i.bibleEntryId === selectedId) ?? list.find((i) => !isCanon(i)) ?? list[0];

  if (isCastLoading || isBibleLoading) {
    return (
      <div className='grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr]'>
        <Skeleton className='h-48 w-full rounded-xl' />
        <Skeleton className='h-48 w-full rounded-xl' />
      </div>
    );
  }
  if (castError || bibleError) {
    return (
      <Alert
        tone='danger'
        title={
          castError
            ? t('production.scriptBible.castError', 'Không tải được nhân vật của chương')
            : t('production.scriptBible.bibleError', 'Không tải được Series Bible')
        }
        action={
          <Button size='sm' variant='secondary' onClick={castError ? onRetryCast : onRetryBible}>
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      />
    );
  }

  const categoryLabel = (key: CategoryKey) => t(`production.scriptBible.category.${key}`, key);

  return (
    <div className='space-y-3' data-testid='script-bible-subtab'>
      <SegTabs
        aria-label={t('production.scriptBible.categories', 'Loại mục Bible')}
        value={category}
        onChange={(id) => {
          setCategory(id as CategoryKey);
          setSelectedId(null);
        }}
        items={CATEGORY_ORDER.map((key) => {
          const entries = byCategory.get(key) ?? [];
          const pending = entries.filter((e) => !isCanon(e)).length;
          return {
            id: key,
            label: categoryLabel(key),
            count: (
              <span className='inline-flex items-center gap-1'>
                <span className='text-xs text-stone-500 dark:text-stone-400'>{entries.length}</span>
                {pending > 0 && (
                  <span className='rounded-full bg-amber-100 dark:bg-amber-950/40 px-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300'>
                    {pending}
                  </span>
                )}
              </span>
            ),
          };
        })}
      />

      {list.length === 0 ? (
        <EmptyState
          title={t(
            'production.scriptBible.emptyCategory',
            'Chương không dùng mục nào thuộc loại này',
          )}
        />
      ) : (
        <div className='grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr] items-start'>
          <ul className='space-y-1 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 p-2'>
            {list.map((item) => {
              const active = item.bibleEntryId === selected?.bibleEntryId;
              const canon = isCanon(item);
              return (
                <li key={item.bibleEntryId}>
                  <button
                    type='button'
                    aria-pressed={active}
                    onClick={() => setSelectedId(item.bibleEntryId)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs',
                      active
                        ? 'bg-orange-50 dark:bg-orange-950/30 text-stone-900 dark:text-stone-100'
                        : 'hover:bg-stone-50 dark:hover:bg-stone-800/50 text-stone-700 dark:text-stone-300',
                    )}
                  >
                    <span className='min-w-0'>
                      <span className='block truncate font-semibold'>{item.name}</span>
                      <span className='block text-stone-500 dark:text-stone-400'>
                        {t(
                          'production.scriptBible.mentions',
                          { count: item.mentions.length },
                          `${item.mentions.length} lời thoại`,
                        )}
                      </span>
                    </span>
                    {canon ? (
                      <Check
                        className='h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500'
                        aria-hidden='true'
                      />
                    ) : (
                      <span className='shrink-0 rounded-full bg-amber-100 dark:bg-amber-950/40 px-1.5 text-xs font-bold text-amber-800 dark:text-amber-300'>
                        !
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {selected && (
            <BibleEntryReviewPanel
              item={selected}
              entry={entryById.get(selected.bibleEntryId) ?? null}
              chapterNumber={chapter.chapterNumber}
              workspaceId={workspaceId}
              seriesId={seriesId}
              currentUserId={currentUserId}
              isEditor={isEditor}
              onDecided={async (message) => {
                toast.success(message);
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ['bible', seriesId] }),
                  queryClient.invalidateQueries({ queryKey: ['chapter-cast', chapter.id] }),
                  queryClient.invalidateQueries({ queryKey: ['chapter-readiness'] }),
                  queryClient.invalidateQueries({
                    queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
                  }),
                  queryClient.invalidateQueries({
                    queryKey: getSeriesReviewStatsQueryKey(seriesId),
                  }),
                ]);
              }}
              onError={(message) => toast.danger(t('common.error', 'Lỗi'), message)}
            />
          )}
        </div>
      )}
    </div>
  );
};
