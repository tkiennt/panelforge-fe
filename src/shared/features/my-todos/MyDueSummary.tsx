import React, { useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui';
import type { MyTodo, MyTodoDueGroup } from '@/shared/lib/myTodos';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { todoTitle } from './myWorkBoard';

export const MY_DUE_GROUPS: readonly MyTodoDueGroup[] = [
  'overdue',
  'today',
  'week',
  'later',
  'none',
];

/** Khoá ngày theo giờ máy người xem (YYYY-MM-DD), khớp với ngày hiện trên lịch. */
export const localDayKey = (value: string | Date): string => {
  const date = typeof value === 'string' ? new Date(value) : value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export interface MyDueSummaryProps {
  todos: readonly MyTodo[];
  /** Mốc hạn đang lọc (chỉ dùng "Quá hạn" và "Chưa có hạn" ở dưới lịch). */
  selected: MyTodoDueGroup | null;
  onChange: (group: MyTodoDueGroup | null) => void;
  /** Ngày đang lọc, dạng YYYY-MM-DD. */
  selectedDay?: string | null;
  onSelectDay?: (day: string | null) => void;
  now?: Date;
  /** Kiểu phẳng của Tổng quan: không thẻ, hôm nay là chấm cam đặc, kèm hạn gần nhất. */
  flat?: boolean;
}

/** Lịch tháng: mỗi ngày hiện số việc đến hạn; bấm một ngày để lọc, bấm lại để bỏ lọc. */
export const MyDueSummary: React.FC<MyDueSummaryProps> = ({
  todos,
  selected,
  onChange,
  selectedDay = null,
  onSelectDay,
  now = new Date(),
  flat = false,
}) => {
  const { t, lang } = useTranslation();
  const todayKey = localDayKey(now);
  const [month, setMonth] = useState(() => {
    const base = selectedDay ? new Date(`${selectedDay}T00:00:00`) : now;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const byDay = new Map<string, number>();
  const groupCounts = new Map<MyTodoDueGroup, number>();
  for (const todo of todos) {
    groupCounts.set(todo.dueGroup, (groupCounts.get(todo.dueGroup) ?? 0) + 1);
    if (todo.dueDate) {
      const key = localDayKey(todo.dueDate);
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
  }

  // Tuần bắt đầu từ thứ Hai.
  const lead = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
    ),
  ];
  while (cells.length % 7) cells.push(null);

  const monthLabel = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(
    month,
  );
  const dayFormat = new Intl.DateTimeFormat(lang, { weekday: 'narrow' });
  const weekdays = Array.from({ length: 7 }, (_, i) => dayFormat.format(new Date(2024, 0, 1 + i)));
  const fullDate = new Intl.DateTimeFormat(lang, { dateStyle: 'full' });
  const soonLimit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  const soonKey = localDayKey(soonLimit);
  // Đỏ: đã qua hạn · Vàng: từ hôm nay tới 7 ngày tới · Xanh: còn xa.
  const dayTone = (key: string) => (key < todayKey ? 'overdue' : key <= soonKey ? 'soon' : 'later');
  const DOT: Record<'overdue' | 'soon' | 'later', string> = {
    overdue: 'bg-studio-danger',
    soon: 'bg-studio-warning',
    later: 'bg-studio-info',
  };
  const shiftMonth = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));

  const groups = (['overdue', 'none'] as const).filter(
    (group) => !flat || selected === group || (groupCounts.get(group) ?? 0) > 0,
  );
  // Ngày đang chọn, hoặc hạn gần nhất từ hôm nay.
  const nextDay = selectedDay ?? [...byDay.keys()].filter((key) => key >= todayKey).sort()[0];
  const nextTodos = nextDay
    ? todos.filter((todo) => todo.dueDate && localDayKey(todo.dueDate) === nextDay)
    : [];
  const dueLabel = (todo: MyTodo) =>
    todo.bibleCell
      ? t(`workspace.myTodos.bible.kind.${todo.bibleCell.kind}`)
      : todo.kind === 'script'
        ? t('workspace.myWorkHub.calendar.dueScript')
        : todo.edition
          ? t('workspace.myWorkHub.calendar.dueTranslation')
          : t('workspace.myWorkHub.calendar.dueStage', {
              stage: workStageLabel(todo.stageName, lang),
            });

  const body = (
    <>
      <div
        className={cn(
          'flex items-center justify-between',
          flat ? 'mb-3 min-h-12 border-b border-studio-line' : 'mb-2',
        )}
      >
        <button
          type='button'
          onClick={() => shiftMonth(-1)}
          aria-label={t('workspace.myWorkHub.calendar.prev')}
          className={cn(
            'focus-ring grid size-8 cursor-pointer place-items-center text-studio-ink-muted hover:bg-studio-hover',
            flat ? 'rounded-none border border-transparent hover:border-studio-line' : 'rounded-md',
          )}
        >
          <ChevronLeft className='h-4 w-4' aria-hidden='true' />
        </button>
        <span
          className={cn(
            'text-studio-ink',
            flat
              ? 'inline-block text-base font-bold first-letter:uppercase'
              : 'text-sm font-semibold capitalize',
          )}
          aria-live='polite'
        >
          {monthLabel}
        </span>
        <button
          type='button'
          onClick={() => shiftMonth(1)}
          aria-label={t('workspace.myWorkHub.calendar.next')}
          className={cn(
            'focus-ring grid size-8 cursor-pointer place-items-center text-studio-ink-muted hover:bg-studio-hover',
            flat ? 'rounded-none border border-transparent hover:border-studio-line' : 'rounded-md',
          )}
        >
          <ChevronRight className='h-4 w-4' aria-hidden='true' />
        </button>
      </div>
      <div
        className='grid grid-cols-7 gap-0.5 text-center'
        role='grid'
        data-testid='my-due-calendar'
      >
        {weekdays.map((d, i) => (
          <span
            key={i}
            className='py-1 text-xs font-semibold text-studio-ink-subtle'
            role='columnheader'
          >
            {d}
          </span>
        ))}
        {cells.map((day, i) => {
          if (!day) return <span key={`blank-${i}`} aria-hidden='true' />;
          const key = localDayKey(day);
          const count = byDay.get(key) ?? 0;
          const isToday = key === todayKey;
          const tone = dayTone(key);
          const active = selectedDay === key;
          return (
            <button
              key={key}
              type='button'
              role='gridcell'
              aria-pressed={active}
              disabled={count === 0 && !active}
              onClick={() => onSelectDay?.(active ? null : key)}
              aria-label={
                count > 0
                  ? `${fullDate.format(day)}: ${t('workspace.myWorkHub.calendar.dayCount', { count })}`
                  : fullDate.format(day)
              }
              data-testid={`my-due-day-${key}`}
              className={cn(
                'focus-ring relative flex flex-col items-center justify-center tabular-nums cursor-pointer disabled:cursor-default',
                flat
                  ? cn(
                      'h-10 rounded-none text-sm',
                      active
                        ? 'bg-studio-ink font-bold text-studio-paper-pure hover:bg-studio-ink'
                        : count > 0
                          ? 'font-semibold text-studio-ink hover:bg-studio-hover'
                          : 'text-studio-ink-muted',
                      isToday &&
                        !active &&
                        'border border-studio-line-strong font-bold text-studio-ink',
                    )
                  : cn(
                      'h-9 rounded-md text-xs',
                      active
                        ? 'bg-studio-accent-soft font-semibold text-studio-ink ring-1 ring-inset ring-studio-accent'
                        : count > 0
                          ? 'font-semibold text-studio-ink hover:bg-studio-hover'
                          : 'text-studio-ink-subtle',
                      isToday && !active && 'ring-1 ring-inset ring-studio-accent',
                    ),
              )}
            >
              <span>{day.getDate()}</span>
              {count > 0 &&
                (flat ? (
                  <span
                    className='mt-0.5 size-1.5 bg-studio-accent'
                    aria-hidden='true'
                    data-tone={tone}
                  />
                ) : (
                  <span className='mt-0.5 flex gap-0.5' aria-hidden='true' data-tone={tone}>
                    {Array.from({ length: Math.min(count, 3) }, (_, n) => (
                      <span key={n} className={cn('size-1.5 rounded-full', DOT[tone])} />
                    ))}
                  </span>
                ))}
            </button>
          );
        })}
      </div>
      {!flat && (
        <ul className='mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-studio-ink-muted'>
          {(['overdue', 'soon', 'later'] as const).map((tone) => (
            <li key={tone} className='inline-flex items-center gap-1.5'>
              <span className={cn('size-2 rounded-full', DOT[tone])} aria-hidden='true' />
              {tone === 'overdue'
                ? t('workspace.myTodos.group.overdue')
                : t(`workspace.myWorkHub.calendar.${tone}`)}
            </li>
          ))}
        </ul>
      )}
      {groups.length > 0 && (
        <div
          className={cn(
            'mt-3 flex flex-wrap gap-1.5 border-t pt-2.5',
            flat ? 'border-studio-line' : 'border-studio-line-soft',
          )}
        >
          {groups.map((group) => {
            const count = groupCounts.get(group) ?? 0;
            const active = selected === group;
            return (
              <button
                key={group}
                type='button'
                aria-pressed={active}
                disabled={count === 0 && !active}
                onClick={() => onChange(active ? null : group)}
                data-testid={`my-due-${group}`}
                className={cn(
                  'focus-ring inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:cursor-default disabled:opacity-50',
                  flat
                    ? cn(
                        'rounded-none',
                        active
                          ? 'border-studio-ink bg-studio-ink text-studio-paper-pure'
                          : group === 'overdue' && count > 0
                            ? 'border-studio-line text-studio-danger hover:border-studio-ink hover:bg-studio-hover'
                            : 'border-studio-line text-studio-ink-muted hover:border-studio-ink hover:bg-studio-hover',
                      )
                    : cn(
                        'rounded-full',
                        active
                          ? 'border-studio-accent bg-studio-accent-soft text-studio-ink'
                          : group === 'overdue' && count > 0
                            ? 'border-studio-danger/30 text-studio-danger hover:bg-studio-danger-soft'
                            : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
                      ),
                )}
              >
                {t(`workspace.myTodos.group.${group}`)}
                <span className='tabular-nums'>{count}</span>
              </button>
            );
          })}
        </div>
      )}
      {flat && nextTodos.length > 0 && (
        <div className='mt-5 border-t border-studio-line pt-4' data-testid='my-due-next'>
          <p className='text-xs font-medium text-studio-ink-muted'>
            {t('workspace.myWorkHub.calendar.onDay', {
              date: formatWorkDeadline(nextTodos[0].dueDate, lang),
            })}
          </p>
          <ul className='mt-2 space-y-2.5'>
            {nextTodos.slice(0, 3).map((todo) => (
              <li key={todo.key}>
                <p className='text-sm font-bold text-studio-ink'>{dueLabel(todo)}</p>
                <p className='text-xs text-studio-ink-muted'>
                  {todoTitle({ ...todo, chapterTitle: null }, (n) =>
                    t('workspace.myWorkHub.chapter', { n }),
                  )}
                </p>
              </li>
            ))}
          </ul>
          {nextTodos.length > 3 && (
            <p className='mt-2 text-xs text-studio-ink-muted'>
              {t('workspace.myWorkHub.calendar.moreDue', { count: nextTodos.length - 3 })}
            </p>
          )}
        </div>
      )}
    </>
  );
  if (flat)
    return (
      <section
        aria-label={t('workspace.myWorkHub.calendar.title')}
        className='min-w-0'
        data-testid='my-due-summary'
      >
        {body}
      </section>
    );
  return (
    <Panel
      title={t('workspace.myWorkHub.calendar.title')}
      headingLevel='h2'
      icon={CalendarClock}
      data-testid='my-due-summary'
    >
      {body}
    </Panel>
  );
};
