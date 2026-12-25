import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Globe,
  PenLine,
  RotateCcw,
  Send,
  UserRound,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  Alert,
  Tabs,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  MemberSelect,
  Modal,
  type AlertTone,
} from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import type { ChapterDto } from '@/services/chapter.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import {
  EDITION_STEPS,
  buildTranslationDeskUrl,
  canOpenEditionFor,
  editionStep,
  isTranslationAssigneeRole,
} from './editionFlow';
import { dueInputToIso, localDate } from '@/shared/lib/taskGridSelection';
import { EditionPageAssignment } from './EditionPageAssignment';
import { EditionHandoverStatus, editionHandoverState } from './EditionHandoverStatus';
import { useHandOverEdition } from './useHandOverEdition';

export interface ChapterLanguageEditionsProps {
  workspaceId: string;
  seriesId: string;
  chapter: ChapterDto;
  originalLanguage: string;
  /** null = bản gốc */
  selectedLang: string | null;
  onSelectLang: (lang: string | null) => void;
  isProducer: boolean;
  hideHandover?: boolean;
  /** Series bật ảnh AI: Editor cũng được giao dịch (Plan 19 §6.7). */
  aiSeries?: boolean;
  onNavigateTab?: (tab: string) => void;
  onShowToast?: (title: string, desc: string, options?: { tone?: AlertTone }) => void;
}

/**
 * BR-34 (TASK-391/393): dải tab ngôn ngữ của chương. Tab gốc giữ nguyên trang sản xuất; tab ngôn ngữ dịch hiện luồng
 * ấn bản rẽ nhánh (Chưa mở → Đang dịch → Chờ thẩm định → Editor đạt → Đã nghiệm thu → Đã phát hành) và thao tác theo vai trò.
 */
export const ChapterLanguageEditions: React.FC<ChapterLanguageEditionsProps> = ({
  workspaceId,
  seriesId,
  chapter,
  originalLanguage,
  selectedLang,
  onSelectLang,
  isProducer,
  hideHandover = false,
  aiSeries = false,
  onNavigateTab,
  onShowToast,
}) => {
  const { t, lang: uiLang } = useTranslation('production');
  const navigate = useNavigate();
  const [editions, setEditions] = useState<ChapterEditionDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [members, setMembers] = useState<SeriesMemberDto[]>([]);
  const [assigneeId, setAssigneeId] = useState('');
  const [due, setDue] = useState('');
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  // Đổi key để ConfirmDialog dựng lại khi mở lại thất bại (nó chỉ nhận một lần bấm xác nhận mỗi lần mở).
  const [reopenAttempt, setReopenAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setEditions(await chapterEditionService.getChapterEditions(chapter.id));
    } catch (err: any) {
      setLoadError(err?.message || t('translationEdition.loadErrorDesc'));
    }
  }, [chapter.id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const originalEdition = editions.find(
    (e) => e.languageCode.toLowerCase() === originalLanguage.toLowerCase(),
  );
  const translated = editions.filter(
    (e) => e.languageCode.toLowerCase() !== originalLanguage.toLowerCase(),
  );
  const edition = selectedLang
    ? translated.find((e) => e.languageCode.toLowerCase() === selectedLang.toLowerCase())
    : undefined;
  const step = editionStep(edition);
  const langName = (code: string) => formatContentLanguageName(code, uiLang);
  const chapterApproved = canOpenEditionFor(chapter.status);

  const openAssign = async () => {
    setAssigneeId(edition?.assigneeUserId ?? '');
    setDue(edition?.dueDate ? localDate(new Date(edition.dueDate)) : '');
    setAssignOpen(true);
    await loadMembers();
  };

  const loadMembers = async () => {
    setMembersError(null);
    try {
      const all = await seriesService.getSeriesMembers(workspaceId, seriesId);
      setMembers(
        all.filter(
          (m) => isTranslationAssigneeRole(m.seriesRole, aiSeries) && m.status !== 'Pending',
        ),
      );
    } catch (err: any) {
      setMembersError(err?.message || t('translationEdition.membersLoadErrorDesc'));
    }
  };

  const run = async (action: () => Promise<unknown>, doneTitle: string) => {
    setBusy(true);
    try {
      await action();
      onShowToast?.(doneTitle, langName(selectedLang ?? ''));
      await load();
      return true;
    } catch (err: any) {
      onShowToast?.(
        t('translationEdition.actionError'),
        err?.message || t('translationEdition.actionErrorDesc'),
        { tone: 'danger' },
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitAssign = async () => {
    if (!selectedLang || !assigneeId) return;
    const ok = await run(
      () =>
        step === 'notOpened'
          ? chapterEditionService.openEdition(
              chapter.id,
              selectedLang,
              assigneeId,
              dueInputToIso(due),
            )
          : chapterEditionService.assignEdition(
              chapter.id,
              selectedLang,
              assigneeId,
              dueInputToIso(due),
            ),
      step === 'notOpened'
        ? t('translationEdition.openedToast')
        : t('translationEdition.assignedToast'),
    );
    if (ok) setAssignOpen(false);
  };

  const submitReopen = async () => {
    if (!selectedLang || !reopenReason.trim()) return;
    const ok = await run(
      () => chapterEditionService.reopenEdition(chapter.id, selectedLang, reopenReason.trim()),
      t('translationEdition.reopenedToast'),
    );
    if (ok) {
      setReopenOpen(false);
      setReopenReason('');
    } else {
      setReopenAttempt((n) => n + 1);
    }
  };

  const handOver = useHandOverEdition(chapter.id, {
    onSuccess: (handed) => {
      onShowToast?.(
        t('translationEdition.handover.handedOverToast'),
        langName(handed.languageCode),
      );
      void load();
    },
    onError: (err) =>
      onShowToast?.(
        t('translationEdition.actionError'),
        err?.message || t('translationEdition.actionErrorDesc'),
        { tone: 'danger' },
      ),
  });
  const canHandOver =
    isProducer && !!edition && edition.status === 'Approved' && !edition.isHandedOver;

  const tabPrefix = React.useId();
  const activeTab = (selectedLang ?? originalLanguage).toLowerCase();
  const panelProps = {
    role: 'tabpanel',
    id: tabPrefix + '-panel-' + activeTab,
    'aria-labelledby': tabPrefix + '-tab-' + activeTab,
  };
  const deskUrl = selectedLang
    ? buildTranslationDeskUrl(workspaceId, seriesId, chapter.id, selectedLang)
    : '';

  return (
    <>
      <Tabs
        idPrefix={tabPrefix}
        data-testid='chapter-language-tabs'
        aria-label={t('translationEdition.tabsAria')}
        value={activeTab}
        onChange={(id) =>
          onSelectLang(
            translated.find((e) => e.languageCode.toLowerCase() === id)?.languageCode ?? null,
          )
        }
        items={[
          {
            id: originalLanguage.toLowerCase(),
            testId: 'chapter-language-tab-' + originalLanguage,
            label: originalLanguage.toUpperCase() + ' · ' + t('translationEdition.original'),
          },
          ...translated.map((e) => ({
            id: e.languageCode.toLowerCase(),
            testId: 'chapter-language-tab-' + e.languageCode,
            label: (
              <span className='inline-flex items-center gap-2' data-edition-step={editionStep(e)}>
                {e.languageCode.toUpperCase()}
                {selectedLang?.toLowerCase() !== e.languageCode.toLowerCase() && (
                  <span className='text-studio-ink-muted'>
                    {t(`translationEdition.step.${editionStep(e)}`)}
                  </span>
                )}
                {e.isSourceOutdated && (
                  <AlertTriangle
                    className='size-4'
                    aria-label={t('translationEdition.sourceOutdated')}
                  />
                )}
              </span>
            ),
          })),
        ]}
      />
      {loadError && (
        <Alert
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          tone='danger'
          title={t('translationEdition.loadError')}
          data-testid='edition-load-error'
          action={
            <Button size='sm' variant='secondary' onClick={() => void load()}>
              {t('common.actions.retry')}
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {!selectedLang && (
        <Card
          {...panelProps}
          className='rounded-none bg-studio-paper-pure shadow-none [&_button]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          data-testid='original-edition-panel'
        >
          <CardHeader
            className='flex-wrap [&>div]:max-w-full'

            title={`${langName(originalLanguage)} · ${t('translationEdition.original', 'Gốc')}`}
            actions={<PhasePill chapterStatus={chapter.status} />}
          />
          <CardBody className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted'>
              {originalEdition && <EditionHandoverStatus edition={originalEdition} />}
              {translated.length > 0 && (
                <span>
                  {t(
                    'translationEdition.originalHint',
                    'Chọn ngôn ngữ dịch ở trên để mở, giao việc hoặc nghiệm thu bản dịch.',
                  )}
                </span>
              )}
            </div>
            {onNavigateTab && (
              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  size='sm'
                  variant='secondary'
                  leadingIcon={<BookOpen aria-hidden='true' />}
                  onClick={() => onNavigateTab('read')}
                >
                  {t('production.productionTabs.read', 'Đọc chương')}
                </Button>
                <Button
                  size='sm'
                  variant='primary'
                  trailingIcon={<ArrowRight aria-hidden='true' />}
                  onClick={() => onNavigateTab('postproduction')}
                >
                  {t('production.productionTabs.postproduction', 'Bàn giao')}
                </Button>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {selectedLang && (
        <Card
          {...panelProps}
          className='rounded-none bg-studio-paper-pure shadow-none [&_button]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          data-testid='edition-panel'
          data-edition-step={step}
        >
          {/* Tầng 1: Header & Action chính */}
          <CardHeader
            className='flex-wrap [&>div]:max-w-full'

            title={t('translationEdition.panelTitle', { lang: langName(selectedLang) })}
            subtitle={
              edition?.assigneeName
                ? t('translationEdition.leadAssignee', { name: edition.assigneeName })
                : t('translationEdition.noAssignee')
            }
            actions={
              <div className='flex flex-wrap items-center gap-2'>
                {step === 'notOpened' && isProducer && (
                  <Button
                    variant='primary'
                    size='sm'
                    disabled={!chapterApproved || busy}
                    onClick={() => void openAssign()}
                    data-testid='edition-open-btn'
                    leadingIcon={<Globe aria-hidden='true' />}
                  >
                    {t('translationEdition.openBtn', { lang: selectedLang.toUpperCase() })}
                  </Button>
                )}

                {step !== 'notOpened' && (
                  <Button
                    variant={step === 'InReview' && !isProducer ? 'primary' : 'secondary'}
                    size='sm'
                    onClick={() => navigate(deskUrl)}
                    data-testid='edition-desk-link'
                    leadingIcon={<PenLine aria-hidden='true' />}
                  >
                    {step === 'Draft'
                      ? t('translationEdition.openDesk')
                      : step === 'InReview'
                        ? t('translationEdition.reviewDesk')
                        : t('translationEdition.viewDesk')}
                  </Button>
                )}

                {isProducer && step === 'Draft' && (
                  <Button
                    variant='secondary'
                    size='sm'
                    disabled={busy}
                    onClick={() => void openAssign()}
                    data-testid='edition-reassign-btn'
                    leadingIcon={<UserRound aria-hidden='true' />}
                  >
                    {t('translationEdition.reassignLeadBtn')}
                  </Button>
                )}

                {isProducer && step === 'EditorApproved' && (
                  <Button
                    variant='primary'
                    size='sm'
                    disabled={busy}
                    data-testid='edition-approve-btn'
                    onClick={() =>
                      void run(
                        () => chapterEditionService.approveEdition(chapter.id, selectedLang),
                        t('translationEdition.approvedToast'),
                      )
                    }
                    leadingIcon={<CheckCircle2 aria-hidden='true' />}
                  >
                    {t('translationEdition.approveBtn')}
                  </Button>
                )}

                {!hideHandover && canHandOver && edition && (
                  <Button
                    variant='primary'
                    size='sm'
                    disabled={busy}
                    loading={handOver.isPending}
                    data-testid='edition-handover-btn'
                    onClick={() => handOver.mutate(edition.languageCode)}
                    leadingIcon={<Send aria-hidden='true' />}
                  >
                    {editionHandoverState(edition) === 'sentBack'
                      ? t('translationEdition.handover.handOverAgainBtn')
                      : t('translationEdition.handover.handOverBtn')}
                  </Button>
                )}

                {hideHandover && canHandOver && onNavigateTab && (
                  <Button
                    variant='primary'
                    size='sm'
                    onClick={() => onNavigateTab('postproduction')}
                    trailingIcon={<ArrowRight aria-hidden='true' />}
                  >
                    {t('production.productionTabs.postproduction', 'Bàn giao')}
                  </Button>
                )}

                {isProducer && (step === 'EditorApproved' || step === 'Approved') && (
                  <Button
                    variant='secondary'
                    size='sm'
                    disabled={busy}
                    data-testid='edition-reopen-btn'
                    onClick={() => setReopenOpen(true)}
                    leadingIcon={<RotateCcw aria-hidden='true' />}
                  >
                    {t('translationEdition.reopenBtn')}
                  </Button>
                )}
              </div>
            }
          />
          <CardBody className='space-y-4'>
            {/* Tầng 2: Stepper tiến độ ấn bản & cảnh báo */}
            <ol className='flex flex-wrap items-center gap-1.5' data-testid='edition-steps'>
              {EDITION_STEPS.map((s, idx) => {
                const reached = EDITION_STEPS.indexOf(step) >= idx;
                return (
                  <React.Fragment key={s}>
                    {idx > 0 && (
                      <ChevronRight
                        className='w-3.5 h-3.5 text-studio-ink-subtle'
                        aria-hidden='true'
                      />
                    )}
                    <li
                      aria-current={s === step ? 'step' : undefined}
                      className='inline-flex items-center'
                    >
                      <StatusText
                        className={s === step ? 'font-bold text-studio-ink' : undefined}
                        tone={
                          s === step && step === 'Draft' && edition?.lastReviewComment
                            ? 'rework'
                            : s === step &&
                                ((isProducer &&
                                  (step === 'notOpened' ||
                                    step === 'EditorApproved' ||
                                    canHandOver)) ||
                                  (!isProducer && step === 'InReview'))
                              ? 'todo'
                              : reached && (s !== step || s === 'Approved' || s === 'Published')
                                ? 'done'
                                : 'waiting'
                        }
                      >
                        {t(`translationEdition.step.${s}`)}
                      </StatusText>
                    </li>
                  </React.Fragment>
                );
              })}
            </ol>

            {step === 'notOpened' && (
              <p className='text-xs text-studio-ink-subtle'>
                {isProducer
                  ? !chapterApproved
                    ? t('translationEdition.needsApproval')
                    : null
                  : t('translationEdition.notOpenedHint')}
              </p>
            )}

            {edition?.isSourceOutdated && (
              <Alert
                className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                tone='warning'
              >
                {t('translationEdition.sourceOutdated')}
              </Alert>
            )}
            {edition && (step === 'Approved' || step === 'Published') && (
              <div className='flex flex-wrap items-center gap-2' data-testid='edition-handover'>
                <EditionHandoverStatus edition={edition} />
              </div>
            )}
            {step === 'Draft' && edition?.lastReviewComment && (
              <Alert
                className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                tone='danger'
              >
                {t('translationEdition.lastReview', { comment: edition.lastReviewComment })}
              </Alert>
            )}

            {/* Tầng 3: Chia trang cho người dịch */}
            {step !== 'notOpened' && (
              <div className='pt-3 border-t border-studio-line-soft'>
                <EditionPageAssignment
                  workspaceId={workspaceId}
                  seriesId={seriesId}
                  chapterId={chapter.id}
                  lang={selectedLang}
                  leadName={edition?.assigneeName}
                  aiSeries={aiSeries}
                  canAssign={isProducer && (step === 'Draft' || step === 'InReview')}
                  onShowToast={onShowToast}
                />
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {assignOpen && selectedLang && (
        <Modal
          className='rounded-none [&_button]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          isOpen
          onClose={() => setAssignOpen(false)}
          title={
            step === 'notOpened'
              ? t('translationEdition.openTitle', {
                  lang: langName(selectedLang),
                  number: chapter.chapterNumber,
                })
              : t('translationEdition.reassignTitle')
          }
          closeLabel={t('translationEdition.cancel')}
          footer={
            <div className='flex justify-end gap-2'>
              <Button variant='secondary' size='sm' onClick={() => setAssignOpen(false)}>
                {t('translationEdition.cancel')}
              </Button>
              <Button
                variant='primary'
                size='sm'
                disabled={!assigneeId || busy}
                loading={busy}
                onClick={() => void submitAssign()}
                data-testid='edition-assign-confirm'
              >
                {step === 'notOpened'
                  ? t('translationEdition.openConfirm')
                  : t('translationEdition.reassignConfirm')}
              </Button>
            </div>
          }
        >
          <div className='space-y-3 text-xs text-studio-ink-muted'>
            {step === 'notOpened' && <p>{t('translationEdition.openHint')}</p>}
            {membersError && (
              <Alert
                className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                tone='danger'
                title={t('translationEdition.membersLoadError')}
                action={
                  <Button size='sm' variant='secondary' onClick={() => void loadMembers()}>
                    {t('common.actions.retry')}
                  </Button>
                }
              >
                {membersError}
              </Alert>
            )}
            <label className='block font-semibold' htmlFor='edition-assignee'>
              {t('translationEdition.assigneeLabel')}
            </label>
            <MemberSelect
              className='rounded-none max-sm:min-h-10'
              id='edition-assignee'
              data-testid='edition-assignee-select'
              value={assigneeId}
              onChange={setAssigneeId}
              members={members.map((m) => ({
                userId: m.userId,
                fullName: m.fullName,
                role: m.seriesRole,
              }))}
              placeholder={t('translationEdition.assigneePlaceholder')}
            />
            <label className='block font-semibold' htmlFor='edition-due'>
              {t('translationEdition.dueLabel')}
            </label>
            <input
              id='edition-due'
              type='date'
              data-testid='edition-due-input'
              value={due}
              min={localDate(new Date())}
              onChange={(e) => setDue(e.target.value)}
              className='h-10 w-full rounded-none border border-studio-line-soft bg-studio-paper-pure px-2 text-sm'
            />
          </div>
        </Modal>
      )}

      {reopenOpen && selectedLang && (
        <ConfirmDialog
          key={reopenAttempt}
          isOpen
          variant='danger'
          title={t('translationEdition.reopenTitle', { lang: langName(selectedLang) })}
          description={t('translationEdition.reopenDesc')}
          confirmLabel={t('translationEdition.reopenBtn')}
          cancelLabel={t('translationEdition.cancel')}
          closeLabel={t('translationEdition.cancel')}
          confirmDisabled={!reopenReason.trim() || busy}
          onConfirm={() => void submitReopen()}
          onCancel={() => setReopenOpen(false)}
        >
          <textarea
            aria-label={t('translationEdition.reopenReason')}
            placeholder={t('translationEdition.reopenReason')}
            data-testid='edition-reopen-reason'
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            rows={3}
            className='w-full rounded-none border border-studio-line-soft p-2 text-sm'
          />
        </ConfirmDialog>
      )}
    </>
  );
};
