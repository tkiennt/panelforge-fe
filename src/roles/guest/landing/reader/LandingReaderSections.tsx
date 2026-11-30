import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLandingGate } from '../LandingGate';
import { LANDING_SECTION_IDS, scrollToLandingSection } from '../sections';
import { HeroSplit } from '../HeroSplit';
import { HeroSpotlight } from './HeroSpotlight';
import { PreviewCatalogSection } from './PreviewCatalogSection';
import { SamplePreviewReader } from './SamplePreviewReader';
import { SeriesChapterDrawer } from './SeriesChapterDrawer';
import { SeriesDetailPanel } from './SeriesDetailPanel';
import { TrendingSection } from './TrendingSection';
import type { LandingChapter, LandingGenre, LandingSeries } from './landingSeries';
import { useLandingCatalog, useSeriesChapters } from './useLandingCatalog';

const FEATURED_COUNT = 4;
const DESKTOP_QUERY = '(min-width: 1024px)';

const subscribeDesktop = (onChange: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
};
const isDesktopNow = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(DESKTOP_QUERY).matches;

export interface LandingReaderSectionsProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  /** Thể loại đang lọc ('' = tất cả); thanh điều hướng có thể giữ state này. */
  selectedGenre?: LandingGenre | '';
  onGenreChange?: (genre: LandingGenre | '') => void;
}

/**
 * Phần đọc truyện của landing: truyện nổi bật + danh mục đọc thử + chi tiết chương.
 * Khách đọc thử không cần đăng nhập (BR-24); mở khóa / mua đi qua requireAuth của LandingGate.
 */
export const LandingReaderSections: React.FC<LandingReaderSectionsProps> = ({
  searchQuery,
  onSearchChange,
  selectedGenre,
  onGenreChange,
}) => {
  const { requireAuth, openReader } = useLandingGate();
  const catalog = useLandingCatalog();
  const detail = useSeriesChapters();
  const isDesktop = useSyncExternalStore(subscribeDesktop, isDesktopNow, () => false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [ownGenre, setOwnGenre] = useState<LandingGenre | ''>('');
  const genre = selectedGenre ?? ownGenre;
  const setGenre = onGenreChange ?? setOwnGenre;
  const [sample, setSample] = useState<{ series: LandingSeries; chapter: LandingChapter } | null>(
    null,
  );

  // Nổi bật: bộ nhiều lượt đọc 7 ngày nhất (rồi tổng lượt đọc); BE chưa trả lượt đọc thì giữ thứ tự catalog.
  const featured = useMemo(
    () =>
      [...catalog.series]
        .sort(
          (a, b) =>
            (b.viewsLast7Days ?? 0) - (a.viewsLast7Days ?? 0) ||
            (b.viewCount ?? 0) - (a.viewCount ?? 0),
        )
        .slice(0, FEATURED_COUNT),
    [catalog.series],
  );

  // Desktop: panel chi tiết luôn có một bộ đang chọn, mặc định bộ đầu danh mục.
  const { load } = detail;
  const firstSeries = catalog.series[0];
  const hasDetail = !!detail.series;
  useEffect(() => {
    if (isDesktop && firstSeries && !hasDetail) void load(firstSeries);
  }, [isDesktop, firstSeries, hasDetail, load]);

  const unlockChapter = useCallback(
    (series: LandingSeries, chapter: LandingChapter) =>
      requireAuth({ type: 'BUY_CHAPTER', seriesId: series.id, chapterId: chapter.id }),
    [requireAuth],
  );

  const unlockSeries = useCallback(
    (series: LandingSeries) => requireAuth({ type: 'UNLOCK_SERIES', seriesId: series.id }),
    [requireAuth],
  );

  const readChapter = useCallback(
    (series: LandingSeries, chapter: LandingChapter) => {
      // Đóng drawer trước để trình đọc / hộp đăng nhập không chồng lên lớp có focus trap khác.
      setDrawerOpen(false);
      if (series.source === 'mock') {
        if (chapter.isFree) {
          setSample({ series, chapter });
        } else {
          setSample(null);
          unlockChapter(series, chapter);
        }
        return;
      }
      // Chương trả phí của truyện thật vẫn mở được: reader hiện trang xem trước + nút mở khóa (BR-33).
      openReader(series.id, chapter.id);
    },
    [openReader, unlockChapter],
  );

  const openSeries = useCallback(
    (series: LandingSeries, fromHero = false) => {
      void load(series);
      if (isDesktopNow()) {
        setPanelOpen(true);
        if (fromHero) scrollToLandingSection(LANDING_SECTION_IDS.explore);
      } else {
        setDrawerOpen(true);
      }
    },
    [load],
  );

  const readFirst = useCallback(
    async (series: LandingSeries) => {
      const chapters =
        detail.series?.id === series.id && !detail.loading && !detail.error
          ? detail.chapters
          : await detail.load(series);
      const first = chapters.find((c) => c.isFree) ?? chapters[0];
      if (first) readChapter(series, first);
      else openSeries(series, true);
    },
    [detail, readChapter, openSeries],
  );

  const sampleNext = useMemo(() => {
    if (!sample) return null;
    return detail.chapters.find((c) => c.number === sample.chapter.number + 1) ?? null;
  }, [sample, detail.chapters]);

  const panelProps = detail.series && {
    series: detail.series,
    chapters: detail.chapters,
    loading: detail.loading,
    error: detail.error,
    onRetry: () => detail.series && void detail.load(detail.series),
    onRead: (c: LandingChapter) => detail.series && readChapter(detail.series, c),
    onUnlock: (c: LandingChapter) => {
      setDrawerOpen(false);
      if (detail.series) unlockChapter(detail.series, c);
    },
    onLogin: () => {
      setDrawerOpen(false);
      if (detail.series) unlockSeries(detail.series);
    },
  };

  return (
    <>
      <HeroSplit
        lead={featured[0] ?? null}
        loading={catalog.loading}
        onReadLead={(s) => void readFirst(s)}
        onBrowseCatalog={() => scrollToLandingSection(LANDING_SECTION_IDS.catalog)}
        onOpenStudio={() => requireAuth({ type: 'OPEN_STUDIO' })}
        onSeePricing={() => scrollToLandingSection(LANDING_SECTION_IDS.pricing)}
      />
      <HeroSpotlight
        featured={featured}
        loading={catalog.loading}
        onReadFirst={(s) => void readFirst(s)}
        onUnlockAll={unlockSeries}
        onOpenSeries={(s) => openSeries(s, true)}
      />
      <PreviewCatalogSection
        series={catalog.series}
        loading={catalog.loading}
        usingSamples={catalog.usingSamples}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        genre={genre}
        onGenreChange={setGenre}
        selectedId={isDesktop && panelOpen ? (detail.series?.id ?? null) : null}
        onOpenSeries={(s) => openSeries(s)}
        aside={
          isDesktop && panelOpen && panelProps ? (
            <SeriesDetailPanel
              {...panelProps}
              onClose={() => setPanelOpen(false)}
              className='sticky top-20 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-5 shadow-studio-2'
            />
          ) : undefined
        }
      />
      {!catalog.loading && <TrendingSection series={catalog.series} onOpenSeries={openSeries} />}
      {!isDesktop && panelProps && (
        <SeriesChapterDrawer
          {...panelProps}
          series={drawerOpen ? panelProps.series : null}
          onClose={() => setDrawerOpen(false)}
        />
      )}
      {sample && (
        <SamplePreviewReader
          series={sample.series}
          chapter={sample.chapter}
          nextChapter={sampleNext}
          onOpenChapter={(c) => readChapter(sample.series, c)}
          onClose={() => setSample(null)}
        />
      )}
    </>
  );
};
