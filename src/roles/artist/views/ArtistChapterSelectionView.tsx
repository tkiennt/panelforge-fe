import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { buildArtistDeskUrl, buildSeriesPath } from '@/app/routePaths';
import {
  Palette,
  LayoutTemplate,
  Lock,
  Clock,
  CheckCircle2,
  BookOpen,
  BookMarked,
  ArrowRight,
} from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import { Badge, Button, Card, PageHeader, StatusBadge } from '@/shared/ui';
import {
  CompactChapterList,
  chapterStatusRank,
  type ChapterListFilter,
} from '@/shared/features/chapter-list';
import { ChapterDto } from '@/services/chapter.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { useTranslation } from '@/lib/i18n';
import { getArtistChapterBlockKey } from '../lib/artistDeskHelpers';
import { assignmentService } from '@/services/assignment.service';
import { isOpenTaskLot } from '@/shared/lib/personalWork';

interface ArtistChapterSelectionViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

const isCompletedChapter = (chapter: ChapterDto): boolean =>
  ['ChapterApproved', 'HandedOffAndPublished'].includes(String(chapter.status));

export const ArtistChapterSelectionView: React.FC<ArtistChapterSelectionViewProps> = ({
  onShowToast,
}) => {
  const { t } = useTranslation('artist');
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const currentChapterId = searchParams.get('chapter');
  const [assignedChapterIds, setAssignedChapterIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setAssignedChapterIds(new Set());
    if (!workspaceId || !seriesId) return;
    let active = true;
    void assignmentService
      .getMyTaskLots(workspaceId, { seriesId, includeCompleted: false })
      .then((lots) => {
        if (active)
          setAssignedChapterIds(new Set(lots.filter(isOpenTaskLot).map((lot) => lot.chapterId)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceId, seriesId]);

  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const [seriesRes, chaptersRes] = await Promise.allSettled([
        seriesService.getSeriesById(seriesId),
        fetchAllChapters(seriesId),
      ]);

      if (seriesRes.status === 'fulfilled' && seriesRes.value) {
        setSeriesDetail(seriesRes.value);
      }

      if (chaptersRes.status === 'fulfilled' && chaptersRes.value) {
        setChapters(chaptersRes.value);
      } else if (chaptersRes.status === 'rejected') {
        throw chaptersRes.reason;
      }
    } catch (err: any) {
      const msg = err?.message || t('chapterSelection.loadError');
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [seriesId, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getBlockReason = useCallback(
    (chapter: ChapterDto) => {
      const key = getArtistChapterBlockKey(chapter);
      return key ? t(key) : null;
    },
    [t],
  );

  const filters = useMemo<ChapterListFilter[]>(
    () => [
      {
        id: 'all',
        label: t('chapterSelection.filterAll'),
        tone: 'neutral',
        match: () => true,
      },
      {
        id: 'frozen',
        label: t('chapterSelection.filterFrozen'),
        icon: <Lock aria-hidden='true' />,
        tone: 'indigo',
        match: (c) => !isCompletedChapter(c) && !getArtistChapterBlockKey(c),
      },
      {
        id: 'in-progress',
        label: t('chapterSelection.filterInProgress'),
        icon: <Clock aria-hidden='true' />,
        tone: 'amber',
        match: (c) => String(c.status) === 'InProduction',
      },
      {
        id: 'approved',
        label: t('chapterSelection.filterApproved'),
        icon: <CheckCircle2 aria-hidden='true' />,
        tone: 'emerald',
        match: isCompletedChapter,
      },
    ],
    [t],
  );

  const handleOpenArtistDesk = (chapter: ChapterDto) => {
    if (!workspaceId || !seriesId) return;
    const blockReason = getBlockReason(chapter);
    if (blockReason) {
      onShowToast?.(t('chapterSelection.cannotOpenDeskTitle'), blockReason);
      return;
    }
    const targetUrl = buildArtistDeskUrl(workspaceId, seriesId, { chapterId: chapter.id });
    if (typeof document !== 'undefined' && 'startViewTransition' in document) {
      (document as any).startViewTransition(() => navigate(targetUrl));
    } else {
      navigate(targetUrl);
    }
  };

  const renderStatus = (chapter: ChapterDto) => {
    const status = String(chapter.status);
    const label =
      status === 'ChapterApproved'
        ? t('chapterSelection.statusApproved')
        : status === 'HandedOffAndPublished'
          ? t('chapterSelection.statusPublishedShort')
          : status === 'PreProduction'
            ? t('chapterSelection.statusPreProduction')
            : t('chapterSelection.statusInProduction');
    return (
      <StatusBadge
        className='rounded-none border-0 bg-transparent text-studio-ink'
        kind='chapter'
        status={status || 'InProduction'}
        label={label}
      />
    );
  };

  const renderNote = (chapter: ChapterDto) => {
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
  };

  const seriesTitle = seriesDetail?.title || t('chapterSelection.seriesFallback');

  const { data: bibleDesignQueue = [] } = useQuery({
    queryKey: ['bible-design-queue', seriesId],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId!),
    enabled: Boolean(seriesId),
    staleTime: 30 * 1000,
  });

  const pendingDesignItems = useMemo(
    () =>
      (bibleDesignQueue ?? []).filter(
        (item) => item.reviewStatus === 'Draft' || item.reviewStatus === 'ReworkRequired',
      ),
    [bibleDesignQueue],
  );

  const formatPendingDesignItem = (item: BibleDesignQueueItemDto) => {
    const stage =
      item.stageName || item.variantLabel || t('chapterSelection.pendingDesignDefaultStage');
    const usage = item.panelUsages?.[0];
    const location = usage
      ? t('chapterSelection.pendingDesignPanelLocation', {
          chapter: usage.chapterNumber,
          page: usage.pageNumber,
          panel: usage.panelNumber,
        })
      : item.waitingChapterNumbers?.[0] !== undefined
        ? t('chapterSelection.pendingDesignChapterLocation', {
            chapter: item.waitingChapterNumbers[0],
          })
        : null;
    return location ? `${item.name} – ${stage} · ${location}` : `${item.name} – ${stage}`;
  };

  return (
    <PageContainer
      data-testid='artist-chapter-selection-view'
      className='space-y-4 py-6 [&_button]:rounded-none text-studio-ink font-sans'
    >
      <PageHeader
        icon={<Palette className='w-5 h-5' />}
        eyebrow={t('chapterSelection.eyebrow')}
        title={t('chapterSelection.pageTitlePrefix', { series: seriesTitle })}
      />

      {pendingDesignItems.length > 0 && workspaceId && seriesId && (
        <Card
          padding='sm'
          tone='warning'
          data-testid='artist-pending-bible-designs'
          className='flex flex-wrap items-center justify-between gap-2 border-studio-line-soft bg-studio-paper-pure rounded-none'
        >
          <div className='flex flex-wrap items-center gap-2 min-w-0'>
            <Button
              size='sm'
              variant='secondary'
              data-testid='artist-pending-bible-designs-btn'
              leadingIcon={<BookMarked className='text-studio-warning' />}
              trailingIcon={<ArrowRight />}
              onClick={() => navigate(buildSeriesPath(workspaceId, seriesId, 'bible'))}
            >
              {t('chapterSelection.pendingDesignTitle', { count: pendingDesignItems.length })}
            </Button>
            <div className='flex flex-wrap items-center gap-1.5 min-w-0'>
              {pendingDesignItems.slice(0, 3).map((item) => (
                <Badge
                  key={item.revisionId}
                  tone='warning'
                  className='rounded-none border-none bg-transparent font-normal text-studio-ink-muted'
                >
                  {formatPendingDesignItem(item)}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
      )}

      <CompactChapterList
        testIdPrefix='artist-chapter'
        chapters={chapters}
        currentChapterId={currentChapterId}
        loading={loading}
        error={error}
        onRetry={loadData}
        filters={filters}
        statusRank={chapterStatusRank}
        renderStatus={renderStatus}
        renderNote={renderNote}
        getBlockReason={getBlockReason}
        onOpenChapter={handleOpenArtistDesk}
        renderActions={(chapter) => {
          const blockReason = getBlockReason(chapter);
          return (
            <>
              <Button
                size='sm'
                variant='ghost'
                data-testid={`artist-read-chapter-btn-${chapter.chapterNumber}`}
                title={t('chapterSelection.readChapterTooltip')}
                aria-label={t('chapterSelection.readChapterBtn')}
                leadingIcon={<BookOpen className='text-studio-accent-text' />}
                onClick={() => {
                  if (workspaceId && seriesId) {
                    navigate(
                      `/workspaces/${workspaceId}/series/${seriesId}/chapters/${chapter.id}/reader`,
                    );
                  }
                }}
              >
                <span className='hidden @5xl:inline'>{t('chapterSelection.readChapterBtn')}</span>
              </Button>
              <Button
                size='sm'
                variant='secondary'
                data-testid={`artist-enter-desk-btn-${chapter.chapterNumber}`}
                disabled={Boolean(blockReason)}
                title={blockReason || undefined}
                leadingIcon={<LayoutTemplate />}
                onClick={() => handleOpenArtistDesk(chapter)}
              >
                {t('chapterSelection.openDesk')}
              </Button>
            </>
          );
        }}
        emptyTitle={t('chapterSelection.emptyNoChapters')}
        emptyDescription={t('chapterSelection.emptyNoChaptersHint')}
      />
    </PageContainer>
  );
};

export default ArtistChapterSelectionView;
