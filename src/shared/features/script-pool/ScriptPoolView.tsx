import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronRight, FileText, Lock } from 'lucide-react';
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
  CountChip,
  DataTable,
  DataTableGroupRow,
  ConfirmDialog,
  EmptyState,
  Input,
} from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard';
import { cn } from '@/lib/utils';
import { chapterList } from './chapterList';

const textLinkClass =
  'focus-ring whitespace-nowrap rounded text-xs font-semibold text-studio-accent-text hover:underline';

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

export default function ScriptPoolView({
  role,
  roles,
}: {
  role?: string | null;
  roles?: readonly string[];
}) {
  const { workspaceId = '', seriesId = '' } = useParams();
  return (
    <Pool
      key={seriesId}
      workspaceId={workspaceId}
      seriesId={seriesId}
      role={role?.toUpperCase() ?? ''}
      roles={(roles ?? []).map((r) => r.toUpperCase())}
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
  roles,
}: {
  workspaceId: string;
  seriesId: string;
  role: string;
  roles: string[];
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
      <div className='px-4 py-5 md:px-7'>
        <Alert tone='danger' action={refresh}>
          {errorText(pool.error) || t('features.scriptPool.loadFailed')}
        </Alert>
      </div>
    );
  if (!pool.data)
    return (
      <div className='px-4 py-5 md:px-7'>
        <Panel
          emphasis='frame'
          title={t('features.scriptPool.listTitle')}
          loading
          skeletonRows={5}
        />
      </div>
    );
  const data = pool.data;
  // SWS-D6: người kiêm Kịch bản và Duyệt thấy cả nút viết lẫn nút góp ý.
  const canWrite = role === 'WRITER' || roles.includes('WRITER');
  const actions: RowActions = {
    role,
    canWrite,
    canReview: role === 'EDITOR' || roles.includes('EDITOR'),
    workspaceId,
    seriesId,
    busy: recall.isPending,
    onStart: setStarting,
    onRecall: setRecalling,
  };
  return (
    <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
      {recall.error && (
        <Alert tone='danger'>{recall.error.message || t('features.scriptPool.failed')}</Alert>
      )}
      <Panel
        emphasis='frame'
        flush
        title={t('features.scriptPool.listTitle')}
        count={data.chapters.length || undefined}
        headerClassName='flex-wrap'
        actions={<Reminder seriesId={seriesId} data={data} editable={role === 'PRODUCER'} />}
      >
        {!data.chapters.length ? (
          <EmptyState
            className='py-16'
            icon={<FileText />}
            title={t('features.scriptPool.empty')}
            description={t('features.scriptPool.emptyHint')}
          />
        ) : (
          <DataTable minWidth={860} aria-label={t('navigation.seriesHeader.tabs.scriptPool')}>
            <thead>
              <tr>
                <th scope='col'>{t('features.scriptPool.col.chapter')}</th>
                <th scope='col'>{t('features.scriptPool.col.script')}</th>
                <th scope='col'>{t('features.scriptPool.col.comments')}</th>
                <th scope='col'>{t('features.scriptPool.col.pages')}</th>
                <th scope='col' className='!text-right'>
                  {t('features.scriptPool.col.actions')}
                </th>
              </tr>
            </thead>
            {(role === 'WRITER' ? [...tiers].reverse() : tiers).map(({ tier, label, tone }) => {
              const rows = data.chapters.filter((c) => c.tier === tier);
              if (rows.length === 0) return null;
              return (
                <tbody
                  key={tier}
                  className='border-t border-studio-line-soft first-of-type:border-t-0'
                  data-testid={`script-pool-tier-${tier}`}
                >
                  <DataTableGroupRow label={t(label)} count={rows.length} tone={tone} colSpan={5} />
                  {rows.map((row) => (
                    <PoolRow key={row.chapterId} row={row} {...actions} />
                  ))}
                </tbody>
              );
            })}
          </DataTable>
        )}
      </Panel>
      {canWrite && data.outsidePool && (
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
  const error =
    (!valid && t('features.scriptPool.reminderInvalid')) ||
    (save.error && (errorText(save.error) || t('features.scriptPool.failed')));
  return (
    <form
      className='flex flex-wrap items-center justify-end gap-2 text-sm text-studio-ink-muted'
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate(value);
      }}
    >
      <label htmlFor='script-pool-reminder-days'>{t('features.scriptPool.reminderLabel')}</label>
      <Input
        id='script-pool-reminder-days'
        type='number'
        inputMode='numeric'
        min={0}
        max={365}
        value={days}
        aria-invalid={!valid || undefined}
        aria-describedby='script-pool-reminder-note'
        onChange={(e) => {
          setDays(e.target.value);
          save.reset();
        }}
        className='w-20 text-center tabular-nums'
      />
      <span>{t('features.scriptPool.reminderUnit')}</span>
      {(value !== data.reminderDays || !valid) && !save.isSuccess && (
        <Button type='submit' size='sm' disabled={!valid || save.isPending}>
          {t('common.actions.save')}
        </Button>
      )}
      <span
        id='script-pool-reminder-note'
        role={error ? 'alert' : 'status'}
        className={cn('text-xs font-medium', error && 'text-studio-danger')}
      >
        {error ||
          t(
            save.isSuccess
              ? 'features.scriptPool.reminderSaved'
              : 'features.scriptPool.reminderHint',
          )}
      </span>
    </form>
  );
}

interface RowActions {
  role: string;
  canWrite: boolean;
  canReview: boolean;
  workspaceId: string;
  seriesId: string;
  busy: boolean;
  onStart: (row: ScriptPoolChapterDto) => void;
  onRecall: (row: ScriptPoolChapterDto) => void;
}

function PoolRow({
  row,
  role,
  canWrite,
  canReview,
  workspaceId,
  seriesId,
  busy,
  onStart,
  onRecall,
}: RowActions & { row: ScriptPoolChapterDto }) {
  const { t } = useTranslation();
  const outOfOrder = row.outOfOrderChapterNumbers.length > 0;
  const reasons =
    row.tier !== 'Ready'
      ? row.failedChecks.map(({ code }) => t(`features.scriptPool.check.${code}`))
      : outOfOrder
        ? [
            t('features.scriptPool.outOfOrder', {
              chapters: chapterList(t, row.outOfOrderChapterNumbers),
            }),
          ]
        : [];
  const bibleDone = row.bibleLocked >= row.bibleTotal;
  const scriptTabUrl = buildChapterProductionUrl(workspaceId, seriesId, {
    chapterId: row.chapterId,
    tab: 'script',
  });
  return (
    <tr data-testid={`script-pool-row-${row.chapterId}`} className='[&>td]:!align-middle'>
      <td>
        <div className='font-semibold'>
          {t('features.scriptPool.chapter', { number: row.chapterNumber })}
          {row.title && <span className='font-medium'> · {row.title}</span>}
        </div>
        <div className='text-xs text-studio-ink-subtle'>
          {[
            ...row.arcs.map((arc) => arc.title),
            row.submittedAt &&
              t('features.scriptPool.submitted', { date: formatDate(row.submittedAt) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </td>
      <td>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-medium',
            bibleDone ? 'text-studio-success' : 'text-studio-warning',
          )}
        >
          {bibleDone && <Lock className='size-3.5' aria-hidden='true' />}
          {t('features.scriptPool.bible', { locked: row.bibleLocked, total: row.bibleTotal })}
        </span>
        {reasons.map((reason) => (
          <div
            key={reason}
            className={cn(
              'text-xs font-medium',
              row.tier === 'NeedsWriter' ? 'text-studio-danger' : 'text-studio-ink-muted',
              row.tier === 'Ready' && 'text-studio-warning',
            )}
          >
            {reason}
          </div>
        ))}
      </td>
      <td className='tabular-nums'>{row.openCommentCount}</td>
      <td className='whitespace-nowrap tabular-nums'>
        {row.targetPageCount != null
          ? t('features.scriptPool.pagesOfTarget', {
              pages: row.pageCount,
              target: row.targetPageCount,
            })
          : t('features.scriptPool.pages', { pages: row.pageCount })}
      </td>
      <td>
        <div className='flex items-center justify-end gap-3'>
          {role === 'PRODUCER' && (
            <>
              <Link to={scriptTabUrl} className={textLinkClass}>
                {t('common.actions.openScript')}
              </Link>
              {row.tier === 'Ready' ? (
                <Button variant='primary' size='sm' onClick={() => onStart(row)}>
                  {t('features.scriptPool.start')}
                </Button>
              ) : (
                <span className='whitespace-nowrap text-xs font-medium text-studio-ink-muted'>
                  {t(`features.scriptPool.waiting.${row.tier}`)}
                </span>
              )}
            </>
          )}
          {canReview && (
            <ButtonLink size='sm' to={scriptTabUrl}>
              {t('features.scriptPool.comment')}
            </ButtonLink>
          )}
          {canWrite && (
            <>
              <ButtonLink
                size='sm'
                variant={row.tier === 'NeedsWriter' ? 'primary' : 'secondary'}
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
      </td>
    </tr>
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
    <Card className='overflow-hidden p-0'>
      <details className='group' data-testid='script-pool-outside'>
        <summary className='focus-ring flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden'>
          <ChevronRight
            className='size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none'
            aria-hidden='true'
          />
          {t('features.scriptPool.outside')}
          <CountChip>{rows.length}</CountChip>
        </summary>
        {rows.length ? (
          <ul className='divide-y divide-studio-line border-t border-studio-line'>
            {rows.map((row) => (
              <li key={row.chapterId} className='flex flex-wrap items-center gap-2 px-4 py-3'>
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
          <p className='p-4 text-sm text-studio-ink-subtle'>{t('features.scriptPool.tierEmpty')}</p>
        )}
      </details>
    </Card>
  );
}
