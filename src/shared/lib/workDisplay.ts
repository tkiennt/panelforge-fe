import { formatDate } from '@/lib/format';
import { translate } from '@/lib/i18n';

const workTimeZone = 'Asia/Ho_Chi_Minh';
const workDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: workTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const dayNumber = (date: Date) => {
  const parts = Object.fromEntries(workDayFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000;
};

export const formatWorkDeadline = (value?: Date | string | null, lang?: string) =>
  formatDate(value, { year: 'numeric', day: '2-digit', month: '2-digit', timeZone: workTimeZone }, lang);

export const workDaysRemaining = (date: Date, now = new Date()) => dayNumber(date) - dayNumber(now);

export const workDeadlineBucket = (value?: string | null, now = new Date()) => {
  if (!value) return 'undated';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'undated';
  const days = workDaysRemaining(date, now);
  return days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'later';
};

const stageKeys: Record<string, string> = {
  script: 'script',
  pencil: 'pencil',
  ink: 'ink',
  color: 'color',
  colour: 'color',
  letter: 'letter',
  lettering: 'letter',
  review: 'review',
  approved: 'approved',
};

export const workStageLabel = (stage: string, lang?: 'vi' | 'en') => {
  const key = stageKeys[stage.trim().toLowerCase()];
  return key ? translate(`collaboration.workLabels.${key}`, undefined, lang) : stage;
};

export const workRoleLabel = (role: string, lang?: 'vi' | 'en') =>
  translate(`navigation.roles.${role.toLowerCase()}`, role, lang);

export const trimNotificationChapterNumber = (message: string) =>
  message.replace(/((?:chương|chapter)\s+)(\d+)[.,]0+(?!\d)/giu, '$1$2');
