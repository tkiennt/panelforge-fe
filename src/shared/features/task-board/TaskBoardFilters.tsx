import React, { useId } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import {
  QUICK_FLAGS,
  STATUS_LANE_TONE,
  STATUS_LANES,
  WHO_FILTERS,
  type BoardFilters,
  type BoardScope,
  type QuickFlag,
  type SelectOption,
  type StatusLane,
  type WhoFilter,
} from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';

export interface TaskBoardFiltersProps {
  scope: BoardScope;
  filters: BoardFilters;
  seriesOptions: SelectOption[];
  chapterOptions: SelectOption[];
  stageOptions: SelectOption[];
  assigneeOptions: SelectOption[];
  flagCounts: Record<QuickFlag, number> | null;
  canClear: boolean;
  onChange: (
    patch: Partial<Record<'series' | 'chapter' | 'stage' | 'assignee' | 'q', string>>,
  ) => void;
  onToggleFlag: (flag: QuickFlag) => void;
  onClear: () => void;
  /** Bảng nhúng trong màn một chương: chương đã khoá, cột đã là công đoạn. */
  hideChapterAndStage?: boolean;
  /** Bảng vai sáng tác: lọc người (của tôi/người khác/tất cả) và cờ riêng của vai sáng tác. */
  creator?: {
    flags: readonly QuickFlag[];
    onWho: (who: WhoFilter) => void;
  };
  /** Bật tắt làn trạng thái (đang làm, chờ duyệt, cần sửa...). Không truyền thì ẩn nhóm lọc. */
  status?: {
    counts: Record<StatusLane, number> | null;
    onToggle: (lane: StatusLane) => void;
  };
}

const chipClass = (pressed: boolean) =>
  cn(
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500',
    pressed
      ? 'border-stone-800 bg-stone-900 font-semibold text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-900'
      : 'border-studio-line-soft font-medium text-studio-ink-muted hover:border-stone-400 dark:border-stone-700 dark:text-stone-400',
  );

const fieldClass =
  'h-8 min-w-0 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs text-studio-ink focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-orange-500/40 disabled:cursor-not-allowed disabled:bg-studio-hover disabled:text-studio-ink-subtle dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200';

const FilterSelect: React.FC<{
  label: string;
  allLabel: string;
  value: string | null;
  options: SelectOption[];
  disabled?: boolean;
  testId: string;
  onChange: (value: string) => void;
}> = ({ label, allLabel, value, options, disabled, testId, onChange }) => {
  const id = useId();
  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <label htmlFor={id} className='text-xs font-medium text-studio-ink-muted dark:text-stone-400'>
        {label}
      </label>
      <select
        id={id}
        data-testid={testId}
        className={cn(fieldClass, 'w-44 max-w-full')}
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value=''>{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

export const TaskBoardFilters: React.FC<TaskBoardFiltersProps> = ({
  scope,
  filters,
  seriesOptions,
  chapterOptions,
  stageOptions,
  assigneeOptions,
  flagCounts,
  canClear,
  onChange,
  onToggleFlag,
  onClear,
  hideChapterAndStage = false,
  creator,
  status,
}) => {
  const { t } = useBoardFormat();
  const flags = creator?.flags ?? QUICK_FLAGS;
  const searchId = useId();
  const chapterLocked = scope === 'studio' && !filters.seriesId;

  return (
    <div
      role='search'
      aria-label={t('taskBoard.filters.aria')}
      className='flex flex-col gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 shadow-xs dark:border-stone-700 dark:bg-stone-900'
    >
      <div className='flex flex-wrap items-end gap-3'>
        {creator && (
          <div className='flex min-w-0 flex-col gap-1'>
            <span className='text-xs font-medium text-studio-ink-muted dark:text-stone-400'>
              {t('taskBoard.filters.who')}
            </span>
            <SegTabs
              aria-label={t('taskBoard.filters.who')}
              value={filters.who}
              onChange={(id) => creator.onWho(id as WhoFilter)}
              items={WHO_FILTERS.map((who) => ({
                id: who,
                label: t(`taskBoard.who.${who}`),
                testId: `task-board-who-${who}`,
              }))}
            />
          </div>
        )}
        {scope === 'studio' && (
          <FilterSelect
            label={t('taskBoard.filters.series')}
            allLabel={t('taskBoard.filters.allSeries')}
            value={filters.seriesId}
            options={seriesOptions}
            testId='task-board-filter-series'
            onChange={(value) => onChange({ series: value, chapter: '', stage: '', assignee: '' })}
          />
        )}
        {!hideChapterAndStage && (
          <FilterSelect
            label={t('taskBoard.filters.chapter')}
            allLabel={
              chapterLocked
                ? t('taskBoard.filters.chapterNeedsSeries')
                : t('taskBoard.filters.allChapters')
            }
            value={filters.chapterId}
            options={chapterOptions}
            disabled={chapterLocked}
            testId='task-board-filter-chapter'
            onChange={(value) => onChange({ chapter: value })}
          />
        )}
        {!hideChapterAndStage && (
          <FilterSelect
            label={t('taskBoard.filters.stage')}
            allLabel={t('taskBoard.filters.allStages')}
            value={filters.stage}
            options={stageOptions}
            testId='task-board-filter-stage'
            onChange={(value) => onChange({ stage: value })}
          />
        )}
        <FilterSelect
          label={creator ? t('taskBoard.filters.person') : t('taskBoard.filters.assignee')}
          allLabel={t('taskBoard.filters.allAssignees')}
          value={filters.assigneeId}
          options={assigneeOptions}
          testId='task-board-filter-assignee'
          onChange={(value) => onChange({ assignee: value })}
        />
        <div className='flex min-w-0 flex-col gap-1'>
          <label
            htmlFor={searchId}
            className='text-xs font-medium text-studio-ink-muted dark:text-stone-400'
          >
            {t('taskBoard.filters.search')}
          </label>
          <div className='relative'>
            <Search
              className='pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-studio-ink-faint'
              aria-hidden='true'
            />
            <input
              id={searchId}
              type='search'
              data-testid='task-board-search'
              className={cn(fieldClass, 'w-44 pl-7')}
              placeholder={t('taskBoard.filters.searchPlaceholder')}
              value={filters.query}
              onChange={(event) => onChange({ q: event.target.value })}
            />
          </div>
        </div>
        {canClear && (
          <Button
            size='sm'
            variant='ghost'
            leadingIcon={<X className='size-3.5' />}
            onClick={onClear}
            data-testid='task-board-clear'
          >
            {t('taskBoard.filters.clear')}
          </Button>
        )}
      </div>
      {status && (
        <div
          role='group'
          aria-label={t('taskBoard.filters.statusAria')}
          className='flex flex-wrap items-center gap-1.5'
        >
          <span className='mr-1 text-xs font-medium text-studio-ink-muted dark:text-stone-400'>
            {t('taskBoard.filters.status')}
          </span>
          {STATUS_LANES.map((lane) => {
            const pressed = filters.statuses.includes(lane);
            return (
              <button
                key={lane}
                type='button'
                aria-pressed={pressed}
                data-testid={`task-board-status-${lane}`}
                onClick={() => status.onToggle(lane)}
                className={chipClass(pressed)}
              >
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    taskStatusTokens[STATUS_LANE_TONE[lane]].dot,
                  )}
                  aria-hidden='true'
                />
                {t(`taskBoard.lanes.${lane}`)}
                {status.counts && (
                  <span className='tabular-nums opacity-70'>{status.counts[lane]}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div
        role='group'
        aria-label={t('taskBoard.filters.quickAria')}
        className='flex flex-wrap items-center gap-1.5'
      >
        {flags.map((flag) => {
          const pressed = filters.flags.includes(flag);
          return (
            <button
              key={flag}
              type='button'
              aria-pressed={pressed}
              data-testid={`task-board-flag-${flag}`}
              onClick={() => onToggleFlag(flag)}
              className={chipClass(pressed)}
            >
              {t(`taskBoard.flags.${flag}`)}
              {flagCounts && <span className='tabular-nums opacity-70'>{flagCounts[flag]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
};
