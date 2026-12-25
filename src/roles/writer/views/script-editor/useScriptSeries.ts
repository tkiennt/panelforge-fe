import { useEffect } from 'react';
import { chapterService } from '@/services/chapter.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { bibleService } from '@/services/bible.service';
import { mapCategoryToTab } from '@/shared/features/series-bible/bibleCategory';
import { seriesService } from '@/services/series.service';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptCast } from './useScriptCast';

export function useScriptSeries(chapter: ChapterScriptInfo, cast: ScriptCast) {
  const {
    t,
    seriesId,
    chapterIdFromUrl,
    chapters,
    setChapters,
    currentChapter,
    setCurrentChapter,
    setLoadingChapters,
    setLoadError,
    setSeriesDetail,
  } = chapter;
  const { setCharacters, setAllBibleEntries, setBibleLoaded } = cast;

  // 1. Tải danh sách Chapters, Series Bible và Series Details
  useEffect(() => {
    if (!seriesId) return;
    let isMounted = true;
    setLoadingChapters(true);
    setLoadError(null);
    setBibleLoaded(false);

    Promise.all([
      fetchAllChapters(seriesId),
      bibleService.getSeriesBible(seriesId).catch(() => null),
      seriesService.getSeriesById(seriesId).catch(() => null),
    ])
      .then(async ([allChapters, bibleRes, seriesRes]) => {
        let chapterList = allChapters;
        // Danh sách không có chương đã lưu trữ; liên kết vẫn có thể mở thẳng một chương như vậy.
        const wanted = chapterIdFromUrl?.toLowerCase();
        if (wanted && !chapterList.some((c) => c.id.toLowerCase() === wanted)) {
          const extra = await chapterService.getChapterById(wanted).catch(() => null);
          if (extra?.seriesId === seriesId) chapterList = [...chapterList, extra];
        }
        if (!isMounted) return;
        setChapters(chapterList);

        if (seriesRes) {
          setSeriesDetail(seriesRes);
        }

        if (bibleRes && bibleRes.entries) {
          setAllBibleEntries(bibleRes.entries);
          setBibleLoaded(true);
          const charList = bibleRes.entries.filter(
            (entry) => mapCategoryToTab(entry.category) === 'characters',
          );
          setCharacters(charList);
        }

        if (chapterList.length > 0) {
          const matched = chapterList.find((c) =>
            chapterIdFromUrl ? c.id.toLowerCase() === chapterIdFromUrl.toLowerCase() : false,
          );
          if (matched) {
            setCurrentChapter(matched);
          } else {
            // Không có chapterId trong URL -> Hiển thị màn hình chọn chương để Writer/Producer chọn
            setCurrentChapter(null);
          }
        } else {
          // Chưa có chương nào -> Hiển thị màn hình chọn chương (Producer tạo hoặc Writer chờ)
          setCurrentChapter(null);
        }
      })
      .catch((err) => {
        console.error('Lỗi nạp thông tin chương và Bible:', err);
        if (isMounted)
          setLoadError(err.message || t('writer.scriptEditor.loadChapterErrorFallback'));
      })
      .finally(() => {
        if (isMounted) setLoadingChapters(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t chỉ dùng cho thông báo lỗi; thêm vào sẽ tải lại chương và reset chương đang mở khi đổi ngôn ngữ
  }, [seriesId, chapterIdFromUrl]);

  // Đảm bảo lấy đúng chương khi URL query chapterId thay đổi
  useEffect(() => {
    if (!chapters || chapters.length === 0) return;
    if (!chapterIdFromUrl) {
      if (currentChapter !== null) {
        setCurrentChapter(null);
      }
      return;
    }
    if (!currentChapter || currentChapter.id.toLowerCase() !== chapterIdFromUrl.toLowerCase()) {
      const found = chapters.find((c) => c.id.toLowerCase() === chapterIdFromUrl.toLowerCase());
      if (found) {
        setCurrentChapter(found);
      } else {
        setCurrentChapter(null);
      }
    }
  }, [chapterIdFromUrl, chapters, currentChapter]);
}
