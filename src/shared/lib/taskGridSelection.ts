import type { StageTaskDto, StageTaskLotRequest, TaskGridDto } from '@/types/pipeline';
import { canHoldStageRole } from '@/shared/features/pipeline-board/productionBoard.utils';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';

/**
 * Ánh xạ trạng thái ô lưới (StageTaskStatus) -> TaskStatus (todo, doing, review, fix, done).
 * Được định nghĩa tập trung để prod-03 và prod-04 dùng lại.
 */
export function mapGridTaskStatus(status?: string | null): TaskStatus {
  if (!status) return 'todo';
  switch (status) {
    case 'Approved':
      return 'done';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'InProgress':
      return 'doing';
    case 'ReworkRequired':
      return 'fix';
    case 'Unassigned':
    case 'Assigned':
    case 'Cancelled':
    default:
      return 'todo';
  }
}

/**
 * Xây dựng khoá định danh duy nhất cho một ô trên lưới: `${pageId}:${stageId}`.
 */
export function buildCellKey(pageId: string, stageId: string): string {
  return `${pageId}:${stageId}`;
}

/**
 * Phân tích khoá ô `${pageId}:${stageId}`.
 */
export function parseCellKey(key: string): { pageId: string; stageId: string } | null {
  const parts = key.split(':');
  if (parts.length >= 2) {
    return { pageId: parts[0], stageId: parts[1] };
  }
  return null;
}

/**
 * Bật / tắt chọn một ô trên lưới.
 */
export function toggleCell(selection: Set<string>, cellKey: string): Set<string> {
  const next = new Set(selection);
  if (next.has(cellKey)) {
    next.delete(cellKey);
  } else {
    next.add(cellKey);
  }
  return next;
}

/**
 * Chọn hoặc bỏ chọn cả một cột công đoạn.
 * Nếu tất cả các ô trong cột đã chọn thì bỏ chọn cả cột; ngược lại thì chọn toàn bộ cột.
 */
export function toggleColumn(selection: Set<string>, columnCellKeys: string[]): Set<string> {
  const next = new Set(selection);
  const allSelected = columnCellKeys.length > 0 && columnCellKeys.every((k) => next.has(k));
  if (allSelected) {
    for (const k of columnCellKeys) {
      next.delete(k);
    }
  } else {
    for (const k of columnCellKeys) {
      next.add(k);
    }
  }
  return next;
}

/**
 * Chọn hoặc bỏ chọn cả một hàng trang.
 * Nếu tất cả các ô trong hàng đã chọn thì bỏ chọn cả hàng; ngược lại thì chọn toàn bộ hàng.
 */
export function toggleRow(selection: Set<string>, rowCellKeys: string[]): Set<string> {
  const next = new Set(selection);
  const allSelected = rowCellKeys.length > 0 && rowCellKeys.every((k) => next.has(k));
  if (allSelected) {
    for (const k of rowCellKeys) {
      next.delete(k);
    }
  } else {
    for (const k of rowCellKeys) {
      next.add(k);
    }
  }
  return next;
}

/**
 * Định dạng dải trang liên tiếp (dùng en-dash `–` và tiền tố i18n):
 * formatPageRanges([1,2,3,6,9,12,13,14]) → “Tr.1–3, 6, 9, 12–14”
 */
export function formatPageRanges(pageNumbers: number[], prefix = 'Tr.'): string {
  const nums = [...new Set(pageNumbers.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  if (nums.length === 0) return '';

  const ranges: string[] = [];
  let start = nums[0];
  let prev = nums[0];

  for (let i = 1; i < nums.length; i++) {
    const cur = nums[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);

  return `${prefix}${ranges.join(', ')}`;
}

/**
 * Trạng thái của ô trên thanh tiến độ: như mapGridTaskStatus, riêng ô đã có người nhận tính là
 * "đang làm", khớp với làn "Đang làm" của bảng việc.
 */
export function progressStatusOfGridTask(task: {
  status?: string | null;
  assigneeUserId?: string | null;
}): TaskStatus {
  return task.status === 'Assigned' && task.assigneeUserId
    ? 'doing'
    : mapGridTaskStatus(task.status);
}

/**
 * Công đoạn đang bật, theo thứ tự. Công đoạn tắt (vd Script, Thumbnail khi series bỏ qua) không có
 * ô nào nên không được coi là cổng bố cục, nếu không mọi trang sẽ chờ mãi một công đoạn không tồn tại.
 */
function layoutGateStages(grid: Partial<TaskGridDto> | null | undefined) {
  return [...(grid?.stages ?? [])]
    .filter((s) => s.isEnabled !== false)
    .sort((a, b) => a.stageOrder - b.stageOrder);
}

/** Công đoạn mở cổng bố cục: công đoạn đang bật đầu tiên. */
export function layoutGateStageName(grid: Partial<TaskGridDto> | null | undefined): string | null {
  return layoutGateStages(grid)[0]?.name ?? null;
}

/**
 * Kiểm tra cổng bố cục có đang chặn ô công đoạn hay không:
 * Ô công đoạn ≥ 2 của trang mà công đoạn 1 chưa Xong (Approved) → bị chặn bởi cổng bố cục.
 */
export function isLayoutGateBlocked(
  grid: Partial<TaskGridDto> | null | undefined,
  pageId: string,
  stageId: string,
): boolean {
  const sortedStages = layoutGateStages(grid);
  if (sortedStages.length < 2) return false;

  const stageIndex = sortedStages.findIndex((s) => s.id === stageId);
  // Cổng bố cục chỉ áp dụng cho công đoạn >= 2 (index >= 1 trong danh sách công đoạn đã sắp xếp)
  if (stageIndex < 1) return false;

  const stage1 = sortedStages[0];
  const stage1Task = (grid?.tasks ?? []).find(
    (t) => t.pageId === pageId && t.pipelineStageId === stage1.id && t.status !== 'Cancelled',
  );

  if (!stage1Task) return true;
  return mapGridTaskStatus(stage1Task.status) !== 'done';
}

export interface AssignableStage {
  id: string;
  allowedRole?: string | number | null;
}

export interface AssignableMember {
  userId: string;
  role?: string | number | null;
  status?: string | null;
}

const toStageId = (key: string): string => parseCellKey(key)?.stageId ?? key;

/**
 * Members who can take every stage in the selection. Keys may be cell keys
 * (`${pageId}:${stageId}`) or bare stage ids. Only active members qualify:
 * pending/rejected/inactive invitations cannot receive work.
 */
export function eligibleAssignees<TMember extends AssignableMember>(
  selection: Iterable<string>,
  stages: AssignableStage[],
  members: TMember[],
): TMember[] {
  const stageIds = new Set(Array.from(selection, toStageId));
  const matchedStages = stages.filter((s) => stageIds.has(s.id));
  const activeMembers = members.filter((m) => !m.status || m.status.toLowerCase() === 'active');
  if (matchedStages.length === 0) return activeMembers;
  return activeMembers.filter((member) =>
    matchedStages.every((stage) => canHoldStageRole(stage.allowedRole, member.role)),
  );
}

const isActive = (status?: string | null) => !status || status.toLowerCase() === 'active';

/**
 * Người nhận việc được của một series, khớp với backend: vai trò lấy theo series; người chưa có vai
 * trong series chỉ nhận được nếu là Producer của Studio. Vai trò Workspace khác (Member, vai cũ)
 * không đủ, backend sẽ từ chối.
 */
export function seriesAssignableMembers<TMember extends AssignableMember & { userId: string }>(
  workspaceMembers: TMember[],
  seriesMembers: { userId: string; seriesRole: string; status?: string | null }[],
): TMember[] {
  const seriesRole = new Map(
    seriesMembers.filter((m) => isActive(m.status)).map((m) => [m.userId, m.seriesRole]),
  );
  return workspaceMembers.flatMap((member) => {
    const role =
      seriesRole.get(member.userId) ??
      (String(member.role ?? '').toUpperCase() === 'PRODUCER' ? member.role : null);
    return role ? [{ ...member, role }] : [];
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ngày địa phương dạng `yyyy-mm-dd` cho `<input type='date'>`. */
export const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Hạn chọn bằng ô ngày: cuối ngày địa phương, gửi BE dạng ISO; ô trống = null. */
export const dueInputToIso = (value: string): string | null =>
  value ? new Date(`${value}T23:59:59`).toISOString() : null;

/** Hạn mặc định theo ngày địa phương: hạn chung của các lô đang giữ ô, không có thì 7 ngày nữa. */
export function initialDueDate(grid: TaskGridDto, tasks: StageTaskDto[], now = Date.now()): string {
  const lotDues = new Set(
    tasks.map((task) => grid.lots.find((l) => l.id === task.lotId)?.dueDate ?? null),
  );
  const [shared] = lotDues;
  return localDate(new Date(lotDues.size === 1 && shared ? shared : now + 7 * DAY_MS));
}

/** Người được chọn sẵn: người đang giữ chung mọi ô (nếu còn đủ vai); ô chưa có ai thì để trống. */
export function defaultAssignee(
  picked: string | null,
  current: string,
  candidateIds: readonly string[],
): string {
  if (picked && candidateIds.includes(picked)) return picked;
  return current && candidateIds.includes(current) ? current : '';
}

export interface TaskAssignmentPlan {
  lots: StageTaskLotRequest[];
  /** Ô thực sự đổi người hoặc đổi hạn; ô đã thuộc người này với cùng hạn thì bỏ qua. */
  tasks: StageTaskDto[];
  /** Chỉ bật khi có ô đang có người: giao ô chưa giao không cần quyền đổi người. */
  reassign: boolean;
}

/**
 * Gom các ô cần giao thành một lô mỗi công đoạn. Gửi lại ô không đổi gì sẽ khiến backend tạo lô
 * mới và gửi thông báo "bị gỡ" rồi "được giao" cho cùng một người, nên bỏ các ô đó ra.
 */
export function planTaskAssignment(
  grid: Pick<TaskGridDto, 'lots'>,
  tasks: StageTaskDto[],
  assigneeUserId: string,
  dueDate: string,
): TaskAssignmentPlan {
  const lotDue = new Map(grid.lots.map((l) => [l.id, l.dueDate ?? null]));
  const unchanged = (task: StageTaskDto) => {
    if (task.assigneeUserId !== assigneeUserId || !task.lotId || !lotDue.has(task.lotId)) {
      return false;
    }
    const due = lotDue.get(task.lotId);
    return due ? localDate(new Date(due)) === dueDate : !dueDate;
  };
  const changed = tasks.filter((task) => !unchanged(task));
  const dueIso = dueInputToIso(dueDate);
  const stageIds = [...new Set(changed.map((task) => task.pipelineStageId))];
  return {
    tasks: changed,
    reassign: changed.some((task) => task.status !== 'Unassigned'),
    lots: stageIds.map((stageId) => ({
      pipelineStageId: stageId,
      assigneeUserId,
      taskIds: changed.filter((task) => task.pipelineStageId === stageId).map((task) => task.id),
      dueDate: dueIso,
    })),
  };
}

/** 409 là xung đột (ô vừa đổi, sai vai, ô lỗi thời); các lỗi khác là giao thất bại. */
export const isAssignConflict = (error: { status?: number; code?: string } | null | undefined) =>
  error?.status === 409 || error?.code === 'CONFLICT';

/** Người đang làm dở (Đang làm hoặc Cần sửa) trong các ô sắp đổi người; đổi họ phải hỏi xác nhận trước. */
export function startedHolders(tasks: StageTaskDto[]): string[] {
  return [
    ...new Set(
      tasks
        .filter((task) => task.status === 'InProgress' || task.status === 'ReworkRequired')
        .flatMap((task) => (task.assigneeUserId ? [task.assigneeUserId] : [])),
    ),
  ];
}
