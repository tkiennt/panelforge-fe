import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Languages } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import {
  EDITION_STEP_TONE,
  buildTranslationDeskUrl,
} from '@/shared/features/language-edition/editionFlow';

import type { MyWorkStudioDto } from '@/types/pipeline';
import { flattenMyWork, type WorkBucket } from './myWorkItems';
import { Badge, Button, Card, EmptyState, PageHeader } from '@/shared/ui';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { PageContainer } from '@/shared/components/PageContainer';
import { StudioDirectoryHeader, type StudioDirectoryHeaderProps } from './StudioDirectoryHeader';

type MyWorkHubViewProps = Pick<StudioDirectoryHeaderProps, 'currentUser' | 'onLogout'>;

/** UIQ-11q: "Việc của tôi" xuyên mọi Studio cho Writer / Artist / Letterer / Editor. */
export const MyWorkHubView: React.FC<MyWorkHubViewProps> = ({ currentUser, onLogout }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [studios, setStudios] = useState<MyWorkStudioDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<WorkBucket>('inProgress');
  const [studioFilter, setStudioFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [panelNumberById, setPanelNumberById] = useState<Record<string, number>>({});
  const [editionTasks, setEditionTasks] = useState<EditionTaskDto[]>([]);
  const [editionError, setEditionError] = useState<string | null>(null);

  const loadMainWork = useCallback(() => {
    setError(null);
    setStudios(null);
    assignmentService
      .getMyWork()
      .then((data) => setStudios(data))
      .catch((err: Error) => setError(err.message));
  }, []);

  const loadEditionTasks = useCallback(() => {
    setEditionError(null);
    chapterEditionService
      .getMyEditionTasks()
      .then((data) => setEditionTasks(data))
      .catch((err: Error) =>
        setEditionError(err.message || t('workspace.myWorkHub.editionLoadError')),
      );
  }, [t]);

  useEffect(() => {
    let active = true;
    assignmentService
      .getMyWork()
      .then((data) => active && setStudios(data))
      .catch((err: Error) => active && setError(err.message));
    // BR-34: việc dịch ấn bản không nằm trên lưới, nên lấy riêng
    chapterEditionService
      .getMyEditionTasks()
      .then((data) => {
        if (active) {
          setEditionTasks(data);
          setEditionError(null);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setEditionError(err.message || t('workspace.myWorkHub.editionLoadError'));
        }
      });
    return () => {
      active = false;
    };
  }, [t]);

  const items = useMemo(() => flattenMyWork(studios ?? []), [studios]);
  useEffect(() => {
    if (typeof panelService?.getPanelsByPage !== 'function') return;
    const pageIds = Array.from(
      new Set(items.flatMap((i) => i.flaggedTargets.map((ft) => ft.pageId))),
    );
    if (pageIds.length === 0) return;
    let alive = true;
    Promise.all(pageIds.map((pid) => panelService.getPanelsByPage(pid).catch(() => []))).then(
      (lists) => {
        if (!alive) return;
        const map: Record<string, number> = {};
        for (const panels of lists) {
          panels.forEach((p, idx) => {
            if (p?.id) map[p.id] = p.panelNumber || p.readingOrder || idx + 1;
          });
        }
        if (Object.keys(map).length > 0) {
          setPanelNumberById((prev) => ({ ...prev, ...map }));
        }
      },
    );
    return () => {
      alive = false;
    };
  }, [items]);
  const roles = useMemo(() => [...new Set(items.map((i) => i.role))].sort(), [items]);
  const roleFilteredItems = useMemo(
    () => items.filter((i) => !roleFilter || i.role === roleFilter),
    [items, roleFilter],
  );
  const visible = roleFilteredItems.filter((i) => !studioFilter || i.workspaceId === studioFilter);
  const visibleEditionTasks = useMemo(
    () => editionTasks.filter((task) => !studioFilter || task.workspaceId === studioFilter),
    [editionTasks, studioFilter],
  );
  const counts: Record<WorkBucket, number> = {
    inProgress: visible.filter((i) => i.bucket === 'inProgress').length,
    rework: visible.filter((i) => i.bucket === 'rework').length,
    toReview: visible.filter((i) => i.bucket === 'toReview').length,
  };
  const shown = visible
    .filter((i) => i.bucket === bucket)
    .sort(
      (a, b) =>
        Number(b.isOverdue) - Number(a.isOverdue) ||
        (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'),
    );

  const selectClass =
    'h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-800';

  return (
    <div className='h-screen w-full overflow-y-auto custom-scrollbar bg-[#FAF9F5]'>
      <StudioDirectoryHeader
        currentUser={currentUser}
        onLogout={onLogout}
        current={t('workspace.myWorkHub.title')}
      />
      <PageContainer className='max-w-[1840px] mx-auto space-y-5 py-6 md:py-8'>
        <PageHeader
          icon={<ClipboardList className='h-5 w-5' aria-hidden='true' />}
          title={t('workspace.myWorkHub.title')}
          description={t('workspace.myWorkHub.description')}
        />

        {(studios ?? []).length >= 2 && (
          <div className='flex flex-wrap items-center gap-2'>
            <SegTabs
              aria-label={t('workspace.myWorkHub.filterStudio')}
              value={studioFilter}
              onChange={setStudioFilter}
              items={[
                {
                  id: '',
                  label: t('workspace.myWorkHub.allStudios'),
                  count: roleFilteredItems.length,
                },
                ...(studios ?? []).map((s) => ({
                  id: s.workspaceId,
                  label: s.workspaceName,
                  count: roleFilteredItems.filter((i) => i.workspaceId === s.workspaceId).length,
                })),
              ]}
            />
          </div>
        )}

        {(visibleEditionTasks.length > 0 || Boolean(editionError)) && (
          <section className='space-y-2' data-testid='my-translation-tasks'>
            <h2 className='flex items-center gap-1.5 text-sm font-bold text-stone-900'>
              <Languages className='h-4 w-4 text-stone-500' aria-hidden='true' />
              {t('production.translationEdition.myTasksTitle')}
            </h2>
            {editionError ? (
              <div
                className='flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800'
                data-testid='edition-tasks-error'
              >
                <span>{editionError}</span>
                <button
                  type='button'
                  onClick={loadEditionTasks}
                  className='ml-3 shrink-0 font-semibold underline hover:text-rose-900 cursor-pointer'
                >
                  {t('workspace.myWorkHub.retry')}
                </button>
              </div>
            ) : (
              <ul className='space-y-2'>
                {visibleEditionTasks.map((task) => {
                  const href = buildTranslationDeskUrl(
                    task.workspaceId,
                    task.seriesId,
                    task.chapterId,
                    task.languageCode,
                  );
                  const studioName =
                    (studios ?? []).length >= 2
                      ? (studios ?? []).find((s) => s.workspaceId === task.workspaceId)
                          ?.workspaceName
                      : undefined;
                  return (
                    <li key={task.editionId}>
                      <Card
                        as='article'
                        interactive
                        role='link'
                        tabIndex={0}
                        onClick={() => navigate(href)}
                        onKeyDown={(e) => e.key === 'Enter' && navigate(href)}
                        className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer'
                        data-testid={`my-translation-task-${task.editionId}`}
                      >
                        <div className='min-w-0 flex-1'>
                          <p className='truncate text-sm font-bold text-stone-900'>
                            {task.seriesTitle} ·{' '}
                            {t('workspace.myWorkHub.chapter', { n: task.chapterNumber })}
                            {task.chapterTitle ? `: ${task.chapterTitle}` : ''}
                          </p>
                          <p className='text-xs text-stone-500'>
                            {studioName ? `${studioName} · ` : ''}
                            {task.originalLanguage.toUpperCase()} →{' '}
                            {task.languageCode.toUpperCase()} ·{' '}
                            {t('production.translationEdition.pageCount', { n: task.pageCount })}
                            {task.lastReviewComment && task.status === 'Draft'
                              ? ` · ${t('production.translationEdition.lastReview', {
                                  comment: task.lastReviewComment,
                                })}`
                              : ''}
                          </p>
                        </div>
                        {task.isSourceOutdated && (
                          <Badge tone='warning'>
                            {t('production.translationEdition.sourceOutdatedShort')}
                          </Badge>
                        )}
                        <Badge tone={EDITION_STEP_TONE[task.status]}>
                          {t(`production.translationEdition.step.${task.status}`)}
                        </Badge>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        <div className='flex flex-wrap items-center gap-2'>
          {(['inProgress', 'rework', 'toReview'] as WorkBucket[]).map((b) => (
            <button
              key={b}
              type='button'
              onClick={() => setBucket(b)}
              aria-pressed={bucket === b}
              data-testid={`my-work-bucket-${b}`}
              className={`rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer ${
                bucket === b
                  ? 'border-orange-600 bg-orange-600 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300'
              }`}
            >
              {t(`workspace.myWorkHub.bucket.${b}`)} ({counts[b]})
            </button>
          ))}
          <span className='ml-auto flex items-center gap-2'>
            <select
              aria-label={t('workspace.myWorkHub.filterRole')}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={selectClass}
            >
              <option value=''>{t('workspace.myWorkHub.allRoles')}</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </span>
        </div>

        {error ? (
          <EmptyState
            title={t('workspace.myWorkHub.loadError')}
            description={error}
            action={
              <Button variant='secondary' size='sm' onClick={loadMainWork}>
                {t('workspace.myWorkHub.retry')}
              </Button>
            }
          />
        ) : studios === null ? (
          <p className='text-xs text-stone-500'>{t('workspace.myWorkHub.loading')}</p>
        ) : shown.length === 0 ? (
          <EmptyState title={t('workspace.myWorkHub.empty')} />
        ) : (
          <ul className='space-y-2' data-testid='my-work-list'>
            {shown.map((item) => (
              <li key={item.key}>
                <Card
                  as='article'
                  interactive
                  role='link'
                  tabIndex={0}
                  onClick={() => navigate(item.href)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(item.href)}
                  className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer'
                  data-testid={`my-work-item-${item.key}`}
                >
                  <div className='min-w-0 flex-1'>
                    <p className='truncate text-sm font-bold text-stone-900'>
                      {item.seriesTitle} ·{' '}
                      {t('workspace.myWorkHub.chapter', { n: item.chapterNumber })}
                      {item.chapterTitle ? `: ${item.chapterTitle}` : ''}
                    </p>
                    <p className='text-xs text-stone-500'>
                      {item.workspaceName} · {item.stageName}
                      {item.pages.length > 0
                        ? ` · ${t('workspace.myWorkHub.pages', { pages: item.pages.join(', ') })}`
                        : ''}
                    </p>
                  </div>
                  {item.flaggedTargets.length > 0 &&
                    (() => {
                      const flaggedIds = item.flaggedTargets.flatMap((ft) => ft.panelIds);
                      const nums = Array.from(
                        new Set(
                          flaggedIds
                            .map((pid) => panelNumberById[pid])
                            .filter((n): n is number => Number.isFinite(n)),
                        ),
                      ).sort((a, b) => a - b);
                      return (
                        <Badge tone='danger' data-testid={`my-work-flagged-panels-${item.key}`}>
                          {nums.length > 0
                            ? t('workspace.myWorkHub.flaggedPanels', { panels: nums.join(', ') })
                            : t('workspace.myWorkHub.flaggedPanelsCount', {
                                count: flaggedIds.length,
                              })}
                        </Badge>
                      );
                    })()}
                  <Badge tone='neutral'>{item.role}</Badge>
                  {item.isOverdue ? (
                    <Badge tone='danger'>{t('workspace.myWorkHub.overdue')}</Badge>
                  ) : item.dueDate ? (
                    <span className='text-xs text-stone-500'>
                      {t('workspace.myWorkHub.due', {
                        date: new Date(item.dueDate).toLocaleDateString(),
                      })}
                    </span>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </PageContainer>
    </div>
  );
};
