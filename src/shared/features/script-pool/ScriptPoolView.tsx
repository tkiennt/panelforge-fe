import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { FileText, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { buildChapterProductionUrl, buildScriptEditorUrl } from '@/app/routePaths';
import { chapterService } from '@/services/chapter.service';
import {
  scriptPoolService,
  type ScriptPoolChapterDto,
  type ScriptPoolDto,
  type ScriptPoolTier,
} from '@/services/scriptPool.service';
import { StartProductionModal } from '@/shared/modals/StartProductionModal';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SectionHeader,
} from '@/shared/ui';
import { chapterList } from './chapterList';

const tiers: { tier: ScriptPoolTier; label: string; tone: 'success' | 'warning' | 'danger' }[] = [
  { tier: 'Ready', label: 'features.scriptPool.tier.Ready', tone: 'success' },
  { tier: 'WaitingBible', label: 'features.scriptPool.tier.WaitingBible', tone: 'warning' },
  { tier: 'NeedsWriter', label: 'features.scriptPool.tier.NeedsWriter', tone: 'danger' },
];

const scriptLabels = {
  Draft: 'common.status.draft',
  InReview: 'common.status.underReview',
  Frozen: 'common.status.scriptFrozen',
};

export default function ScriptPoolView({ role }: { role?: string | null }) {
  const { workspaceId = '', seriesId = '' } = useParams();
  return (
    <Pool
      key={seriesId}
      workspaceId={workspaceId}
      seriesId={seriesId}
      role={role?.toUpperCase() ?? ''}
    />
  );
}

function errorText(error: unknown) {
  return isAxiosError<{ error?: string }>(error) ? error.response?.data?.error : undefined;
}

function Pool({
  workspaceId,
  seriesId,
  role,
}: {
  workspaceId: string;
  seriesId: string;
  role: string;
}) {
  const { t } = useTranslation();
  const [starting, setStarting] = useState<ScriptPoolChapterDto | null>(null);
  const [recalling, setRecalling] = useState<ScriptPoolChapterDto | null>(null);
  const pool = useQuery({
    queryKey: ['script-pool', seriesId],
    queryFn: () => scriptPoolService.get(seriesId),
    enabled: Boolean(seriesId),
  });
  const recall = useMutation({
    mutationFn: (chapterId: string) => chapterService.recallScript(chapterId),
    retry: false,
    onSettled: () => void pool.refetch(),
  });
  const refresh = (
    <Button size='sm' onClick={() => void pool.refetch()}>
      {t('common.actions.refresh')}
    </Button>
  );
  if (pool.isError)
    return (
      <Alert tone='danger' action={refresh}>
        {errorText(pool.error) || t('features.scriptPool.loadFailed')}
      </Alert>
    );
  if (!pool.data) return <Alert announce>{t('common.loading')}</Alert>;
  const data = pool.data;
  const actions: RowActions = {
    role,
    workspaceId,
    seriesId,
    busy: recall.isPending,
    onStart: setStarting,
    onRecall: setRecalling,
  };
  return (
    <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
      <PageHeader as='h2' title={t('navigation.seriesHeader.tabs.scriptPool')} />
      <Reminder seriesId={seriesId} data={data} editable={role === 'PRODUCER'} />
      {recall.error && (
        <Alert tone='danger'>{recall.error.message || t('features.scriptPool.failed')}</Alert>
      )}
      {!data.chapters.length ? (
        <EmptyState icon={<FileText />} title={t('features.scriptPool.empty')} />
      ) : (
        tiers.map(({ tier, label, tone }) => {
          const rows = data.chapters.filter((c) => c.tier === tier);
          return (
            <section key={tier} aria-label={t(label)} data-testid={`script-pool-tier-${tier}`}>
              <Card className='min-w-0 space-y-3'>
                <SectionHeader
                  level='h3'
                  title={t(label)}
                  actions={<Badge tone={tone}>{rows.length}</Badge>}
                />
                {rows.length ? (
                  <ul className='divide-y divide-studio-line'>
                    {rows.map((row) => (
                      <PoolRow key={row.chapterId} row={row} {...actions} />
                    ))}
                  </ul>
                ) : (
                  <p className='text-sm text-studio-ink-subtle'>
                    {t('features.scriptPool.tierEmpty')}
                  </p>
                )}
              </Card>
            </section>
          );
        })
      )}
      {role === 'WRITER' && data.outsidePool && (
        <OutsidePool workspaceId={workspaceId} seriesId={seriesId} rows={data.outsidePool} />
      )}
      {/* RDS-V42: dòng chương rời kho ngay khi rút, nên hỏi trước; ConfirmDialog focus đầu vào "Giữ lại". */}
      <ConfirmDialog
        isOpen={recalling !== null}
        title={t('production.scriptStudio.lifecycle.recallConfirmTitle', {
          n: recalling?.chapterNumber ?? '',
        })}
        description={t('production.scriptStudio.lifecycle.recallConfirmBody')}
        confirmLabel={t('production.scriptStudio.lifecycle.recallConfirm')}
        cancelLabel={t('production.scriptStudio.lifecycle.recallKeep')}
        closeLabel={t('common.actions.close')}
        onConfirm={() => {
          if (recalling) recall.mutate(recalling.chapterId);
          setRecalling(null);
        }}
        onCancel={() => setRecalling(null)}
      />
      {starting && (
        <StartProductionModal
          isOpen
          workspaceId={workspaceId}
          seriesId={seriesId}
          chapterId={starting.chapterId}
          chapterNumber={starting.chapterNumber}
          chapterTitle={starting.title ?? undefined}
          expectedSubmittedVersionId={starting.lastSubmittedVersionId}
          onClose={() => {
            setStarting(null);
            void pool.refetch();
          }}
          onVersionOutdated={() => void pool.refetch()}
        />
      )}
    </div>
  );
}

function Reminder({
  seriesId,
  data,
  editable,
}: {
  seriesId: string;
  data: ScriptPoolDto;
  editable: boolean;
}) {
  const { t } = useTranslation();
  const [days, setDays] = useState(String(data.reminderDays));
  const save = useMutation({
    mutationFn: (value: number) => scriptPoolService.setReminderDays(seriesId, value),
    retry: false,
    onSuccess: ({ days: saved }) => setDays(String(saved)),
  });
  if (!editable)
    return (
      <p className='text-sm text-studio-ink-muted' data-testid='script-pool-reminder'>
        {data.reminderDays > 0
          ? t('features.scriptPool.reminderText', { days: data.reminderDays })
          : t('features.scriptPool.reminderOff')}
      </p>
    );
  const value = Number(days);
  const valid = days.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 365;
  return (
    <form
      className='flex flex-wrap items-end gap-2'
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate(value);
      }}
    >
      <Field
        className='w-48'
        label={t('features.scriptPool.reminderLabel')}
        hint={t('features.scriptPool.reminderHint')}
        error={
          (!valid && t('features.scriptPool.reminderInvalid')) ||
          (save.error && (errorText(save.error) || t('features.scriptPool.failed')))
        }
      >
        <Input
          type='number'
          inputMode='numeric'
          min={0}
          max={365}
          value={days}
          onChange={(e) => {
            setDays(e.target.value);
            save.reset();
          }}
        />
      </Field>
      <Button type='submit' size='sm' disabled={!valid || save.isPending}>
        {t('common.actions.save')}
      </Button>
      {save.isSuccess && (
        <span role='status' className='text-xs text-studio-ink-muted'>
          {t('features.scriptPool.reminderSaved')}
        </span>
      )}
    </form>
  );
}

interface RowActions {
  role: string;
  workspaceId: string;
  seriesId: string;
  busy: boolean;
  onStart: (row: ScriptPoolChapterDto) => void;
  onRecall: (row: ScriptPoolChapterDto) => void;
}

function PoolRow({
  row,
  role,
  workspaceId,
  seriesId,
  busy,
  onStart,
  onRecall,
}: RowActions & { row: ScriptPoolChapterDto }) {
  const { t } = useTranslation();
  const reasons =
    row.tier !== 'Ready'
      ? row.failedChecks.map(({ code }) => t(`features.scriptPool.check.${code}`))
      : [
          row.outOfOrderChapterNumbers.length
            ? t('features.scriptPool.outOfOrder', {
                chapters: chapterList(t, row.outOfOrderChapterNumbers),
              })
            : t('features.scriptPool.ready'),
        ];
  return (
    <li className='min-w-0 space-y-2 py-3' data-testid={`script-pool-row-${row.chapterId}`}>
      <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1'>
        <strong className='text-sm'>
          {t('features.scriptPool.chapter', { number: row.chapterNumber })}
        </strong>
        {row.title && <span className='text-sm font-medium'>{row.title}</span>}
        {row.arcs.map((arc) => (
          <Badge key={arc.id} size='sm'>
            {arc.title}
          </Badge>
        ))}
      </div>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-studio-ink-muted'>
        {row.submittedAt && (
          <span>{t('features.scriptPool.submitted', { date: formatDate(row.submittedAt) })}</span>
        )}
        <span>{t('features.scriptPool.openComments', { comments: row.openCommentCount })}</span>
        <span className='inline-flex items-center gap-1'>
          <Lock className='size-3.5' aria-hidden='true' />
          {t('features.scriptPool.bible', { locked: row.bibleLocked, total: row.bibleTotal })}
        </span>
        <span>
          {row.targetPageCount != null
            ? t('features.scriptPool.pagesOfTarget', {
                pages: row.pageCount,
                target: row.targetPageCount,
              })
            : t('features.scriptPool.pages', { pages: row.pageCount })}
        </span>
      </div>
      <ul className='list-inside list-disc text-sm text-studio-ink'>
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className='flex flex-wrap gap-2'>
        {role === 'PRODUCER' && (
          <Button
            variant='primary'
            size='sm'
            disabled={row.tier !== 'Ready'}
            onClick={() => onStart(row)}
          >
            {t('features.scriptPool.start')}
          </Button>
        )}
        {role === 'EDITOR' && (
          <ButtonLink
            size='sm'
            to={buildChapterProductionUrl(workspaceId, seriesId, {
              chapterId: row.chapterId,
              tab: 'script',
            })}
          >
            {t('features.scriptPool.comment')}
          </ButtonLink>
        )}
        {role === 'WRITER' && (
          <>
            <ButtonLink
              size='sm'
              to={buildScriptEditorUrl(workspaceId, seriesId, { chapterId: row.chapterId })}
            >
              {t('common.actions.writeScript')}
            </ButtonLink>
            <Button size='sm' disabled={busy} onClick={() => onRecall(row)}>
              {t('features.scriptPool.recall')}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function OutsidePool({
  workspaceId,
  seriesId,
  rows,
}: {
  workspaceId: string;
  seriesId: string;
  rows: NonNullable<ScriptPoolDto['outsidePool']>;
}) {
  const { t } = useTranslation();
  return (
    <Card className='min-w-0'>
      <details data-testid='script-pool-outside'>
        <summary className='cursor-pointer text-sm font-semibold'>
          {t('features.scriptPool.outside', { chapters: rows.length })}
        </summary>
        {rows.length ? (
          <ul className='mt-3 divide-y divide-studio-line'>
            {rows.map((row) => (
              <li key={row.chapterId} className='flex flex-wrap items-center gap-2 py-2'>
                <strong className='text-sm'>
                  {t('features.scriptPool.chapter', { number: row.chapterNumber })}
                </strong>
                {row.title && <span className='text-sm'>{row.title}</span>}
                <Badge size='sm'>{t(scriptLabels[row.scriptStatus])}</Badge>
                <ButtonLink
                  size='sm'
                  className='ml-auto'
                  to={buildScriptEditorUrl(workspaceId, seriesId, { chapterId: row.chapterId })}
                >
                  {t(
                    row.scriptStatus === 'Frozen'
                      ? 'common.actions.openScript'
                      : 'common.actions.writeScript',
                  )}
                </ButtonLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className='mt-3 text-sm text-studio-ink-subtle'>
            {t('features.scriptPool.tierEmpty')}
          </p>
        )}
      </details>
    </Card>
  );
}
