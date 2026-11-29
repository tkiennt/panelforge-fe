import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BookMarked,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  FileText,
  Filter,
  Kanban,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  buildBibleUrl,
  buildProductionWorkspaceUrl,
  buildScriptReviewUrl,
  buildSeriesExportUrl,
  buildTaskReviewUrl,
} from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import {
  chapterPhase,
  isReadyForSignOff,
  type ProductionPhase,
} from '@/shared/lib/productionPhase';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  type SurfaceTone,
} from '@/shared/ui';
import type {
  ChapterReviewStatsDto,
  SeriesActiveTaskDto,
  SeriesReviewStatsDto,
  WorkspaceRole,
} from '@/types';

export interface SeriesWorkBoardViewProps {
  workspaceRole?: WorkspaceRole | string | null;
}

type FilterStatus = 'all' | 'ready' | 'in_progress' | 'review' | 'rework' | 'overdue';

export const SeriesWorkBoardView: React.FC<SeriesWorkBoardViewProps> = ({ workspaceRole }) => {
  const { t, lang } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const phaseParam = searchParams.get('phase');
  const activePhase: ProductionPhase =
    phaseParam === 'pre' || phaseParam === 'post' ? phaseParam : 'in';

  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [filterAssignee, setFilterAssignee] = useState<string>('all');
  const [filterChapter, setFilterChapter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [series, setSeries] = useState<SeriesDetailDto | null>(null);
  const [activeTasks, setActiveTasks] = useState<SeriesActiveTaskDto[]>([]);
  const [reviewStats, setReviewStats] = useState<SeriesReviewStatsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const normalizedRole = workspaceRole ? String(workspaceRole).toUpperCase() : '';
  const isProducer = normalizedRole === 'PRODUCER' || normalizedRole === 'ADMINISTRATOR';
  const isEditor = normalizedRole === 'EDITOR';

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const [seriesData, tasksData, statsData] = await Promise.all([
        seriesService.getSeriesById(seriesId).catch(() => null),
        assignmentService.getSeriesActiveTasks(seriesId).catch(() => []),
        assignmentService.getSeriesReviewStats(seriesId).catch(() => null),
      ]);
      setSeries(seriesData);
      setActiveTasks(tasksData || []);
      setReviewStats(statsData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [seriesId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectPhase = (phase: ProductionPhase) => {
    const next = new URLSearchParams(searchParams);
    next.set('phase', phase);
    setSearchParams(next);
  };

  const preProductionChapters = useMemo(() => {
    if (!reviewStats?.chapters) return [];
    return reviewStats.chapters.filter((c) => chapterPhase(c) === 'pre');
  }, [reviewStats?.chapters]);

  const postProductionChapters = useMemo(() => {
    if (!reviewStats?.chapters) return [];
    return reviewStats.chapters.filter((c) => chapterPhase(c) === 'post');
  }, [reviewStats?.chapters]);

  const chaptersReadyToClose = useMemo(() => {
    return postProductionChapters.filter((c) => isReadyForSignOff(c));
  }, [postProductionChapters]);

  const chaptersApproved = useMemo(() => {
    return postProductionChapters.filter(
      (c) => c.status === 'ChapterApproved' && !isReadyForSignOff(c),
    );
  }, [postProductionChapters]);

  const chaptersHandedOff = useMemo(() => {
    return postProductionChapters.filter((c) => c.status === 'HandedOffAndPublished');
  }, [postProductionChapters]);

  const bibleReviewSummary = reviewStats?.bible;
  const biblePendingCount =
    (bibleReviewSummary?.conceptSubmitted ?? 0) + (bibleReviewSummary?.reworkRequired ?? 0);

  const preCount = preProductionChapters.length + (biblePendingCount > 0 ? 1 : 0);
  const inCount = activeTasks.length;
  const postCount = postProductionChapters.length;

  const uniqueAssignees = useMemo(() => {
    const map = new Map<string, string>();
    activeTasks.forEach((t) => {
      if (t.assigneeUserId && t.assigneeName) {
        map.set(t.assigneeUserId, t.assigneeName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [activeTasks]);

  const uniqueChapters = useMemo(() => {
    const map = new Map<string, { id: string; number: number; title?: string | null }>();
    activeTasks.forEach((t) => {
      if (!map.has(t.chapterId)) {
        map.set(t.chapterId, {
          id: t.chapterId,
          number: t.chapterNumber,
          title: t.chapterTitle,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.number - b.number);
  }, [activeTasks]);

  const filteredTasks = useMemo(() => {
    return activeTasks.filter((task) => {
      if (filterStatus === 'ready' && task.status !== 'Assigned') return false;
      if (filterStatus === 'in_progress' && task.status !== 'InProgress') return false;
      if (filterStatus === 'review' && task.status !== 'Submitted' && task.status !== 'UnderReview')
        return false;
      if (filterStatus === 'rework' && task.status !== 'ReworkRequired') return false;
      if (filterStatus === 'overdue' && !task.isOverdue) return false;

      if (filterAssignee === 'unassigned' && task.assigneeUserId) return false;
      if (
        filterAssignee !== 'all' &&
        filterAssignee !== 'unassigned' &&
        task.assigneeUserId !== filterAssignee
      )
        return false;

      if (filterChapter !== 'all' && task.chapterId !== filterChapter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const stageMatch = task.stageName.toLowerCase().includes(q);
        const assigneeMatch = task.assigneeName?.toLowerCase().includes(q);
        const chapterMatch =
          `chương ${task.chapterNumber}`.includes(q) ||
          `ch. ${task.chapterNumber}`.includes(q) ||
          task.chapterTitle?.toLowerCase().includes(q);
        const pageMatch = task.pageNumber ? `trang ${task.pageNumber}`.includes(q) : false;
        if (!stageMatch && !assigneeMatch && !chapterMatch && !pageMatch) return false;
      }

      return true;
    });
  }, [activeTasks, filterStatus, filterAssignee, filterChapter, searchQuery]);

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(d);
    } catch {
      return null;
    }
  };

  const renderStatusBadge = (task: SeriesActiveTaskDto) => {
    let tone: SurfaceTone = 'neutral';
    let label = task.status;

    switch (task.status) {
      case 'Assigned':
        tone = 'info';
        label = t('workBoard.filter.ready', 'Chờ bắt đầu');
        break;
      case 'InProgress':
        tone = 'warning';
        label = t('workBoard.filter.inProgress', 'Đang làm');
        break;
      case 'Submitted':
      case 'UnderReview':
        tone = 'info';
        label = t('workBoard.filter.review', 'Chờ duyệt');
        break;
      case 'ReworkRequired':
        tone = 'danger';
        label = t('workBoard.filter.rework', 'Làm lại');
        break;
      default:
        break;
    }

    return <Badge tone={tone}>{label}</Badge>;
  };

  return (
    <div
      className='max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6'
      data-testid='series-work-board'
    >
      <PageHeader
        title={t('workBoard.title', 'Việc đang làm')}
        description={t(
          'workBoard.subtitle',
          'Theo dõi và xử lý việc trên toàn bộ các giai đoạn sản xuất.',
        )}
        eyebrow={series ? series.title : undefined}
        actions={
          <Button
            variant='ghost'
            size='sm'
            onClick={loadData}
            disabled={loading}
            leadingIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            {t('common.refresh', 'Làm mới')}
          </Button>
        }
      />

      {error && (
        <Alert tone='danger' title={t('common.error', 'Đã xảy ra lỗi')}>
          {error}
        </Alert>
      )}

      {/* Tabs theo 3 giai đoạn sản xuất */}
      <div className='border-b border-stone-200'>
        <div
          className='flex items-center gap-2'
          role='tablist'
          aria-label={t('workBoard.title', 'Việc đang làm')}
        >
          <button
            type='button'
            role='tab'
            data-testid='work-board-tab-pre'
            aria-selected={activePhase === 'pre'}
            onClick={() => handleSelectPhase('pre')}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-2 ${
              activePhase === 'pre'
                ? 'border-orange-600 text-orange-600 bg-orange-50/50'
                : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <span>{t('workBoard.phases.pre', 'Tiền sản xuất')}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activePhase === 'pre'
                  ? 'bg-orange-100 text-orange-700'
                  : 'bg-stone-100 text-stone-600'
              }`}
            >
              {preCount}
            </span>
          </button>

          <button
            type='button'
            role='tab'
            data-testid='work-board-tab-in'
            aria-selected={activePhase === 'in'}
            onClick={() => handleSelectPhase('in')}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-2 ${
              activePhase === 'in'
                ? 'border-orange-600 text-orange-600 bg-orange-50/50'
                : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <span>{t('workBoard.phases.in', 'Sản xuất')}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activePhase === 'in'
                  ? 'bg-orange-100 text-orange-700'
                  : 'bg-stone-100 text-stone-600'
              }`}
            >
              {inCount}
            </span>
          </button>

          <button
            type='button'
            role='tab'
            data-testid='work-board-tab-post'
            aria-selected={activePhase === 'post'}
            onClick={() => handleSelectPhase('post')}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-2 ${
              activePhase === 'post'
                ? 'border-orange-600 text-orange-600 bg-orange-50/50'
                : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <span>{t('workBoard.phases.post', 'Hậu kỳ')}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activePhase === 'post'
                  ? 'bg-orange-100 text-orange-700'
                  : 'bg-stone-100 text-stone-600'
              }`}
            >
              {postCount}
            </span>
          </button>
        </div>
      </div>

      {/* Tab 1: Tiền sản xuất */}
      {activePhase === 'pre' && (
        <div className='space-y-6' data-testid='work-board-pre-content'>
          {preCount === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className='w-6 h-6 text-emerald-600' />}
              title={t(
                'workBoard.pre.empty',
                'Không có chương hoặc thiết kế Bible nào ở giai đoạn Tiền sản xuất.',
              )}
            />
          ) : (
            <>
              {biblePendingCount > 0 && (
                <Card data-testid='bible-review-card'>
                  <CardHeader
                    title={t('workBoard.pre.bibleTitle', 'Thiết kế Series Bible')}
                    subtitle={t(
                      'workBoard.pre.biblePending',
                      {
                        submitted: bibleReviewSummary?.conceptSubmitted ?? 0,
                        rework: bibleReviewSummary?.reworkRequired ?? 0,
                      },
                      'Có {submitted} concept chờ xác nhận và {rework} yêu cầu vẽ lại.',
                    )}
                  />
                  <CardBody>
                    <div className='flex items-center justify-between'>
                      <div className='flex items-center gap-2'>
                        <Badge tone='warning'>
                          {t(
                            'bibleReview.pendingConcepts',
                            {
                              count: bibleReviewSummary?.conceptSubmitted ?? 0,
                            },
                            '{count} concept chờ xác nhận',
                          )}
                        </Badge>
                        {(bibleReviewSummary?.reworkRequired ?? 0) > 0 && (
                          <Badge tone='danger'>
                            {t(
                              'bibleReview.reworkRequests',
                              {
                                count: bibleReviewSummary?.reworkRequired ?? 0,
                              },
                              '{count} yêu cầu vẽ lại',
                            )}
                          </Badge>
                        )}
                      </div>
                      <Button
                        variant='secondary'
                        size='sm'
                        onClick={() => navigate(buildBibleUrl(workspaceId, seriesId))}
                        leadingIcon={<BookMarked className='w-3.5 h-3.5' />}
                        data-testid='open-bible-review-btn'
                      >
                        {t('workBoard.actions.openBible', 'Mở Series Bible')}
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              )}

              {preProductionChapters.length > 0 && (
                <div className='space-y-3'>
                  <h3 className='text-xs font-bold text-stone-700 uppercase tracking-wider'>
                    {t('workBoard.pre.scriptTitle', 'Kịch bản chương')}
                  </h3>
                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {preProductionChapters.map((c) => {
                      let scriptTone: SurfaceTone = 'neutral';
                      if (c.scriptStatus === 'InReview') scriptTone = 'warning';
                      else if (c.scriptStatus === 'Frozen') scriptTone = 'success';

                      return (
                        <Card key={c.chapterId} data-testid={`pre-chapter-${c.chapterId}`}>
                          <CardBody className='p-4 space-y-3'>
                            <div className='flex items-start justify-between gap-2'>
                              <div>
                                <h4 className='text-sm font-bold text-stone-900'>
                                  {t(
                                    'common.chapterNumber',
                                    { number: c.chapterNumber },
                                    'Chương {number}',
                                  )}
                                </h4>
                                {c.title && (
                                  <p className='text-xs text-stone-600 line-clamp-1'>{c.title}</p>
                                )}
                              </div>
                              <Badge tone={scriptTone}>{c.scriptStatus}</Badge>
                            </div>

                            <div className='pt-2 border-t border-stone-100 flex items-center justify-end'>
                              <Button
                                variant='primary'
                                size='sm'
                                onClick={() =>
                                  navigate(buildScriptReviewUrl(workspaceId, seriesId, c.chapterId))
                                }
                                leadingIcon={<FileText className='w-3.5 h-3.5' />}
                                data-testid={`open-script-btn-${c.chapterId}`}
                              >
                                {t('workBoard.actions.openScript', 'Mở kịch bản')}
                              </Button>
                            </div>
                          </CardBody>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Sản xuất */}
      {activePhase === 'in' && (
        <div className='space-y-4' data-testid='work-board-in-content'>
          {/* Bộ lọc */}
          <div className='flex flex-wrap items-center gap-3 bg-stone-50 p-3 rounded-lg border border-stone-200 text-xs'>
            <div className='flex items-center gap-1.5 font-medium text-stone-700 shrink-0'>
              <Filter className='w-3.5 h-3.5 text-stone-500' />
              <span>{t('common.filter', 'Lọc')}:</span>
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
              className='px-2.5 py-1.5 bg-white border border-stone-300 rounded-md text-xs font-medium text-stone-800 focus:outline-none focus:ring-1 focus:ring-orange-500'
              data-testid='filter-status-select'
            >
              <option value='all'>{t('workBoard.filter.all', 'Tất cả trạng thái')}</option>
              <option value='ready'>{t('workBoard.filter.ready', 'Chờ bắt đầu')}</option>
              <option value='in_progress'>{t('workBoard.filter.inProgress', 'Đang làm')}</option>
              <option value='review'>{t('workBoard.filter.review', 'Chờ duyệt')}</option>
              <option value='rework'>{t('workBoard.filter.rework', 'Làm lại')}</option>
              <option value='overdue'>{t('workBoard.filter.overdue', 'Trễ hạn')}</option>
            </select>

            {uniqueAssignees.length > 0 && (
              <select
                value={filterAssignee}
                onChange={(e) => setFilterAssignee(e.target.value)}
                className='px-2.5 py-1.5 bg-white border border-stone-300 rounded-md text-xs font-medium text-stone-800 focus:outline-none focus:ring-1 focus:ring-orange-500'
                data-testid='filter-assignee-select'
              >
                <option value='all'>
                  {t('workBoard.filter.allAssignees', 'Tất cả người làm')}
                </option>
                <option value='unassigned'>{t('workBoard.filter.unassigned', 'Chưa gán')}</option>
                {uniqueAssignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}

            {uniqueChapters.length > 0 && (
              <select
                value={filterChapter}
                onChange={(e) => setFilterChapter(e.target.value)}
                className='px-2.5 py-1.5 bg-white border border-stone-300 rounded-md text-xs font-medium text-stone-800 focus:outline-none focus:ring-1 focus:ring-orange-500'
                data-testid='filter-chapter-select'
              >
                <option value='all'>{t('workBoard.filter.allChapters', 'Tất cả chương')}</option>
                {uniqueChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {t('common.chapterNumber', { number: ch.number }, 'Chương {number}')}
                    {ch.title ? ` - ${ch.title}` : ''}
                  </option>
                ))}
              </select>
            )}

            <div className='relative ml-auto min-w-[200px]'>
              <Search className='w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2' />
              <input
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('common.search', 'Tìm kiếm...')}
                className='w-full pl-8 pr-3 py-1.5 bg-white border border-stone-300 rounded-md text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-orange-500'
              />
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className='w-6 h-6 text-emerald-600' />}
              title={t('workBoard.in.empty', 'Không có ô việc nào phù hợp với bộ lọc hiện tại.')}
            />
          ) : (
            <Card>
              <div className='overflow-x-auto'>
                <table className='w-full text-left text-xs border-collapse'>
                  <thead className='bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold'>
                    <tr>
                      <th className='px-4 py-3'>{t('workBoard.table.colChapter', 'Chương')}</th>
                      <th className='px-4 py-3'>{t('workBoard.table.colPage', 'Trang')}</th>
                      <th className='px-4 py-3'>{t('workBoard.table.colStage', 'Công đoạn')}</th>
                      <th className='px-4 py-3'>
                        {t('workBoard.table.colAssignee', 'Người thực hiện')}
                      </th>
                      <th className='px-4 py-3'>{t('workBoard.table.colStatus', 'Trạng thái')}</th>
                      <th className='px-4 py-3'>{t('workBoard.table.colDueDate', 'Hạn chót')}</th>
                      <th className='px-4 py-3 text-right'>
                        {t('workBoard.table.colActions', 'Thao tác')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-stone-100'>
                    {filteredTasks.map((task) => {
                      const canEditorReview =
                        isEditor &&
                        task.isApprovalGate &&
                        (task.status === 'Submitted' || task.status === 'UnderReview') &&
                        !task.awaitingStageName;

                      const isWaitingBranch = Boolean(task.awaitingStageName);

                      return (
                        <tr
                          key={task.taskId}
                          className='hover:bg-stone-50/70 transition-colors'
                          data-testid={`active-task-row-${task.taskId}`}
                        >
                          <td className='px-4 py-3 font-semibold text-stone-900 whitespace-nowrap'>
                            {t(
                              'common.chapterNumber',
                              { number: task.chapterNumber },
                              'Chương {number}',
                            )}
                          </td>
                          <td className='px-4 py-3 text-stone-700 whitespace-nowrap'>
                            {task.pageNumber
                              ? t(
                                  'workBoard.table.pageNumbered',
                                  { page: task.pageNumber },
                                  'Trang {page}',
                                )
                              : t('workBoard.table.chapterLevel', 'Cấp chương')}
                          </td>
                          <td className='px-4 py-3'>
                            <div className='flex items-center gap-1.5'>
                              <span className='font-medium text-stone-800'>{task.stageName}</span>
                              {task.isApprovalGate && (
                                <Badge tone='info'>
                                  {t('workBoard.table.approvalGate', 'Cổng duyệt')}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className='px-4 py-3'>
                            {task.assigneeName ? (
                              <div className='flex items-center gap-1.5'>
                                <User className='w-3 h-3 text-stone-400' />
                                <span className='text-stone-800'>{task.assigneeName}</span>
                                {task.assignedRole && (
                                  <span className='text-[10px] text-stone-400'>
                                    ({task.assignedRole})
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className='text-stone-400 italic'>
                                {t('workBoard.filter.unassigned', 'Chưa gán')}
                              </span>
                            )}
                          </td>
                          <td className='px-4 py-3 whitespace-nowrap'>
                            <div className='flex flex-wrap items-center gap-1.5'>
                              {renderStatusBadge(task)}
                              {task.isOverdue && (
                                <Badge tone='danger'>
                                  {t('workBoard.table.overdue', 'Trễ hạn')}
                                </Badge>
                              )}
                              {task.openChangeRequests > 0 && (
                                <Badge tone='warning'>
                                  {t(
                                    'workBoard.table.openCr',
                                    { count: task.openChangeRequests },
                                    '{count} CR',
                                  )}
                                </Badge>
                              )}
                              {task.isInputOutdated && (
                                <Badge tone='neutral'>
                                  {t('workBoard.table.inputOutdated', 'Đầu vào cũ')}
                                </Badge>
                              )}
                              {task.awaitingStageName && (
                                <span className='text-[10px] text-amber-700 font-medium'>
                                  {t(
                                    'workBoard.table.awaiting',
                                    { stage: task.awaitingStageName },
                                    'Chờ {stage}',
                                  )}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className='px-4 py-3 whitespace-nowrap text-stone-600'>
                            {formatDate(task.dueDate) || (
                              <span className='text-stone-400 italic'>
                                {t('workBoard.table.noDueDate', 'Chưa đặt hạn')}
                              </span>
                            )}
                          </td>
                          <td className='px-4 py-3 text-right whitespace-nowrap'>
                            {canEditorReview && (
                              <Button
                                variant='primary'
                                size='sm'
                                onClick={() =>
                                  navigate(
                                    buildTaskReviewUrl(
                                      workspaceId,
                                      seriesId,
                                      task.taskId,
                                      task.chapterId,
                                    ),
                                  )
                                }
                                leadingIcon={<ShieldCheck className='w-3.5 h-3.5' />}
                                data-testid={`task-review-btn-${task.taskId}`}
                              >
                                {t('workBoard.actions.reviewPage', 'Duyệt trang')}
                              </Button>
                            )}

                            {isEditor && isWaitingBranch && (
                              <Badge tone='neutral'>
                                {t(
                                  'workBoard.actions.awaitingBranch',
                                  { stage: task.awaitingStageName },
                                  'Chờ nhánh {stage}',
                                )}
                              </Badge>
                            )}

                            {isProducer && (
                              <Button
                                variant='secondary'
                                size='sm'
                                onClick={() =>
                                  navigate(
                                    buildProductionWorkspaceUrl(workspaceId, seriesId, {
                                      chapterId: task.chapterId,
                                      tab: 'progress',
                                    }),
                                  )
                                }
                                leadingIcon={<Kanban className='w-3.5 h-3.5' />}
                                data-testid={`task-prod-btn-${task.taskId}`}
                              >
                                {t('workBoard.actions.openProductionGrid', 'Mở bảng sản xuất')}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab 3: Hậu kỳ */}
      {activePhase === 'post' && (
        <div className='space-y-6' data-testid='work-board-post-content'>
          {postCount === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className='w-6 h-6 text-emerald-600' />}
              title={t('workBoard.post.empty', 'Chưa có chương nào ở giai đoạn Hậu kỳ.')}
            />
          ) : (
            <div className='space-y-6'>
              {/* Nhóm 1: Chờ Producer chốt */}
              {chaptersReadyToClose.length > 0 && (
                <div className='space-y-3' data-testid='post-ready-to-close-section'>
                  <div className='flex items-center justify-between'>
                    <div>
                      <h3 className='text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2'>
                        <Clock className='w-3.5 h-3.5 text-amber-600' />
                        {t('workBoard.post.readyToClose', 'Chờ Producer chốt chương')}
                      </h3>
                      <p className='text-xs text-stone-500'>
                        {t(
                          'workBoard.post.readyToCloseDesc',
                          'Các chương đã hoàn thành 100% công đoạn sản xuất, không còn yêu cầu chỉnh sửa tồn đọng.',
                        )}
                      </p>
                    </div>
                    <Badge tone='warning'>{chaptersReadyToClose.length}</Badge>
                  </div>

                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {chaptersReadyToClose.map((c) => (
                      <Card key={c.chapterId} data-testid={`post-chapter-${c.chapterId}`}>
                        <CardBody className='p-4 space-y-3'>
                          <div className='flex items-start justify-between gap-2'>
                            <div>
                              <h4 className='text-sm font-bold text-stone-900'>
                                {t(
                                  'common.chapterNumber',
                                  { number: c.chapterNumber },
                                  'Chương {number}',
                                )}
                              </h4>
                              {c.title && (
                                <p className='text-xs text-stone-600 line-clamp-1'>{c.title}</p>
                              )}
                            </div>
                            <Badge tone='warning'>{t('common.ready', 'Sẵn sàng chốt')}</Badge>
                          </div>

                          <div className='text-[11px] text-stone-500 space-y-1'>
                            <p>
                              {t('workBoard.post.approvedTasksSummary', {
                                approved: c.tasksApproved,
                                total: c.tasksTotal,
                              })}
                            </p>
                            <p>{t('workBoard.post.zeroOpenCr')}</p>
                          </div>

                          <div className='pt-2 border-t border-stone-100 flex items-center justify-end'>
                            {isProducer ? (
                              <Button
                                variant='primary'
                                size='sm'
                                onClick={() =>
                                  navigate(buildSeriesExportUrl(workspaceId, seriesId, c.chapterId))
                                }
                                leadingIcon={<CheckCircle2 className='w-3.5 h-3.5' />}
                                data-testid={`close-chapter-btn-${c.chapterId}`}
                              >
                                {t('workBoard.actions.closeChapter', 'Chốt chương')}
                              </Button>
                            ) : (
                              <span className='text-xs text-stone-500 italic'>
                                {t('workBoard.actions.readOnly', 'Chỉ xem')}
                              </span>
                            )}
                          </div>
                        </CardBody>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* Nhóm 2: Đã chốt, chờ bàn giao */}
              {chaptersApproved.length > 0 && (
                <div className='space-y-3' data-testid='post-approved-section'>
                  <div className='flex items-center justify-between'>
                    <div>
                      <h3 className='text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2'>
                        <FileCheck className='w-3.5 h-3.5 text-sky-600' />
                        {t('workBoard.post.approved', 'Đã chốt, chờ bàn giao')}
                      </h3>
                      <p className='text-xs text-stone-500'>
                        {t(
                          'workBoard.post.approvedDesc',
                          'Các chương đã được Producer phê duyệt, sẵn sàng đóng gói và bàn giao.',
                        )}
                      </p>
                    </div>
                    <Badge tone='info'>{chaptersApproved.length}</Badge>
                  </div>

                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {chaptersApproved.map((c) => (
                      <Card key={c.chapterId} data-testid={`post-chapter-${c.chapterId}`}>
                        <CardBody className='p-4 space-y-3'>
                          <div className='flex items-start justify-between gap-2'>
                            <div>
                              <h4 className='text-sm font-bold text-stone-900'>
                                {t(
                                  'common.chapterNumber',
                                  { number: c.chapterNumber },
                                  'Chương {number}',
                                )}
                              </h4>
                              {c.title && (
                                <p className='text-xs text-stone-600 line-clamp-1'>{c.title}</p>
                              )}
                            </div>
                            <Badge tone='info'>{t('common.approved', 'Đã chốt')}</Badge>
                          </div>

                          <div className='pt-2 border-t border-stone-100 flex items-center justify-end'>
                            {isProducer ? (
                              <Button
                                variant='primary'
                                size='sm'
                                onClick={() =>
                                  navigate(buildSeriesExportUrl(workspaceId, seriesId, c.chapterId))
                                }
                                leadingIcon={<ExternalLink className='w-3.5 h-3.5' />}
                                data-testid={`handoff-chapter-btn-${c.chapterId}`}
                              >
                                {t('workBoard.actions.handoff', 'Bàn giao')}
                              </Button>
                            ) : (
                              <span className='text-xs text-stone-500 italic'>
                                {t('workBoard.actions.readOnly', 'Chỉ xem')}
                              </span>
                            )}
                          </div>
                        </CardBody>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* Nhóm 3: Đã bàn giao */}
              {chaptersHandedOff.length > 0 && (
                <div className='space-y-3' data-testid='post-handed-off-section'>
                  <div className='flex items-center justify-between'>
                    <div>
                      <h3 className='text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2'>
                        <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                        {t('workBoard.post.handedOff', 'Đã bàn giao')}
                      </h3>
                      <p className='text-xs text-stone-500'>
                        {t(
                          'workBoard.post.handedOffDesc',
                          'Các chương đã bàn giao và cho phép phát hành.',
                        )}
                      </p>
                    </div>
                    <Badge tone='success'>{chaptersHandedOff.length}</Badge>
                  </div>

                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {chaptersHandedOff.map((c) => (
                      <Card key={c.chapterId} data-testid={`post-chapter-${c.chapterId}`}>
                        <CardBody className='p-4 space-y-2'>
                          <div className='flex items-start justify-between gap-2'>
                            <div>
                              <h4 className='text-sm font-bold text-stone-900'>
                                {t(
                                  'common.chapterNumber',
                                  { number: c.chapterNumber },
                                  'Chương {number}',
                                )}
                              </h4>
                              {c.title && (
                                <p className='text-xs text-stone-600 line-clamp-1'>{c.title}</p>
                              )}
                            </div>
                            <Badge tone='success'>{t('common.handedOff', 'Đã phát hành')}</Badge>
                          </div>
                        </CardBody>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SeriesWorkBoardView;
