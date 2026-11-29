import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { GitBranch, ArrowRight } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { taskStatusTokens, toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import {
  buildPipelineSummary,
  type PipelineStageSummary,
  type ProducerChapterInfo,
} from '../../lib/chapterProduction';

export interface PipelineTabProps {
  chapterInfo: ProducerChapterInfo;
  onNavigateTab: (tab: string, stageId?: string) => void;
}

export const PipelineTab: React.FC<PipelineTabProps> = ({ chapterInfo, onNavigateTab }) => {
  const { t } = useTranslation('production');
  const { chapter, phase, locked } = chapterInfo;
  const isPreProduction = phase === 'preProduction';

  // 1. Query dữ liệu task grid & pipeline stages
  const { data: taskGrid } = useQuery({
    queryKey: ['chapter', chapter.id, 'taskGrid'],
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id) && !isPreProduction,
  });

  const { data: pipelineStages = [] } = useQuery({
    queryKey: ['series', chapter.seriesId, 'pipelineStages'],
    queryFn: () => pipelineService.getPipelineStages(chapter.seriesId),
    enabled: Boolean(chapter.seriesId) && !isPreProduction,
  });

  const stages = useMemo(() => {
    return taskGrid?.stages?.length ? taskGrid.stages : pipelineStages;
  }, [taskGrid?.stages, pipelineStages]);

  const summary = useMemo(() => {
    return buildPipelineSummary(taskGrid, stages, phase, locked);
  }, [taskGrid, stages, phase, locked]);

  const totalPages = summary.totalPages || chapter.pagesCount || 0;

  // 2. Tiền sản xuất: Trạng thái chưa bắt đầu sản xuất
  if (isPreProduction) {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <GitBranch className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.pipelineTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.pipelineTab.notStartedDesc',
            'Chương cần hoàn thành các điều kiện ở Tiền sản xuất trước khi chuyển vào dây chuyền sản xuất.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.pipelineTab.viewPreBtn', 'Xem tiền sản xuất')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  // Component render thẻ công đoạn thường
  const renderNormalStageCard = (stage: PipelineStageSummary) => {
    const { done, review, doing, fix, todo, total } = stage;

    return (
      <div
        key={stage.id}
        role='button'
        tabIndex={0}
        onClick={() => onNavigateTab('grid', stage.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigateTab('grid', stage.id);
          }
        }}
        className={`min-w-[150px] flex-1 rounded-[10px] p-3 border transition-colors cursor-pointer select-none flex flex-col justify-between ${
          stage.hasAccentBorder
            ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-orange-50/20 dark:bg-orange-950/10'
            : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-stone-400 dark:hover:border-stone-600'
        }`}
      >
        <span className='font-bold text-[13px] text-stone-900 dark:text-stone-100 truncate mb-1'>
          {stage.name}
        </span>

        {/* Thanh 8px chồng: Xong -> Chờ duyệt -> Đang làm -> Cần sửa -> Chưa làm */}
        <div className='my-1'>
          <div className='h-2 rounded-full overflow-hidden flex bg-stone-100 dark:bg-stone-800'>
            {total > 0 && done > 0 && (
              <div
                style={{ width: `${(done / total) * 100}%` }}
                className={`h-full ${taskStatusTokens.done.dot}`}
                title={`${taskStatusTokens.done.defaultLabel}: ${done}/${total}`}
              />
            )}
            {total > 0 && review > 0 && (
              <div
                style={{ width: `${(review / total) * 100}%` }}
                className={`h-full ${taskStatusTokens.review.dot}`}
                title={`${taskStatusTokens.review.defaultLabel}: ${review}/${total}`}
              />
            )}
            {total > 0 && doing > 0 && (
              <div
                style={{ width: `${(doing / total) * 100}%` }}
                className={`h-full ${taskStatusTokens.doing.dot}`}
                title={`${taskStatusTokens.doing.defaultLabel}: ${doing}/${total}`}
              />
            )}
            {total > 0 && fix > 0 && (
              <div
                style={{ width: `${(fix / total) * 100}%` }}
                className={`h-full ${taskStatusTokens.fix.dot}`}
                title={`${taskStatusTokens.fix.defaultLabel}: ${fix}/${total}`}
              />
            )}
            {total > 0 && todo > 0 && (
              <div
                style={{ width: `${(todo / total) * 100}%` }}
                className={`h-full ${taskStatusTokens.todo.dot}`}
                title={`${taskStatusTokens.todo.defaultLabel}: ${todo}/${total}`}
              />
            )}
          </div>

          <div className='flex items-center justify-between text-xs text-stone-600 dark:text-stone-300 mt-2'>
            <span>
              <strong className='font-semibold text-stone-900 dark:text-stone-100'>
                {done}/{total}
              </strong>{' '}
              {t('production.pipelineTab.doneLabel', 'xong')}
            </span>
            <div className='flex items-center gap-1.5'>
              {fix > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-medium ${toneTokens.bad.chip}`}
                >
                  {fix} {t('production.pipelineTab.fixLabel', 'sửa')}
                </span>
              )}
              {review > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-medium ${toneTokens.warn.chip}`}
                >
                  {review} {t('production.pipelineTab.reviewLabel', 'chờ')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const separator = (
    <span
      className='text-stone-400 dark:text-stone-600 select-none font-bold text-sm shrink-0 self-center'
      aria-hidden='true'
    >
      →
    </span>
  );

  return (
    <div className='space-y-4'>
      <Panel
        title={t('production.pipelineTab.panelTitle', 'Pipeline sản xuất')}
        note={t(
          'production.pipelineTab.panelNote',
          { count: totalPages },
          '{count} trang · bấm công đoạn để xem lưới',
        )}
      >
        <div className='flex items-stretch gap-2.5 overflow-x-auto pb-2 scrollbar-thin pt-1'>
          {/* 1. Công đoạn 1 */}
          {summary.stage1 && renderNormalStageCard(summary.stage1)}

          {/* 2. Cổng Editor duyệt bố cục */}
          {summary.layoutGate && (
            <>
              {separator}
              <div
                className={`min-w-[150px] flex-1 rounded-[10px] p-3 border border-dashed transition-colors select-none flex flex-col justify-between ${
                  summary.layoutGate.hasAccentBorder
                    ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-orange-50/20 dark:bg-orange-950/10'
                    : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'
                }`}
              >
                <div>
                  <p className='font-bold text-[13px] text-stone-900 dark:text-stone-100 truncate'>
                    {summary.layoutGate.name}
                  </p>
                  <p className='text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5'>
                    {summary.layoutGate.subTitle}
                  </p>
                </div>

                <div className='my-1'>
                  <div className='h-2 rounded-full overflow-hidden bg-stone-100 dark:bg-stone-800 my-2'>
                    <div
                      style={{
                        width: `${
                          summary.layoutGate.total > 0
                            ? (summary.layoutGate.approvedCount / summary.layoutGate.total) * 100
                            : 0
                        }%`,
                      }}
                      className='h-full bg-emerald-500 dark:bg-emerald-400'
                    />
                  </div>

                  <div className='flex items-center justify-between text-xs text-stone-600 dark:text-stone-300 mt-2'>
                    <span>
                      <strong className='font-semibold text-stone-900 dark:text-stone-100'>
                        {summary.layoutGate.approvedCount}/{summary.layoutGate.total}
                      </strong>{' '}
                      {t('production.pipelineTab.approvedLabel', 'đã duyệt')}
                    </span>
                    {summary.layoutGate.waitingReviewCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs font-medium ${toneTokens.warn.chip}`}
                      >
                        {summary.layoutGate.waitingReviewCount}{' '}
                        {t('production.pipelineTab.reviewLabel', 'chờ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 3. Các công đoạn còn lại */}
          {summary.remainingStages.map((st) => (
            <React.Fragment key={st.id}>
              {separator}
              {renderNormalStageCard(st)}
            </React.Fragment>
          ))}

          {/* 4. Editor duyệt trang cuối */}
          {separator}
          <div
            className={`min-w-[150px] flex-1 rounded-[10px] p-3 border transition-colors select-none flex flex-col justify-between ${
              summary.finalReview.hasAccentBorder
                ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-orange-50/20 dark:bg-orange-950/10'
                : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900'
            }`}
          >
            <div>
              <p className='font-bold text-[13px] text-stone-900 dark:text-stone-100 truncate'>
                {summary.finalReview.name}
              </p>
              <p className='text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5'>
                {t('production.pipelineTab.finalReviewSub', 'Duyệt toàn bộ trang')}
              </p>
            </div>

            <div className='my-1'>
              <div className='h-2 rounded-full overflow-hidden bg-stone-100 dark:bg-stone-800 my-2'>
                <div
                  style={{
                    width: `${
                      summary.finalReview.total > 0
                        ? (summary.finalReview.approvedCount / summary.finalReview.total) * 100
                        : 0
                    }%`,
                  }}
                  className='h-full bg-emerald-500 dark:bg-emerald-400'
                />
              </div>

              <div className='flex items-center justify-between text-xs text-stone-600 dark:text-stone-300 mt-2'>
                <span>
                  <strong className='font-semibold text-stone-900 dark:text-stone-100'>
                    {summary.finalReview.approvedCount}/{summary.finalReview.total}
                  </strong>{' '}
                  {t('production.pipelineTab.approvedLabel', 'đã duyệt')}
                </span>
              </div>
            </div>
          </div>

          {/* 5. Producer chốt */}
          {separator}
          <div
            className={`min-w-[150px] flex-1 rounded-[10px] p-3 border transition-colors select-none flex flex-col justify-between ${
              summary.producerSignOff.hasAccentBorder
                ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-orange-50/20 dark:bg-orange-950/10'
                : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900'
            }`}
          >
            <div>
              <p className='font-bold text-[13px] text-stone-900 dark:text-stone-100 truncate'>
                {summary.producerSignOff.name}
              </p>
              <p className='text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5'>
                {t('production.pipelineTab.producerSignOffSub', 'Chốt & bàn giao')}
              </p>
            </div>

            <div className='my-1 pt-2 flex items-center justify-start'>
              {summary.producerSignOff.state === 'handed_off' ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${toneTokens.ok.chip}`}
                >
                  {t('production.pipelineTab.handedOff', 'Đã bàn giao')}
                </span>
              ) : summary.producerSignOff.state === 'signed_off' ? (
                <button
                  type='button'
                  onClick={() => onNavigateTab('postproduction')}
                  className='px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs cursor-pointer shadow-sm transition-colors'
                >
                  {t('production.pipelineTab.handOffBtn', 'Bàn giao')}
                </button>
              ) : summary.producerSignOff.state === 'pending_signoff' ? (
                <button
                  type='button'
                  onClick={() => onNavigateTab('postproduction')}
                  className='px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs cursor-pointer shadow-sm transition-colors'
                >
                  {t('production.pipelineTab.signOffBtn', 'Chốt chương')}
                </button>
              ) : (
                <span className='text-xs text-stone-400 dark:text-stone-500'>
                  {t('production.pipelineTab.waitingReviewComplete', 'Chờ duyệt xong')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Stage Legend dưới cùng mt 12 (mt-3) */}
        <StageLegend className='mt-3 pt-3' />
      </Panel>
    </div>
  );
};
