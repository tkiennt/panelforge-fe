import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  ExternalLink,
  Grid3x3,
  PenTool,
  UserPlus,
} from 'lucide-react';
import {
  buildArtistDeskUrl,
  buildChapterProductionUrl,
  buildLettererDeskUrl,
} from '@/app/routePaths';
import { Alert, Badge, Button, Drawer } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { DueChip } from './TaskCard';
import type { TaskGridDto } from '@/types/pipeline';
import { isAssignable, type BoardTask } from './taskBoardModel';
import { TaskAssignForm } from './TaskAssignForm';
import { EditLotDueDialog } from './EditLotDueDialog';
import { StageBadge } from './StageBadge';
import { STATUS_TONES, useBoardFormat } from './useBoardFormat';

export interface TaskDetailDrawerProps {
  workspaceId: string;
  task: BoardTask | null;
  now: number;
  isEditor: boolean;
  showSeries: boolean;
  /** Lưới của chương khi bảng nhúng trong tab Phân công: drawer giao việc tại chỗ. */
  grid?: TaskGridDto | null;
  /**
   * Bảng vai sáng tác: không giao việc. Artist/Letterer mở bàn làm việc cho việc của mình còn đang
   * làm; Editor giữ lối vào duyệt; Writer chỉ xem chương.
   */
  creator?: { role: string; userId: string | null };
  onClose: () => void;
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className='grid grid-cols-[8rem_1fr] items-start gap-3 py-2'>
    <dt className='text-xs text-studio-ink-subtle'>{label}</dt>
    <dd className='min-w-0 text-sm text-studio-ink'>{children}</dd>
  </div>
);

const Person: React.FC<{ id?: string | null; name: string }> = ({ id, name }) => (
  <span className='inline-flex min-w-0 items-center gap-1.5'>
    <AvatarInitials id={id ?? name} name={name} size={20} />
    <span className='truncate'>{name}</span>
  </span>
);

/** Việc người xem còn phải làm (chưa nộp): Artist mở bàn vẽ, Letterer mở bàn chữ (cả việc dịch). */
const WORKER_ACTIVE = new Set(['Assigned', 'InProgress', 'ReworkRequired']);

function ownDeskUrl(
  workspaceId: string,
  task: BoardTask,
  viewer: { role: string; userId: string | null },
): string | null {
  if (!viewer.userId || task.assigneeUserId !== viewer.userId) return null;
  if (!WORKER_ACTIVE.has(task.status)) return null;
  if (viewer.role === 'ARTIST' && !task.languageCode) {
    return buildArtistDeskUrl(workspaceId, task.seriesId, {
      chapterId: task.chapterId,
      page: task.pageNumber ?? undefined,
    });
  }
  if (viewer.role === 'LETTERER') {
    return buildLettererDeskUrl(workspaceId, task.seriesId, {
      chapterId: task.chapterId,
      pageId: task.pageId,
      lang: task.languageCode,
    });
  }
  return null;
}

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  workspaceId,
  task,
  now,
  isEditor,
  showSeries,
  grid,
  creator,
  onClose,
}) => {
  const navigate = useNavigate();
  const { t, cellLabel, formatLong, statusLabel } = useBoardFormat();
  const [editDueOpen, setEditDueOpen] = useState(false);

  if (!task) return null;

  const editableLot =
    !creator && !isEditor && grid && task.gridTask?.lotId
      ? (grid.lots.find((l) => l.id === task.gridTask?.lotId && l.status !== 'Closed') ?? null)
      : null;

  const isTranslation = Boolean(task.languageCode);
  const gridUrl = isTranslation
    ? buildChapterProductionUrl(workspaceId, task.seriesId, {
        chapterId: task.chapterId,
        tab: 'languages',
        lang: task.languageCode,
      })
    : buildChapterProductionUrl(workspaceId, task.seriesId, {
        chapterId: task.chapterId,
        tab: 'grid',
        stage: task.pipelineStageId,
      });
  const inReview =
    task.columnId === 'review' || task.status === 'Submitted' || task.status === 'UnderReview';
  const isChapterReview = task.columnId === 'chapterReview';
  const canOpenReview =
    isEditor && !isTranslation && (isChapterReview || (inReview && Boolean(task.pageId)));
  /** Duyệt cả chương làm ở tab Đọc chương (đọc lại toàn chương rồi xác nhận), không ở tab Duyệt trang. */
  const reviewUrl = canOpenReview
    ? buildChapterProductionUrl(workspaceId, task.seriesId, {
        chapterId: task.chapterId,
        tab: isChapterReview ? 'read' : 'review',
        pageId: isChapterReview ? undefined : (task.pageId ?? undefined),
      })
    : null;
  const canEditAssignment = !isEditor ? !creator : Boolean(task.isApprovalGate);
  const assignInPlace = canEditAssignment && Boolean(grid) && isAssignable(task);
  const canAssign =
    canEditAssignment &&
    !grid &&
    (task.status === 'Unassigned' || (task.status === 'ReworkRequired' && !task.assigneeUserId));
  const deskUrl = creator ? ownDeskUrl(workspaceId, task, creator) : null;
  /** Vai sáng tác không có tab lưới: mở màn chương của vai đó (Artist/Writer/Letterer) thay vì lưới. */
  const creatorChapterUrl =
    creator && !isEditor
      ? buildChapterProductionUrl(workspaceId, task.seriesId, { chapterId: task.chapterId })
      : null;
  const showGridLink = !creatorChapterUrl && (isTranslation || !grid);

  const milestones = [
    { key: 'readyAt', value: task.readyAt },
    { key: 'startedAt', value: task.startedAt },
    { key: 'submittedAt', value: task.submittedAt },
  ].filter((m): m is { key: string; value: string } => Boolean(m.value));

  const go = (url: string) => {
    onClose();
    navigate(url);
  };

  return (
    <Drawer
      isOpen
      title={`${cellLabel(task)} · ${task.stageName}`}
      closeLabel={t('taskBoard.drawer.close')}
      onClose={onClose}
      data-testid='task-board-drawer'
      footer={
        (showGridLink || canAssign || reviewUrl || creatorChapterUrl || deskUrl) && (
          <div className='flex flex-wrap justify-end gap-2'>
            {creatorChapterUrl && (
              <Button
                variant={deskUrl ? 'secondary' : 'primary'}
                leadingIcon={<BookOpen className='size-4' />}
                onClick={() => go(creatorChapterUrl)}
                data-testid='task-board-drawer-chapter'
              >
                {t('taskBoard.drawer.openChapter')}
              </Button>
            )}
            {deskUrl && (
              <Button
                variant='primary'
                leadingIcon={<PenTool className='size-4' />}
                onClick={() => go(deskUrl)}
                data-testid='task-board-drawer-desk'
              >
                {t('taskBoard.drawer.openDesk')}
              </Button>
            )}
            {showGridLink && (
              <Button
                variant={reviewUrl || canAssign ? 'secondary' : 'primary'}
                leadingIcon={<Grid3x3 className='size-4' />}
                onClick={() => go(gridUrl)}
              >
                {isTranslation
                  ? t('taskBoard.drawer.openTranslations')
                  : t('taskBoard.drawer.openGrid')}
              </Button>
            )}
            {canAssign && (
              <Button
                variant='primary'
                leadingIcon={<UserPlus className='size-4' />}
                onClick={() => go(gridUrl)}
              >
                {t('taskBoard.drawer.assign')}
              </Button>
            )}
            {reviewUrl && (
              <Button
                variant='primary'
                leadingIcon={<ClipboardCheck className='size-4' />}
                trailingIcon={<ExternalLink className='size-3.5' />}
                onClick={() => go(reviewUrl)}
              >
                {isChapterReview
                  ? t('taskBoard.drawer.openChapterReview')
                  : t('taskBoard.drawer.openReview')}
              </Button>
            )}
          </div>
        )
      }
    >
      <div className='flex flex-col gap-4 px-5 py-4'>
        {task.isInputOutdated && (
          <Alert tone='warning'>{t('taskBoard.drawer.outdatedNotice')}</Alert>
        )}
        <dl className='divide-y divide-studio-line-soft'>
          {showSeries && <Row label={t('taskBoard.drawer.series')}>{task.seriesTitle}</Row>}
          <Row label={t('taskBoard.drawer.chapter')}>
            {task.chapterTitle
              ? t('taskBoard.drawer.chapterTitled', {
                  chapter: task.chapterNumber,
                  title: task.chapterTitle,
                })
              : t('taskBoard.cell.chapter', { chapter: task.chapterNumber })}
          </Row>
          <Row label={t('taskBoard.drawer.page')}>
            {task.pageNumber != null ? String(task.pageNumber) : t('taskBoard.drawer.wholeChapter')}
          </Row>
          <Row label={t('taskBoard.drawer.stage')}>
            <span className='inline-flex flex-wrap items-center gap-1.5'>
              <StageBadge
                stageName={task.stageName}
                kind={task.languageCode ? 'translate' : undefined}
              />
              {task.isApprovalGate && (
                <Badge tone='warning'>{t('taskBoard.drawer.approvalGate')}</Badge>
              )}
            </span>
          </Row>
          <Row label={t('taskBoard.drawer.status')}>
            <Badge tone={STATUS_TONES[task.status] ?? 'neutral'}>{statusLabel(task.status)}</Badge>
          </Row>
          <Row label={t('taskBoard.drawer.assignee')}>
            {task.assigneeName ? (
              <Person id={task.assigneeUserId} name={task.assigneeName} />
            ) : (
              <span className='text-studio-ink-subtle'>{t('taskBoard.cell.unassigned')}</span>
            )}
          </Row>
          {task.reviewerName && (
            <Row label={t('taskBoard.drawer.reviewer')}>
              <Person id={task.reviewerUserId} name={task.reviewerName} />
            </Row>
          )}
          <Row label={t('taskBoard.drawer.due')}>
            <span className='inline-flex flex-wrap items-center gap-2'>
              {task.dueDate ? (
                <>
                  <DueChip task={task} now={now} />
                  {task.isOverdue && <Badge tone='danger'>{t('taskBoard.cell.overdue')}</Badge>}
                </>
              ) : (
                <span className='text-studio-ink-subtle'>{t('taskBoard.drawer.noDue')}</span>
              )}
              {editableLot && (
                <Button
                  variant='ghost'
                  size='sm'
                  leadingIcon={<CalendarClock className='size-3.5' />}
                  onClick={() => setEditDueOpen(true)}
                  data-testid='task-board-drawer-edit-due'
                >
                  {t('taskBoard.drawer.editDue')}
                </Button>
              )}
            </span>
          </Row>
          {task.openChangeRequests > 0 && (
            <Row label={t('taskBoard.drawer.openCr')}>
              <Badge tone='danger'>
                {t('taskBoard.cell.openCr', { count: task.openChangeRequests })}
              </Badge>
            </Row>
          )}
          {task.awaitingStageName && (
            <Row label={t('taskBoard.drawer.awaiting')}>{task.awaitingStageName}</Row>
          )}
        </dl>
        {assignInPlace && grid && task.gridTask && (
          <section className='rounded-xl border border-studio-line-soft/80 p-3'>
            <h3 className='mb-2 text-xs font-semibold uppercase tracking-wide text-sienna'>
              {t('taskBoard.drawer.assignTitle')}
            </h3>
            <TaskAssignForm
              key={task.taskId}
              workspaceId={workspaceId}
              seriesId={task.seriesId}
              grid={grid}
              tasks={[task.gridTask]}
              onAssigned={onClose}
            />
          </section>
        )}
        {milestones.length > 0 && (
          <section>
            <h3 className='mb-2 text-xs font-semibold uppercase tracking-wide text-sienna'>
              {t('taskBoard.drawer.history')}
            </h3>
            <ol className='flex flex-col gap-1.5 border-l border-studio-line-soft pl-3'>
              {milestones.map((m) => (
                <li key={m.key} className='text-sm text-studio-ink-muted'>
                  <span className='font-medium text-studio-ink'>
                    {t(`taskBoard.drawer.${m.key}`)}
                  </span>{' '}
                  <time dateTime={m.value} className='text-xs text-studio-ink-subtle'>
                    {formatLong(m.value)}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      {editableLot && (
        <EditLotDueDialog
          isOpen={editDueOpen}
          onClose={() => setEditDueOpen(false)}
          chapterId={task.chapterId}
          seriesId={task.seriesId}
          lot={editableLot}
        />
      )}
    </Drawer>
  );
};
