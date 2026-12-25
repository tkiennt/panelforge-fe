import React from 'react';
import {
  Bell,
  BookOpen,
  Check,
  ClipboardCheck,
  Clock,
  MessageSquare,
  Pencil,
  RotateCcw,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui';
import { formatDate, formatDateTime } from '@/lib/format';
import { formatRelativeTime } from '@/shared/features/collaboration/collaborationRules';
import type { NotificationDto } from '@/types';
import {
  daysUntil,
  type NotificationPriority,
  type StuckCellGroup,
} from '@/shared/lib/notificationDetails';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import {
  formatWorkDeadline,
  formatWorkDeadlineTime,
  parseLotReminder,
  workStageLabel,
} from '@/shared/lib/workDisplay';

/** Mọi thông tin bối cảnh có thể gom được cho một thông báo (việc của tôi, chương, series, studio). */
export interface NotificationContext {
  workspaceName?: string | null;
  seriesTitle?: string | null;
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  stageName?: string | null;
  pageNumbers?: number[];
  dueDate?: string | null;
  isOverdue?: boolean;
  brief?: string | null;
  feedback?: string | null;
  submittedAt?: string | null;
  releaseDate?: string | null;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Hạn của việc: số ngày còn lại, quá hạn hay không, nhãn ngắn. */
function describeDue(context: NotificationContext | undefined, c: Translate) {
  const due = context?.dueDate ? daysUntil(context.dueDate) : null;
  const overdue = Boolean(context?.isOverdue) || (due !== null && due < 0);
  const text =
    due === null
      ? null
      : overdue
        ? c('due.overdue', { count: Math.max(1, -due) })
        : due === 0
          ? c('due.today')
          : c('due.left', { count: due });
  return { text, tone: overdue ? 'text-studio-danger' : 'text-studio-ink' };
}
const chapterLabel = (context: NotificationContext | undefined, c: Translate) =>
  context?.chapterNumber != null
    ? `${c('chapterNo', { number: context.chapterNumber })}${context.chapterTitle ? ` · ${context.chapterTitle}` : ''}`
    : null;

const OVERDUE_TYPES = new Set(['AssignmentOverdue', 'ChangeRequestOverdue']);
/** Biểu tượng theo nhóm loại thông báo; xét từ trên xuống, khớp đầu tiên thắng. */
const ICONS: [RegExp, LucideIcon][] = [
  [/Overdue|Due|Idle|Held|AtRisk|Updated/, Clock],
  [/Rework|ChangesRequested|Reopened|SentBack|Returned/, RotateCcw],
  [/Comment|Objected/, MessageSquare],
  [/^Ai/, Sparkles],
  [/Submitted|Stale|Review/, ClipboardCheck],
  [/Approved|Resolved|Accepted|Completed|Locked/, Check],
  [/Assign/, Pencil],
  [/Wallet|Payment|Order/, Wallet],
  [/Bible|Chapter|Script|Story|Episode|Edition/, BookOpen],
];

/** Ô vuông biểu tượng: nền mực cho việc gấp, viền mực cho phần còn lại. */
export const NotificationTile: React.FC<{ type: string; urgent: boolean; unread?: boolean }> = ({
  type,
  urgent,
  unread = false,
}) => {
  const Icon = ICONS.find(([pattern]) => pattern.test(type))?.[1] ?? Bell;
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid size-10 shrink-0 place-items-center border-2 border-studio-ink',
        urgent ? 'bg-studio-ink text-studio-paper-pure' : 'bg-studio-paper-pure text-studio-ink',
      )}
    >
      <Icon className='size-[18px]' />
      {unread && (
        <span className='absolute -top-1.5 -right-1.5 size-3 border-2 border-studio-paper-pure bg-studio-accent' />
      )}
    </span>
  );
};

/** Khung bên phải: thanh đầu, nội dung cuộn, hàng nút ở đáy; dùng cho một tin và cho nhóm tin. */
export const NotificationPaneFrame: React.FC<{
  id: string;
  type: string;
  urgent: boolean;
  section: string;
  createdAt: string;
  title: React.ReactNode;
  danger?: boolean;
  footer: React.ReactNode;
  children?: React.ReactNode;
}> = ({ id, type, urgent, section, createdAt, title, danger, footer, children }) => (
  <article
    aria-labelledby={`notification-pane-title-${id}`}
    data-testid={`notification-pane-${id}`}
    className='flex min-h-0 flex-1 flex-col'
  >
    <p className='flex min-h-12 shrink-0 items-center justify-between gap-3 border-b-2 border-studio-ink px-4 text-sm'>
      <span className='font-bold'>{section}</span>
      <span className='text-xs tabular-nums text-studio-ink-muted'>
        {formatDateTime(createdAt)}
      </span>
    </p>
    <div className='relative min-h-0 flex-1 space-y-5 p-4 sm:p-5 lg:overflow-y-auto'>
      <div className='flex items-start gap-3'>
        <NotificationTile type={type} urgent={urgent} />
        <h2
          id={`notification-pane-title-${id}`}
          className={cn('min-w-0 self-center text-xl font-bold', danger && 'text-studio-danger')}
        >
          {title}
        </h2>
      </div>
      {children}
    </div>
    <div className='flex min-h-16 shrink-0 flex-wrap items-center gap-2 border-t border-studio-ink px-4 py-3 sm:px-5'>
      {footer}
    </div>
  </article>
);

interface RowProps {
  notification: NotificationDto;
  title: React.ReactNode;
  priority: NotificationPriority;
  context?: NotificationContext;
  completed: boolean;
  unread: boolean;
  /** Số tin gộp trong dòng này. */
  count: number;
  selected: boolean;
  onSelect: React.MouseEventHandler<HTMLButtonElement>;
}

export const NotificationListRow: React.FC<RowProps> = ({
  notification: n,
  title,
  priority,
  context,
  completed,
  unread,
  count,
  selected,
  onSelect,
}) => {
  const { t } = useTranslation('notifications');
  const summary = [
    context?.seriesTitle,
    context?.chapterNumber != null && t('center.chapterNo', { number: context.chapterNumber }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <button
      type='button'
      data-testid={`notification-center-item-${n.id}`}
      data-priority={priority}
      data-completed={completed || undefined}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'focus-ring grid min-h-[72px] w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 text-left hover:bg-studio-hover',
        selected && 'bg-studio-hover',
      )}
    >
      <NotificationTile
        type={String(n.type)}
        urgent={priority === 'urgent' && !completed}
        unread={unread}
      />
      <span className='min-w-0'>
        {unread && <span className='sr-only'>{t('center.new')} </span>}
        <span
          className={cn(
            'line-clamp-2 text-sm text-studio-ink [overflow-wrap:anywhere]',
            unread ? 'font-bold' : 'font-medium',
          )}
        >
          {title}
        </span>
        {summary && (
          <span className='mt-0.5 block truncate text-xs text-studio-ink-muted'>{summary}</span>
        )}
      </span>
      <span className='flex flex-col items-end gap-1 text-xs text-studio-ink-muted'>
        <span>{formatRelativeTime(n.createdAt)}</span>
        {count > 1 && (
          <span className='border border-studio-ink px-1.5 font-bold tabular-nums text-studio-ink'>
            {t('center.times', { count })}
          </span>
        )}
      </span>
    </button>
  );
};

interface PaneProps {
  notification: NotificationDto;
  urgent: boolean;
  copy: { title: string; message: string };
  section: string;
  context?: NotificationContext;
  contextLoading?: boolean;
  completed?: boolean;
  /** Đang xem trong thùng rác: nút khôi phục thay cho nút xoá. */
  trashed?: boolean;
  /** Đang gọi API xoá/khôi phục. */
  busy?: boolean;
  /** Ô đang kẹt và người phụ trách, tra từ lưới giao việc của chương. */
  stuckCells?: (StuckCellGroup & { assigneeName?: string | null })[];
  stuckKind?: 'lot' | 'stale' | null;
  /** Lô việc nhắc trong thông báo: công đoạn, trang, người phụ trách. */
  lot?: StuckCellGroup & { assigneeName?: string | null };
  /** Mở màn làm việc của thông báo. */
  onOpen: () => void;
  onMarkUnread: () => void;
  onTrash: () => void;
  onRestore: () => void;
}

/** Khung chi tiết bên phải: đủ thông tin việc được giao để quyết định mà chưa cần mở màn làm việc. */
export const NotificationDetailPane: React.FC<PaneProps> = ({
  notification: n,
  urgent,
  copy,
  section,
  context,
  contextLoading,
  completed = false,
  trashed = false,
  busy = false,
  stuckCells = [],
  stuckKind,
  lot,
  onOpen,
  onMarkUnread,
  onTrash,
  onRestore,
}) => {
  const { t, lang } = useTranslation('notifications');
  const c: Translate = (key, params) => t(`center.${key}`, params);
  const dueInfo = describeDue(context, c);
  const chapterText = chapterLabel(context, c);
  const overdueType = OVERDUE_TYPES.has(String(n.type));

  // Câu nhắc lô việc: hạn thành một ô dữ kiện, chỉ giữ lại lời nhắc.
  const lotReminder = parseLotReminder(n.message);
  const message = (lotReminder ? lotReminder.rest : copy.message).trim();
  const lotDone = Boolean(lot) && stuckCells.length === 0;
  const reminderDays =
    lotReminder && !completed && !lotDone ? daysUntil(lotReminder.dueDate) : null;

  const fields: {
    key: string;
    label: string;
    value: React.ReactNode;
    /** Nội dung dài: chiếm cả hàng. */
    wide?: boolean;
  }[] = [];
  if (context?.workspaceName)
    fields.push({
      key: 'studio',
      label: c('fields.studio'),
      value: context.workspaceName,
    });
  if (context?.seriesTitle)
    fields.push({
      key: 'series',
      label: c('fields.series'),
      value: context.seriesTitle,
    });
  if (chapterText) fields.push({ key: 'chapter', label: c('fields.chapter'), value: chapterText });
  const stageName = context?.stageName ?? (lot && workStageLabel(lot.stageName, lang));
  if (stageName) fields.push({ key: 'stage', label: c('fields.stage'), value: stageName });
  const pageNumbers = context?.pageNumbers?.length ? context.pageNumbers : lot?.pageNumbers;
  if (pageNumbers && pageNumbers.length > 0)
    fields.push({
      key: 'pages',
      label: c('fields.pages'),
      value: c('pagesValue', {
        pages: formatPageRanges(pageNumbers, ''),
        count: pageNumbers.length,
      }),
    });
  if (context?.dueDate)
    fields.push({
      key: 'due',
      label: c('fields.due'),
      value: (
        <span className={cn('font-semibold', dueInfo.tone)}>
          {formatDate(context.dueDate)}
          {dueInfo.text && <span className='ml-1 font-normal'>({dueInfo.text})</span>}
        </span>
      ),
    });
  else if (lotReminder)
    fields.push({
      key: 'due',
      label: c('fields.due'),
      value: (
        <span className={cn(reminderDays !== null && reminderDays < 0 && 'text-studio-danger')}>
          {formatWorkDeadlineTime(lotReminder.dueDate, lang)}{' '}
          {formatWorkDeadline(lotReminder.dueDate, lang)}
          {reminderDays !== null && reminderDays < 0 && (
            <span className='ml-1 font-normal'>({c('due.overdue', { count: -reminderDays })})</span>
          )}
        </span>
      ),
    });
  else if (context?.releaseDate)
    fields.push({
      key: 'release',
      label: c('fields.releaseDate'),
      value: formatDate(context.releaseDate),
    });
  if (context?.submittedAt)
    fields.push({
      key: 'submitted',
      label: c('fields.submittedAt'),
      value: formatDateTime(context.submittedAt),
    });

  if (lot?.assigneeName)
    fields.push({ key: 'assignee', label: c('fields.assignee'), value: lot.assigneeName });
  if (lotDone)
    fields.push({ key: 'stuck', wide: true, label: c('fields.stuck'), value: c('noneLeft') });
  if (stuckCells.length > 0)
    fields.push({
      key: 'stuck',
      wide: true,
      label: c(stuckKind === 'stale' ? 'fields.notStarted' : 'fields.stuck'),
      value: (
        <ul data-testid={`notification-stuck-${n.id}`}>
          {stuckCells.map((group) => {
            const stage = workStageLabel(group.stageName, lang);
            return (
              <li key={`${group.stageName}-${group.assigneeUserId}-${group.pageNumbers[0] ?? 0}`}>
                {group.pageNumbers.length > 0
                  ? c('stuckCells', { pages: group.pageNumbers.join(', '), stage })
                  : c('stuckChapterCell', { stage })}
                {group.assigneeName && (
                  <span className='text-studio-ink-muted'>
                    {' · '}
                    {c('assignee', { name: group.assigneeName })}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ),
    });

  if (context?.brief)
    fields.push({ key: 'brief', wide: true, label: c('fields.brief'), value: context.brief });
  if (context?.feedback)
    fields.push({
      key: 'feedback',
      wide: true,
      label: c('fields.feedback'),
      value: context.feedback,
    });
  // Ô ngắn cuối cùng lẻ cặp thì kéo hết hàng để lưới luôn kín.
  const shortCount = fields.filter((f) => !f.wide).length;
  return (
    <NotificationPaneFrame
      id={n.id}
      type={String(n.type)}
      urgent={urgent}
      section={section}
      createdAt={n.createdAt}
      title={copy.title}
      danger={overdueType && !completed && !lotDone}
      footer={
        <>
          <Button
            variant='primary'
            size='sm'
            className='rounded-none'
            onClick={onOpen}
            disabled={busy}
          >
            {t('viewTaskDetail')}
          </Button>
          {n.readAt && !trashed && (
            <Button
              variant='ghost'
              size='sm'
              className='rounded-none'
              onClick={onMarkUnread}
              disabled={busy}
              data-testid={`notification-unread-${n.id}`}
            >
              {c('markUnread')}
            </Button>
          )}
          <Button
            size='sm'
            className='rounded-none'
            variant='ghost'
            onClick={trashed ? onRestore : onTrash}
            disabled={busy}
            data-testid={`notification-${trashed ? 'restore' : 'trash'}-${n.id}`}
          >
            {c(trashed ? 'restore' : 'moveToTrash')}
          </Button>
        </>
      }
    >
      {message &&
        !copy.title.toLowerCase().includes(message.replace(/[.!]$/, '').toLowerCase()) && (
          <p className='whitespace-pre-line text-sm'>{message}</p>
        )}
      {fields.length ? (
        <dl
          data-testid={`notification-details-${n.id}`}
          className='grid grid-cols-2 border-t border-l border-studio-line-strong text-sm'
        >
          {fields.map((f, i) => (
            <div
              key={f.key}
              className={cn(
                'min-w-0 border-r border-b border-studio-line-strong p-3',
                (f.wide || (shortCount % 2 === 1 && i === shortCount - 1)) && 'col-span-2',
              )}
            >
              <dt className='text-xs text-studio-ink-muted'>{f.label}</dt>
              <dd className='mt-0.5 whitespace-pre-line font-semibold'>{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : contextLoading ? (
        <div role='status'>{t('common.status.loading', 'Loading details...')}</div>
      ) : null}
    </NotificationPaneFrame>
  );
};
