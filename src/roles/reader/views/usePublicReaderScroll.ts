import { useLayoutEffect, useRef, useState } from 'react';
import type { PublicChapterReadDto } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import { saveReaderPosition, type PageAnchor, type ReaderPosition } from './readerReadingState';

interface ScrollOptions {
  chapter: PublicChapterReadDto | null;
  language: string;
  start: PageAnchor | null;
  initiallyCompleted: boolean;
  isSignedIn: boolean;
  headerPinned: boolean;
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(value, max));

export function usePublicReaderScroll(options: ScrollOptions) {
  const { chapter, language, start, initiallyCompleted } = options;
  const latest = useRef(options);
  latest.current = options;
  const viewportRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef<ReaderPosition | null>(null);
  const anchorRef = useRef<PageAnchor | null>(null);
  const interacted = useRef(false);
  const lastScrollAt = useRef(0);
  const scheduleRef = useRef<() => void>(() => {});
  const completions = useRef(false);
  const resetPending = useRef(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [headerVisible, setHeaderVisible] = useState(true);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const pages = pagesRef.current;
    if (!chapter || !viewport || !pages) return;
    const frames = Array.from(pages.children) as HTMLElement[];
    const lastFrame = frames.at(-1);
    if (!lastFrame) return;

    setHeaderVisible(true);
    setCompleted(initiallyCompleted);
    completions.current = initiallyCompleted;
    interacted.current = false;
    lastScrollAt.current = 0;
    positionRef.current = null;
    anchorRef.current = start ?? {
      pageId: chapter.pages[0].id,
      pageNumber: chapter.pages[0].pageNumber,
      offset: 0,
    };
    resetPending.current = false;
    let frameRequest = 0;
    let saveTimer = 0;
    let lastSyncedPage = 0;
    let referenceTop = 0;
    let dirty = false;

    const flush = () => {
      window.clearTimeout(saveTimer);
      saveTimer = 0;
      const position = positionRef.current;
      if (!dirty || !position) return;
      dirty = false;
      saveReaderPosition(position);
      if (!latest.current.isSignedIn || lastSyncedPage === position.pageNumber) return;
      lastSyncedPage = position.pageNumber;
      readerLibraryService
        .saveProgress({
          seriesId: position.seriesId,
          chapterId: position.chapterId,
          chapterNumber: chapter.chapterNumber,
          lastPageNumber: position.pageNumber,
          totalPages: frames.length,
          language: position.language,
          readAt: position.updatedAt,
        })
        .catch(() => {
          if (lastSyncedPage === position.pageNumber) lastSyncedPage = 0;
        });
    };

    const measure = () => {
      frameRequest = 0;
      const inset = parseFloat(getComputedStyle(viewport).scrollPaddingTop) || 0;
      const origin = pages.offsetTop;
      const anchor = anchorRef.current;
      if (anchor) {
        const exact = chapter.pages.findIndex((page) => page.id === anchor.pageId);
        const byNumber = chapter.pages.findIndex((page) => page.pageNumber >= anchor.pageNumber);
        let targetIndex = exact >= 0 ? exact : byNumber >= 0 ? byNumber : frames.length - 1;
        // Trang khoá đã gộp không có khung riêng: về khung khoá đứng trước nó.
        while (targetIndex > 0 && 'collapsed' in frames[targetIndex].dataset) targetIndex--;
        const target = frames[targetIndex];
        const isChapterTop = targetIndex === 0 && anchor.offset <= 0;
        const top = isChapterTop
          ? 0
          : Math.max(0, origin + target.offsetTop + target.offsetHeight * anchor.offset - inset);
        if (Math.abs(viewport.scrollTop - top) > 1) viewport.scrollTop = top;
        referenceTop = viewport.scrollTop;
      }
      const top = viewport.scrollTop;
      const line = Math.max(0, top + inset - origin);
      let low = 0;
      let high = frames.length - 1;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (frames[mid].offsetTop <= line + 1) low = mid;
        else high = mid - 1;
      }
      const page = chapter.pages[low];
      const offset = clamp((line - frames[low].offsetTop) / Math.max(1, frames[low].offsetHeight));
      const visibleEnd = top + viewport.clientHeight - origin;
      const percent = Math.round(clamp(visibleEnd / Math.max(1, pages.offsetHeight)) * 100);
      const lastImage = lastFrame.querySelector('img');
      const atEnd = visibleEnd >= pages.offsetHeight - 2;
      if (
        !anchor &&
        interacted.current &&
        atEnd &&
        chapter.isUnlocked !== false &&
        lastImage?.complete &&
        lastImage.naturalWidth > 0
      ) {
        if (!completions.current) setCompleted(true);
        completions.current = true;
      }
      setPageIndex(low);
      progressRef.current?.style.setProperty('--chapter-progress', String(percent / 100));
      progressRef.current?.setAttribute('aria-valuenow', String(percent));

      const previous = positionRef.current;
      if (
        !previous ||
        previous.pageId !== page.id ||
        Math.abs(previous.offset - offset) >= 0.005 ||
        previous.percent !== percent ||
        previous.completed !== completions.current
      ) {
        positionRef.current = {
          seriesId: chapter.seriesId,
          chapterId: chapter.id,
          language,
          pageId: page.id,
          pageNumber: page.pageNumber,
          pageIndex: low,
          offset,
          percent,
          completed: completions.current,
          updatedAt: new Date().toISOString(),
        };
        if (interacted.current || resetPending.current) {
          dirty = true;
          if (!saveTimer) saveTimer = window.setTimeout(flush, 900);
        }
      }
      resetPending.current = false;

      if (latest.current.headerPinned) setHeaderVisible(true);
      if (anchor || !interacted.current || latest.current.headerPinned) {
        referenceTop = top;
      } else if (Math.abs(top - referenceTop) > 22) {
        setHeaderVisible(top < 32 || top < referenceTop);
        referenceTop = top;
      }
    };

    const schedule = () => {
      if (!frameRequest) frameRequest = window.requestAnimationFrame(measure);
    };
    scheduleRef.current = schedule;
    const onScroll = () => {
      if (interacted.current && !anchorRef.current) lastScrollAt.current = Date.now();
      schedule();
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(viewport);
    resize?.observe(pages);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(schedule, {
            root: viewport,
            threshold: [0, 0.5, 1],
          });
    observer?.observe(lastFrame);
    viewport.addEventListener('scroll', onScroll, { passive: true });
    const flushHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', flushHidden);
    window.addEventListener('pagehide', flush);
    measure();

    return () => {
      window.cancelAnimationFrame(frameRequest);
      scheduleRef.current = () => {};
      viewport.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flushHidden);
      observer?.disconnect();
      resize?.disconnect();
      flush();
    };
  }, [chapter, language, start, initiallyCompleted]);

  return {
    viewportRef,
    pagesRef,
    progressRef,
    positionRef,
    lastScrollAt,
    pageIndex,
    completed,
    headerVisible,
    setHeaderVisible,
    update: () => scheduleRef.current(),
    interact: () => {
      interacted.current = true;
      anchorRef.current = null;
      scheduleRef.current();
    },
    restart: (anchor: PageAnchor) => {
      setCompleted(false);
      completions.current = false;
      interacted.current = false;
      resetPending.current = true;
      anchorRef.current = anchor;
      scheduleRef.current();
    },
  };
}
