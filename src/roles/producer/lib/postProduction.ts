import type { ChapterLockGateDto } from '@/services/chapter.service';

export const PAGE_CODES = [
  'NO_PAGES',
  'PAGES_WITHOUT_WORK',
  'TASK_GRID_NOT_APPROVED',
  'ASSIGNMENTS_NOT_APPROVED',
];

export interface GateRow {
  id: string;
  passed: boolean;
  title: string;
  value: string;
}

/** Map the lock gate to the four rows of §3.11.7, plus any other blocking item from the backend. */
export function buildGateRows(
  gate: ChapterLockGateDto | undefined,
  pageCount: number,
  locked: boolean,
  t: (key: string, params?: Record<string, unknown> | string, fallback?: string) => string,
): GateRow[] {
  const blocking = locked ? [] : (gate?.items ?? []).filter((i) => i.blocking);
  const find = (codes: string[]) => blocking.find((i) => codes.includes(i.code));
  const pagesItem = find(PAGE_CODES);
  const crItem = find(['OPEN_CHANGE_REQUESTS']);
  const scriptItem = find(['SCRIPT_NOT_FROZEN']);
  const known = new Set([
    ...PAGE_CODES,
    'OPEN_CHANGE_REQUESTS',
    'SCRIPT_NOT_FROZEN',
    'NOT_IN_PRODUCTION',
  ]);

  const rows: GateRow[] = [
    {
      id: 'pages',
      passed: !pagesItem,
      title: t('production.postTab.checkPages', 'Trang đã duyệt'),
      value: pagesItem ? pagesItem.message : `${pageCount}/${pageCount}`,
    },
    {
      id: 'cr',
      passed: !crItem,
      title: t('production.postTab.checkOpenCr', 'Yêu cầu sửa còn mở'),
      value: String(crItem?.count ?? 0),
    },
    {
      id: 'script',
      passed: !scriptItem,
      title: t('production.postTab.checkScript', 'Kịch bản'),
      value: scriptItem ? scriptItem.message : t('production.postTab.scriptLocked', 'Đã khoá'),
    },
  ];
  for (const item of blocking.filter((i) => !known.has(i.code))) {
    rows.push({ id: item.code, passed: false, title: item.message, value: String(item.count) });
  }
  return rows;
}
