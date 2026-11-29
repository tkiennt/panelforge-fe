import type { AssetReferenceDto, ChangeRequestDto, SubmissionDto } from '@/types';
import { crStatus } from '@/shared/features/script-review/reviewModel';
import { parseRegion, type CanvasRegion } from '../artwork-review/artworkModel';

export interface CompareSelection {
  beforeId: string | null;
  afterId: string | null;
}

/** Sắp xếp các lần nộp theo attemptNumber tăng dần (lần cũ → lần mới). */
export function sortSubmissionsByAttempt(submissions: SubmissionDto[]): SubmissionDto[] {
  return [...submissions].sort((a, b) => {
    if (a.attemptNumber !== b.attemptNumber) return a.attemptNumber - b.attemptNumber;
    return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
  });
}

export function canCompareSubmissions(submissions: SubmissionDto[]): boolean {
  return submissions.length >= 2;
}

/** Mặc định chọn lần ngay trước (attempt kế cuối) so với lần mới nhất. */
export function pickDefaultComparePair(submissions: SubmissionDto[]): CompareSelection {
  const sorted = sortSubmissionsByAttempt(submissions);
  if (sorted.length === 0) return { beforeId: null, afterId: null };
  if (sorted.length === 1) return { beforeId: null, afterId: sorted[0].id };
  return {
    beforeId: sorted[sorted.length - 2].id,
    afterId: sorted[sorted.length - 1].id,
  };
}

/** Giữ lựa chọn hiện tại nếu vẫn hợp lệ trong danh sách; không hợp lệ thì quay về cặp mặc định. */
export function normalizeComparePair(
  submissions: SubmissionDto[],
  current: CompareSelection,
): CompareSelection {
  const fallback = pickDefaultComparePair(submissions);
  if (submissions.length < 2) return fallback;
  const ids = new Set(submissions.map((s) => s.id));
  const beforeId =
    current.beforeId && ids.has(current.beforeId) ? current.beforeId : fallback.beforeId;
  const afterId = current.afterId && ids.has(current.afterId) ? current.afterId : fallback.afterId;
  return { beforeId, afterId };
}

/** Tìm AssetReference (ảnh cả trang hoặc ảnh ghép composite-sub-{id}) tương ứng với một lần nộp. */
export function resolveSubmissionArtworkId(
  submission: SubmissionDto | undefined,
  artworks: AssetReferenceDto[],
): string | null {
  if (!submission) return null;
  const whole = artworks.find((x) => submission.artworkReferenceIds?.includes(x.id));
  if (whole) return whole.id;
  const composite = artworks.find((x) => x.id === `composite-sub-${submission.id}`);
  return composite?.id ?? null;
}

/** Chuyển ChangeRequest có regionJson hợp lệ sang CanvasRegion để vẽ chồng lên cả hai ảnh so sánh. */
export function buildCompareRegions(changeRequests: ChangeRequestDto[]): CanvasRegion[] {
  const regions: CanvasRegion[] = [];
  let rIdx = 0;
  let oIdx = 0;
  let vIdx = 0;

  for (const cr of changeRequests) {
    const box = parseRegion(cr.regionJson);
    if (!box) continue;
    const st = crStatus(cr.status);
    if (st === 'Rejected') continue;
    let label = '';
    if (st === 'Resolved') {
      rIdx += 1;
      label = `R${rIdx}`;
    } else if (st === 'Open') {
      oIdx += 1;
      label = `O${oIdx}`;
    } else {
      vIdx += 1;
      label = `V${vIdx}`;
    }
    regions.push({ id: cr.id, box, label, kind: st });
  }

  return regions;
}
