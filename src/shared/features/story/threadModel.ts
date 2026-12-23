import type { PlotBeatDto, PlotThreadDto, StoryChapterDto } from '@/services/story.service';

/** Thứ tự đọc: chương, rồi dòng; dấu mốc neo cả chương đứng sau các dòng của chương đó. */
const byReading = (a: PlotBeatDto, b: PlotBeatDto) =>
  a.chapterNumber - b.chapterNumber ||
  (a.lineOrder ?? Infinity) - (b.lineOrder ?? Infinity) ||
  a.createdAt.localeCompare(b.createdAt);

export const sortBeats = (thread: PlotThreadDto) => [...thread.beats].sort(byReading);

/** Tuyến còn mở mà kịch bản đã khoá tới hoặc qua chương trả dự kiến. */
export function isOverdue(thread: PlotThreadDto, chapters: StoryChapterDto[]) {
  const planned = thread.plannedPayoffChapter;
  return (
    thread.status === 'Open' &&
    planned !== null &&
    chapters.some((c) => c.scriptStatus === 'Frozen' && c.chapterNumber >= planned)
  );
}
