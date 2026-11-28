import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, Card, CardBody, CardHeader, CountChip, ProgressBar } from '@/shared/ui';
import {
  buildEditorDeskUrl,
  buildProductionWorkspaceUrl,
  buildScriptReviewUrl,
  buildSeriesExportUrl,
} from '@/app/routePaths';
import type { ChapterReviewStatsDto } from '@/types/pipeline';
import { isReadyForChapterApproval, phaseOf, type ProductionPhase } from './phaseOf';

export interface PhaseWorkBoardProps {
  workspaceId: string;
  seriesId: string;
  rows: ChapterReviewStatsDto[];
  role: 'editor' | 'producer';
  onOpenChapter?: (chapterId: string) => void;
}

export const PhaseWorkBoard: React.FC<PhaseWorkBoardProps> = ({
  workspaceId,
  seriesId,
  rows,
  role,
  onOpenChapter,
}) => {
  const { t, lang } = useTranslation('review');
  const numberFmt = new Intl.NumberFormat(lang);

  const preChapters = rows.filter((r) => phaseOf(r) === 'pre');
  const inChapters = rows.filter((r) => phaseOf(r) === 'in');
  const postChapters = rows.filter((r) => phaseOf(r) === 'post');

  const renderPreChapter = (ch: ChapterReviewStatsDto) => {
    const isDraft = ch.scriptStatus === 'Draft';
    const isInReview = ch.scriptStatus === 'InReview';

    let doingLabel = t('phaseWorkBoard.doingScriptSubmitted');
    if (isDraft) doingLabel = t('phaseWorkBoard.doingDraft');
    else if (ch.scriptStatus === 'Frozen') doingLabel = t('phaseWorkBoard.doingScriptFrozen');

    let waitingLabel = t('phaseWorkBoard.waitingWriterDraft');
    let badgeNode = <Badge tone='neutral'>{t('phaseWorkBoard.roleWriter')}</Badge>;

    if (isInReview) {
      if (role === 'editor') {
        waitingLabel = t('phaseWorkBoard.waitingEditorReviewScript');
        badgeNode = <Badge tone='brand'>{t('phaseWorkBoard.roleEditor')}</Badge>;
      } else {
        waitingLabel = t('phaseWorkBoard.waitingProducerStartProduction');
        badgeNode = <Badge tone='info'>{t('phaseWorkBoard.roleProducer')}</Badge>;
      }
    }

    let actionNode: React.ReactNode = null;
    if (isInReview) {
      if (role === 'editor') {
        actionNode = (
          <Link
            to={buildScriptReviewUrl(workspaceId, seriesId, ch.chapterId)}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
          >
            {t('phaseWorkBoard.actionReviewScript')}
          </Link>
        );
      } else if (role === 'producer') {
        actionNode = (
          <Link
            to={buildScriptReviewUrl(workspaceId, seriesId, ch.chapterId)}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
          >
            {t('phaseWorkBoard.actionStartProduction')}
          </Link>
        );
      }
    }

    return { doingLabel, waitingLabel, badgeNode, actionNode };
  };

  const renderInChapter = (ch: ChapterReviewStatsDto) => {
    const total = ch.tasksTotal ?? 0;
    const approved = ch.tasksApproved ?? 0;
    const pct = total > 0 ? Math.round((approved * 100) / total) : 0;
    const waitingPages = (ch.waitingReview ?? 0) + (ch.inReview ?? 0);
    const openCr = ch.openChangeRequests ?? 0;
    const resolvedCr = ch.resolvedChangeRequests ?? 0;
    const overdue = ch.tasksOverdue ?? 0;

    const baseDesk = buildEditorDeskUrl(workspaceId, seriesId, { chapterId: ch.chapterId });
    const deskInUrl = `${baseDesk}${baseDesk.includes('?') ? '&' : '?'}phase=in`;

    let actionNode: React.ReactNode = null;
    if (role === 'editor') {
      if (waitingPages > 0 || resolvedCr > 0) {
        actionNode = (
          <Link
            to={deskInUrl}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
          >
            {t('phaseWorkBoard.actionReviewPages')}
          </Link>
        );
      }
    } else if (role === 'producer') {
      actionNode = (
        <Link
          to={buildProductionWorkspaceUrl(workspaceId, seriesId, {
            chapterId: ch.chapterId,
            tab: 'progress',
          })}
          onClick={(e) => e.stopPropagation()}
          className='focus-ring inline-flex items-center rounded-md bg-stone-800 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-stone-900'
        >
          {t('phaseWorkBoard.actionTrackProduction')}
        </Link>
      );
    }

    return {
      total,
      approved,
      pct,
      waitingPages,
      openCr,
      resolvedCr,
      overdue,
      actionNode,
    };
  };

  const renderPostChapter = (ch: ChapterReviewStatsDto) => {
    const isReady = isReadyForChapterApproval(ch);
    const isApproved = ch.status === 'ChapterApproved';
    const isPublished = ch.status === 'HandedOffAndPublished';
    const edInReview = ch.editionsInReview ?? 0;
    const edApproved = ch.editionsEditorApproved ?? 0;

    let doingLabel = t('phaseWorkBoard.doingWaitingHandoff');
    if (isReady) doingLabel = t('phaseWorkBoard.doingReadyForClose');
    else if (isPublished) doingLabel = t('phaseWorkBoard.doingHandedOff');

    let waitingLabel = '';
    let badgeNode: React.ReactNode = null;

    if (isReady) {
      waitingLabel = t('phaseWorkBoard.waitingProducerClose');
      badgeNode = <Badge tone='info'>{t('phaseWorkBoard.roleProducer')}</Badge>;
    } else if (isApproved) {
      if (edInReview > 0) {
        waitingLabel = t('phaseWorkBoard.waitingEditionsReview', {
          count: numberFmt.format(edInReview),
        });
        badgeNode = <Badge tone='brand'>{t('phaseWorkBoard.roleEditor')}</Badge>;
      } else if (edApproved > 0) {
        waitingLabel = t('phaseWorkBoard.waitingEditionsPublish', {
          count: numberFmt.format(edApproved),
        });
        badgeNode = <Badge tone='info'>{t('phaseWorkBoard.roleProducer')}</Badge>;
      } else {
        waitingLabel = t('phaseWorkBoard.waitingProducerHandoff');
        badgeNode = <Badge tone='info'>{t('phaseWorkBoard.roleProducer')}</Badge>;
      }
    } else if (isPublished) {
      waitingLabel = t('phaseWorkBoard.statusCompleted');
      badgeNode = <Badge tone='success'>{t('phaseWorkBoard.badgePublished')}</Badge>;
    }

    let actionNode: React.ReactNode = null;
    const baseDesk = buildEditorDeskUrl(workspaceId, seriesId, { chapterId: ch.chapterId });
    const deskPostUrl = `${baseDesk}${baseDesk.includes('?') ? '&' : '?'}phase=post`;

    if (role === 'editor') {
      if (isApproved && edInReview > 0) {
        actionNode = (
          <Link
            to={deskPostUrl}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
          >
            {t('phaseWorkBoard.actionReviewEditions')}
          </Link>
        );
      }
    } else if (role === 'producer') {
      if (isReady) {
        actionNode = (
          <Link
            to={buildSeriesExportUrl(workspaceId, seriesId, ch.chapterId)}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
          >
            {t('phaseWorkBoard.actionCloseChapter')}
          </Link>
        );
      } else if (isApproved) {
        if (edApproved > 0) {
          actionNode = (
            <Link
              to={buildSeriesExportUrl(workspaceId, seriesId, ch.chapterId)}
              onClick={(e) => e.stopPropagation()}
              className='focus-ring inline-flex items-center rounded-md bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-orange-700'
            >
              {t('phaseWorkBoard.actionApprovePublish')}
            </Link>
          );
        } else {
          actionNode = (
            <Link
              to={buildSeriesExportUrl(workspaceId, seriesId, ch.chapterId)}
              onClick={(e) => e.stopPropagation()}
              className='focus-ring inline-flex items-center rounded-md bg-stone-800 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-stone-900'
            >
              {t('phaseWorkBoard.actionHandoff')}
            </Link>
          );
        }
      } else if (isPublished) {
        actionNode = (
          <Link
            to={buildSeriesExportUrl(workspaceId, seriesId, ch.chapterId)}
            onClick={(e) => e.stopPropagation()}
            className='focus-ring inline-flex items-center rounded-md border border-stone-300 px-2.5 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-100'
          >
            {t('phaseWorkBoard.actionViewPublished')}
          </Link>
        );
      }
    }

    return { doingLabel, waitingLabel, badgeNode, actionNode };
  };

  const renderCardWrapper = (
    ch: ChapterReviewStatsDto,
    actionNode: React.ReactNode,
    children: React.ReactNode,
  ) => {
    const isInteractive = Boolean(onOpenChapter);
    return (
      <div
        key={ch.chapterId}
        data-testid={`phase-card-${ch.chapterId}`}
        role={isInteractive ? 'button' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        onClick={isInteractive ? () => onOpenChapter?.(ch.chapterId) : undefined}
        onKeyDown={
          isInteractive
            ? (e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  onOpenChapter?.(ch.chapterId);
                }
              }
            : undefined
        }
        className={cn(
          'space-y-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3 transition',
          isInteractive && 'cursor-pointer hover:border-stone-300 hover:bg-stone-100/80',
        )}
      >
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0 flex-1'>
            <h3 className='truncate text-sm font-semibold text-stone-900'>
              {t('phaseWorkBoard.chapterTitle', { number: ch.chapterNumber })}
              {ch.title ? `: ${ch.title}` : ''}
            </h3>
          </div>
          {actionNode && <div className='shrink-0'>{actionNode}</div>}
        </div>
        {children}
      </div>
    );
  };

  return (
    <div
      className='grid grid-cols-1 gap-4 lg:grid-cols-3'
      data-testid='phase-work-board'
      aria-label={t('phaseWorkBoard.ariaLabel')}
    >
      {/* Cột 1: Tiền kỳ (Pre-production) */}
      <Card className='flex h-full flex-col'>
        <CardHeader
          title={t('phaseWorkBoard.colPre')}
          actions={<CountChip>{numberFmt.format(preChapters.length)}</CountChip>}
        />
        <CardBody className='flex-1 space-y-2.5 p-3'>
          {preChapters.length === 0 ? (
            <p className='py-6 text-center text-xs text-stone-400'>
              {t('phaseWorkBoard.emptyPre')}
            </p>
          ) : (
            preChapters.map((ch) => {
              const { doingLabel, waitingLabel, badgeNode, actionNode } = renderPreChapter(ch);
              return renderCardWrapper(
                ch,
                actionNode,
                <>
                  <p className='text-xs text-stone-600'>{doingLabel}</p>
                  <div className='flex flex-wrap items-center gap-1.5 text-xs text-stone-600'>
                    <span>{waitingLabel}</span>
                    {badgeNode}
                  </div>
                </>,
              );
            })
          )}
        </CardBody>
      </Card>

      {/* Cột 2: Sản xuất (In Production) */}
      <Card className='flex h-full flex-col'>
        <CardHeader
          title={t('phaseWorkBoard.colIn')}
          actions={<CountChip>{numberFmt.format(inChapters.length)}</CountChip>}
        />
        <CardBody className='flex-1 space-y-2.5 p-3'>
          {inChapters.length === 0 ? (
            <p className='py-6 text-center text-xs text-stone-400'>{t('phaseWorkBoard.emptyIn')}</p>
          ) : (
            inChapters.map((ch) => {
              const {
                total,
                approved,
                pct,
                waitingPages,
                openCr,
                resolvedCr,
                overdue,
                actionNode,
              } = renderInChapter(ch);

              const hasCr = openCr > 0 || resolvedCr > 0;
              const hasNoPending = waitingPages === 0 && !hasCr && overdue === 0;

              return renderCardWrapper(
                ch,
                actionNode,
                <>
                  {/* Dòng đang làm: ProgressBar */}
                  <div className='space-y-1'>
                    <div className='flex items-center justify-between text-xs text-stone-600'>
                      <span>{t('phaseWorkBoard.doingTasksApproved')}</span>
                      <span className='font-mono tabular-nums text-stone-700'>
                        {numberFmt.format(approved)}/{numberFmt.format(total)} (
                        {numberFmt.format(pct)}%)
                      </span>
                    </div>
                    <ProgressBar
                      value={pct}
                      max={100}
                      tone='brand'
                      label={t('phaseWorkBoard.doingTasksApproved')}
                      className='h-1.5'
                    />
                  </div>

                  {/* Dòng chờ + Badge */}
                  <div className='flex flex-wrap items-center gap-1.5 text-xs text-stone-600'>
                    {waitingPages > 0 && (
                      <div className='flex items-center gap-1'>
                        <span>
                          {t('phaseWorkBoard.waitingPagesToReview', {
                            count: numberFmt.format(waitingPages),
                          })}
                        </span>
                        <Badge tone='brand'>{t('phaseWorkBoard.roleEditor')}</Badge>
                      </div>
                    )}

                    {hasCr && (
                      <div className='flex items-center gap-1'>
                        <span>
                          {t('phaseWorkBoard.changeRequestsSummary', {
                            open: numberFmt.format(openCr),
                            verify: numberFmt.format(resolvedCr),
                          })}
                        </span>
                        {openCr > 0 && (
                          <Badge tone='warning'>{t('phaseWorkBoard.roleArtist')}</Badge>
                        )}
                        {resolvedCr > 0 && (
                          <Badge tone='brand'>{t('phaseWorkBoard.roleEditor')}</Badge>
                        )}
                      </div>
                    )}

                    {overdue > 0 && (
                      <span className='font-semibold text-rose-700'>
                        {t('phaseWorkBoard.overdueBadge', { count: numberFmt.format(overdue) })}
                      </span>
                    )}

                    {hasNoPending && (
                      <div className='flex items-center gap-1'>
                        <span>{t('phaseWorkBoard.waitingArtistDrawing')}</span>
                        <Badge tone='warning'>{t('phaseWorkBoard.roleArtist')}</Badge>
                      </div>
                    )}
                  </div>
                </>,
              );
            })
          )}
        </CardBody>
      </Card>

      {/* Cột 3: Hậu kỳ (Post Production) */}
      <Card className='flex h-full flex-col'>
        <CardHeader
          title={t('phaseWorkBoard.colPost')}
          actions={<CountChip>{numberFmt.format(postChapters.length)}</CountChip>}
        />
        <CardBody className='flex-1 space-y-2.5 p-3'>
          {postChapters.length === 0 ? (
            <p className='py-6 text-center text-xs text-stone-400'>
              {t('phaseWorkBoard.emptyPost')}
            </p>
          ) : (
            postChapters.map((ch) => {
              const { doingLabel, waitingLabel, badgeNode, actionNode } = renderPostChapter(ch);
              return renderCardWrapper(
                ch,
                actionNode,
                <>
                  <p className='text-xs text-stone-600'>{doingLabel}</p>
                  <div className='flex flex-wrap items-center gap-1.5 text-xs text-stone-600'>
                    <span>{waitingLabel}</span>
                    {badgeNode}
                  </div>
                </>,
              );
            })
          )}
        </CardBody>
      </Card>
    </div>
  );
};
