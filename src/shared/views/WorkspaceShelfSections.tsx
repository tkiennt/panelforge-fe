import React from 'react';
import { ArrowRight, Check, ListTodo, Mail, X } from 'lucide-react';
import type { WorkspaceDto, WorkspaceSeriesPreviewDto } from '@/types';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { dueTone, type TodayTask } from './workspaceShelfTasks';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { Alert, Card, CardBody, CardHeader } from '@/shared/ui';

type T = (key: string, paramsOrDefault?: Record<string, string | number> | string) => string;

export interface PendingInvitation {
  workspaceId: string;
  workspaceName: string;
  ownerName: string;
  ownerEmail: string;
  role: string;
  invitedAt: string;
}

/** Lời mời tham gia studio đang chờ (GET /Workspaces/pending-invitations). */
export const PendingInvitations: React.FC<{
  invitations: PendingInvitation[];
  busyId: string | null;
  error: string | null;
  t: T;
  roleLabel: (role: string) => string;
  timeAgo: (date: string) => string;
  onAccept: (inv: PendingInvitation) => void;
  onReject: (inv: PendingInvitation) => void;
}> = ({ invitations, busyId, error, t, roleLabel, timeAgo, onAccept, onReject }) => (
  <Card as='section' featured aria-labelledby='ws-invitations-title' data-testid='ws-invitations'>
    <CardHeader
      icon={<Mail className='w-4 h-4' aria-hidden='true' />}
      title={
        <div className='flex items-center gap-2'>
          <h2 id='ws-invitations-title' className='text-sm font-bold text-studio-ink'>
            {t('workspace.shelf.invitations.title')}
          </h2>
          <span className='rounded-full bg-kraft px-2 py-0.5 font-mono text-xs font-semibold text-kraft-ink tabular-nums'>
            {invitations.length}
          </span>
        </div>
      }
      subtitle={t('workspace.shelf.invitations.subtitle')}
    />
    <CardBody className='pt-2'>
      {error && (
        <Alert tone='danger' className='text-sm mb-3'>
          {error}
        </Alert>
      )}
      <ul className='divide-y divide-studio-line-soft' role='list'>
        {invitations.map((inv) => {
          const busy = busyId === inv.workspaceId;
          return (
            <li
              key={inv.workspaceId}
              className='py-3 flex flex-wrap items-center justify-between gap-3'
            >
              <div className='min-w-0'>
                <p className='text-base font-serif font-bold text-studio-ink truncate'>
                  {inv.workspaceName}
                </p>
                <p className='text-sm text-studio-ink-muted'>
                  {t('workspace.shelf.invitations.from', {
                    owner: inv.ownerName,
                    role: roleLabel(inv.role),
                  })}
                  <span className='text-xs text-studio-ink-subtle'>
                    {' '}
                    · {timeAgo(inv.invitedAt)}
                  </span>
                </p>
              </div>
              <div className='flex items-center gap-2 shrink-0'>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => onReject(inv)}
                  className='ws-btn-secondary ws-focus inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer'
                  aria-label={`${t('workspace.shelf.invitations.reject')}: ${inv.workspaceName}`}
                >
                  <X className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.shelf.invitations.reject')}
                </button>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => onAccept(inv)}
                  className='ws-btn-primary ws-focus inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer'
                  aria-label={`${t('workspace.shelf.invitations.accept')}: ${inv.workspaceName}`}
                >
                  <Check className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.shelf.invitations.accept')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </CardBody>
  </Card>
);

/** "Việc của bạn": việc chưa xong trên mọi studio, lấy từ GET /me/work. */
export const TodayTasks: React.FC<{
  tasks: TodayTask[];
  total: number;
  error: boolean;
  now: number;
  t: T;
  onOpen: (ws: WorkspaceDto) => void;
  onOpenTask?: (task: TodayTask) => void;
  /** Cột hẹp bên phải lưới studio: mỗi việc xếp dọc, nhãn hạn và nút mở xuống dòng dưới. */
  compact?: boolean;
}> = ({ tasks, total, error, now, t, onOpen, onOpenTask, compact = false }) => {
  const reworkTotal = tasks.reduce((sum, item) => sum + (item.assignment.reworkCount ?? 0), 0);
  const startableTotal = tasks.reduce(
    (sum, item) => sum + (item.assignment.startableCount ?? 0),
    0,
  );
  const overdueTotal = tasks.filter(
    (item) => dueTone(item.assignment.dueDate, now) === 'overdue',
  ).length;

  return (
    <Card
      as='section'
      featured
      aria-labelledby='ws-today-title'
      data-testid='ws-today'
      className='border-l-4 border-l-orange-500 shadow-sm'
    >
      <CardHeader
        icon={<ListTodo className='w-4 h-4 text-orange-600' aria-hidden='true' />}
        className='bg-studio-accent-soft/70 border-b border-orange-100/80'
        title={
          <div className='flex items-center gap-2'>
            <h2 id='ws-today-title' className='text-sm font-bold text-studio-ink'>
              {t('workspace.shelf.today.title')}
            </h2>
            <span className='rounded-full bg-orange-600 px-2 py-0.5 font-mono text-xs font-bold text-white tabular-nums'>
              {total}
            </span>
          </div>
        }
        subtitle={
          reworkTotal > 0 || overdueTotal > 0 || startableTotal > 0 ? (
            <span className='flex flex-wrap items-center gap-1.5 pt-0.5 text-xs'>
              {reworkTotal > 0 && (
                <span className='font-semibold text-rose-700 tabular-nums'>
                  {reworkTotal} {t('workspace.shelf.today.reworkShort', 'cần sửa')}
                </span>
              )}
              {overdueTotal > 0 && (
                <span className='font-semibold text-amber-800 tabular-nums'>
                  {reworkTotal > 0 ? '· ' : ''}
                  {overdueTotal} {t('workspace.shelf.today.overdueShort', 'quá hạn')}
                </span>
              )}
              {startableTotal > 0 && (
                <span className='font-medium text-emerald-700 tabular-nums'>
                  {reworkTotal > 0 || overdueTotal > 0 ? '· ' : ''}
                  {startableTotal} {t('workspace.shelf.today.startableShort', 'làm được')}
                </span>
              )}
            </span>
          ) : (
            t('workspace.shelf.today.subtitle')
          )
        }
      />
      <CardBody className='pt-2'>
        {error ? (
          <p className='text-sm text-rose-700 pt-1'>{t('workspace.shelf.today.error')}</p>
        ) : (
          <ul className='divide-y divide-studio-line-soft' role='list'>
            {tasks.map((task) => {
              const { workspace, assignment: a } = task;
              const tone = dueTone(a.dueDate, now);
              const date = formatWorkDeadline(a.dueDate);
              const hasRework = (a.reworkCount ?? 0) > 0;
              const hasOutdated = (a.outdatedCount ?? 0) > 0;
              const handleOpen = () =>
                onOpenTask && a.seriesId ? onOpenTask(task) : onOpen(workspace);

              return (
                <li
                  key={a.id}
                  className={
                    compact
                      ? 'py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5'
                      : 'py-2.5 flex flex-wrap items-center justify-between gap-3'
                  }
                >
                  <div className={compact ? 'min-w-0 basis-full' : 'min-w-0 flex-1'}>
                    <p
                      className={
                        compact
                          ? 'text-sm font-semibold text-studio-ink line-clamp-2'
                          : 'text-sm font-semibold text-studio-ink truncate'
                      }
                    >
                      {a.stageName}
                      <span className='font-normal text-studio-ink-muted'>
                        {' '}
                        · {a.seriesTitle}
                        {a.chapterNumber ? ` · Ch.${a.chapterNumber}` : ''}
                        {a.scopeLabel ? ` · ${a.scopeLabel}` : ''}
                      </span>
                    </p>
                    <p className='text-xs text-studio-ink-subtle truncate'>
                      {workspace.name}
                      {a.note ? ` · "${a.note}"` : a.brief ? ` · ${a.brief}` : ''}
                    </p>
                  </div>
                  {hasRework && (
                    <span className='rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 whitespace-nowrap tabular-nums'>
                      {a.reworkCount} {t('workspace.shelf.today.reworkShort', 'cần sửa')}
                    </span>
                  )}
                  {hasOutdated && (
                    <span className='rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap'>
                      {t('workspace.shelf.today.outdatedShort', 'Đầu vào đổi')}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${
                      tone === 'overdue'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : tone === 'soon'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-studio-hover text-studio-ink-muted border-studio-line-soft'
                    }`}
                  >
                    {tone === 'overdue'
                      ? t('workspace.shelf.today.overdue')
                      : tone === 'none'
                        ? t('workspace.shelf.today.noDue')
                        : t('workspace.shelf.today.due', { date })}
                  </span>
                  <button
                    type='button'
                    onClick={handleOpen}
                    className='ws-focus ml-auto inline-flex items-center gap-1 rounded-full border border-orange-200 bg-studio-accent-soft px-2.5 py-1 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-600 hover:text-white cursor-pointer'
                    aria-label={`${t('workspace.shelf.today.open')}: ${workspace.name}`}
                  >
                    {t('workspace.shelf.today.open')}
                    <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!error && total > tasks.length && (
          <p className='text-xs text-studio-ink-subtle mt-2'>
            {t('workspace.shelf.today.more', { count: total - tasks.length })}
          </p>
        )}
      </CardBody>
    </Card>
  );
};

/**
 * Bìa card khi studio chưa có ảnh bìa riêng: series của studio đứng như các tập truyện trên kệ.
 * Có ảnh bìa series thì dùng ảnh, chưa có thì là gáy sách in tên series theo chiều dọc.
 */
// Chiều cao so le nhẹ như sách thật trên kệ (theo vị trí, không ngẫu nhiên để không nhảy khi render lại)
const SPINE_HEIGHTS = ['h-full', 'h-[90%]', 'h-[95%]'];

export const SeriesShelf: React.FC<{
  series: WorkspaceSeriesPreviewDto[];
  more: number;
  tone: string;
}> = ({ series, more, tone }) => (
  <div className='absolute inset-0 bg-[#F5F2EC]' data-testid='ws-series-shelf'>
    <div className='absolute left-8 right-8 bottom-3 top-7 flex items-end gap-2'>
      {series.map((s, i) =>
        s.coverUrl ? (
          // Có ảnh bìa: tập truyện quay mặt bìa ra ngoài
          <div
            key={s.id}
            title={s.title}
            className='relative h-full aspect-[2/3] rounded-sm overflow-hidden border border-black/10 shadow-sm bg-studio-track'
          >
            <AuthenticatedImage
              src={s.coverUrl}
              alt={s.title}
              loading='lazy'
              className='absolute inset-0 w-full h-full object-cover !bg-transparent'
              fallback={
                <span className='absolute inset-0 flex items-center justify-center p-2 text-center font-serif text-sm font-bold text-studio-ink-muted'>
                  {s.title}
                </span>
              }
            />
          </div>
        ) : (
          // Chưa có ảnh bìa: gáy sách in tên series theo chiều dọc
          <div
            key={s.id}
            title={s.title}
            className={`relative ${SPINE_HEIGHTS[i % SPINE_HEIGHTS.length]} w-12 rounded-[3px] overflow-hidden border border-black/15 shadow-sm`}
            style={{ backgroundColor: tone, filter: i % 2 ? 'brightness(0.88)' : undefined }}
          >
            <span className='absolute inset-x-0 top-2 h-1 bg-white/35' aria-hidden='true' />
            <span className='absolute inset-x-0 bottom-2 h-1 bg-white/35' aria-hidden='true' />
            <span className='absolute inset-0 flex items-start justify-center py-5 font-serif text-sm font-bold text-white [writing-mode:vertical-rl] overflow-hidden whitespace-nowrap text-ellipsis'>
              {s.title}
            </span>
          </div>
        ),
      )}
      {more > 0 && (
        <div className='h-[70%] w-10 rounded-[3px] border border-studio-line bg-studio-paper-pure flex items-center justify-center text-xs font-mono font-semibold text-studio-ink-muted'>
          +{more}
        </div>
      )}
    </div>
    <div
      className='absolute inset-x-0 bottom-0 h-3 bg-[#D9CFBF] border-t border-[#C4B8A5]'
      aria-hidden='true'
    />
  </div>
);
