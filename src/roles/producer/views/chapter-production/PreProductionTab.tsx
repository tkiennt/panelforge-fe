import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { CheckCircle2 } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { chapterService } from '@/services/chapter.service';
import { ChapterAssignmentsModal } from '../../modals/ChapterAssignmentsModal';
import { StartProductionModal } from '@/shared/modals/StartProductionModal';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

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
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [startModalOpen, setStartModalOpen] = useState(false);

  // Readiness query
  const { data: readiness, refetch: refetchReadiness } = useQuery({
    queryKey: ['chapter', chapter.id, 'readiness'],
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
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
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${toneTokens.ok.chip}`}
            >
              <span className='size-1.5 rounded-full bg-emerald-500' aria-hidden='true' />
              {t('production.preTab.completedChip', 'Đã hoàn tất')}
            </span>
          }
        >
          <div className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkScript', 'Kịch bản')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.scriptLocked', 'Đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkBible', 'Series Bible')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.bibleLocked', 'Canon đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkAssignment', 'Phân công')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.assignmentComplete', 'Đủ công đoạn')}
              </span>
            </div>
          </div>

          <div className='mt-3 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400'>
            {startedText}
          </div>
        </Panel>
      </div>
    );
  }

  // Tiền sản xuất đang diễn ra: tính 4 dòng kiểm tra theo §3.11.2
  // 1. Kịch bản
  const scriptCheck = readiness?.checks?.find(
    (c) => c.group === 'SCRIPT' || c.code.toLowerCase().includes('script'),
  );
  const scriptStatus = readiness?.script?.scriptStatus || chapter.scriptStatus || 'Draft';
  const isScriptApproved =
    scriptCheck?.passed ??
    (Boolean(readiness?.script?.isScriptFrozen) ||
      scriptStatus === 'Approved' ||
      scriptStatus === 'Frozen');
  const isScriptSubmitted =
    scriptStatus === 'InReview' ||
    scriptStatus === 'Submitted' ||
    Boolean(chapter.lastSubmittedVersionId);

  let scriptChipText = t('production.preTab.scriptDraft', 'Writer đang viết');
  let scriptChipTone: 'ok' | 'warn' | 'todo' = 'todo';
  if (isScriptApproved) {
    scriptChipText = t('production.preTab.scriptApproved', 'Editor đã duyệt');
    scriptChipTone = 'ok';
  } else if (isScriptSubmitted) {
    scriptChipText = t('production.preTab.scriptSubmitted', 'Đã nộp · chờ Editor duyệt');
    scriptChipTone = 'warn';
  }

  // 2. Series Bible
  const bibleCheck = readiness?.checks?.find(
    (c) => c.group === 'BIBLE' || c.code.toLowerCase().includes('bible'),
  );
  const isBibleMandatory = bibleCheck ? bibleCheck.mandatory : true;
  const isBiblePassed = bibleCheck
    ? bibleCheck.passed
    : Boolean(
        readiness?.bible &&
        readiness.bible.readyCount >= readiness.bible.requiredTotal &&
        readiness.bible.requiredTotal > 0,
      );

  let bibleChipText = t('production.preTab.bibleCanonLocked', 'Canon đã khoá');
  let bibleChipTone: 'ok' | 'warn' | 'todo' = 'ok';
  if (!isBiblePassed) {
    let unconfirmedCount = 0;
    if (readiness?.bible) {
      unconfirmedCount =
        readiness.bible.requiredTotal > 0
          ? readiness.bible.requiredTotal - readiness.bible.readyCount
          : (readiness.bible.pendingApprovalCount || 0) +
            (readiness.bible.missingDefinitionCount || 0) +
            (readiness.bible.missingArtCount || 0) +
            (readiness.bible.reworkCount || 0);
    }
    const count = unconfirmedCount > 0 ? unconfirmedCount : 1;
    bibleChipText = t(
      'production.preTab.bibleUnconfirmedCount',
      { count },
      `${count} mục chưa xác nhận`,
    );
    bibleChipTone = 'warn';
  }

  // 3. Phân công
  const assignCheck = readiness?.checks?.find(
    (c) =>
      c.group === 'SETUP' ||
      c.code.toLowerCase().includes('assign') ||
      c.code.toLowerCase().includes('stage'),
  );
  const unassignedTasks = readiness?.production?.unassignedTasks ?? 0;
  const totalTasks = readiness?.production?.totalTasks ?? 0;
  const isAssignmentPassed = assignCheck
    ? assignCheck.passed
    : unassignedTasks === 0 && totalTasks > 0;

  let assignChipText = t('production.preTab.assignNone', 'Chưa phân công');
  let assignChipTone: 'ok' | 'warn' | 'todo' = 'todo';
  if (isAssignmentPassed) {
    const stageCount = readiness?.production?.stages?.length || 4;
    assignChipText = t(
      'production.preTab.assignFull',
      { count: stageCount },
      `Đủ ${stageCount} công đoạn`,
    );
    assignChipTone = 'ok';
  } else if (unassignedTasks > 0 || totalTasks > 0) {
    const missingStages = (readiness?.production?.stages || [])
      .filter((s) => s.unassignedTasks > 0)
      .map((s) => s.stageName);
    assignChipText =
      missingStages.length > 0
        ? t(
            'production.preTab.assignMissing',
            { names: missingStages.join(', ') },
            `Thiếu ${missingStages.join(', ')}`,
          )
        : t('production.preTab.assignIncomplete', 'Chưa đủ công đoạn');
    assignChipTone = 'warn';
  }

  // 4. Hạn chương (không bắt buộc)
  const dueDate = readiness?.targetReleaseDate || chapter.targetReleaseDate;
  const dueDateFormatted = dueDate
    ? formatDate(dueDate)
    : t('production.preTab.noDueDate', 'Chưa đặt');

  // Điều kiện bắt buộc & tính toán
  const conditions = [
    {
      id: 'script',
      name: t('production.preTab.conditionScript', 'Kịch bản'),
      mandatory: true,
      passed: isScriptApproved,
      chipText: scriptChipText,
      chipTone: scriptChipTone,
      description: t('production.preTab.conditionScriptDesc', 'Writer nộp, Editor duyệt rồi khóa'),
      actionButton: (
        <button
          type='button'
          onClick={() => onNavigateTab('script')}
          className='px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
        >
          {t('production.preTab.viewScriptBtn', 'Xem kịch bản')}
        </button>
      ),
    },
    {
      id: 'bible',
      name: t('production.preTab.conditionBible', 'Series Bible'),
      mandatory: isBibleMandatory,
      passed: isBiblePassed,
      chipText: bibleChipText,
      chipTone: bibleChipTone,
      description: t(
        'production.preTab.conditionBibleDesc',
        'Nhân vật xuất hiện trong chương phải được Editor xác nhận',
      ),
      actionButton: (
        <button
          type='button'
          onClick={() => onNavigateTab('script')}
          className='px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
        >
          {t('production.preTab.viewBibleBtn', 'Xem Bible')}
        </button>
      ),
    },
    {
      id: 'assignment',
      name: t('production.preTab.conditionAssignment', 'Phân công'),
      mandatory: true,
      passed: isAssignmentPassed,
      chipText: assignChipText,
      chipTone: assignChipTone,
      description: t(
        'production.preTab.conditionAssignmentDesc',
        'Mỗi công đoạn có người làm và hạn',
      ),
      actionButton: (
        <button
          type='button'
          onClick={() => setAssignmentsOpen(true)}
          className='px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors shrink-0'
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
      chipText: dueDateFormatted,
      chipTone: 'todo' as const,
      description: t('production.preTab.conditionDueDateDesc', 'Có thể chỉnh sau'),
      actionButton: null,
    },
  ];

  const mandatoryConditions = conditions.filter((c) => c.mandatory);
  const passedCount = mandatoryConditions.filter((c) => c.passed).length;
  const totalCount = mandatoryConditions.length;
  const unmetConditions = mandatoryConditions.filter((c) => !c.passed);
  const canStartProduction =
    (readiness?.canStartProduction ?? unmetConditions.length === 0) && unmetConditions.length === 0;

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
        <div className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
          {conditions.map((cond) => {
            const isPassed = cond.passed;
            return (
              <div
                key={cond.id}
                className='grid grid-cols-[28px_1fr_auto] items-center gap-3 py-3 first:pt-0 last:pb-0'
              >
                {/* Vòng tròn 24px */}
                <div className='flex items-center justify-center'>
                  <span
                    className={`size-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      isPassed
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : cond.mandatory
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                          : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
                    }`}
                  >
                    {isPassed ? '✓' : '!'}
                  </span>
                </div>

                {/* Tiêu đề + chip + mô tả */}
                <div className='min-w-0'>
                  <div className='flex items-center gap-2 flex-wrap mb-0.5'>
                    <span className='text-[13px] font-bold text-stone-900 dark:text-stone-100'>
                      {cond.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${toneTokens[cond.chipTone].chip}`}
                    >
                      {cond.chipText}
                    </span>
                  </div>
                  <p className='text-xs text-stone-500 dark:text-stone-400'>{cond.description}</p>
                </div>

                {/* Nút hành động */}
                {cond.actionButton && <div>{cond.actionButton}</div>}
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Cột phải: Quyết định */}
      <Panel title={t('production.preTab.decisionTitle', 'Quyết định')} className='self-start'>
        <div className='text-xs space-y-3.5'>
          {unmetConditions.length > 0 ? (
            <p className='text-stone-700 dark:text-stone-300 leading-relaxed'>
              {t('production.preTab.remainingConditionsPrefix', 'Còn ')}
              <strong>{unmetConditions.length}</strong>{' '}
              {t(
                'production.preTab.remainingConditionsText',
                { names: unmetConditions.map((c) => c.name).join(', ') },
                'điều kiện chưa đạt: {names}.',
              )}
            </p>
          ) : (
            <p className='text-stone-700 dark:text-stone-300 leading-relaxed'>
              {t(
                'production.preTab.allConditionsMet',
                'Mọi điều kiện đã đạt. Bắt đầu sản xuất sẽ khóa kịch bản và tạo việc cho từng trang.',
              )}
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

      {/* Modal phân công */}
      {assignmentsOpen && (
        <ChapterAssignmentsModal
          isOpen={assignmentsOpen}
          workspaceId={workspaceId}
          seriesId={seriesId || chapter.seriesId}
          chapterId={chapter.id}
          chapterNumber={chapter.chapterNumber}
          chapterTitle={chapter.title}
          onClose={() => {
            setAssignmentsOpen(false);
            void refetchReadiness();
          }}
          onShowToast={onShowToast}
        />
      )}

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
            await queryClient.invalidateQueries({ queryKey: ['series', seriesId] });
            await queryClient.invalidateQueries({ queryKey: ['chapter', chapter.id] });
            onShowToast?.(
              t('production.preTab.startSuccessTitle', 'Đã bắt đầu sản xuất'),
              t(
                'production.preTab.startSuccessDesc',
                { number: chapter.chapterNumber },
                'Đã bắt đầu sản xuất Ch.{number}',
              ),
            );
            onNavigateTab('pipeline');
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
