import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarClock,
  Clock,
  FileText,
  Layers,
  MailOpen,
  MessageSquareWarning,
  RotateCcw,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert, Button } from '@/shared/ui';
import { formatDate, formatDateTime } from '@/lib/format';
import { formatRelativeTime } from '@/shared/features/collaboration/collaborationRules';
import type { NotificationDto } from '@/types';
import {
  daysUntil,
  type NotificationPriority,
  type StuckCellGroup,
} from '@/shared/lib/notificationDetails';
import { notificationRefId, shortRefId, workStageLabel } from '@/shared/lib/workDisplay';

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

export interface NotificationTypeStyle {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bg: string;
}

const PRIORITY_STYLE: Record<NotificationPriority, { chip: string; rail: string }> = {
  urgent: { chip: 'bg-rose-600 text-white', rail: 'border-l-rose-500' },
  action: { chip: 'bg-amber-500 text-stone-900', rail: 'border-l-amber-400' },
  info: { chip: 'bg-studio-hover text-studio-ink-muted', rail: 'border-l-transparent' },
};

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
  const tone = overdue
    ? 'text-rose-700'
    : due !== null && due <= 2
      ? 'text-amber-700'
      : 'text-studio-ink';
  return { due, overdue, text, tone };
}

const chapterLabel = (context: NotificationContext | undefined, c: Translate) =>
  context?.chapterNumber != null
    ? `${c('chapterNo', { number: context.chapterNumber })}${context.chapterTitle ? ` · ${context.chapterTitle}` : ''}`
    : null;

/** Loại đã nói rõ "quá hạn": một badge đỏ là đủ, không kèm chip mức ưu tiên. */
const OVERDUE_TYPES = new Set(['AssignmentOverdue', 'ChangeRequestOverdue']);
const MAX_STUCK_GROUPS = 3;

const COMPLETED_RAIL = 'border-l-emerald-400';

interface RowProps {
  notification: NotificationDto;
  title: string;
  priority: NotificationPriority;
  completed?: boolean;
  typeStyle: NotificationTypeStyle;
  context?: NotificationContext;
  selected: boolean;
  onSelect: () => void;
}

/** Một dòng gọn trong danh sách bên trái (kiểu hộp thư): bấm để mở chi tiết ở khung bên phải. */
export const NotificationListRow: React.FC<RowProps> = ({
  notification: n,
  title,
  priority,
  typeStyle,
  context,
  completed = false,
  selected,
  onSelect,
}) => {
  const { t } = useTranslation('notifications');
  const c: Translate = (key, params) => t(`center.${key}`, params);
  const isUnread = !n.readAt;
  const Icon = typeStyle.icon;
  const dueInfo = describeDue(context, c);
  const summary = [context?.seriesTitle, chapterLabel(context, c), context?.stageName]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type='button'
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      data-testid={`notification-center-item-${n.id}`}
      data-priority={priority}
      data-completed={completed || undefined}
      className={cn(
        // Mức độ đã nằm ở tiêu đề nhóm; vạch trái chỉ đánh dấu thông báo chưa đọc.
        'focus-ring flex w-full cursor-pointer items-center gap-3 border-l-[3px] py-2.5 pl-3 pr-3 text-left transition-colors',
        isUnread && !completed ? 'border-l-studio-accent' : 'border-l-transparent',
        selected
          ? 'bg-studio-accent-soft'
          : isUnread
            ? 'bg-studio-paper-pure hover:bg-studio-hover'
            : 'bg-studio-paper-warm/50 hover:bg-studio-hover',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg border border-studio-line-soft bg-studio-paper-warm',
          completed ? 'text-emerald-600' : typeStyle.color,
          !isUnread && 'opacity-70',
        )}
      >
        <Icon className='size-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='flex min-w-0 items-center gap-1.5'>
          {isUnread && (
            <span
              className='size-2 shrink-0 rounded-full bg-studio-accent'
              role='img'
              aria-label={c('new')}
            />
          )}
          <span
            className={cn(
              'truncate text-sm',
              isUnread ? 'font-semibold text-studio-ink' : 'text-studio-ink-muted',
            )}
          >
            {title}
          </span>
        </span>
        <span className='mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-studio-ink-subtle'>
          {!completed && (
            <span
              className={cn(
                'shrink-0 font-medium',
                isUnread ? typeStyle.color : 'text-studio-ink-muted',
              )}
            >
              {typeStyle.label}
            </span>
          )}
          {summary && (
            <span className='truncate'>
              {completed ? '' : '· '}
              {summary}
            </span>
          )}
        </span>
      </span>
      <span className='flex shrink-0 flex-col items-end gap-0.5'>
        <span
          className='whitespace-nowrap text-xs text-studio-ink-subtle'
          title={formatDateTime(n.createdAt)}
        >
          {formatRelativeTime(n.createdAt)}
        </span>
        {dueInfo.text && !completed && (
          <span className={cn('whitespace-nowrap text-xs font-semibold', dueInfo.tone)}>
            {dueInfo.text}
          </span>
        )}
      </span>
    </button>
  );
};

interface PaneProps {
  notification: NotificationDto;
  copy: { title: string; message: string };
  priority: NotificationPriority;
  typeStyle: NotificationTypeStyle;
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
  /** Công đoạn của lô nhắc trong nội dung thông báo. */
  lotStage?: string;
  /** Mở màn làm việc của thông báo. */
  onOpen: () => void;
  onMarkUnread: () => void;
  onTrash: () => void;
  onRestore: () => void;
  /** Màn hẹp: quay về danh sách. */
  onBack: () => void;
}

/** Khung chi tiết bên phải: đủ thông tin việc được giao để quyết định mà chưa cần mở màn làm việc. */
export const NotificationDetailPane: React.FC<PaneProps> = ({
  notification: n,
  copy,
  priority,
  typeStyle,
  context,
  contextLoading,
  completed = false,
  trashed = false,
  busy = false,
  stuckCells = [],
  stuckKind,
  lotStage,
  onOpen,
  onMarkUnread,
  onTrash,
  onRestore,
  onBack,
}) => {
  const { t, lang } = useTranslation('notifications');
  const c: Translate = (key, params) => t(`center.${key}`, params);
  const Icon = typeStyle.icon;
  const dueInfo = describeDue(context, c);
  const chapterText = chapterLabel(context, c);
  const overdueType = OVERDUE_TYPES.has(String(n.type));

  // Mã lô: hiện tên công đoạn (hoặc mã rút gọn khi chưa tra được), UUID đầy đủ nằm ở tooltip.
  const refId = notificationRefId(n.message);
  const [beforeRef, afterRef] = refId ? copy.message.split(`lô ${shortRefId(refId)}`) : [];
  const lotName =
    refId && lotStage
      ? `${c('lotCells', { stage: workStageLabel(lotStage, lang) })} ${shortRefId(refId)}`
      : refId && `lô ${shortRefId(refId)}`;

  const fields: {
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: React.ReactNode;
    /** Chiếm cả hàng. */
    wide?: boolean;
  }[] = [];
  if (context?.workspaceName)
    fields.push({
      key: 'studio',
      icon: Building2,
      label: c('fields.studio'),
      value: context.workspaceName,
    });
  if (context?.seriesTitle)
    fields.push({
      key: 'series',
      icon: BookOpen,
      label: c('fields.series'),
      value: context.seriesTitle,
    });
  if (chapterText)
    fields.push({ key: 'chapter', icon: FileText, label: c('fields.chapter'), value: chapterText });
  if (context?.stageName)
    fields.push({ key: 'stage', icon: Layers, label: c('fields.stage'), value: context.stageName });
  if (context?.pageNumbers && context.pageNumbers.length > 0)
    fields.push({
      key: 'pages',
      icon: StickyNote,
      label: c('fields.pages'),
      value: c('pagesValue', {
        pages: context.pageNumbers.join(', '),
        count: context.pageNumbers.length,
      }),
    });
  if (context?.dueDate)
    fields.push({
      key: 'due',
      icon: CalendarClock,
      label: c('fields.due'),
      value: (
        <span className={cn('font-semibold', dueInfo.tone)}>
          {formatDate(context.dueDate)}
          {dueInfo.text && <span className='ml-1 font-normal'>({dueInfo.text})</span>}
        </span>
      ),
    });
  else if (context?.releaseDate)
    fields.push({
      key: 'release',
      icon: CalendarClock,
      label: c('fields.releaseDate'),
      value: formatDate(context.releaseDate),
    });
  if (context?.submittedAt)
    fields.push({
      key: 'submitted',
      icon: Clock,
      label: c('fields.submittedAt'),
      value: formatDateTime(context.submittedAt),
    });

  if (stuckCells.length > 0)
    fields.push({
      key: 'stuck',
      icon: Layers,
      label: c(stuckKind === 'stale' ? 'fields.notStarted' : 'fields.stuck'),
      wide: true,
      value: (
        <ul data-testid={`notification-stuck-${n.id}`}>
          {stuckCells.slice(0, MAX_STUCK_GROUPS).map((group) => {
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
          {stuckCells.length > MAX_STUCK_GROUPS && (
            <li className='text-studio-ink-subtle'>
              {c('moreStuck', { count: stuckCells.length - MAX_STUCK_GROUPS })}
            </li>
          )}
        </ul>
      ),
    });

  return (
    <article
      aria-labelledby={`notification-pane-title-${n.id}`}
      data-testid={`notification-pane-${n.id}`}
      className={cn(
        'border-b border-studio-line-soft px-2 py-3 space-y-4 border-l-4',
        completed ? COMPLETED_RAIL : PRIORITY_STYLE[priority].rail,
      )}
    >
      <button
        type='button'
        onClick={onBack}
        className='focus-ring inline-flex cursor-pointer items-center gap-1 rounded text-xs font-semibold text-studio-ink-muted hover:text-studio-ink lg:hidden'
      >
        <ArrowLeft className='size-3.5' aria-hidden='true' />
        {c('backToList')}
      </button>

      <header className='flex items-start gap-3'>
        <span
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-xl border',
            typeStyle.bg,
            typeStyle.color,
          )}
        >
          <Icon className='size-5' />
        </span>
        <div className='min-w-0 flex-1 space-y-1'>
          {/* Việc đã hoàn thành: bỏ chip mức ưu tiên và trạng thái cũ (vd. "Chờ xét duyệt"). */}
          {!completed && (
            <div className='flex flex-wrap items-center gap-1.5'>
              {!overdueType && (
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide',
                    PRIORITY_STYLE[priority].chip,
                  )}
                >
                  {c(`priority.${priority}`)}
                </span>
              )}
              <span
                className={cn(
                  'rounded px-2 py-0.5 text-xs font-semibold',
                  overdueType
                    ? PRIORITY_STYLE.urgent.chip
                    : ['border', typeStyle.bg, typeStyle.color],
                )}
              >
                {typeStyle.label}
              </span>
            </div>
          )}
          <h2
            id={`notification-pane-title-${n.id}`}
            className='font-serif text-xl font-bold leading-snug text-studio-ink'
          >
            {copy.title}
          </h2>
          <p className='flex items-center gap-1 font-mono text-xs text-studio-ink-subtle'>
            <Clock className='size-3' aria-hidden='true' />
            {formatDateTime(n.createdAt)} · {formatRelativeTime(n.createdAt)}
          </p>
        </div>
        {n.readAt && !trashed && (
          <Button
            size='icon'
            radius='xl'
            variant='ghost'
            className='rounded-[6px]'
            onClick={onMarkUnread}
            title={c('markUnread')}
            aria-label={c('markUnread')}
            data-testid={`notification-unread-${n.id}`}
          >
            <MailOpen aria-hidden='true' />
          </Button>
        )}
      </header>

      {copy.message && (
        <p className='whitespace-pre-line text-sm leading-relaxed text-studio-ink'>
          {afterRef === undefined ? (
            copy.message
          ) : (
            <>
              {beforeRef}
              <span title={refId} className='cursor-help underline decoration-dotted'>
                {lotName}
              </span>
              {afterRef}
            </>
          )}
        </p>
      )}

      {fields.length > 0 ? (
        <dl
          className='border-t border-studio-line pt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2'
          data-testid={`notification-details-${n.id}`}
        >
          {fields.map((f) => {
            const FieldIcon = f.icon;
            return (
              <div
                key={f.key}
                className={cn('flex min-w-0 items-start gap-2', f.wide && 'sm:col-span-2')}
              >
                <FieldIcon
                  className='mt-0.5 size-4 shrink-0 text-studio-ink-subtle'
                  aria-hidden='true'
                />
                <div className='min-w-0'>
                  <dt className='text-xs text-studio-ink-subtle'>{f.label}</dt>
                  <dd className='break-words font-medium text-studio-ink'>{f.value}</dd>
                </div>
              </div>
            );
          })}
        </dl>
      ) : contextLoading ? (
        <div role='status' className='h-24 animate-pulse rounded-xl bg-studio-paper-warm'>
          <span className='sr-only'>{t('common.status.loading', 'Loading details...')}</span>
        </div>
      ) : null}

      {context?.brief && (
        <Alert tone='info' icon={<StickyNote className='size-4' />}>
          <span className='font-semibold'>{c('fields.brief')}:</span> {context.brief}
        </Alert>
      )}
      {context?.feedback && (
        <Alert tone='danger' icon={<MessageSquareWarning className='size-4' />}>
          <span className='font-semibold'>{c('fields.feedback')}:</span> {context.feedback}
        </Alert>
      )}

      <div className='flex flex-wrap items-center gap-2'>
        <Button
          variant='primary'
          radius='xl'
          className='rounded-[6px]'
          onClick={onOpen}
          trailingIcon={<ArrowRight aria-hidden='true' />}
        >
          {t('viewTaskDetail')}
        </Button>
        {trashed ? (
          <Button
            radius='xl'
            className='rounded-[6px]'
            onClick={onRestore}
            disabled={busy}
            data-testid={`notification-restore-${n.id}`}
            leadingIcon={<RotateCcw aria-hidden='true' />}
          >
            {c('restore')}
          </Button>
        ) : (
          <Button
            radius='xl'
            variant='ghost'
            className='rounded-[6px]'
            onClick={onTrash}
            disabled={busy}
            data-testid={`notification-trash-${n.id}`}
            leadingIcon={<Trash2 aria-hidden='true' />}
          >
            {c('moveToTrash')}
          </Button>
        )}
      </div>
    </article>
  );
};
