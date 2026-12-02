import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ProductionStageAssignmentRequest } from '@/services/chapter.service';

/**
 * ASG-09: chia việc ở Gate 1.
 * - byPage: các công đoạn Artist dùng chung một danh sách người và cùng cách chia trang.
 * - byStage: mỗi công đoạn một người, cả chương.
 * - combined: từng công đoạn tự chọn danh sách người.
 * Công đoạn Letter luôn là nhóm riêng, mặc định giao Letterer của Series (A6).
 */
export type SplitMode = 'byPage' | 'byStage' | 'combined';
export type ApiSplitMode = 'ByPage' | 'ByStage' | 'Combined';

export const toApiSplitMode = (mode: SplitMode): ApiSplitMode =>
  (mode.charAt(0).toUpperCase() + mode.slice(1)) as ApiSplitMode;

export const fromApiSplitMode = (mode?: string | null): SplitMode | undefined =>
  mode === 'ByPage'
    ? 'byPage'
    : mode === 'ByStage'
      ? 'byStage'
      : mode === 'Combined'
        ? 'combined'
        : undefined;

export interface PlanRange {
  assigneeId: string;
  pageFrom: number;
  pageTo: number;
}

export interface SplitGroup {
  key: string;
  stageIds: string[];
  people: string[];
  ranges: PlanRange[];
}

export type Gate1StageRole = 'ARTIST' | 'LETTERER';

/** Backend có thể trả vai trò dạng chuỗi hoặc số enum (Artist = 2, Letterer = 3). */
export const gate1StageRole = (
  stage: Pick<PipelineStageDto, 'allowedRole'>,
): Gate1StageRole | null => {
  const raw = stage.allowedRole as unknown;
  const role =
    typeof raw === 'number' ? ['', '', 'ARTIST', 'LETTERER'][raw] : String(raw ?? '').toUpperCase();
  return role === 'ARTIST' || role === 'LETTERER' ? role : null;
};

/** Công đoạn theo trang mà Gate 1 giao được, cùng tập backend dùng (bật, không phải bước cuối thuần). */
export const gate1Stages = (stages: PipelineStageDto[]): PipelineStageDto[] =>
  stages
    .filter(
      (s) => s.isEnabled !== false && !(s.isTerminal && !s.isApprovalGate) && gate1StageRole(s),
    )
    .sort((a, b) => a.stageOrder - b.stageOrder);

/**
 * A2/A3: chia đều theo số trang, dải liền nhau, người đứng trước nhận phần dư
 * (10 trang / 3 người = 4/3/3). Người thừa so với số trang không nhận dải nào.
 */
export const splitEven = (pageNumbers: number[], people: string[]): PlanRange[] => {
  const pages = [...pageNumbers].sort((a, b) => a - b);
  const count = Math.min(people.length, pages.length);
  if (count === 0) return [];
  const base = Math.floor(pages.length / count);
  const extra = pages.length % count;
  const ranges: PlanRange[] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const size = base + (i < extra ? 1 : 0);
    ranges.push({ assigneeId: people[i], pageFrom: pages[start], pageTo: pages[start + size - 1] });
    start += size;
  }
  return ranges;
};

export const buildGroups = (
  mode: SplitMode,
  stages: PipelineStageDto[],
): Omit<SplitGroup, 'people' | 'ranges'>[] => {
  const artistIds = stages.filter((s) => gate1StageRole(s) === 'ARTIST').map((s) => s.id);
  const others = stages.filter((s) => mode !== 'byPage' || gate1StageRole(s) !== 'ARTIST');
  return [
    ...(mode === 'byPage' && artistIds.length > 0 ? [{ key: 'artist', stageIds: artistIds }] : []),
    ...others.map((s) => ({ key: s.id, stageIds: [s.id] })),
  ].sort(
    (a, b) =>
      stages.findIndex((s) => s.id === a.stageIds[0]) -
      stages.findIndex((s) => s.id === b.stageIds[0]),
  );
};

/** Trang chưa có người trong một nhóm (A5: chỉ cảnh báo). */
export const unassignedPages = (pageNumbers: number[], ranges: PlanRange[]): number[] =>
  pageNumbers.filter((n) => !ranges.some((r) => r.assigneeId && r.pageFrom <= n && n <= r.pageTo));

export type RangeIssue =
  | { kind: 'order'; range: PlanRange }
  | { kind: 'outside'; range: PlanRange }
  | { kind: 'overlap'; a: PlanRange; b: PlanRange };

export const rangeIssue = (pageNumbers: number[], ranges: PlanRange[]): RangeIssue | null => {
  const pages = new Set(pageNumbers);
  for (const r of ranges) {
    if (r.pageFrom > r.pageTo) return { kind: 'order', range: r };
    for (let n = r.pageFrom; n <= r.pageTo; n++)
      if (!pages.has(n)) return { kind: 'outside', range: r };
  }
  for (let i = 0; i < ranges.length; i++)
    for (let j = i + 1; j < ranges.length; j++)
      if (ranges[i].pageFrom <= ranges[j].pageTo && ranges[j].pageFrom <= ranges[i].pageTo)
        return { kind: 'overlap', a: ranges[i], b: ranges[j] };
  return null;
};

const DAY_MS = 86_400_000;
const DEFAULT_STAGE_DAYS = 3;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * A8: hạn gợi ý từng công đoạn. Cộng dồn số ngày ước tính của công đoạn (mặc định 3);
 * có ngày phát hành thì co giãn để công đoạn cuối xong đúng ngày phát hành, mỗi công đoạn ít nhất 1 ngày sau công đoạn trước.
 */
export const suggestDueDates = (
  stages: PipelineStageDto[],
  today: Date,
  releaseDate?: string | null,
): Record<string, string> => {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const durations = stages.map((s) => Math.max(1, s.estimatedDurationDays ?? DEFAULT_STAGE_DAYS));
  const total = durations.reduce((a, b) => a + b, 0);
  const release = releaseDate ? Date.parse(`${releaseDate.slice(0, 10)}T00:00:00Z`) : NaN;
  const span = Number.isNaN(release)
    ? total
    : Math.max(stages.length, Math.round((release - start) / DAY_MS));
  const result: Record<string, string> = {};
  let cumulative = 0;
  let previous = 0;
  stages.forEach((s, i) => {
    cumulative += durations[i];
    const day = Math.max(previous + 1, Math.round((span * cumulative) / total));
    previous = day;
    result[s.id] = isoDate(new Date(start + day * DAY_MS));
  });
  return result;
};

/** Quy kế hoạch về danh sách gửi backend. A7: chỉ công đoạn đầu thì bỏ các công đoạn sau. */
export const toStageAssignments = (
  groups: SplitGroup[],
  stages: PipelineStageDto[],
  dueDates: Record<string, string>,
  firstStageOnly: boolean,
): ProductionStageAssignmentRequest[] => {
  const firstArtist = stages.find((s) => gate1StageRole(s) === 'ARTIST')?.id;
  return groups.flatMap((g) =>
    g.stageIds
      .filter((id) => !firstStageOnly || id === firstArtist)
      .flatMap((stageId) =>
        g.ranges
          .filter((r) => r.assigneeId)
          .map((r) => ({
            pipelineStageId: stageId,
            assigneeId: r.assigneeId,
            pageFrom: r.pageFrom,
            pageTo: r.pageTo,
            dueDate: dueDates[stageId] ? `${dueDates[stageId]}T23:59:00Z` : null,
          })),
      ),
  );
};
