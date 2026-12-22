// src/roles/letterer/views/LettererChapterSelectionView.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Type, LayoutTemplate, Lock, Clock, CheckCircle2, BookOpen } from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import { Button, PageHeader, StatusBadge } from '@/shared/ui';
import {
  CompactChapterList,
  chapterStatusRank,
  type ChapterListFilter,
} from '@/shared/features/chapter-list';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { isOpenTaskLot } from '@/shared/lib/personalWork';
import { useTranslation } from '@/lib/i18n';
import { buildLettererDeskUrl } from '@/app/routePaths';

interface LettererChapterSelectionViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

const isCompletedChapter = (chapter: ChapterDto): boolean =>
  ['ChapterApproved', 'HandedOffAndPublished'].includes(String(chapter.status));

const K = 'production.lettering.chapterSelection';

export const LettererChapterSelectionView: React.FC<LettererChapterSelectionViewProps> = ({
  onShowToast,
}) => {
  const { t } = useTranslation();
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const navigate = useNavigate();

  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [assignedChapterIds, setAssignedChapterIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAssignedChapterIds(new Set());
    if (!workspaceId || !seriesId) return;
    let active = true;
    void assignmentService
      .getMyTaskLots(workspaceId, { seriesId, includeCompleted: false })
      .then((lots) => {
        if (active) {
          setAssignedChapterIds(new Set(lots.filter(isOpenTaskLot).map((lot) => lot.chapterId)));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceId, seriesId]);

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const [seriesRes, chaptersRes] = await Promise.all([
        seriesService.getSeriesById(seriesId).catch(() => null),
        chapterService.getChaptersBySeries(seriesId, 1, 100),
      ]);
      if (seriesRes) setSeriesDetail(seriesRes);
      setChapters(chaptersRes.items || []);
    } catch (err: any) {
      const msg = err?.message || t(`${K}.loadError`);
      setError(msg);
      onShowToast?.(t(`${K}.loadErrorTitle`), msg);
    } finally {
      setLoading(false);
    }
  }, [seriesId, onShowToast, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getBlockReason = useCallback(
    (chapter: ChapterDto): string | null => {
      if (String(chapter.status) === 'PreProduction') return t(`${K}.blockPreProduction`);
      if (!chapter.isScriptFrozen) return t(`${K}.blockNotFrozen`);
      return null;
    },
    [t],
  );

  const filters = useMemo<ChapterListFilter[]>(
    () => [
      { id: 'all', label: t(`${K}.filterAll`), tone: 'neutral', match: () => true },
      {
        id: 'frozen',
        label: t(`${K}.filterFrozen`),
        icon: <Lock aria-hidden='true' />,
        tone: 'indigo',
        match: (c) => !!c.isScriptFrozen,
      },
      {
        id: 'in_progress',
        label: t(`${K}.filterInProgress`),
        icon: <Clock aria-hidden='true' />,
        tone: 'amber',
        match: (c) => !c.isScriptFrozen && !isCompletedChapter(c),
      },
      {
        id: 'approved',
        label: t(`${K}.filterApproved`),
        icon: <CheckCircle2 aria-hidden='true' />,
        tone: 'emerald',
        match: isCompletedChapter,
      },
    ],
    [t],
  );

  const handleSelectChapter = (chapter: ChapterDto) => {
    if (!workspaceId || !seriesId) return;
    const blockReason = getBlockReason(chapter);
    if (blockReason) {
      onShowToast?.(t(`${K}.cannotOpenTitle`), blockReason);
      return;
    }
    const targetUrl = buildLettererDeskUrl(workspaceId, seriesId, { chapterId: chapter.id });
    if (typeof document !== 'undefined' && 'startViewTransition' in document) {
      (document as any).startViewTransition(() => navigate(targetUrl));
    } else {
      navigate(targetUrl);
    }
  };

  // Chương đã nghiệm thu/phát hành ưu tiên nhãn chương; còn lại kịch bản đã khóa thắng trạng thái chương.
  const renderStatus = (chapter: ChapterDto) => {
    const status = String(chapter.status);
    if (status === 'ChapterApproved' || status === 'HandedOffAndPublished') {
      return (
        <StatusBadge
          kind='chapter'
          status={status}
          label={
            status === 'ChapterApproved' ? t(`${K}.statusApproved`) : t(`${K}.statusPublished`)
          }
        />
      );
    }
    if (chapter.isScriptFrozen) {
      return <StatusBadge kind='script' status='Frozen' label={t(`${K}.statusFrozen`)} />;
    }
    const label =
      status === 'PreProduction' ? t(`${K}.statusPreProduction`) : t(`${K}.statusInProduction`);
    return <StatusBadge kind='chapter' status={status || 'InProduction'} label={label} />;
  };

  const seriesTitle = seriesDetail?.title || t(`${K}.defaultSeriesTitle`);

  return (
    <PageContainer
      data-testid='letterer-chapter-selection-view'
      className='space-y-4 py-6 text-studio-ink font-sans'
    >
      <PageHeader
        icon={<Type className='w-5 h-5' />}
        eyebrow={t(`${K}.eyebrow`)}
        title={t(`${K}.heading`, { series: seriesTitle })}
        description={t(`${K}.subHeadingDesc`)}
      />

      <CompactChapterList
        testIdPrefix='letterer-chapter'
        chapters={chapters}
        loading={loading}
        error={error}
        onRetry={loadData}
        filters={filters}
        statusRank={chapterStatusRank}
        renderStatus={renderStatus}
        getBlockReason={getBlockReason}
        renderNote={(chapter) => {
          const blockReason = getBlockReason(chapter);
          const mine = assignedChapterIds.has(chapter.id);
          if (!blockReason && !mine) return null;
          return (
            <div className='truncate text-xs'>
              {mine && (
                <span className='font-semibold text-studio-accent-text'>
                  {t('navigation.menu.myWork')}
                </span>
              )}
              {mine && blockReason && <span className='text-studio-ink-subtle'> · </span>}
              {blockReason && <span className='text-studio-warning'>{blockReason}</span>}
            </div>
          );
        }}
        onOpenChapter={handleSelectChapter}
        renderActions={(chapter) => {
          const blockReason = getBlockReason(chapter);
          return (
            <>
              <Button
                size='sm'
                variant='ghost'
                data-testid={`letterer-read-chapter-btn-${chapter.chapterNumber}`}
                title={t('navigation.readChapterTooltip')}
                aria-label={t('navigation.readChapterBtn')}
                leadingIcon={<BookOpen className='text-studio-accent-text' />}
                onClick={() => {
                  if (workspaceId && seriesId) {
                    navigate(
                      `/workspaces/${workspaceId}/series/${seriesId}/chapters/${chapter.id}/reader`,
                    );
                  }
                }}
              >
                <span className='hidden @5xl:inline'>{t('navigation.readChapterBtn')}</span>
              </Button>
              <Button
                size='sm'
                variant='secondary'
                data-testid={`letterer-open-desk-btn-${chapter.chapterNumber}`}
                disabled={Boolean(blockReason)}
                title={blockReason || undefined}
                leadingIcon={<LayoutTemplate />}
                onClick={() => handleSelectChapter(chapter)}
              >
                {t(`${K}.openDesk`)}
              </Button>
            </>
          );
        }}
        emptyTitle={t(`${K}.emptySeriesTitle`)}
        emptyDescription={t(`${K}.emptySeriesDesc`)}
      />
    </PageContainer>
  );
};
