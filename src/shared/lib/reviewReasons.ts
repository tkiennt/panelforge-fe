import type { SeriesReviewStatsDto } from '@/types/pipeline';

export function reviewReasons(rows: SeriesReviewStatsDto['reasons'], lang: string) {
  const counts = new Map<string, number>();
  for (const row of rows ?? []) {
    counts.set(row.reason, (counts.get(row.reason) ?? 0) + row.count);
  }
  const labels: Record<string, string> = {
    None: lang === 'vi' ? 'Chưa phân loại' : 'Unclassified',
    AiDeviatesFromPreviousStage:
      lang === 'vi' ? 'Ảnh AI lệch bước trước' : 'AI artwork deviates from previous stage',
  };
  return [...counts]
    .map(([reason, value]) => ({ label: labels[reason] ?? reason, value }))
    .sort((a, b) => b.value - a.value);
}
