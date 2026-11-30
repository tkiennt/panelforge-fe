import React, { useCallback, useMemo, useState } from 'react';
import { useLandingGate } from '../LandingGate';
import { HeroSpotlight } from './HeroSpotlight';
import { PreviewCatalogSection } from './PreviewCatalogSection';
import { SamplePreviewReader } from './SamplePreviewReader';
import { SeriesChapterDrawer } from './SeriesChapterDrawer';
import { TrendingSection } from './TrendingSection';
import type { LandingChapter, LandingSeries } from './landingSeries';
import { useLandingCatalog, useSeriesChapters } from './useLandingCatalog';

const FEATURED_COUNT = 4;

export interface LandingReaderSectionsProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

/**
 * Phần đọc truyện của landing: truyện nổi bật + danh mục đọc thử + drawer chương.
 * Khách đọc thử không cần đăng nhập (BR-24); mở khóa / mua đi qua requireAuth của LandingGate.
 */
export const LandingReaderSections: React.FC<LandingReaderSectionsProps> = ({
  searchQuery,
  onSearchChange,
}) => {
  const { requireAuth, openReader } = useLandingGate();
  const catalog = useLandingCatalog();
  const detail = useSeriesChapters();
  const [drawerOpen, setDrawerOpen] = useState(false);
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
    (series: LandingSeries) => {
      setDrawerOpen(true);
      void detail.load(series);
    },
    [detail],
  );

  const readFirst = useCallback(
    async (series: LandingSeries) => {
      const chapters =
        detail.series?.id === series.id && !detail.loading && !detail.error
          ? detail.chapters
          : await detail.load(series);
      const first = chapters.find((c) => c.isFree) ?? chapters[0];
      if (first) readChapter(series, first);
      else setDrawerOpen(true);
    },
    [detail, readChapter],
  );

  const sampleNext = useMemo(() => {
    if (!sample) return null;
    return detail.chapters.find((c) => c.number === sample.chapter.number + 1) ?? null;
  }, [sample, detail.chapters]);

  return (
    <>
      <HeroSpotlight
        featured={featured}
        loading={catalog.loading}
        onReadFirst={(s) => void readFirst(s)}
        onUnlockAll={unlockSeries}
        onOpenSeries={openSeries}
      />
      <PreviewCatalogSection
        series={catalog.series}
        loading={catalog.loading}
        usingSamples={catalog.usingSamples}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        onOpenSeries={openSeries}
      />
      {!catalog.loading && <TrendingSection series={catalog.series} onOpenSeries={openSeries} />}
      <SeriesChapterDrawer
        series={drawerOpen ? detail.series : null}
        chapters={detail.chapters}
        loading={detail.loading}
        error={detail.error}
        onRetry={() => detail.series && void detail.load(detail.series)}
        onRead={(c) => detail.series && readChapter(detail.series, c)}
        onUnlock={(c) => {
          setDrawerOpen(false);
          if (detail.series) unlockChapter(detail.series, c);
        }}
        onUnlockAll={() => {
          setDrawerOpen(false);
          if (detail.series) unlockSeries(detail.series);
        }}
        onClose={() => setDrawerOpen(false)}
      />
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
