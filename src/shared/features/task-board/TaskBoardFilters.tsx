import React, { useId, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Input, SearchInput, Select, Tabs, Pressable } from '@/shared/ui';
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
  /** Giao diện gọn vuông cho cộng tác viên (Artist, Letterer, Writer, Editor). */
  contributor?: boolean;
  /** Bật tắt làn trạng thái (đang làm, chờ duyệt, cần sửa...). Không truyền thì ẩn nhóm lọc. */
  status?: {
    counts: Record<StatusLane, number> | null;
    onToggle: (lane: StatusLane) => void;
  };
  /**
   * Bảng studio: hai hàng. Hàng đầu là Series, ô tìm và tab góc nhìn, cùng chỗ với các góc nhìn khác;
   * hàng sau là bộ lọc còn lại và kiểu xem.
   */
  compact?: { tabs: React.ReactNode; controls: React.ReactNode };
}

const chipClass = (pressed: boolean, flat: boolean) =>
  cn(
    'inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-studio-accent',
    flat ? 'min-h-8 rounded-none' : 'rounded-full',
    pressed
      ? 'border-studio-ink bg-studio-ink font-semibold text-studio-paper-pure'
      : cn(
          'font-medium text-studio-ink-muted',
          flat
            ? 'border-transparent hover:bg-studio-hover'
            : 'border-studio-line-soft hover:border-studio-line-control',
        ),
  );

const fieldClass =
  'h-8 min-w-0 rounded-lg border border-studio-line-control bg-studio-paper-pure px-2 text-xs text-studio-ink focus-visible:border-studio-accent focus-visible:outline-2 focus-visible:outline-studio-accent disabled:cursor-not-allowed disabled:bg-studio-hover disabled:text-studio-ink-subtle';

const FilterSelect: React.FC<{
  label: string;
  allLabel: string;
  value: string | null;
  options: SelectOption[];
  disabled?: boolean;
  testId: string;
  onChange: (value: string) => void;
  flat?: string;
}> = ({ label, allLabel, value, options, disabled, testId, onChange, flat }) => {
  const id = useId();
  if (flat)
    return (
      <Select
        aria-label={label}
        data-testid={testId}
        className={cn('min-w-0 rounded-none', flat)}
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
      </Select>
    );
  return (
    <div className='min-w-0'>
      <label htmlFor={id} className='sr-only'>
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
  contributor = false,
  status,
  compact,
}) => {
  const { t } = useBoardFormat();
  const flags = creator?.flags ?? QUICK_FLAGS;
  const searchId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const chapterLocked = scope === 'studio' && !filters.seriesId;

  const contributorStatusDot = (lane: StatusLane) =>
    lane === 'fix'
      ? 'bg-studio-danger'
      : lane === 'done'
        ? 'bg-studio-ink'
        : lane === 'doing'
          ? 'bg-studio-accent'
          : 'bg-studio-line-strong';

  const activeExtraCount =
    (scope === 'studio' && filters.seriesId ? 1 : 0) +
    (!hideChapterAndStage && filters.chapterId ? 1 : 0) +
    (!hideChapterAndStage && filters.stage ? 1 : 0) +
    (filters.assigneeId ? 1 : 0) +
    filters.statuses.length +
    filters.flags.length;

  const seriesSelect = (
    <FilterSelect
      label={t('taskBoard.filters.series')}
      allLabel={t('taskBoard.filters.allSeries')}
      value={filters.seriesId}
      options={seriesOptions}
      testId='task-board-filter-series'
      onChange={(value) => onChange({ series: value, chapter: '', stage: '', assignee: '' })}
      flat={compact && 'w-full'}
    />
  );
  const chapterSelect = (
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
      flat={compact && 'w-44 max-w-full max-sm:w-auto max-sm:flex-1 max-sm:basis-32'}
    />
  );
  const stageSelect = (
    <FilterSelect
      label={t('taskBoard.filters.stage')}
      allLabel={t('taskBoard.filters.allStages')}
      value={filters.stage}
      options={stageOptions}
      testId='task-board-filter-stage'
      onChange={(value) => onChange({ stage: value })}
      flat={compact && 'w-44 max-w-full max-sm:w-auto max-sm:flex-1 max-sm:basis-32'}
    />
  );
  const personSelect = (
    <FilterSelect
      label={creator ? t('taskBoard.filters.person') : t('taskBoard.filters.assignee')}
      allLabel={t('taskBoard.filters.allAssignees')}
      value={filters.assigneeId}
      options={assigneeOptions}
      testId='task-board-filter-assignee'
      onChange={(value) => onChange({ assignee: value })}
      flat={compact && 'w-44 max-w-full max-sm:w-auto max-sm:flex-1 max-sm:basis-32'}
    />
  );
  const clearButton = canClear && (
    <Button
      size='sm'
      variant='ghost'
      leadingIcon={<X className='size-3.5' />}
      onClick={onClear}
      data-testid='task-board-clear'
    >
      {t('taskBoard.filters.clear')}
    </Button>
  );
  const statusChips = status && (
    <div
      role='group'
      aria-label={t('taskBoard.filters.statusAria')}
      className='flex flex-wrap items-center gap-1.5'
    >
      {STATUS_LANES.map((lane) => {
        const pressed = filters.statuses.includes(lane);
        // Bộ lọc không có ô nào thì ẩn, trừ khi đang chọn.
        if (status.counts && !status.counts[lane] && !pressed) return null;
        return (
          <Pressable
            key={lane}
            type='button'
            aria-pressed={pressed}
            data-testid={`task-board-status-${lane}`}
            onClick={() => status.onToggle(lane)}
            className={chipClass(pressed, Boolean(compact))}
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
          </Pressable>
        );
      })}
    </div>
  );
  const flagChips = (
    <div
      role='group'
      aria-label={t('taskBoard.filters.quickAria')}
      className='flex flex-wrap items-center gap-1.5'
    >
      {flags.map((flag) => {
        const pressed = filters.flags.includes(flag);
        if (flagCounts && !flagCounts[flag] && !pressed) return null;
        return (
          <Pressable
            key={flag}
            type='button'
            aria-pressed={pressed}
            data-testid={`task-board-flag-${flag}`}
            onClick={() => onToggleFlag(flag)}
            className={chipClass(pressed, Boolean(compact))}
          >
            {t(`taskBoard.flags.${flag}`)}
            {flagCounts && <span className='tabular-nums opacity-70'>{flagCounts[flag]}</span>}
          </Pressable>
        );
      })}
    </div>
  );

  if (contributor && !compact) {
    const showStatusOptions =
      status &&
      STATUS_LANES.some(
        (lane) =>
          filters.statuses.includes(lane) || Boolean(status.counts && status.counts[lane] > 0),
      );
    const showFlagOptions = flags.some(
      (flag) => filters.flags.includes(flag) || Boolean(flagCounts && flagCounts[flag] > 0),
    );
    return (
      <div role='search' aria-label={t('taskBoard.filters.aria')} className='flex flex-col gap-3'>
        {creator && (
          <Tabs
            aria-label={t('taskBoard.filters.who')}
            value={filters.who}
            onChange={(id) => creator.onWho(id as WhoFilter)}
            items={WHO_FILTERS.map((who) => ({
              id: who,
              label: t(`taskBoard.who.${who}`),
              testId: `task-board-who-${who}`,
            }))}
          />
        )}
        <div className='flex flex-wrap items-center gap-2'>
          <div className='min-w-0 flex-1 sm:max-w-xs'>
            <label htmlFor={searchId} className='sr-only'>
              {t('taskBoard.filters.search')}
            </label>
            <Input
              id={searchId}
              type='search'
              data-testid='task-board-search'
              placeholder={t('taskBoard.filters.searchPlaceholder')}
              value={filters.query}
              onChange={(event) => onChange({ q: event.target.value })}
              className='h-10 w-full rounded-none border-studio-line bg-studio-paper-pure text-xs'
            />
          </div>
          <Button
            type='button'
            size='sm'
            variant='secondary'
            aria-expanded={filtersOpen}
            leadingIcon={<SlidersHorizontal className='size-3.5' aria-hidden='true' />}
            onClick={() => setFiltersOpen((v) => !v)}
            className='min-h-10 rounded-none'
            data-testid='task-board-filters-toggle'
          >
            {activeExtraCount > 0
              ? t('taskBoard.filters.moreFiltersCount', { count: activeExtraCount })
              : t('taskBoard.filters.moreFilters')}
          </Button>
          {canClear && (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              leadingIcon={<X className='size-3.5' aria-hidden='true' />}
              onClick={onClear}
              className='min-h-10 rounded-none'
              data-testid='task-board-clear'
            >
              {t('taskBoard.filters.clear')}
            </Button>
          )}
        </div>
        {filtersOpen && (
          <div
            data-testid='task-board-filters-panel'
            className='space-y-3 border border-studio-ink bg-studio-paper-pure p-3'
          >
            <div className='grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4'>
              {scope === 'studio' && (
                <FilterSelect
                  label={t('taskBoard.filters.series')}
                  allLabel={t('taskBoard.filters.allSeries')}
                  value={filters.seriesId}
                  options={seriesOptions}
                  testId='task-board-filter-series'
                  onChange={(value) =>
                    onChange({ series: value, chapter: '', stage: '', assignee: '' })
                  }
                  flat='h-10 w-full border-studio-line text-xs'
                />
              )}
              {!hideChapterAndStage && !chapterLocked && (
                <FilterSelect
                  label={t('taskBoard.filters.chapter')}
                  allLabel={t('taskBoard.filters.allChapters')}
                  value={filters.chapterId}
                  options={chapterOptions}
                  testId='task-board-filter-chapter'
                  onChange={(value) => onChange({ chapter: value })}
                  flat='h-10 w-full border-studio-line text-xs'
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
                  flat='h-10 w-full border-studio-line text-xs'
                />
              )}
              <FilterSelect
                label={creator ? t('taskBoard.filters.person') : t('taskBoard.filters.assignee')}
                allLabel={t('taskBoard.filters.allAssignees')}
                value={filters.assigneeId}
                options={assigneeOptions}
                testId='task-board-filter-assignee'
                onChange={(value) => onChange({ assignee: value })}
                flat='h-10 w-full border-studio-line text-xs'
              />
            </div>
            {showStatusOptions && status && (
              <div
                role='group'
                aria-label={t('taskBoard.filters.statusAria')}
                className='flex flex-wrap items-center gap-1.5'
              >
                {STATUS_LANES.map((lane) => {
                  const pressed = filters.statuses.includes(lane);
                  if (status.counts && !status.counts[lane] && !pressed) return null;
                  return (
                    <Pressable
                      key={lane}
                      type='button'
                      aria-pressed={pressed}
                      data-testid={`task-board-status-${lane}`}
                      onClick={() => status.onToggle(lane)}
                      className={cn(
                        'focus-ring inline-flex min-h-9 cursor-pointer items-center gap-1.5 border px-2.5 text-xs',
                        pressed
                          ? 'border-studio-ink bg-studio-ink font-semibold text-studio-paper-pure'
                          : 'border-studio-line bg-studio-paper-pure text-studio-ink hover:border-studio-ink hover:bg-studio-hover',
                      )}
                    >
                      <span
                        className={cn(
                          'size-2 shrink-0',
                          pressed ? 'bg-studio-paper-pure' : contributorStatusDot(lane),
                        )}
                        aria-hidden='true'
                      />
                      {t(`taskBoard.lanes.${lane}`)}
                      {status.counts && status.counts[lane] > 0 && (
                        <span className='tabular-nums opacity-75'>{status.counts[lane]}</span>
                      )}
                    </Pressable>
                  );
                })}
              </div>
            )}
            {showFlagOptions && (
              <div
                role='group'
                aria-label={t('taskBoard.filters.quickAria')}
                className='flex flex-wrap items-center gap-1.5'
              >
                {flags.map((flag) => {
                  const pressed = filters.flags.includes(flag);
                  if (flagCounts && !flagCounts[flag] && !pressed) return null;
                  return (
                    <Pressable
                      key={flag}
                      type='button'
                      aria-pressed={pressed}
                      data-testid={`task-board-flag-${flag}`}
                      onClick={() => onToggleFlag(flag)}
                      className={cn(
                        'focus-ring inline-flex min-h-9 cursor-pointer items-center gap-1.5 border px-2.5 text-xs',
                        pressed
                          ? 'border-studio-ink bg-studio-ink font-semibold text-studio-paper-pure'
                          : 'border-studio-line bg-studio-paper-pure text-studio-ink hover:border-studio-ink hover:bg-studio-hover',
                      )}
                    >
                      {t(`taskBoard.flags.${flag}`)}
                      {flagCounts && flagCounts[flag] > 0 && (
                        <span className='tabular-nums opacity-75'>{flagCounts[flag]}</span>
                      )}
                    </Pressable>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div role='search' aria-label={t('taskBoard.filters.aria')} className='flex flex-col gap-3'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='grid w-full min-w-0 grid-cols-1 gap-2 sm:w-auto sm:max-w-md sm:min-w-72 sm:flex-1 sm:grid-cols-2'>
            {seriesSelect}
            <Input
              type='search'
              data-testid='task-board-search'
              aria-label={t('taskBoard.filters.search')}
              placeholder={t('taskBoard.filters.searchPlaceholder')}
              className='min-w-0 rounded-none'
              defaultValue={filters.query}
              ref={(node) => {
                if (node && document.activeElement !== node && node.value !== filters.query)
                  node.value = filters.query;
              }}
              onChange={(event) => onChange({ q: event.target.value })}
            />
          </div>
          <div className='max-w-full min-w-0 max-sm:w-full sm:ml-auto'>{compact.tabs}</div>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {!chapterLocked && chapterSelect}
          {stageSelect}
          {personSelect}
          {statusChips}
          {flagChips}
          {clearButton}
          <div className='ml-auto flex flex-wrap items-center gap-2 max-sm:ml-0'>
            {compact.controls}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role='search' aria-label={t('taskBoard.filters.aria')} className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-3'>
        {creator && (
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
        )}
        {scope === 'studio' && seriesSelect}
        {!hideChapterAndStage && chapterSelect}
        {!hideChapterAndStage && stageSelect}
        {personSelect}
        <div className='min-w-0'>
          <label htmlFor={searchId} className='sr-only'>
            {t('taskBoard.filters.search')}
          </label>
          <SearchInput
            id={searchId}
            size='sm'
            data-testid='task-board-search'
            className='w-44'
            placeholder={t('taskBoard.filters.searchPlaceholder')}
            value={filters.query}
            onChange={(event) => onChange({ q: event.target.value })}
            clearLabel={t('common.clear')}
          />
        </div>
        {clearButton}
      </div>
      {statusChips}
      {flagChips}
    </div>
  );
};
