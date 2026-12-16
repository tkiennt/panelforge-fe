type T = (key: string, params?: Record<string, string | number>) => string;

/** MK-2: từ 3 chương trở lên gộp thành "Chương 5, Chương 6 và 4 chương khác". */
export function chapterList(t: T, numbers: number[]) {
  const [a, b] = numbers.map((number) => t('features.scriptPool.chapter', { number }));
  if (numbers.length === 1) return a;
  if (numbers.length === 2) return t('features.scriptPool.listTwo', { a, b });
  return t('features.scriptPool.listMany', { a, b, rest: numbers.length - 2 });
}
