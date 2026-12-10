export type ReaderPosition = {
  seriesId: string;
  chapterId: string;
  language: string;
  pageId: string;
  pageNumber: number;
  pageIndex: number;
  offset: number;
  percent: number;
  completed: boolean;
  updatedAt: string;
};

export type PageAnchor = Pick<ReaderPosition, 'pageId' | 'pageNumber' | 'offset'>;

const positionKey = (chapterId: string) => `panelforge.reader.vertical.position.${chapterId}`;

function read<T>(key: string): Partial<T> {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Reading still works when storage is unavailable.
  }
}

export function readReaderPosition(chapterId: string): ReaderPosition | null {
  const value = read<ReaderPosition>(positionKey(chapterId));
  if (
    value.chapterId !== chapterId ||
    !Number.isSafeInteger(value.pageNumber) ||
    typeof value.pageId !== 'string' ||
    typeof value.offset !== 'number' ||
    !Number.isFinite(value.offset) ||
    typeof value.updatedAt !== 'string'
  )
    return null;
  return { ...value, offset: Math.min(1, Math.max(0, value.offset)) } as ReaderPosition;
}

export const saveReaderPosition = (position: ReaderPosition) =>
  write(positionKey(position.chapterId), position);
