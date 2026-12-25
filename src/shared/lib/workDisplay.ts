import { formatDate } from '@/lib/format';
import { translate } from '@/lib/i18n';
import { normalizeWorkspaceRole } from '@/types/auth';
import type { NotificationDto } from '@/types/pipeline';

const workTimeZone = 'Asia/Ho_Chi_Minh';
const workDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: workTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const workDateParts = (date: Date) => {
  const parts = Object.fromEntries(
    workDayFormat.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return { year: Number(parts.year), month: Number(parts.month) - 1, day: Number(parts.day) };
};

const dayNumber = (date: Date) => {
  const { year, month, day } = workDateParts(date);
  return Date.UTC(year, month, day) / 86_400_000;
};

export const parseWorkCalendarDate = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const { year, month, day } = workDateParts(date);
  // Calendar geometry uses local day boundaries, after resolving the business date.
  return new Date(year, month, day);
};

export const formatWorkDeadline = (value?: Date | string | null, lang?: string) =>
  formatDate(
    value,
    { year: 'numeric', day: '2-digit', month: '2-digit', timeZone: workTimeZone },
    lang,
  );

/** Ngày/tháng gọn cho thẻ hẹp. Intl tiếng Việt cho "27-12" nên ghép tay thành "27/12". */
export const formatWorkDayMonth = (value: Date | string | number, lang?: string) => {
  const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: workTimeZone,
  }).formatToParts(new Date(value));
  return parts
    .filter((p) => p.type !== 'literal')
    .map((p) => p.value)
    .join('/');
};

/** Giờ hạn (HH:mm) theo múi giờ làm việc của studio. */
export const formatWorkDeadlineTime = (value?: Date | string | null, lang?: string) =>
  formatDate(value, { hour: '2-digit', minute: '2-digit', timeZone: workTimeZone }, lang);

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
  'kịch bản': 'script',
  pencil: 'pencil',
  'phác thảo': 'pencil',
  'nét chì': 'pencil',
  ink: 'ink',
  'đi nét': 'ink',
  'đi nét mực': 'ink',
  color: 'color',
  colour: 'color',
  'lên màu': 'color',
  letter: 'letter',
  lettering: 'letter',
  'đặt chữ': 'letter',
  'chèn chữ': 'letter',
  review: 'review',
  duyệt: 'review',
  approved: 'approved',
  'đã duyệt': 'approved',
  layout: 'layout',
  'bố cục': 'layout',
};

export const workStageLabel = (stage: string, lang?: 'vi' | 'en') => {
  const match = /^(\d+\.\s+)?(.+?)(?:\s*\(([^)]+)\))?$/.exec(stage.trim());
  if (!match) return stage;
  const [, order = '', name, alias] = match;
  const key = stageKeys[name.toLowerCase()];
  // Localize shipped bilingual titles, while preserving custom stage names and qualifiers.
  if (typeof key !== 'string' || (alias && stageKeys[alias.toLowerCase()] !== key)) return stage;
  return order + translate(`collaboration.workLabels.${key}`, undefined, lang);
};

export const workRoleLabel = (role: string | number, lang?: 'vi' | 'en') => {
  const key = (normalizeWorkspaceRole(role) ?? String(role)).trim().toLowerCase();
  return translate(`navigation.roles.${key}`, String(role), lang);
};

export const trimNotificationChapterNumber = (message: string) =>
  message.replace(/((?:chương|chapter)\s+)(\d+)[.,]0+(?!\d)/giu, '$1$2');

/** Thông báo lưu sẵn mốc giờ dạng "2026-11-12 00:36 UTC"; đổi sang giờ làm việc của studio. */
const localizeUtcStamps = (text: string, lang?: string) =>
  text.replace(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/g, (_, day, time) => {
    const iso = `${day}T${time}:00Z`;
    return `${formatWorkDeadlineTime(iso, lang)} ${formatWorkDeadline(iso, lang)}`;
  });

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const LOT_REF = new RegExp(` · lô ${UUID.source}`, 'gi');
const LOT_DUE = /^Hạn (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC · lô [0-9a-f-]{36}\.?\s*/iu;

/** Tách hạn khỏi câu nhắc lô việc "Hạn … UTC · lô <mã>. <lời nhắc>"; null nếu không phải câu đó. */
export const parseLotReminder = (message: string) => {
  const match = LOT_DUE.exec(message);
  return match
    ? { dueDate: `${match[1]}T${match[2]}:00Z`, rest: message.slice(match[0].length) }
    : null;
};

/** UUID đầu tiên nằm trong nội dung thông báo (mã lô việc). */
export const notificationRefId = (message: string) => message.match(UUID)?.[0];

/** Mã rút gọn để hiện cho người dùng: "9c5e5d1d-..." thành "#9C5E". */
export const shortRefId = (id: string) => `#${id.slice(0, 4).toUpperCase()}`;

/** Thông báo ô chậm tiến độ. BE giữ nguyên câu gốc vì dùng nó để chống báo trùng. */
export const STALE_CELLS_TITLE = /^Chương (.+): có ô bị ngâm$/u;

export const workNotificationCopy = (
  notification: Pick<NotificationDto, 'type' | 'title' | 'message'>,
  lang?: 'vi' | 'en',
) => {
  const title = trimNotificationChapterNumber(notification.title);
  // Mã lô không giúp người đọc nhận ra việc nào nên bỏ hẳn; công đoạn và trang tra ở khung chi tiết.
  const message = trimNotificationChapterNumber(notification.message)
    .replace(LOT_REF, '')
    .replace(UUID, shortRefId);
  const stale = STALE_CELLS_TITLE.exec(title);
  if (stale) {
    const hours = /quá (\d+) giờ/u.exec(message)?.[1];
    return {
      title: translate('collaboration.notifications.cellsStale', { chapter: stale[1] }, lang),
      message: hours
        ? translate('collaboration.notifications.cellsStaleMessage', { hours }, lang)
        : message,
    };
  }
  if (notification.type === 'AssignmentApproved' && title === 'Ô việc của bạn đã được duyệt') {
    const pageApproval = /^Trang (\d+) · (.+) đã duyệt$/u.exec(message);
    if (pageApproval) {
      const [, page, stage] = pageApproval;
      return {
        title: translate('collaboration.notifications.taskGridApproved', undefined, lang),
        message: translate(
          'collaboration.notifications.taskGridPageApproved',
          { page, stage: workStageLabel(stage, lang) },
          lang,
        ),
      };
    }
  }
  const plain = { title, message: localizeUtcStamps(message, lang) };
  if (notification.type !== 'AssignmentAssigned') return plain;

  // Stored task-grid notifications contain the original server template and UTC suffix.
  const assignment = /^Bạn được giao (\d+) ô – (.+)$/u.exec(title);
  if (!assignment) return plain;

  const [, count, stageName] = assignment;
  const stage = workStageLabel(stageName, lang);
  const due = / \(hạn (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC\)$/u.exec(message);
  const date = due ? formatWorkDeadline(`${due[1]}T${due[2]}:00Z`, lang) : '';
  const summary = date && due ? message.slice(0, due.index) : message;
  const description = summary === stageName ? stage : summary;
  return {
    title: translate('collaboration.notifications.taskGridAssigned', { count, stage }, lang),
    message: date
      ? translate(
          'collaboration.notifications.taskGridAssignedWithDeadline',
          { description, date },
          lang,
        )
      : description,
  };
};
