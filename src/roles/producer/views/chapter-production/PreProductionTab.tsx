import React, { useState } from 'react';
import {
  chapterReadinessQueryKey,
  invalidateChapterProduction,
} from '@/shared/lib/chapterQueryKeys';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { CheckCircle2 } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { formatDate } from '@/shared/ui/dashboard/format';
import { Badge } from '@/shared/ui';
import { CheckRow } from './CheckRow';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { ChapterEraTable } from './ChapterEraTable';
import { buildChapterEraRows } from './chapterEraRows';
import { StartProductionModal } from '@/shared/modals/StartProductionModal';
import {
  evaluateChapterPreProductionConditions,
  type ProducerChapterInfo,
} from '../../lib/chapterProduction';

export interface PreProductionTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId?: string;
  seriesId?: string;
  onNavigateTab: (tab: string) => void;
  onShowToast?: (title: string, desc: string) => void;
}

export const PreProductionTab: React.FC<PreProductionTabProps> = ({
  chapterInfo,
  workspaceId = '',
  seriesId = '',
  onNavigateTab,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const { chapter, phase } = chapterInfo;
  const isPastPreProduction = phase !== 'preProduction';

  // Modals
  const [startModalOpen, setStartModalOpen] = useState(false);

  // Readiness query
  const { data: readiness, refetch: refetchReadiness } = useQuery({
    queryKey: chapterReadinessQueryKey(chapter.id),
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
    enabled: Boolean(chapter.id) && !isPastPreProduction,
  });

  const { data: cast } = useQuery({
    queryKey: ['chapter-cast', chapter.id],
    queryFn: () => chapterCastService.getChapterCast(chapter.id),
    enabled: Boolean(chapter.id) && !isPastPreProduction,
  });

  if (isPastPreProduction) {
    const startedText =
      chapter.status === 'HandedOffAndPublished'
        ? t('production.preTab.publishedText', 'Chương đã phát hành')
        : t(
            'production.preTab.startedText',
            { date: formatDate(chapter.createdAt) },
            'Bắt đầu sản xuất {date}',
          );

    return (
      <div className='space-y-4'>
        <Panel
          title={t('production.preTab.panelTitle', 'Tiền sản xuất')}
          actions={
            <Badge tone='success' size='sm' dot>
              {t('production.preTab.completedChip', 'Đã hoàn tất')}
            </Badge>
          }
        >
          <div className='divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'>
            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-studio-ink dark:text-stone-200'>
                  {t('production.preTab.checkScript', 'Kịch bản')}
                </span>
              </div>
              <span className='text-studio-ink-subtle dark:text-stone-400'>
                {t('production.preTab.scriptLocked', 'Đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-studio-ink dark:text-stone-200'>
                  {t('production.preTab.checkBible', 'Series Bible')}
                </span>
              </div>
              <span className='text-studio-ink-subtle dark:text-stone-400'>
                {t('production.preTab.bibleLocked', 'Canon đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-studio-ink dark:text-stone-200'>
                  {t('production.preTab.checkAssignment', 'Phân công')}
                </span>
              </div>
              <span className='text-studio-ink-subtle dark:text-stone-400'>
                {t('production.preTab.assignmentComplete', 'Đủ công đoạn')}
              </span>
            </div>
          </div>

          <div className='mt-3 pt-3 border-t border-studio-line-soft dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-subtle dark:text-stone-400'>
            <span>{startedText}</span>
            <button
              type='button'
              onClick={() => onNavigateTab('script')}
              className='px-2.5 py-1 rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 font-medium cursor-pointer transition-colors'
            >
              {t('production.preTab.viewLockedScriptBtn', 'Xem kịch bản')}
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  // Tiền sản xuất đang diễn ra: tính các dòng kiểm tra theo §3.11.2
  const { conditions: evaluatedConditions } = evaluateChapterPreProductionConditions(
    chapter,
    readiness,
    t,
  );
  const scriptCond = evaluatedConditions.find((c) => c.id === 'script')!;
  const bibleCond = evaluatedConditions.find((c) => c.id === 'bible')!;
  const assignCond = evaluatedConditions.find((c) => c.id === 'assignment')!;

  // 4. Hạn chương (không bắt buộc)
  const dueDate = readiness?.targetReleaseDate || chapter.targetReleaseDate;
  const dueDateFormatted = dueDate
    ? formatDate(dueDate)
    : t('production.preTab.noDueDate', 'Chưa đặt');

  // Điều kiện bắt buộc & tính toán
  const conditions = [
    {
      id: 'script',
      name: scriptCond.name,
      mandatory: scriptCond.mandatory,
      passed: scriptCond.passed,
      chip: undefined as { text: string; tone: typeof scriptCond.chipTone } | undefined,
      description: t(
        'production.preTab.conditionScriptDesc',
        'Writer nộp rồi khóa khi bắt đầu sản xuất',
      ),
      actionButton: (
        <button
          type='button'
          onClick={() => onNavigateTab('script')}
          className='px-2.5 py-1 rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
        >
          {t('production.preTab.viewScriptBtn', 'Xem kịch bản')}
        </button>
      ),
    },
    {
      id: 'bible',
      name: bibleCond.name,
      mandatory: bibleCond.mandatory,
      passed: bibleCond.passed,
      chip: { text: bibleCond.chipText, tone: bibleCond.chipTone },
      description: t(
        'production.preTab.conditionBibleDesc',
        'Nhân vật xuất hiện trong chương phải được Editor xác nhận',
      ),
      actionButton: (
        <button
          type='button'
          onClick={() => onNavigateTab('script')}
          className='px-2.5 py-1 rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
        >
          {t('production.preTab.viewBibleBtn', 'Xem Bible')}
        </button>
      ),
    },
    {
      id: 'assignment',
      name: assignCond.name,
      mandatory: assignCond.mandatory,
      passed: assignCond.passed,
      chip: { text: assignCond.chipText, tone: assignCond.chipTone },
      description:
        chapter.status === 'PreProduction'
          ? t('production.preTab.conditionAssignmentDescGate1')
          : t('production.preTab.conditionAssignmentDesc', 'Mỗi công đoạn có người làm và hạn'),
      actionButton: (
        <button
          type='button'
          onClick={() => onNavigateTab('grid')}
          className='px-2.5 py-1 rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
        >
          {t('production.preTab.viewGridBtn', 'Phân công')}
        </button>
      ),
    },
    {
      id: 'dueDate',
      name: t('production.preTab.conditionDueDate', 'Hạn chương'),
      mandatory: false,
      passed: true,
      chip: { text: dueDateFormatted, tone: 'todo' as const },
      description: t('production.preTab.conditionDueDateDesc', 'Có thể chỉnh sau'),
      actionButton: null,
    },
  ];

  const mandatoryConditions = conditions.filter((c) => c.mandatory);
  const passedCount = mandatoryConditions.filter((c) => c.passed).length;
  const totalCount = mandatoryConditions.length;
  const unmetConditions = mandatoryConditions.filter((c) => !c.passed);
  const blockers = readiness?.blockers ?? [];
  const crowdEntries = cast?.entities.filter((entry) => entry.isCrowd) ?? [];
  // Chỉ API quyết định chương đủ điều kiện; danh sách điều kiện ở trên chỉ để giải thích.
  const canStartProduction = readiness?.canStartProduction === true;

  return (
    <div className='grid grid-cols-1 min-[901px]:grid-cols-[1.6fr_1fr] gap-4 items-start'>
      {/* Cột trái: Điều kiện bắt đầu sản xuất */}
      <Panel
        title={t('production.preTab.conditionsTitle', 'Điều kiện bắt đầu sản xuất')}
        note={t(
          'production.preTab.conditionsCountNote',
          { passed: passedCount, total: totalCount },
          `${passedCount}/${totalCount} đạt`,
        )}
      >
        <div className='divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'>
          {conditions.map((cond) => (
            <CheckRow
              key={cond.id}
              passed={cond.passed}
              mandatory={cond.mandatory}
              title={cond.name}
              chip={cond.chip}
              description={cond.passed ? undefined : cond.description}
              action={cond.actionButton}
            />
          ))}
        </div>
      </Panel>

      {/* Cột phải: Quyết định */}
      <Panel title={t('production.preTab.decisionTitle', 'Quyết định')} className='self-start'>
        <div className='text-xs space-y-3.5'>
          {!canStartProduction && unmetConditions.length > 0 && blockers.length === 0 ? (
            <p className='text-studio-ink-muted dark:text-stone-300 leading-relaxed'>
              {t('production.preTab.remainingConditionsPrefix', 'Còn ')}
              <strong>{unmetConditions.length}</strong>{' '}
              {t(
                'production.preTab.remainingConditionsText',
                { names: unmetConditions.map((c) => c.name).join(', ') },
                'điều kiện chưa đạt: {names}.',
              )}
            </p>
          ) : canStartProduction ? (
            <p className='text-studio-ink-muted dark:text-stone-300 leading-relaxed'>
              {t(
                'production.preTab.allConditionsMet',
                'Mọi điều kiện đã đạt. Bắt đầu sản xuất sẽ khóa kịch bản và tạo việc cho từng trang.',
              )}
            </p>
          ) : null}

          {!canStartProduction && blockers.length > 0 && (
            <ul className='text-rose-700 dark:text-rose-300 leading-relaxed space-y-1'>
              {blockers.map((blocker) => (
                <li
                  key={`${blocker.code}:${blocker.resourceId}:${blocker.versionId}:${blocker.message}`}
                >
                  {blocker.message}
                </li>
              ))}
            </ul>
          )}

          {crowdEntries.length > 0 && (
            <p className='text-studio-ink-muted dark:text-stone-300 leading-relaxed'>
              {t('production.preTab.crowdCanonExempt', {
                names: crowdEntries.map((entry) => entry.name).join(', '),
              })}
            </p>
          )}

          <button
            type='button'
            disabled={!canStartProduction}
            onClick={() => setStartModalOpen(true)}
            className='w-full py-2 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm'
          >
            {t('production.preTab.startProductionBtn', 'Bắt đầu sản xuất')}
          </button>
        </div>
      </Panel>

      <ChapterEraTable data={buildChapterEraRows(cast)} />

      {/* Modal bắt đầu sản xuất */}
      {startModalOpen && (
        <StartProductionModal
          isOpen={startModalOpen}
          workspaceId={workspaceId}
          seriesId={seriesId || chapter.seriesId}
          chapterId={chapter.id}
          chapterNumber={chapter.chapterNumber}
          chapterTitle={chapter.title}
          expectedSubmittedVersionId={
            readiness?.evaluatedScriptVersionId || chapter.lastSubmittedVersionId
          }
          onClose={() => setStartModalOpen(false)}
          onSuccess={async () => {
            setStartModalOpen(false);
            await invalidateChapterProduction(
              queryClient,
              chapter.id,
              seriesId || chapter.seriesId,
            );
            onShowToast?.(
              t('production.preTab.startSuccessTitle', 'Đã bắt đầu sản xuất'),
              t(
                'production.preTab.startSuccessDesc',
                { number: chapter.chapterNumber },
                'Đã bắt đầu sản xuất Ch.{number}',
              ),
            );
            onNavigateTab('grid');
          }}
          onShowToast={onShowToast}
          onVersionOutdated={() => {
            void refetchReadiness();
          }}
        />
      )}
    </div>
  );
};
