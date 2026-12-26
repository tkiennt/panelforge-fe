import React, { useState } from 'react';
import { invalidateChapterProduction, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Globe,
  Link2,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Tabs } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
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
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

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
      description: t('common.modals.previewLinks.revokeConfirmDesc'),
      confirmLabel: t('production.postTab.revokeBtn', 'Thu hồi'),
      variant: 'danger',
    });
    if (ok) revoke.mutate(linkId);
  };

  if (!isPost) {
    const summary =
      phase === 'production' ? buildPipelineSummary(grid, grid?.stages ?? [], phase) : null;
    return (
      <div className='flex flex-wrap items-center justify-between gap-3 border border-studio-ink p-4 text-sm'>
        <p>
          {summary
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
              )}
        </p>
        <Button
          size='sm'
          className='min-h-10'
          trailingIcon={<ArrowRight aria-hidden='true' />}
          onClick={() => onNavigateTab(phase === 'production' ? 'grid' : 'pre')}
        >
          {phase === 'production'
            ? t('production.postTab.viewBoardBtn', 'Xem bảng phân công')
            : t('production.postTab.viewPreBtn', 'Xem tiền sản xuất')}
        </Button>
      </div>
    );
  }

  const published = phase === 'published';
  const rows = buildGateRows(gate, pageCount, locked, t);
  const passed = rows.filter((r) => r.passed).length;
  const progressPct = rows.length > 0 ? Math.round((passed / rows.length) * 100) : 0;
  const canApprove = gate?.canApprove ?? false;
  // PG-4: số trang lệch quá 20% mục tiêu chỉ cảnh báo, không chặn chốt.
  const pageCountWarning = gate?.items.find((i) => i.code === 'PAGE_COUNT_OFF_TARGET');
  const extraPages = Math.max(0, pageCount - THUMB_COUNT);
  const aiFlagPages = AI_IMAGE_UI_ENABLED ? pages : [];
  const aiInFinalCount = aiFlagPages.filter((p) => p.hasAiInFinal).length;
  const uneditedAiCount = aiFlagPages.filter((p) => p.hasUneditedAi).length;
  const activeTranslated =
    selectedEdition !== 'original'
      ? (translatedEditions.find((e) => e.languageCode === selectedEdition) ?? null)
      : null;

  return (
    <div className='space-y-4 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10'>
      {translatedEditions.length > 0 && (
        <Tabs
          idPrefix='post-edition'
          data-testid='edition-handover-list'
          aria-label={t('translationEdition.handover.panelTitle')}
          value={activeTranslated?.languageCode ?? 'original'}
          onChange={setSelectedEdition}
          items={[
            {
              id: 'original',
              testId: 'post-edition-tab-original',
              label:
                originalEdition && editionHandoverState(originalEdition) === 'sentBack' ? (
                  <span
                    className='inline-flex items-center gap-1.5'
                    title={t('translationEdition.handover.sentBack')}
                  >
                    <span>
                      {(originalEdition?.languageCode ?? 'VI').toUpperCase()} ·{' '}
                      {t('translationEdition.original', 'Bản gốc')}
                    </span>
                    <span className='size-2 shrink-0 bg-studio-danger' aria-hidden='true' />
                    <span className='sr-only'>{t('translationEdition.handover.sentBack')}</span>
                  </span>
                ) : (
                  <>
                    {' '}
                    {(originalEdition?.languageCode ?? 'VI').toUpperCase()} ·{' '}
                    {t('translationEdition.original', 'Bản gốc')}
                  </>
                ),
            },
            ...translatedEditions.map((edition) => {
              const sentBack = editionHandoverState(edition) === 'sentBack';
              return {
                id: edition.languageCode,
                label: sentBack ? (
                  <span
                    className='inline-flex items-center gap-1.5'
                    title={t('translationEdition.handover.sentBack')}
                  >
                    <span>{edition.languageCode.toUpperCase()}</span>
                    <span className='size-2 shrink-0 bg-studio-danger' aria-hidden='true' />
                    <span className='sr-only'>{t('translationEdition.handover.sentBack')}</span>
                  </span>
                ) : (
                  edition.languageCode.toUpperCase()
                ),
                testId: 'post-edition-tab-' + edition.languageCode,
              };
            }),
          ]}
        />
      )}
      <div
        {...(translatedEditions.length
          ? {
              role: 'tabpanel',
              id: 'post-edition-panel-' + (activeTranslated?.languageCode ?? 'original'),
              'aria-labelledby':
                'post-edition-tab-' + (activeTranslated?.languageCode ?? 'original'),
            }
          : {})}
        className='grid grid-cols-1 min-[901px]:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start'
      >
        <div className='space-y-4 min-w-0'>
          {activeTranslated ? (
            <Panel
              emphasis='frame'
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
                <div className='border-l border-studio-line py-1 pl-3 flex flex-wrap items-center gap-2'>
                  <EditionHandoverStatus edition={activeTranslated} />
                  {activeTranslated.assigneeName && (
                    <span className='text-studio-ink-muted'>· {activeTranslated.assigneeName}</span>
                  )}
                </div>
                <p className='text-studio-ink-muted leading-relaxed'>
                  {t(
                    'translationEdition.handover.panelNote',
                    'Mỗi ấn bản dịch được kiểm duyệt và bàn giao riêng tới Publisher.',
                  )}
                </p>
              </div>
            </Panel>
          ) : (
            <Panel
              emphasis='frame'
              icon={ClipboardCheck}
              title={t('production.postTab.checksTitle', 'Kiểm tra trước khi chốt')}
              note={t(
                'production.postTab.checksNote',
                { passed, total: rows.length },
                `${passed}/${rows.length} đạt`,
              )}
            >
              <div
                className='mb-3 h-1.5 w-full overflow-hidden rounded-none bg-studio-track'
                aria-hidden='true'
              >
                <div className='h-full bg-studio-ink' style={{ width: `${progressPct}%` }} />
              </div>
              <div className='divide-y divide-studio-line-soft'>
                {rows.map((row) => (
                  <CheckRow
                    key={row.id}
                    passed={row.passed}
                    title={
                      row.id === 'cr' && row.passed ? t('production.postTab.noOpenCr') : row.title
                    }
                    chip={
                      row.value === '0'
                        ? undefined
                        : { text: row.value, tone: row.passed ? 'ok' : 'warn' }
                    }
                  />
                ))}
              </div>
              {(aiInFinalCount > 0 || uneditedAiCount > 0) && (
                <div
                  data-testid='post-tab-ai-flags-summary'
                  className={`mt-3 rounded-none border px-3 py-2 text-xs text-studio-ink ${
                    uneditedAiCount > 0
                      ? 'border-studio-accent-border bg-studio-accent-soft'
                      : 'border-studio-line-soft bg-studio-hover'
                  }`}
                >
                  <div className='flex items-center gap-1.5 font-semibold'>
                    {uneditedAiCount > 0 ? (
                      <AlertTriangle
                        className='h-3.5 w-3.5 shrink-0 text-studio-accent-text'
                        aria-hidden='true'
                      />
                    ) : (
                      <Sparkles
                        className='h-3.5 w-3.5 shrink-0 text-studio-ink'
                        aria-hidden='true'
                      />
                    )}
                    <span>{t('postTab.aiFlagsSummaryTitle')}</span>
                  </div>
                  <ul className='mt-1.5 space-y-1'>
                    {aiInFinalCount > 0 && (
                      <li className='flex items-center gap-1.5 text-studio-ink'>
                        <Sparkles
                          className='h-3.5 w-3.5 shrink-0 text-studio-ink'
                          aria-hidden='true'
                        />
                        <span>{t('postTab.aiFlagsFinalCount', { count: aiInFinalCount })}</span>
                      </li>
                    )}
                    {uneditedAiCount > 0 && (
                      <li className='flex items-center gap-1.5 font-semibold text-studio-accent-text'>
                        <AlertTriangle
                          className='h-3.5 w-3.5 shrink-0 text-studio-accent-text'
                          aria-hidden='true'
                        />
                        <span>{t('postTab.aiFlagsUneditedCount', { count: uneditedAiCount })}</span>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              {thumbPages.length > 0 && (
                <div className='mt-4 pt-3.5 border-t border-studio-line-soft'>
                  <div className='mb-2.5 flex items-center justify-between gap-2 text-xs'>
                    <span className='font-semibold text-studio-ink'>
                      {t(
                        'production.postTab.pagesPreviewTitle',
                        { count: pageCount },
                        `Trang trong chương (${pageCount})`,
                      )}
                    </span>
                    <button
                      type='button'
                      onClick={() => onOpenPage()}
                      className='font-medium text-studio-accent-text hover:text-studio-accent-text cursor-pointer'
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
                        className='group relative aspect-[3/4] rounded-none border border-studio-line overflow-hidden bg-studio-hover cursor-pointer hover:border-studio-accent hover:ring-2 hover:ring-studio-accent transition-all'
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
                        {AI_IMAGE_UI_ENABLED && (p.hasAiInFinal || p.hasUneditedAi) && (
                          <span
                            data-testid={`post-page-ai-chip-${p.pageNumber}`}
                            title={
                              p.hasUneditedAi
                                ? t('postTab.aiFlagsUneditedCount', { count: 1 })
                                : t('postTab.aiFlagsFinalCount', { count: 1 })
                            }
                            className={`absolute top-1 right-1 inline-flex items-center gap-0.5 rounded-none px-1 py-0.5 text-xs font-bold leading-none ${
                              p.hasUneditedAi
                                ? 'bg-studio-action text-studio-accent-ink'
                                : 'bg-studio-ink text-studio-paper-pure'
                            }`}
                          >
                            {p.hasUneditedAi && (
                              <AlertTriangle className='size-3 shrink-0' aria-hidden='true' />
                            )}
                            <span>{t('postTab.aiFlagsPageChip')}</span>
                            <span className='sr-only'>
                              {' — '}
                              {p.hasUneditedAi
                                ? t('postTab.aiFlagsUneditedCount', { count: 1 })
                                : t('postTab.aiFlagsFinalCount', { count: 1 })}
                            </span>
                          </span>
                        )}
                        <span className='absolute bottom-0 inset-x-0 py-0.5 text-xs font-semibold text-center bg-studio-ink text-studio-paper-pure tabular-nums'>
                          {p.pageNumber}
                        </span>
                      </button>
                    ))}
                    {extraPages > 0 && (
                      <button
                        type='button'
                        onClick={() => onOpenPage()}
                        className='aspect-[3/4] rounded-none border border-dashed border-studio-line bg-studio-hover text-xs font-semibold text-studio-ink hover:border-studio-accent hover:text-studio-accent-text cursor-pointer transition-colors'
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
            emphasis='frame'
            title={
              activeTranslated
                ? `${t('production.postTab.decisionTitle', 'Quyết định')} · ${activeTranslated.languageCode.toUpperCase()}`
                : t('production.postTab.decisionTitle', 'Quyết định')
            }
          >
            {activeTranslated ? (
              <div className='grid gap-3 text-xs'>
                {activeTranslated.isHandedOver ? (
                  <StatusText tone='done'>
                    {activeTranslated.handedOverAt
                      ? formatDate(activeTranslated.handedOverAt)
                      : t('production.postTab.handedOffChip')}
                  </StatusText>
                ) : activeTranslated.status === 'Approved' ? (
                  <>
                    <Button
                      variant='primary'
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
                    <p className='text-studio-ink-muted'>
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
                  <div>
                    <StatusText tone='done'>{t('production.postTab.handedOffChip')}</StatusText>
                    <p>
                      {chapter.handedOffAt &&
                        t(
                          'production.postTab.handedOffNote',
                          { date: formatDate(chapter.handedOffAt) },
                          `Phát hành ${formatDate(chapter.handedOffAt)} · Publisher đã nhận`,
                        )}
                    </p>
                  </div>
                ) : locked ? (
                  <>
                    <StatusText tone='done'>
                      {' '}
                      {t('production.postTab.lockedStatus', 'Đã chốt')}
                    </StatusText>
                    {originalEdition && editionHandoverState(originalEdition) === 'sentBack' && (
                      <EditionHandoverStatus edition={originalEdition} />
                    )}
                    <Button
                      variant='primary'
                      className='w-full'
                      leadingIcon={<Send aria-hidden='true' />}
                      loading={handOff.isPending}
                      onClick={handleHandOff}
                    >
                      {t('production.postTab.handOffBtn', 'Bàn giao Publisher')}
                    </Button>
                    <div className='pt-2 border-t border-studio-line-soft'>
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
                    <StatusText tone={canApprove ? 'todo' : 'waiting'}>
                      {canApprove
                        ? t(
                            'production.postTab.readyText',
                            'Mọi điều kiện đã đạt. Chốt sẽ khoá toàn bộ trang của chương.',
                          )
                        : t('producer.exportView.gateNotReady')}
                    </StatusText>
                    {pageCountWarning && (
                      <Alert tone='warning' data-testid='gate3-page-count-warning'>
                        {chapter.targetPageCount
                          ? t('production.postTab.pageCountWarning', {
                              pages: pageCountWarning.count,
                              target: chapter.targetPageCount,
                            })
                          : pageCountWarning.message}
                      </Alert>
                    )}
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
            emphasis='frame'
            icon={Link2}
            title={t('production.postTab.previewTitle', 'Bản xem trước')}
            note={t('production.postTab.previewNote', 'cho người ngoài đội')}
          >
            <div className='grid gap-2.5 text-xs'>
              {activeLinks.length === 0 ? (
                <p className='text-studio-ink-muted leading-relaxed'>
                  {t(
                    'production.postTab.previewEmpty',
                    'Link chỉ xem, có hạn, để gửi đối tác hoặc Publisher.',
                  )}
                </p>
              ) : (
                activeLinks.map((link) => (
                  <div
                    key={link.id}
                    className='border-l border-studio-line py-1 pl-3 flex items-center gap-2'
                  >
                    <div className='min-w-0 flex-1'>
                      <span className='block truncate font-semibold text-studio-ink'>
                        {link.recipientEmail}
                      </span>
                      <span className='block text-studio-ink-muted'>
                        {t(
                          'production.postTab.previewMeta',
                          { date: formatDate(link.expiresAt), views: link.accessCount },
                          `Hết hạn ${formatDate(link.expiresAt)} · ${link.accessCount} lượt xem`,
                        )}
                      </span>
                    </div>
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
