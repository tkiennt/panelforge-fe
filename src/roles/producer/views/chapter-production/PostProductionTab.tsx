import React, { useState } from 'react';
import { invalidateChapterProduction, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  ClipboardCheck,
  Globe,
  Link2,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button, EmptyState } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { formatDate } from '@/shared/ui/dashboard/format';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { pageService } from '@/services/page.service';
import { previewLinkService } from '@/services/previewLink.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { PreviewLinksModal } from '../../modals/PreviewLinksModal';
import { ChapterExportPanel } from '../../components/ChapterExportPanel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import { buildPipelineSummary } from '@/shared/features/production/pipelineSummary';
import { buildGateRows } from '../../lib/postProduction';
import { CheckRow } from './CheckRow';
import {
  EditionHandoverStatus,
  editionHandoverState,
} from '@/shared/features/language-edition/EditionHandoverStatus';
import { useHandOverEdition } from '@/shared/features/language-edition/useHandOverEdition';

export interface PostProductionTabProps {
  chapterInfo: ProducerChapterInfo;
  seriesId: string;
  /** Series releases more than its original language. */
  onNavigateTab: (tab: string) => void;
  /** Open the Read tab, optionally at a page. */
  onOpenPage: (page?: number) => void;
  onShowToast?: (title: string, desc: string) => void;
}

const THUMB_COUNT = 8;

export const PostProductionTab: React.FC<PostProductionTabProps> = ({
  chapterInfo,
  seriesId,
  onNavigateTab,
  onOpenPage,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { chapter, phase, locked, pageCount } = chapterInfo;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [selectedEdition, setSelectedEdition] = useState<string>('original');
  const isPost = phase === 'postProduction' || phase === 'published';

  const { data: grid } = useQuery({
    queryKey: taskGridQueryKey(chapter.id),
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: phase === 'production',
  });

  const { data: gate } = useQuery({
    queryKey: ['chapters', chapter.id, 'lockGate'],
    queryFn: () => chapterService.getChapterLockGate(chapter.id),
    enabled: phase === 'postProduction' && !locked,
  });

  const { data: pages = [] } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages'],
    queryFn: () => pageService.getPagesByChapter(chapter.id),
    enabled: isPost,
  });

  const thumbPages = [...pages].sort((a, b) => a.pageNumber - b.pageNumber).slice(0, THUMB_COUNT);
  const { data: thumbUrls = {} } = useQuery({
    queryKey: ['chapters', chapter.id, 'pageArt', thumbPages.map((p) => p.id)],
    queryFn: async () => {
      const entries = await Promise.all(
        thumbPages.map(
          async (p) => [p.id, await chapterEditionService.getPageArtUrl(chapter.id, p.id)] as const,
        ),
      );
      return Object.fromEntries(entries) as Record<string, string | null>;
    },
    enabled: isPost && thumbPages.length > 0,
  });

  const { data: links = [] } = useQuery({
    queryKey: ['chapters', chapter.id, 'previewLinks'],
    queryFn: () => previewLinkService.getPreviewLinks(chapter.id),
    enabled: isPost,
  });
  const activeLinks = links.filter((l) => l.status === 'Active' && !l.revokedAt);

  const { data: editions = [] } = useQuery({
    queryKey: ['chapter-editions', chapter.id],
    queryFn: () => chapterEditionService.getChapterEditions(chapter.id),
    enabled: locked || phase === 'published',
  });
  const originalEdition = editions.find((e) => e.isOriginal);
  const translatedEditions = editions.filter((e) => !e.isOriginal && e.isOpened !== false);

  const invalidateChapter = () => invalidateChapterProduction(queryClient, chapter.id, seriesId);

  const onMutationError = (title: string) => (err: Error) => {
    onShowToast?.(title, err.message);
    void invalidateChapter();
  };

  const approve = useMutation({
    mutationFn: () => chapterService.approveChapter(chapter.id),
    onSuccess: () => {
      onShowToast?.(t('production.postTab.lockedToast', 'Đã chốt chương'), '');
      return invalidateChapter();
    },
    onError: onMutationError(t('producer.exportView.approveError')),
  });

  const handOff = useMutation({
    mutationFn: () => chapterService.handOffChapter(chapter.id),
    onSuccess: () => {
      onShowToast?.(t('production.postTab.handOffToast', 'Đã bàn giao cho Publisher'), '');
      return invalidateChapter();
    },
    onError: onMutationError(t('producer.exportView.handOffError')),
  });

  const handOverEdition = useHandOverEdition(chapter.id, {
    onSuccess: (edition) =>
      onShowToast?.(
        t('translationEdition.handover.handedOverToast'),
        edition.languageCode.toUpperCase(),
      ),
    onError: onMutationError(t('translationEdition.actionError')),
  });

  const unlock = useMutation({
    mutationFn: (reason: string) => chapterService.reopenChapter(chapter.id, reason),
    onSuccess: () => {
      setUnlockOpen(false);
      onShowToast?.(t('production.postTab.unlockedToast', 'Đã huỷ chốt'), '');
      onNavigateTab('grid');
      return invalidateChapter();
    },
    onError: onMutationError(t('production.postTab.unlockError', 'Không huỷ chốt được')),
  });

  const revoke = useMutation({
    mutationFn: (linkId: string) => previewLinkService.revokePreviewLink(chapter.id, linkId),
    onSuccess: () => {
      onShowToast?.(t('production.postTab.revokedToast', 'Đã thu hồi link'), '');
      return queryClient.invalidateQueries({ queryKey: ['chapters', chapter.id, 'previewLinks'] });
    },
    onError: (err: Error) =>
      onShowToast?.(t('production.postTab.revokeError', 'Không thu hồi được link'), err.message),
  });

  const handleApprove = async () => {
    const ok = await confirm({
      title: t('producer.exportView.approveConfirmTitle', { number: chapter.chapterNumber }),
      description: t('producer.exportView.approveConfirmDesc'),
      confirmLabel: t('producer.exportView.approveBtn'),
    });
    if (ok) approve.mutate();
  };

  const handleHandOff = async () => {
    const ok = await confirm({
      title: t('producer.exportView.handOffConfirmTitle', { number: chapter.chapterNumber }),
      description: t('producer.exportView.handOffConfirmDesc'),
      confirmLabel: t('producer.exportView.handOffBtn'),
    });
    if (ok) handOff.mutate();
  };

  const handleRevoke = async (linkId: string) => {
    const ok = await confirm({
      title: t('production.postTab.revokeConfirm', 'Thu hồi link xem trước?'),
      confirmLabel: t('production.postTab.revokeBtn', 'Thu hồi'),
      variant: 'danger',
    });
    if (ok) revoke.mutate(linkId);
  };

  if (!isPost) {
    const summary =
      phase === 'production' ? buildPipelineSummary(grid, grid?.stages ?? [], phase) : null;
    return (
      <EmptyState
        icon={<CheckSquare aria-hidden='true' />}
        title={
          summary
            ? t(
                'production.postTab.notReachedProduction',
                {
                  number: chapter.chapterNumber,
                  done: summary.finalReview.approvedCount,
                  total: summary.totalPages,
                },
                `Ch.${chapter.chapterNumber} chưa tới hậu kỳ — ${summary.finalReview.approvedCount}/${summary.totalPages} trang đã xong mọi công đoạn.`,
              )
            : t(
                'production.postTab.notReachedPre',
                { number: chapter.chapterNumber },
                `Ch.${chapter.chapterNumber} chưa tới hậu kỳ — chưa bắt đầu sản xuất.`,
              )
        }
        action={
          <Button
            size='sm'
            trailingIcon={<ArrowRight aria-hidden='true' />}
            onClick={() => onNavigateTab(phase === 'production' ? 'grid' : 'pre')}
          >
            {phase === 'production'
              ? t('production.postTab.viewBoardBtn', 'Xem bảng phân công')
              : t('production.postTab.viewPreBtn', 'Xem tiền sản xuất')}
          </Button>
        }
      />
    );
  }

  const published = phase === 'published';
  const rows = buildGateRows(gate, pageCount, locked, t);
  const passed = rows.filter((r) => r.passed).length;
  const progressPct = rows.length > 0 ? Math.round((passed / rows.length) * 100) : 0;
  const canApprove = gate?.canApprove ?? false;
  const extraPages = Math.max(0, pageCount - THUMB_COUNT);
  const aiInFinalCount = pages.filter((p) => p.hasAiInFinal).length;
  const uneditedAiCount = pages.filter((p) => p.hasUneditedAi).length;
  const activeTranslated =
    selectedEdition !== 'original'
      ? (translatedEditions.find((e) => e.languageCode === selectedEdition) ?? null)
      : null;

  return (
    <div className='grid grid-cols-1 min-[901px]:grid-cols-[1.55fr_1fr] gap-4 items-start'>
      <div className='space-y-4 min-w-0'>
        {translatedEditions.length > 0 && (
          <div
            role='tablist'
            aria-label={t('translationEdition.handover.panelTitle', 'Ấn bản bàn giao')}
            data-testid='edition-handover-list'
            className='flex flex-wrap items-center gap-2 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-2 dark:border-stone-800 dark:bg-stone-900'
          >
            <button
              type='button'
              role='tab'
              aria-selected={activeTranslated === null}
              data-testid='post-edition-tab-original'
              onClick={() => setSelectedEdition('original')}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                activeTranslated === null
                  ? 'bg-orange-600 text-white shadow-2xs'
                  : 'bg-studio-paper-warm text-studio-ink-muted hover:text-studio-ink dark:bg-stone-800 dark:text-stone-300'
              }`}
            >
              <span>
                {(originalEdition?.languageCode ?? 'VI').toUpperCase()} ·{' '}
                {t('translationEdition.original', 'Bản gốc')}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
                  activeTranslated === null
                    ? 'bg-white/20 text-white'
                    : published
                      ? toneTokens.ok.chip
                      : locked
                        ? toneTokens.warn.chip
                        : toneTokens.todo.chip
                }`}
              >
                {published
                  ? t('production.postTab.handedOffChip', 'Đã bàn giao')
                  : locked
                    ? t('production.postTab.lockedStatus', 'Đã chốt')
                    : t('production.postTab.waitingLockChip', 'Chờ chốt')}
              </span>
            </button>

            {translatedEditions.map((edition) => {
              const isSelected = activeTranslated?.languageCode === edition.languageCode;
              const state = editionHandoverState(edition);
              return (
                <button
                  key={edition.languageCode}
                  type='button'
                  role='tab'
                  aria-selected={isSelected}
                  data-testid={`post-edition-tab-${edition.languageCode}`}
                  onClick={() => setSelectedEdition(edition.languageCode)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-orange-600 text-white shadow-2xs'
                      : 'bg-studio-paper-warm text-studio-ink-muted hover:text-studio-ink dark:bg-stone-800 dark:text-stone-300'
                  }`}
                >
                  <span>{edition.languageCode.toUpperCase()}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : edition.isHandedOver
                          ? toneTokens.ok.chip
                          : state === 'sentBack'
                            ? toneTokens.bad.chip
                            : edition.status === 'Approved'
                              ? toneTokens.warn.chip
                              : toneTokens.todo.chip
                    }`}
                  >
                    {edition.isHandedOver
                      ? t('production.postTab.handedOffChip', 'Đã bàn giao')
                      : state === 'sentBack'
                        ? t('translationEdition.handover.sentBack', 'Trả lại')
                        : edition.status === 'Approved'
                          ? t('translationEdition.step.Approved', 'Đã nghiệm thu')
                          : t(`translationEdition.step.${edition.status}`, edition.status)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTranslated ? (
          <Panel
            icon={Globe}
            title={`${activeTranslated.languageCode.toUpperCase()} · ${t('translationEdition.handover.panelTitle', 'Bàn giao bản dịch')}`}
            actions={
              <Button
                size='sm'
                variant='ghost'
                onClick={() => onNavigateTab('translations')}
                data-testid='post-open-translations-tab'
              >
                {t('production.productionTabs.translations', 'Bản dịch')}
              </Button>
            }
          >
            <div className='space-y-3 text-xs'>
              <div className='flex flex-wrap items-center gap-2 rounded-lg border border-studio-line-soft bg-studio-paper-warm/50 px-3 py-2.5 dark:border-stone-800 dark:bg-stone-800/40'>
                <EditionHandoverStatus edition={activeTranslated} />
                {activeTranslated.assigneeName && (
                  <span className='text-studio-ink-muted dark:text-stone-300'>
                    · {activeTranslated.assigneeName}
                  </span>
                )}
              </div>
              <p className='text-studio-ink-muted dark:text-stone-300 leading-relaxed'>
                {t(
                  'translationEdition.handover.panelNote',
                  'Mỗi ấn bản dịch được kiểm duyệt và bàn giao riêng tới Publisher.',
                )}
              </p>
            </div>
          </Panel>
        ) : (
          <Panel
            icon={ClipboardCheck}
            title={t('production.postTab.checksTitle', 'Kiểm tra trước khi chốt')}
            note={t(
              'production.postTab.checksNote',
              { passed, total: rows.length },
              `${passed}/${rows.length} đạt`,
            )}
          >
            <div
              className='mb-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800'
              aria-hidden='true'
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  passed === rows.length && rows.length > 0 ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className='divide-y divide-studio-line-soft dark:divide-stone-800'>
              {rows.map((row) => (
                <CheckRow
                  key={row.id}
                  passed={row.passed}
                  title={row.title}
                  chip={{ text: row.value, tone: row.passed ? 'ok' : 'warn' }}
                />
              ))}
            </div>
            {(aiInFinalCount > 0 || uneditedAiCount > 0) && (
              <div
                data-testid='post-tab-ai-flags-summary'
                className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                  uneditedAiCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-violet-200 bg-violet-50 text-violet-950 dark:border-violet-700/60 dark:bg-violet-950/30 dark:text-violet-200'
                }`}
              >
                <div className='flex items-center gap-1.5 font-semibold'>
                  {uneditedAiCount > 0 ? (
                    <AlertTriangle
                      className='h-3.5 w-3.5 shrink-0 text-amber-700'
                      aria-hidden='true'
                    />
                  ) : (
                    <Sparkles className='h-3.5 w-3.5 shrink-0 text-violet-700' aria-hidden='true' />
                  )}
                  <span>{t('postTab.aiFlagsSummaryTitle')}</span>
                </div>
                <ul className='mt-1 list-disc space-y-0.5 pl-5'>
                  {aiInFinalCount > 0 && (
                    <li>{t('postTab.aiFlagsFinalCount', { count: aiInFinalCount })}</li>
                  )}
                  {uneditedAiCount > 0 && (
                    <li className='font-medium'>
                      {t('postTab.aiFlagsUneditedCount', { count: uneditedAiCount })}
                    </li>
                  )}
                </ul>
              </div>
            )}
            {thumbPages.length > 0 && (
              <div className='mt-4 pt-3.5 border-t border-studio-line-soft dark:border-stone-800'>
                <div className='mb-2.5 flex items-center justify-between gap-2 text-xs'>
                  <span className='font-semibold text-studio-ink dark:text-stone-200'>
                    {t(
                      'production.postTab.pagesPreviewTitle',
                      { count: pageCount },
                      `Trang trong chương (${pageCount})`,
                    )}
                  </span>
                  <button
                    type='button'
                    onClick={() => onOpenPage()}
                    className='font-medium text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300 cursor-pointer'
                  >
                    {t('production.postTab.openReaderBtn', 'Mở trình đọc →')}
                  </button>
                </div>
                <div className='grid grid-cols-[repeat(auto-fill,minmax(58px,1fr))] gap-2'>
                  {thumbPages.map((p) => (
                    <button
                      key={p.id}
                      type='button'
                      aria-label={t(
                        'production.postTab.readPageAria',
                        { page: p.pageNumber },
                        `Đọc trang ${p.pageNumber}`,
                      )}
                      onClick={() => onOpenPage(p.pageNumber)}
                      className='group relative aspect-[3/4] rounded-md border border-studio-line dark:border-stone-700 overflow-hidden bg-studio-paper-warm dark:bg-stone-800 cursor-pointer hover:border-orange-500 hover:ring-2 hover:ring-orange-500/20 transition-all'
                    >
                      {thumbUrls[p.id] && (
                        <img
                          src={thumbUrls[p.id] ?? undefined}
                          alt=''
                          loading='lazy'
                          width={58}
                          height={77}
                          className='absolute inset-0 size-full object-cover'
                        />
                      )}
                      {(p.hasAiInFinal || p.hasUneditedAi) && (
                        <span
                          data-testid={`post-page-ai-chip-${p.pageNumber}`}
                          title={
                            p.hasUneditedAi
                              ? t('postTab.aiFlagsUneditedCount', { count: 1 })
                              : t('postTab.aiFlagsFinalCount', { count: 1 })
                          }
                          className={`absolute top-1 right-1 rounded px-1 py-0.5 text-xs font-bold leading-none text-white shadow-xs ${
                            p.hasUneditedAi ? 'bg-amber-600' : 'bg-violet-600'
                          }`}
                        >
                          {t('postTab.aiFlagsPageChip')}
                        </span>
                      )}
                      <span className='absolute bottom-0 inset-x-0 py-0.5 text-xs font-semibold text-center bg-stone-950/80 text-white tabular-nums'>
                        {p.pageNumber}
                      </span>
                    </button>
                  ))}
                  {extraPages > 0 && (
                    <button
                      type='button'
                      onClick={() => onOpenPage()}
                      className='aspect-[3/4] rounded-md border border-dashed border-studio-line dark:border-stone-600 bg-studio-paper-warm/70 dark:bg-stone-800/70 text-xs font-semibold text-studio-ink dark:text-stone-200 hover:border-orange-500 hover:text-orange-700 dark:hover:text-orange-300 cursor-pointer transition-colors'
                    >
                      +{extraPages}
                    </button>
                  )}
                </div>
              </div>
            )}
          </Panel>
        )}
      </div>

      <div className='grid gap-4'>
        <Panel
          icon={activeTranslated ? Globe : ShieldCheck}
          emphasis={
            activeTranslated
              ? activeTranslated.status === 'Approved' && !activeTranslated.isHandedOver
                ? 'attention'
                : 'default'
              : !published
                ? 'attention'
                : 'default'
          }
          title={
            activeTranslated
              ? `${t('production.postTab.decisionTitle', 'Quyết định')} · ${activeTranslated.languageCode.toUpperCase()}`
              : t('production.postTab.decisionTitle', 'Quyết định')
          }
        >
          {activeTranslated ? (
            <div className='grid gap-3 text-xs'>
              {activeTranslated.isHandedOver ? (
                <div className='flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 dark:border-emerald-800/60 dark:bg-emerald-950/30'>
                  <EditionHandoverStatus edition={activeTranslated} />
                  {activeTranslated.handedOverAt && (
                    <span className='font-medium text-emerald-950 dark:text-emerald-100'>
                      {formatDate(activeTranslated.handedOverAt)}
                    </span>
                  )}
                </div>
              ) : activeTranslated.status === 'Approved' ? (
                <>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${toneTokens.ok.chip}`}
                    >
                      {t('translationEdition.step.Approved', 'Đã nghiệm thu')}
                    </span>
                  </div>
                  <Button
                    variant='success'
                    className='w-full'
                    loading={
                      handOverEdition.isPending &&
                      handOverEdition.variables === activeTranslated.languageCode
                    }
                    disabled={handOverEdition.isPending}
                    data-testid={`post-edition-handover-${activeTranslated.languageCode}`}
                    onClick={() => handOverEdition.mutate(activeTranslated.languageCode)}
                    leadingIcon={<Send aria-hidden='true' />}
                  >
                    {editionHandoverState(activeTranslated) === 'sentBack'
                      ? t('translationEdition.handover.handOverAgainBtn')
                      : t('translationEdition.handover.handOverBtn')}
                  </Button>
                </>
              ) : (
                <>
                  <p className='rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2 font-medium leading-relaxed text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100'>
                    {t(
                      'translationEdition.handover.notApprovedYet',
                      'Ấn bản dịch cần hoàn tất và được nghiệm thu ở tab Bản dịch trước khi bàn giao.',
                    )}
                  </p>
                  <Button
                    variant='secondary'
                    className='w-full'
                    onClick={() => onNavigateTab('translations')}
                  >
                    {t('production.productionTabs.translations', 'Mở tab Bản dịch')}
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className='grid gap-3 text-xs'>
              {published ? (
                <div className='flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 dark:border-emerald-800/60 dark:bg-emerald-950/30'>
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${toneTokens.ok.chip}`}>
                    {t('production.postTab.handedOffChip', 'Đã bàn giao')}
                  </span>
                  {chapter.handedOffAt && (
                    <span className='font-medium text-emerald-950 dark:text-emerald-100'>
                      {t(
                        'production.postTab.handedOffNote',
                        { date: formatDate(chapter.handedOffAt) },
                        `Phát hành ${formatDate(chapter.handedOffAt)} · Publisher đã nhận`,
                      )}
                    </span>
                  )}
                </div>
              ) : locked ? (
                <>
                  <div className='flex items-center justify-between gap-2'>
                    <span
                      className={`justify-self-start px-2.5 py-0.5 rounded-full font-semibold ${toneTokens.ok.chip}`}
                    >
                      {t('production.postTab.lockedStatus', 'Đã chốt')}
                    </span>
                  </div>
                  {originalEdition && editionHandoverState(originalEdition) === 'sentBack' && (
                    <EditionHandoverStatus edition={originalEdition} />
                  )}
                  <Button
                    variant='success'
                    className='w-full'
                    loading={handOff.isPending}
                    onClick={handleHandOff}
                  >
                    {t('production.postTab.handOffBtn', 'Bàn giao Publisher')}
                  </Button>
                  <div className='pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                    {unlockOpen ? (
                      <ReasonForm
                        label={t('production.postTab.unlockReason', 'Lý do (bắt buộc)')}
                        confirmLabel={t('production.postTab.unlockBtn', 'Huỷ chốt')}
                        busy={unlock.isPending}
                        onConfirm={(reason) => unlock.mutate(reason)}
                        onCancel={() => setUnlockOpen(false)}
                      />
                    ) : (
                      <Button
                        variant='secondary'
                        className='w-full'
                        onClick={() => setUnlockOpen(true)}
                      >
                        {t('production.postTab.unlockBtn', 'Huỷ chốt')}
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p
                    className={`rounded-lg border px-3 py-2 font-medium leading-relaxed ${
                      canApprove
                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-100'
                        : 'border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100'
                    }`}
                  >
                    {canApprove
                      ? t(
                          'production.postTab.readyText',
                          'Mọi điều kiện đã đạt. Chốt sẽ khoá toàn bộ trang của chương.',
                        )
                      : t('producer.exportView.gateNotReady')}
                  </p>
                  <Button
                    variant='primary'
                    className='w-full'
                    disabled={!canApprove}
                    loading={approve.isPending}
                    onClick={handleApprove}
                  >
                    {t('production.postTab.lockBtn', 'Chốt chương')}
                  </Button>
                </>
              )}
            </div>
          )}
        </Panel>

        <Panel
          icon={Link2}
          title={t('production.postTab.previewTitle', 'Bản xem trước')}
          note={t('production.postTab.previewNote', 'cho người ngoài đội')}
        >
          <div className='grid gap-2.5 text-xs'>
            {activeLinks.length === 0 ? (
              <p className='text-studio-ink-muted dark:text-stone-300 leading-relaxed'>
                {t(
                  'production.postTab.previewEmpty',
                  'Link chỉ xem, có hạn, để gửi đối tác hoặc Publisher.',
                )}
              </p>
            ) : (
              activeLinks.map((link) => (
                <div
                  key={link.id}
                  className='flex items-center gap-2 rounded-lg border border-studio-line-soft bg-studio-paper-warm/60 px-3 py-2 dark:border-stone-800 dark:bg-stone-800/40'
                >
                  <span className='min-w-0 truncate font-semibold text-studio-ink dark:text-stone-100'>
                    {link.recipientEmail}
                  </span>
                  <span className='text-studio-ink-muted dark:text-stone-300 whitespace-nowrap'>
                    {t(
                      'production.postTab.previewMeta',
                      { date: formatDate(link.expiresAt), views: link.accessCount },
                      `Hết hạn ${formatDate(link.expiresAt)} · ${link.accessCount} lượt xem`,
                    )}
                  </span>
                  <span className='flex-1' />
                  <Button size='sm' variant='danger' onClick={() => handleRevoke(link.id)}>
                    {t('production.postTab.revokeBtn', 'Thu hồi')}
                  </Button>
                </div>
              ))
            )}
            <Button
              variant='secondary'
              size='sm'
              className='justify-self-start'
              onClick={() => setPreviewOpen(true)}
            >
              {t('production.postTab.createPreviewBtn', 'Tạo link xem trước')}
            </Button>
          </div>
        </Panel>

        {(locked || published) && (
          <ChapterExportPanel chapterId={chapter.id} onShowToast={onShowToast} />
        )}
      </div>

      <PreviewLinksModal
        isOpen={previewOpen}
        onClose={() => {
          setPreviewOpen(false);
          void queryClient.invalidateQueries({
            queryKey: ['chapters', chapter.id, 'previewLinks'],
          });
        }}
        chapterId={chapter.id}
        chapterNumber={chapter.chapterNumber}
        chapterTitle={chapter.title}
        chapterStatus={chapter.status}
        onShowToast={onShowToast}
      />
    </div>
  );
};
