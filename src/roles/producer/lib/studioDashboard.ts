import type { ChapterProgressDto, SeriesProgressDto, WorkloadDto } from '@/services/series.service';
import { normalizeWorkspaceRole } from '@/types';

export interface DashboardChapterRow extends ChapterProgressDto {
  seriesId: string;
  seriesTitle: string;
}

export interface DashboardMemberRow extends Omit<WorkloadDto, 'role'> {
  /** Vai trò chuẩn hoá (PRODUCER, ARTIST…), không trùng. */
  roles: string[];
  avatarUrl?: string | null;
  /** Đã được mời nhưng chưa nhận lời. */
  isPending?: boolean;
  /** Việc đang làm, chưa nộp: open − waitingReview. */
  inProgress: number;
  /** Tổng việc từng giao: open + done. */
  total: number;
  /** done / total, 0–100; null khi chưa có việc nào. */
  completionPercent: number | null;
}

const isFinished = (status: string) => status === 'HandedOffAndPublished' || status === 'Archived';

/** Chương của mọi series; chương còn làm lên trước, rồi hạn gần nhất, rồi số chương. */
export function buildChapterRows(
  series: { id: string; title: string }[],
  progressBySeries: (SeriesProgressDto | undefined)[],
): DashboardChapterRow[] {
  const rows: DashboardChapterRow[] = [];
  series.forEach((s, i) => {
    for (const ch of progressBySeries[i]?.chapters ?? []) {
      if (ch.status === 'Archived') continue;
      // BE tính % theo việc được giao; chương đã nghiệm thu/phát hành coi như xong dù không có việc nào.
      const done = ch.status === 'ChapterApproved' || ch.status === 'HandedOffAndPublished';
      rows.push({
        ...ch,
        percentComplete: done ? 100 : ch.percentComplete,
        seriesId: s.id,
        seriesTitle: s.title,
      });
    }
  });
  const due = (r: DashboardChapterRow) =>
    r.targetReleaseDate ? Date.parse(r.targetReleaseDate) : Number.POSITIVE_INFINITY;
  return rows.sort(
    (a, b) =>
      Number(isFinished(a.status)) - Number(isFinished(b.status)) ||
      due(a) - due(b) ||
      a.seriesTitle.localeCompare(b.seriesTitle) ||
      a.chapterNumber - b.chapterNumber,
  );
}

/** Thành viên studio tối thiểu cần cho bảng (khớp WorkspaceMemberDto). */
export interface DashboardMemberInput {
  userId: string;
  fullName: string;
  avatarUrl?: string | null;
  role: string | number;
  status?: string;
}

/**
 * Gộp khối lượng việc của từng người trên mọi series, kèm cả thành viên chưa có việc.
 * Ngữ nghĩa BE (GetSeriesProgressQuery): `open` = mọi việc chưa duyệt, đã gồm `waitingReview` và `overdue`.
 */
export function aggregateWorkload(
  progressBySeries: (SeriesProgressDto | undefined)[],
  members: DashboardMemberInput[] = [],
): DashboardMemberRow[] {
  const byUser = new Map<string, DashboardMemberRow>();
  const ensure = (userId: string, fullName: string) => {
    let row = byUser.get(userId);
    if (!row) {
      row = {
        userId,
        fullName,
        roles: [],
        open: 0,
        overdue: 0,
        waitingReview: 0,
        done: 0,
        inProgress: 0,
        total: 0,
        completionPercent: null,
      };
      byUser.set(userId, row);
    }
    return row;
  };
  const addRole = (row: DashboardMemberRow, role: string | null) => {
    if (role && !row.roles.includes(role)) row.roles.push(role);
  };

  for (const m of members) {
    if (m.status === 'Rejected') continue;
    const row = ensure(m.userId, m.fullName);
    row.avatarUrl = m.avatarUrl;
    row.isPending = m.status === 'Pending';
    // Vai trò studio có thể là "Member" (vai trò thật nằm ở từng series).
    addRole(row, normalizeWorkspaceRole(m.role) ?? String(m.role).toUpperCase());
  }
  for (const p of progressBySeries) {
    for (const w of p?.workload ?? []) {
      const row = ensure(w.userId, w.fullName);
      row.open += w.open;
      row.overdue += w.overdue;
      row.waitingReview += w.waitingReview;
      row.done += w.done;
      addRole(row, normalizeWorkspaceRole(w.role) ?? w.role);
    }
  }

  const rows = [...byUser.values()];
  for (const r of rows) {
    r.inProgress = Math.max(0, r.open - r.waitingReview);
    r.total = r.open + r.done;
    r.completionPercent = r.total > 0 ? Math.round((r.done / r.total) * 100) : null;
  }
  // Trễ hạn lên đầu, rồi người đang ôm nhiều việc nhất; người chưa có việc xuống cuối.
  return rows.sort(
    (a, b) =>
      b.overdue - a.overdue ||
      b.open - a.open ||
      b.total - a.total ||
      a.fullName.localeCompare(b.fullName),
  );
}
