import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Alert, Button, ChoiceInput, Field, IconButton, Input, SelectMenu, Spinner } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import {
  workspaceService,
  type StudioHolidayDto,
  type WorkspaceDto,
  type WorkspaceScheduleDto,
} from '@/services/workspace.service';

const TIME_ZONES = [
  'Asia/Ho_Chi_Minh',
  'Asia/Bangkok',
  'Asia/Tokyo',
  'Europe/London',
  'America/Los_Angeles',
];

const hourLabel = (hour: number) =>
  formatDate(new Date(Date.UTC(2000, 0, 1, hour)), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });

const holidayLabel = (date: string) =>
  formatDate(`${date}T00:00:00Z`, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Plan 43 D4 (SWS-D18/D19): múi giờ, giờ bản tin, bỏ cuối tuần và ngày nghỉ của Studio. */
export const StudioWorkCalendarPanel: React.FC<{ workspace: WorkspaceDto }> = ({ workspace }) => {
  const { t } = useTranslation('workspace');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const workspaceId = workspace.id;
  const holidaysKey = ['workspace', workspaceId, 'holidays'];
  const year = new Date().getFullYear();

  const [newDate, setNewDate] = useState('');
  const [newName, setNewName] = useState('');

  const schedule: WorkspaceScheduleDto = {
    timeZone: workspace.timeZone ?? 'Asia/Ho_Chi_Minh',
    digestHour: workspace.digestHour ?? 8,
    skipWeekends: workspace.skipWeekends ?? true,
  };
  const timeZones = TIME_ZONES.includes(schedule.timeZone)
    ? TIME_ZONES
    : [schedule.timeZone, ...TIME_ZONES];

  const {
    data: holidays = [],
    isLoading: holidaysLoading,
    isError: holidaysError,
    refetch: refetchHolidays,
  } = useQuery({
    queryKey: holidaysKey,
    queryFn: () => workspaceService.getHolidays(workspaceId),
  });

  const showError = (err: unknown) =>
    showToast(t('producer.settings.saveError'), err instanceof Error ? err.message : undefined, {
      tone: 'danger',
    });

  const scheduleMutation = useMutation({
    mutationFn: (next: WorkspaceScheduleDto) => workspaceService.updateSchedule(workspaceId, next),
    onSuccess: (saved) => {
      queryClient.setQueryData<WorkspaceDto>(['workspace', workspaceId], (prev) =>
        prev ? { ...prev, ...saved } : prev,
      );
      showToast(t('producer.settings.saveSuccess'), undefined, { tone: 'success' });
    },
    onError: showError,
  });
  const saveSchedule = (patch: Partial<WorkspaceScheduleDto>) =>
    scheduleMutation.mutate({ ...schedule, ...patch });

  const setHolidays = (next: StudioHolidayDto[]) => queryClient.setQueryData(holidaysKey, next);

  const addMutation = useMutation({
    mutationFn: () =>
      workspaceService.addHoliday(workspaceId, {
        date: newDate,
        name: newName.trim() || undefined,
      }),
    onSuccess: (added) => {
      setHolidays([...holidays, added].sort((a, b) => a.date.localeCompare(b.date)));
      setNewDate('');
      setNewName('');
    },
    onError: (err: unknown) => {
      if ((err as { status?: number })?.status === 409)
        showToast(t('producer.settings.calendar.holidayExists'), undefined, { tone: 'danger' });
      else showError(err);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (holidayId: string) => workspaceService.deleteHoliday(workspaceId, holidayId),
    onSuccess: (_, holidayId) => setHolidays(holidays.filter((h) => h.id !== holidayId)),
    onError: showError,
  });

  const fillMutation = useMutation({
    mutationFn: () => workspaceService.fillVietnamHolidays(workspaceId, year),
    onSuccess: setHolidays,
    onError: showError,
  });

  return (
    <Panel
      emphasis='frame'
      title={t('producer.settings.calendar.title')}
      className='[&>div:last-child]:space-y-4'
      data-testid='studio-work-calendar'
    >
      <div className='grid grid-cols-1 sm:grid-cols-2 gap-3.5'>
        <Field label={t('producer.settings.calendar.timeZone')} htmlFor='studio-time-zone'>
          <SelectMenu
            id='studio-time-zone'
            aria-label={t('producer.settings.calendar.timeZone')}
            data-testid='studio-time-zone'
            value={schedule.timeZone}
            options={timeZones.map((zone) => ({ value: zone, label: zone }))}
            disabled={scheduleMutation.isPending}
            onChange={(timeZone) => saveSchedule({ timeZone })}
          />
        </Field>
        <Field
          label={t('producer.settings.calendar.digestHour')}
          hint={t('producer.settings.calendar.digestHourHint')}
          htmlFor='studio-digest-hour'
        >
          <SelectMenu
            id='studio-digest-hour'
            aria-label={t('producer.settings.calendar.digestHour')}
            data-testid='studio-digest-hour'
            value={String(schedule.digestHour)}
            options={Array.from({ length: 24 }, (_, hour) => ({
              value: String(hour),
              label: hourLabel(hour),
            }))}
            disabled={scheduleMutation.isPending}
            onChange={(hour) => saveSchedule({ digestHour: Number(hour) })}
          />
        </Field>
      </div>

      <label className='flex items-center justify-between gap-3 cursor-pointer text-sm text-studio-ink'>
        <span>{t('producer.settings.calendar.skipWeekends')}</span>
        <span className='relative inline-flex shrink-0 items-center'>
          <ChoiceInput
            type='checkbox'
            role='switch'
            data-testid='studio-skip-weekends'
            checked={schedule.skipWeekends}
            disabled={scheduleMutation.isPending}
            onChange={(e) => saveSchedule({ skipWeekends: e.target.checked })}
            className='peer sr-only'
          />
          <span
            aria-hidden='true'
            className={cn(
              'h-6 w-11 transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-studio-focus-ring peer-disabled:opacity-50',
              schedule.skipWeekends ? 'bg-studio-ink' : 'bg-studio-line-control',
            )}
          />
          <span
            aria-hidden='true'
            className={cn(
              'pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 bg-studio-paper-pure transition-transform duration-150',
              schedule.skipWeekends ? 'translate-x-5' : 'translate-x-0',
            )}
          />
        </span>
      </label>

      <div className='space-y-2 pt-2 border-t border-studio-line-soft'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h4 className='text-sm font-semibold text-studio-ink'>
            {t('producer.settings.calendar.holidays')}
          </h4>
          <Button
            size='sm'
            data-testid='fill-vietnam-holidays'
            loading={fillMutation.isPending}
            onClick={() => fillMutation.mutate()}
          >
            {t('producer.settings.calendar.fillYear', { year })}
          </Button>
        </div>

        {holidaysLoading ? (
          <div className='flex items-center gap-2 py-2 text-xs text-studio-ink-subtle'>
            <Spinner size='sm' tone='muted' />
            <span>{t('common.status.loading')}</span>
          </div>
        ) : holidaysError ? (
          <Alert
            tone='danger'
            action={
              <Button size='sm' variant='secondary' onClick={() => void refetchHolidays()}>
                {t('common.actions.retry')}
              </Button>
            }
          >
            {t('producer.settings.loadError')}
          </Alert>
        ) : holidays.length === 0 ? (
          <p className='text-xs text-studio-ink-subtle py-2'>
            {t('producer.settings.calendar.empty')}
          </p>
        ) : (
          <ul className='divide-y divide-studio-line-soft'>
            {holidays.map((holiday) => (
              <li
                key={holiday.id}
                className='flex items-center justify-between gap-2 py-1.5 text-sm'
              >
                <span className='min-w-0'>
                  <span className='font-mono text-studio-ink'>{holidayLabel(holiday.date)}</span>
                  <span className='ml-2 text-studio-ink-muted'>{holiday.name}</span>
                </span>
                <IconButton
                  size='xs'
                  className='max-sm:min-h-11 max-sm:min-w-11'
                  aria-label={t('producer.settings.calendar.deleteHoliday', {
                    date: holidayLabel(holiday.date),
                  })}
                  icon={<Trash2 aria-hidden='true' />}
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(holiday.id)}
                />
              </li>
            ))}
          </ul>
        )}

        <form
          className='flex flex-wrap items-end gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            if (newDate) addMutation.mutate();
          }}
        >
          <Field
            label={t('producer.settings.calendar.holidayDate')}
            htmlFor='new-holiday-date'
            className='w-44'
          >
            <Input
              id='new-holiday-date'
              type='date'
              required
              data-testid='new-holiday-date'
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </Field>
          <Field
            label={t('producer.settings.calendar.holidayName')}
            htmlFor='new-holiday-name'
            className='w-56'
          >
            <Input
              id='new-holiday-name'
              maxLength={200}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </Field>
          <Button type='submit' size='sm' loading={addMutation.isPending} disabled={!newDate}>
            {t('producer.settings.calendar.addHoliday')}
          </Button>
        </form>
      </div>
    </Panel>
  );
};
