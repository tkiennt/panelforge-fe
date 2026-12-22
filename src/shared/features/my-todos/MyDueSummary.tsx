import React, { useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui';
import type { MyTodo, MyTodoDueGroup } from '@/shared/lib/myTodos';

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
}

/** Lịch tháng: mỗi ngày hiện số việc đến hạn; bấm một ngày để lọc, bấm lại để bỏ lọc. */
export const MyDueSummary: React.FC<MyDueSummaryProps> = ({
  todos,
  selected,
  onChange,
  selectedDay = null,
  onSelectDay,
  now = new Date(),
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

  return (
    <Panel
      title={t('workspace.myWorkHub.calendar.title')}
      icon={CalendarClock}
      data-testid='my-due-summary'
    >
      <div className='mb-2 flex items-center justify-between'>
        <button
          type='button'
          onClick={() => shiftMonth(-1)}
          aria-label={t('workspace.myWorkHub.calendar.prev')}
          className='focus-ring grid size-7 cursor-pointer place-items-center rounded-md text-studio-ink-muted hover:bg-studio-hover'
        >
          <ChevronLeft className='h-4 w-4' aria-hidden='true' />
        </button>
        <span className='text-sm font-semibold capitalize text-studio-ink' aria-live='polite'>
          {monthLabel}
        </span>
        <button
          type='button'
          onClick={() => shiftMonth(1)}
          aria-label={t('workspace.myWorkHub.calendar.next')}
          className='focus-ring grid size-7 cursor-pointer place-items-center rounded-md text-studio-ink-muted hover:bg-studio-hover'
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
                'focus-ring relative flex h-9 flex-col items-center justify-center rounded-md text-xs tabular-nums',
                'cursor-pointer disabled:cursor-default',
                active
                  ? 'bg-studio-accent-soft font-semibold text-studio-ink ring-1 ring-inset ring-studio-accent'
                  : count > 0
                    ? 'font-semibold text-studio-ink hover:bg-studio-hover'
                    : 'text-studio-ink-subtle',
                isToday && !active && 'ring-1 ring-inset ring-studio-accent',
              )}
            >
              <span>{day.getDate()}</span>
              {count > 0 && (
                <span className='mt-0.5 flex gap-0.5' aria-hidden='true' data-tone={tone}>
                  {Array.from({ length: Math.min(count, 3) }, (_, n) => (
                    <span key={n} className={cn('size-1.5 rounded-full', DOT[tone])} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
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
      <div className='mt-3 flex flex-wrap gap-1.5 border-t border-studio-line-soft pt-2.5'>
        {(['overdue', 'none'] as const).map((group) => {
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
                'focus-ring inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
                'cursor-pointer disabled:cursor-default disabled:opacity-50',
                active
                  ? 'border-studio-accent bg-studio-accent-soft text-studio-ink'
                  : group === 'overdue' && count > 0
                    ? 'border-studio-danger/30 text-studio-danger hover:bg-studio-danger-soft'
                    : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
              )}
            >
              {t(`workspace.myTodos.group.${group}`)}
              <span className='tabular-nums'>{count}</span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
};
