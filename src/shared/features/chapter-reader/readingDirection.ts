export type ReadingDirectionValue = 'RightToLeft' | 'LeftToRight';
export type ReaderLayoutValue = 'Paged' | 'VerticalScroll';

/** Hướng sản xuất của Series: enum BE 0 RightToLeft, 1 LeftToRight; thường trả tên enum. */
export const toReadingDirection = (value: unknown): ReadingDirectionValue =>
  value === 'LeftToRight' || value === 1 || value === '1' ? 'LeftToRight' : 'RightToLeft';

/** Cuộn dọc là kiểu hiển thị (readerLayout), tách khỏi hướng đọc. */
export const isVerticalScroll = (readerLayout: unknown): boolean =>
  readerLayout === 'VerticalScroll';

/** Trang kế/trước theo phím mũi tên: đọc phải sang trái thì mũi tên trái là trang sau. */
export const pageStepForKey = (key: string, direction: ReadingDirectionValue): -1 | 1 | 0 => {
  const forwardKey = direction === 'RightToLeft' ? 'ArrowLeft' : 'ArrowRight';
  const backKey = direction === 'RightToLeft' ? 'ArrowRight' : 'ArrowLeft';
  if (key === forwardKey) return 1;
  if (key === backKey) return -1;
  return 0;
};
