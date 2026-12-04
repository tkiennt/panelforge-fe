import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { buildArtistDeskUrl } from '@/app/routePaths';
import { Palette, LayoutTemplate, Lock, Clock, CheckCircle2, BookOpen } from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import { Button, PageHeader, StatusBadge } from '@/shared/ui';
import {
  CompactChapterList,
  chapterStatusRank,
  type ChapterListFilter,
} from '@/shared/features/chapter-list';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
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
        chapterService.getChaptersBySeries(seriesId),
      ]);

      if (seriesRes.status === 'fulfilled' && seriesRes.value) {
        setSeriesDetail(seriesRes.value);
      }

      if (chaptersRes.status === 'fulfilled' && chaptersRes.value) {
        const raw = chaptersRes.value;
        const items: ChapterDto[] = Array.isArray(raw) ? raw : (raw as any)?.items || [];
        setChapters(items);
      } else if (chaptersRes.status === 'rejected') {
        throw chaptersRes.reason;
      }
    } catch (err: any) {
      const msg = err?.message || t('chapterSelection.loadError');
      setError(msg);
      onShowToast?.(t('chapterSelection.loadErrorToastTitle'), msg);
    } finally {
      setLoading(false);
    }
  }, [seriesId, onShowToast, t]);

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
    return <StatusBadge kind='chapter' status={status || 'InProduction'} label={label} />;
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
        {mine && blockReason && <span className='text-studio-ink-faint'> · </span>}
        {blockReason && <span className='text-amber-800'>{blockReason}</span>}
      </div>
    );
  };

  const seriesTitle = seriesDetail?.title || t('chapterSelection.seriesFallback');

  return (
    <PageContainer
      data-testid='artist-chapter-selection-view'
      className='space-y-4 py-6 text-studio-ink font-sans'
    >
      <PageHeader
        icon={<Palette className='w-5 h-5' />}
        eyebrow={t('chapterSelection.eyebrow')}
        title={t('chapterSelection.pageTitlePrefix', { series: seriesTitle })}
        description={t('chapterSelection.subtitle')}
      />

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
