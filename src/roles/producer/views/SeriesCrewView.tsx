import React, { useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Users, UserPlus, Kanban } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { seriesService, type SeriesDto, type SeriesMemberDto } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { assignmentService, type AssignmentDto } from '@/services/assignment.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { formatPageRanges } from '../lib/taskGridSelection';
import { buildSeriesWorkBoardUrl } from '@/app/routePaths';
import { ChapterAssignmentsModal } from '../modals/ChapterAssignmentsModal';
import { SeriesMembersModal } from '../modals/SeriesMembersModal';
import { useToast } from '@/shared/context/ToastContext';

export const SeriesCrewView: React.FC = () => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { t, lang } = useTranslation('production');
  const { showToast } = useToast();

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedChapterForAssign, setSelectedChapterForAssign] = useState<ChapterDto | null>(null);
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);

  // 1. Tải thông tin series
  const { data: series } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // 2. Tải danh sách chương của series
  const { data: chaptersData, isLoading: isChaptersLoading } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  const chapters: ChapterDto[] = useMemo(() => {
    if (!chaptersData) return [];
    if (Array.isArray(chaptersData)) return chaptersData;
    return (chaptersData as PagedResult<ChapterDto>).items || [];
  }, [chaptersData]);

  // Các chương đang làm (chưa phát hành)
  const activeChapters = useMemo(() => {
    return chapters.filter((c) => chapterStatusToPhase(c.status) !== 'published');
  }, [chapters]);

  // 3. Tải pipeline stages của series
  const { data: pipelineStages = [] } = useQuery({
    queryKey: ['series', seriesId, 'pipeline', 'stages'],
    queryFn: () => pipelineService.getPipelineStages(seriesId),
    enabled: Boolean(seriesId),
  });

  // 4. Tải danh sách thành viên series
  const { data: seriesMembers = [], refetch: refetchMembers } = useQuery({
    queryKey: ['series', seriesId, 'members'],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(seriesId),
  });

  // 5. Tải workload và tiến độ series (cho bảng khối lượng và cột việc mở)
  const { data: progress } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });

  // 6. Tải assignments (chương Tiền SX) hoặc task-grid (chương Sản xuất/Hậu kỳ)
  const chapterDataQueries = useQueries({
    queries: activeChapters.map((chapter) => {
      const phase = chapterStatusToPhase(chapter.status);
      const isPre = phase === 'preProduction';
      return {
        queryKey: ['chapter', chapter.id, isPre ? 'assignments' : 'task-grid'],
        queryFn: async () => {
          if (isPre) {
            const list = await assignmentService.getAssignments(chapter.id);
            return { type: 'assignments' as const, list: list || [] };
          }
          const grid = await assignmentService.getTaskGrid(chapter.id);
          return { type: 'grid' as const, grid };
        },
        enabled: Boolean(chapter.id),
        staleTime: 60_000,
      };
    }),
  });

  // Bản đồ assignment: Map<chapterId, Map<userId, CrewAssignmentItem[]>>
  const chapterAssignmentsMap = useMemo(() => {
    interface CrewAssignmentItem {
      stageId?: string;
      stageName: string;
      pageNumber?: number;
      assigneeName?: string;
    }
    const map = new Map<string, Map<string, CrewAssignmentItem[]>>();

    activeChapters.forEach((chapter, idx) => {
      const q = chapterDataQueries[idx];
      const result = q?.data;
      const userMap = new Map<string, CrewAssignmentItem[]>();

      if (result?.type === 'assignments') {
        result.list.forEach((assign) => {
          if (!assign.assigneeUserId) return;
          const userAssigns = userMap.get(assign.assigneeUserId) || [];
          const pageNum = (assign as { pageNumber?: number }).pageNumber;
          userAssigns.push({
            stageId: assign.pipelineStageId || (assign as { stageId?: string }).stageId,
            stageName: assign.stageName || t('producer.crew.stageFallback', 'Công đoạn'),
            pageNumber:
              typeof pageNum === 'number' && Number.isFinite(pageNum) ? pageNum : undefined,
            assigneeName:
              (assign as { assigneeName?: string }).assigneeName || assign.brief || undefined,
          });
          userMap.set(assign.assigneeUserId, userAssigns);
        });
      } else if (result?.type === 'grid') {
        const grid = result.grid;
        const stageMap = new Map<string, string>();
        grid.stages?.forEach((s) => stageMap.set(s.id, s.name));
        const pageMap = new Map<string, number>();
        grid.pages?.forEach((p) => pageMap.set(p.id, p.pageNumber));

        grid.tasks?.forEach((task) => {
          if (!task.assigneeUserId) return;
          const userAssigns = userMap.get(task.assigneeUserId) || [];
          const stageName =
            (task.pipelineStageId ? stageMap.get(task.pipelineStageId) : undefined) ||
            t('producer.crew.stageFallback', 'Công đoạn');
          const pageNumber = task.pageId ? pageMap.get(task.pageId) : undefined;
          userAssigns.push({
            stageId: task.pipelineStageId,
            stageName,
            pageNumber,
          });
          userMap.set(task.assigneeUserId, userAssigns);
        });
      }

      map.set(chapter.id, userMap);
    });

    return map;
  }, [activeChapters, chapterDataQueries, t]);

  // Hợp các người được phân công trong các chương đang làm
  const allCrewMembers = useMemo(() => {
    const memberMap = new Map<string, { userId: string; name: string; role: string }>();

    // Trước hết thêm thành viên từ seriesMembers
    seriesMembers.forEach((m) => {
      memberMap.set(m.userId, {
        userId: m.userId,
        name: m.fullName || m.email,
        role: m.seriesRole || m.studioRole || 'Member',
      });
    });

    // Thêm hoặc cập nhật từ assignments
    activeChapters.forEach((chapter) => {
      const userMap = chapterAssignmentsMap.get(chapter.id);
      userMap?.forEach((assigns, userId) => {
        if (!memberMap.has(userId) && assigns[0]) {
          const fallbackName =
            assigns[0].assigneeName || t('producer.crew.defaultMemberName', 'Thành viên');
          memberMap.set(userId, {
            userId,
            name: fallbackName,
            role: 'Artist',
          });
        }
      });
    });

    return Array.from(memberMap.values());
  }, [seriesMembers, activeChapters, chapterAssignmentsMap, t]);

  // Kiểm tra các chương chưa phân công đủ stage
  const incompleteChapters = useMemo(() => {
    if (pipelineStages.length === 0) return [];

    return activeChapters.filter((chapter) => {
      const userMap = chapterAssignmentsMap.get(chapter.id);
      if (!userMap || userMap.size === 0) return true;

      // Gom tất cả stageId/stageName đã được phân công
      const assignedStages = new Set<string>();
      userMap.forEach((assigns) => {
        assigns.forEach((a) => {
          if (a.stageId) assignedStages.add(a.stageId);
          if (a.stageName) assignedStages.add(a.stageName);
        });
      });

      // Nếu có stage nào chưa được phân công
      return pipelineStages.some(
        (stage) => !assignedStages.has(stage.id) && !assignedStages.has(stage.name),
      );
    });
  }, [activeChapters, chapterAssignmentsMap, pipelineStages]);

  // Chọn chương mặc định khi bấm "+ Phân công"
  const handleOpenAssignModal = () => {
    // 1. Chương Tiền SX đầu tiên chưa phân công đủ
    const preIncomplete = incompleteChapters.find(
      (c) => chapterStatusToPhase(c.status) === 'preProduction',
    );
    // 2. Nếu không có thì chương đang làm đầu tiên
    const target = preIncomplete || activeChapters[0] || null;
    setSelectedChapterForAssign(target);
    setIsAssignModalOpen(true);
  };

  // Định dạng mô tả phân công cho một ô (cell)
  const formatCellAssignment = (chapterId: string, userId: string): string => {
    const userMap = chapterAssignmentsMap.get(chapterId);
    const assigns = userMap?.get(userId);
    if (!assigns || assigns.length === 0) return '—';

    // Nhóm theo tên công đoạn
    const stagePageMap = new Map<string, number[]>();
    assigns.forEach((a) => {
      const stage = a.stageName || t('producer.crew.stageFallback', 'Công đoạn');
      const pages = stagePageMap.get(stage) || [];
      if (typeof a.pageNumber === 'number' && Number.isFinite(a.pageNumber)) {
        pages.push(a.pageNumber);
      }
      stagePageMap.set(stage, pages);
    });

    const parts: string[] = [];
    stagePageMap.forEach((pages, stage) => {
      if (pages.length > 0) {
        const uniquePages = Array.from(new Set(pages)).sort((x, y) => x - y);
        parts.push(`${stage} · ${formatPageRanges(uniquePages)}`);
      } else {
        parts.push(stage);
      }
    });

    return parts.join(', ') || '—';
  };

  // Format số theo locale
  const numberFmt = useMemo(() => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN'), [lang]);

  // Workload DTOs từ progress
  const workloadList = useMemo(() => {
    return [...(progress?.workload ?? [])].sort((a, b) => b.overdue - a.overdue || b.open - a.open);
  }, [progress]);

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='series-crew-view'
    >
      {/* Header */}
      <PageHeader
        title={t('producer.crew.title', 'Nhân sự')}
        description={series?.title || t('producer.crew.subtitle', 'Nhân sự series')}
        actions={
          <div className='flex items-center gap-2'>
            <Link
              to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
              className='focus-ring inline-flex items-center gap-1.5 text-xs text-stone-600 hover:text-stone-900 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 transition-colors shadow-2xs'
            >
              <Kanban className='w-3.5 h-3.5' />
              <span>{t('seriesDashboard.workBoard', 'Việc đang làm')}</span>
            </Link>
            <button
              type='button'
              onClick={() => setIsMembersModalOpen(true)}
              className='focus-ring inline-flex items-center gap-1.5 text-xs text-stone-600 hover:text-stone-900 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 transition-colors shadow-2xs cursor-pointer'
            >
              <Users className='w-3.5 h-3.5' />
              <span>{t('producer.crew.manageMembers', 'Quản lý thành viên')}</span>
            </button>
          </div>
        }
        accentRule
      />

      {/* Panel 1: Nhân sự theo chương */}
      <Panel
        title={t('producer.crew.chapterCrewTitle', 'Nhân sự theo chương')}
        note={t('producer.crew.chapterCrewNote', 'chương đang làm')}
        actions={
          activeChapters.length > 0 && (
            <button
              type='button'
              onClick={handleOpenAssignModal}
              className='focus-ring inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 bg-[var(--studio-accent)] hover:bg-orange-600 text-white rounded-lg transition-colors shadow-2xs cursor-pointer'
            >
              <UserPlus className='w-3.5 h-3.5' />
              <span>{t('producer.crew.assignBtn', '+ Phân công')}</span>
            </button>
          )
        }
        className='p-4 overflow-x-auto'
      >
        {isChaptersLoading ? (
          <div className='py-8 text-center text-sm text-stone-400'>
            {t('common.loading', 'Đang tải dữ liệu...')}
          </div>
        ) : activeChapters.length === 0 ? (
          <div className='py-8 text-center text-sm text-stone-400'>
            {t('producer.crew.noActiveChapters', 'Không có chương nào đang sản xuất.')}
          </div>
        ) : (
          <div>
            <table className='w-full text-sm text-left border-collapse min-w-[640px]'>
              <thead className='text-xs font-medium text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50'>
                <tr>
                  <th scope='col' className='py-2.5 px-3 min-w-[180px]'>
                    {t('producer.crew.colMember', 'Thành viên')}
                  </th>
                  {activeChapters.map((chapter) => (
                    <th key={chapter.id} scope='col' className='py-2.5 px-3'>
                      <div className='flex items-center gap-1.5 whitespace-nowrap'>
                        <span className='font-bold text-stone-900 dark:text-stone-100'>
                          Ch.{chapter.chapterNumber}
                        </span>
                        <PhasePill chapterStatus={chapter.status} variant='full' />
                      </div>
                    </th>
                  ))}
                  <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                    {t('producer.crew.colOpenTasks', 'Việc mở')}
                  </th>
                </tr>
              </thead>
              <tbody
                className='divide-y divide-stone-100 dark:divide-stone-800'
                data-testid='crew-table-body'
              >
                {allCrewMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeChapters.length + 2}
                      className='py-8 text-center text-stone-400'
                    >
                      {t('producer.crew.empty', 'Chưa có nhân sự được phân công')}
                    </td>
                  </tr>
                ) : (
                  allCrewMembers.map((member) => {
                    const wl = workloadList.find((w) => w.userId === member.userId);
                    const openTasks = wl?.open ?? 0;
                    const overdueTasks = wl?.overdue ?? 0;

                    return (
                      <tr
                        key={member.userId}
                        className='hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors'
                        data-testid={`crew-row-${member.userId}`}
                      >
                        {/* Cột Thành viên */}
                        <td className='py-2.5 px-3'>
                          <div className='flex items-center gap-2.5'>
                            <AvatarInitials id={member.userId} name={member.name} size={26} />
                            <div className='min-w-0'>
                              <div className='font-bold text-stone-900 dark:text-stone-100 truncate'>
                                {member.name}
                              </div>
                              <div className='text-xs text-stone-500 dark:text-stone-400 truncate'>
                                {member.role}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Các cột chương */}
                        {activeChapters.map((chapter) => {
                          const assignmentText = formatCellAssignment(chapter.id, member.userId);
                          return (
                            <td key={chapter.id} className='py-2.5 px-3 text-[13px]'>
                              {assignmentText === '—' ? (
                                <span className='text-stone-400 dark:text-stone-500 font-normal'>
                                  —
                                </span>
                              ) : (
                                <span className='text-stone-800 dark:text-stone-200 font-medium'>
                                  {assignmentText}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        {/* Cột Việc mở */}
                        <td className='py-2.5 px-3 text-right tabular-nums'>
                          <span className='font-mono font-medium text-stone-700 dark:text-stone-300'>
                            {openTasks}
                          </span>
                          {overdueTasks > 0 && (
                            <span className='ml-1.5 px-1.5 py-px rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800'>
                              {overdueTasks} {t('producer.crew.lateSuffix', 'trễ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Cảnh báo chưa phân công đủ */}
            {incompleteChapters.length > 0 && (
              <p className='text-xs text-stone-500 dark:text-stone-400 mt-3 flex items-center gap-1.5'>
                <span>
                  ⚠ {incompleteChapters.map((c) => `Ch.${c.chapterNumber}`).join(', ')}{' '}
                  {t('producer.crew.missingAssignmentWarning', 'chưa phân công đủ')}{' '}
                  {pipelineStages.map((s) => s.name).join(' / ')}.
                </span>
              </p>
            )}
          </div>
        )}
      </Panel>

      {/* Panel 2: Khối lượng theo người (đưa từ SeriesDashboardView vào đây) */}
      <Panel
        title={t('seriesDashboard.workload.title', 'Khối lượng theo người')}
        className='p-0 overflow-x-auto'
      >
        <table className='w-full text-sm text-left border-collapse min-w-[640px]'>
          <thead className='text-xs font-semibold text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50'>
            <tr>
              <th scope='col' className='px-4 py-2.5 font-semibold'>
                {t('seriesDashboard.workload.colName', 'Thành viên')}
              </th>
              <th scope='col' className='px-4 py-2.5 font-semibold'>
                {t('seriesDashboard.workload.colRole', 'Vai trò')}
              </th>
              <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                {t('seriesDashboard.workload.colOpen', 'Việc mở')}
              </th>
              <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                {t('seriesDashboard.workload.colOverdue', 'Trễ hạn')}
              </th>
              <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                {t('seriesDashboard.workload.colWaitingReview', 'Chờ duyệt')}
              </th>
              <th scope='col' className='px-4 py-2.5 font-semibold text-right'>
                {t('seriesDashboard.workload.colDone', 'Đã xong')}
              </th>
            </tr>
          </thead>
          <tbody
            className='divide-y divide-stone-100 dark:divide-stone-800'
            data-testid='workload-table-body'
          >
            {workloadList.length === 0 ? (
              <tr>
                <td colSpan={6} className='py-8 text-center text-stone-400'>
                  {t('common.empty', 'Không có dữ liệu')}
                </td>
              </tr>
            ) : (
              workloadList.map((w) => (
                <tr key={w.userId} className='hover:bg-stone-50/70 dark:hover:bg-stone-800/40'>
                  <td className='px-4 py-2.5 font-medium text-stone-900 dark:text-stone-100'>
                    {w.fullName}
                  </td>
                  <td className='px-4 py-2.5 text-stone-600 dark:text-stone-400'>{w.role}</td>
                  <td className='px-4 py-2.5 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300'>
                    {numberFmt.format(w.open)}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                      w.overdue > 0
                        ? 'font-semibold text-rose-700 dark:text-rose-400'
                        : 'text-stone-400'
                    }`}
                  >
                    {numberFmt.format(w.overdue)}
                  </td>
                  <td className='px-4 py-2.5 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300'>
                    {numberFmt.format(w.waitingReview)}
                  </td>
                  <td className='px-4 py-2.5 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300'>
                    {numberFmt.format(w.done)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Panel>

      {/* Modal Phân công chương */}
      {selectedChapterForAssign && (
        <ChapterAssignmentsModal
          isOpen={isAssignModalOpen}
          workspaceId={workspaceId}
          seriesId={seriesId}
          chapterId={selectedChapterForAssign.id}
          chapterNumber={selectedChapterForAssign.chapterNumber}
          chapterTitle={selectedChapterForAssign.title || undefined}
          onClose={() => setIsAssignModalOpen(false)}
          onShowToast={showToast}
        />
      )}

      {/* Modal Quản lý thành viên series */}
      <SeriesMembersModal
        isOpen={isMembersModalOpen}
        workspaceId={workspaceId}
        seriesId={seriesId}
        seriesTitle={series?.title || ''}
        onClose={() => setIsMembersModalOpen(false)}
        onMembersChanged={() => {
          void refetchMembers();
        }}
      />
    </div>
  );
};
