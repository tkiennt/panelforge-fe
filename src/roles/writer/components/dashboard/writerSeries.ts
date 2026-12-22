import type { MySeriesDto, SeriesDto } from '@/services/series.service';
import type {
  SeriesCollaborationDto,
  SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';

export interface OwnSeriesRow {
  series: SeriesDto;
  /** Đề nghị còn ý nghĩa với Writer: đang hợp tác, rồi đang chờ, rồi lần bị từ chối gần nhất. */
  collaboration: SeriesCollaborationDto | null;
}

export interface StudioSeriesRow {
  series: MySeriesDto;
  /** Có khi Studio nhập series này từ nguyên tác của tôi; null là series Studio giao tôi viết. */
  origin: SeriesCollaborationDto | null;
}

const STATUS_RANK: Record<SeriesCollaborationStatus, number> = {
  Active: 0,
  Pending: 1,
  Declined: 2,
  Withdrawn: 3,
};

export const buildOwnSeries = (
  series: readonly SeriesDto[],
  collaborations: readonly SeriesCollaborationDto[],
): OwnSeriesRow[] =>
  [...series]
    .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))
    .map((s) => ({
      series: s,
      collaboration:
        collaborations
          .filter((c) => c.sourceSeriesId === s.id && c.status !== 'Withdrawn')
          .sort(
            (a, b) =>
              STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
              b.createdAt.localeCompare(a.createdAt),
          )[0] ?? null,
    }));

/** Series tôi viết ở các Studio; series từ nguyên tác của tôi đứng trước. */
export const buildStudioSeries = (
  series: readonly MySeriesDto[],
  collaborations: readonly SeriesCollaborationDto[],
  personalWorkspaceIds: ReadonlySet<string>,
): StudioSeriesRow[] =>
  series
    .filter((s) => s.myRole.toUpperCase() === 'WRITER' && !personalWorkspaceIds.has(s.workspaceId))
    .map((s) => ({
      series: s,
      origin:
        collaborations.find((c) => c.status === 'Active' && c.studioSeriesId === s.seriesId) ??
        null,
    }))
    .sort((a, b) => Number(!a.origin) - Number(!b.origin));
