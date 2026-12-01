// src/roles/editor/hooks/stageTaskClaimSession.ts
import { assignmentService } from '@/services/assignment.service';

export interface ClaimApi {
  openStageTaskReview: (chapterId: string, taskId: string) => Promise<unknown>;
  releaseStageTaskReview: (chapterId: string, taskId: string) => Promise<unknown>;
  onTaskReleased?: (chapterId: string, taskId: string) => void | Promise<void>;
}

export class ClaimSession {
  readonly id: number;
  readonly chapterId: string;
  readonly pageId: string;
  readonly claimedTaskIds = new Set<string>();
  readonly attemptedTaskIds = new Set<string>();
  readonly inFlightTaskIds = new Set<string>();
  readonly decisionInFlightTaskIds = new Set<string>();
  isEnded = false;

  private readonly manager: ClaimSessionManager;

  constructor(id: number, chapterId: string, pageId: string, manager: ClaimSessionManager) {
    this.id = id;
    this.chapterId = chapterId;
    this.pageId = pageId;
    this.manager = manager;
  }

  hasAttempted(taskId: string): boolean {
    return this.attemptedTaskIds.has(taskId);
  }

  isClaimed(taskId: string): boolean {
    return this.claimedTaskIds.has(taskId);
  }

  markDecisionInFlight(taskIds: string[]): void {
    for (const id of taskIds) {
      this.decisionInFlightTaskIds.add(id);
    }
  }

  unmarkDecisionInFlight(taskIds: string[]): void {
    for (const id of taskIds) {
      this.decisionInFlightTaskIds.delete(id);
    }
  }

  isDecisionInFlight(taskId: string): boolean {
    return this.decisionInFlightTaskIds.has(taskId);
  }

  releaseTasks(taskIds: string[]): void {
    for (const id of taskIds) {
      this.manager.queueRelease(this, id);
    }
  }

  async claimTask(taskId: string, onClaimSuccess?: () => void): Promise<boolean> {
    if (this.hasAttempted(taskId) || this.isEnded) {
      return false;
    }
    this.attemptedTaskIds.add(taskId);
    return this.manager.executeClaim(this, taskId, onClaimSuccess);
  }

  untrackTask(taskId: string): void {
    this.claimedTaskIds.delete(taskId);
    this.inFlightTaskIds.delete(taskId);
    this.decisionInFlightTaskIds.delete(taskId);
    this.manager.untrackTask(this.chapterId, taskId);
  }

  end(): void {
    if (this.isEnded) return;
    this.isEnded = true;
    this.manager.endSession(this);
  }
}

export class ClaimSessionManager {
  private nextSessionId = 1;
  private readonly api: ClaimApi;
  private readonly activeSessions = new Map<string, ClaimSession>();
  private readonly heldBySession = new Map<string, ClaimSession>();
  private readonly taskQueues = new Map<string, Promise<unknown>>();
  private onTaskReleasedCallback?: (chapterId: string, taskId: string) => void | Promise<void>;
  private readonly lastReleaseTimeByChapter = new Map<string, number>();
  private readonly lastReleaseTimeByTask = new Map<string, number>();

  constructor(api?: ClaimApi) {
    this.api = api || {
      openStageTaskReview: (chId, tId) => assignmentService.openStageTaskReview(chId, tId),
      releaseStageTaskReview: (chId, tId) => assignmentService.releaseStageTaskReview(chId, tId),
    };
  }

  setOnTaskReleased(cb?: (chapterId: string, taskId: string) => void | Promise<void>): void {
    this.onTaskReleasedCallback = cb;
  }

  getLastReleaseTime(chapterId: string, taskId?: string): number {
    if (taskId) {
      return this.lastReleaseTimeByTask.get(this.getTaskKey(chapterId, taskId)) ?? 0;
    }
    return this.lastReleaseTimeByChapter.get(chapterId) ?? 0;
  }

  private getPageKey(chapterId: string, pageId: string): string {
    return `${chapterId}:${pageId}`;
  }

  private getTaskKey(chapterId: string, taskId: string): string {
    return `${chapterId}:${taskId}`;
  }

  getActiveSession(chapterId: string, pageId: string): ClaimSession | undefined {
    return this.activeSessions.get(this.getPageKey(chapterId, pageId));
  }

  startSession(chapterId: string, pageId: string): ClaimSession {
    const pageKey = this.getPageKey(chapterId, pageId);
    const existing = this.activeSessions.get(pageKey);
    if (existing && !existing.isEnded) {
      existing.end();
    }

    const session = new ClaimSession(this.nextSessionId++, chapterId, pageId, this);
    this.activeSessions.set(pageKey, session);
    return session;
  }

  endSession(session: ClaimSession): void {
    const pageKey = this.getPageKey(session.chapterId, session.pageId);
    if (this.activeSessions.get(pageKey) === session) {
      this.activeSessions.delete(pageKey);
    }

    const tasksToProcess = new Set([...session.claimedTaskIds, ...session.inFlightTaskIds]);
    for (const taskId of tasksToProcess) {
      this.queueRelease(session, taskId);
    }
  }

  untrackTask(chapterId: string, taskId: string): void {
    const taskKey = this.getTaskKey(chapterId, taskId);
    this.heldBySession.delete(taskKey);
  }

  private getTaskQueue(taskKey: string): Promise<unknown> {
    return this.taskQueues.get(taskKey) || Promise.resolve();
  }

  async executeClaim(
    session: ClaimSession,
    taskId: string,
    onClaimSuccess?: () => void,
  ): Promise<boolean> {
    const taskKey = this.getTaskKey(session.chapterId, taskId);
    session.inFlightTaskIds.add(taskId);

    let claimResult = false;
    const prevQueue = this.getTaskQueue(taskKey);

    const nextQueue = prevQueue
      .then(async () => {
        const active = this.getActiveSession(session.chapterId, session.pageId);
        // Nếu phiên đã kết thúc và không còn phiên nào đang mở cho trang này thì bỏ qua
        if (session.isEnded && (!active || active.isEnded)) {
          session.inFlightTaskIds.delete(taskId);
          return;
        }

        // Nếu ô đã được giữ bởi chính phiên này
        if (this.heldBySession.get(taskKey) === session) {
          session.inFlightTaskIds.delete(taskId);
          claimResult = true;
          return;
        }

        try {
          await this.api.openStageTaskReview(session.chapterId, taskId);

          const currentActive = this.getActiveSession(session.chapterId, session.pageId);
          if (session.isEnded) {
            if (currentActive && !currentActive.isEnded) {
              // Phiên cũ xong muộn, chuyển quyền sang phiên mới của cùng trang
              currentActive.claimedTaskIds.add(taskId);
              this.heldBySession.set(taskKey, currentActive);
              claimResult = true;
              onClaimSuccess?.();
            } else {
              if (!session.isDecisionInFlight(taskId)) {
                // Phiên cũ đã kết thúc và không có phiên mới -> nhả ngay
                try {
                  await this.api.releaseStageTaskReview(session.chapterId, taskId);
                } catch {
                  // Nuốt lỗi nhả
                } finally {
                  this.heldBySession.delete(taskKey);
                  const now = Date.now();
                  this.lastReleaseTimeByChapter.set(session.chapterId, now);
                  this.lastReleaseTimeByTask.set(taskKey, now);
                  try {
                    await Promise.resolve(this.onTaskReleasedCallback?.(session.chapterId, taskId));
                  } catch (_err) {
                    void _err;
                  }
                  try {
                    await Promise.resolve(this.api.onTaskReleased?.(session.chapterId, taskId));
                  } catch (_err) {
                    void _err;
                  }
                }
              }
            }
          } else {
            session.claimedTaskIds.add(taskId);
            this.heldBySession.set(taskKey, session);
            claimResult = true;
            onClaimSuccess?.();
          }
        } catch {
          claimResult = false;
        } finally {
          session.inFlightTaskIds.delete(taskId);
        }
      })
      .catch(() => {
        session.inFlightTaskIds.delete(taskId);
      });

    this.taskQueues.set(taskKey, nextQueue);
    await nextQueue;
    return claimResult;
  }

  queueRelease(session: ClaimSession, taskId: string): void {
    const taskKey = this.getTaskKey(session.chapterId, taskId);
    const prevQueue = this.getTaskQueue(taskKey);

    const nextQueue = prevQueue
      .then(async () => {
        if (session.isDecisionInFlight(taskId)) {
          return;
        }

        // Chỉ nhả nếu ô đang được giữ bởi phiên này
        const currentHolder = this.heldBySession.get(taskKey);
        if (currentHolder !== session) {
          return;
        }

        // Kiểm tra nếu có phiên mới của cùng trang đang hoạt động -> chuyển quyền giữ ô
        const active = this.getActiveSession(session.chapterId, session.pageId);
        if (active && active !== session && !active.isEnded) {
          active.claimedTaskIds.add(taskId);
          this.heldBySession.set(taskKey, active);
          return;
        }

        // Không có phiên mới -> nhả đúng một lần
        try {
          await this.api.releaseStageTaskReview(session.chapterId, taskId);
        } catch {
          // Bỏ qua lỗi nhả ô
        } finally {
          this.heldBySession.delete(taskKey);
          session.claimedTaskIds.delete(taskId);
          const now = Date.now();
          this.lastReleaseTimeByChapter.set(session.chapterId, now);
          this.lastReleaseTimeByTask.set(taskKey, now);
          try {
            await Promise.resolve(this.onTaskReleasedCallback?.(session.chapterId, taskId));
          } catch (_err) {
            void _err;
          }
          try {
            await Promise.resolve(this.api.onTaskReleased?.(session.chapterId, taskId));
          } catch (_err) {
            void _err;
          }
        }
      })
      .catch(() => {});

    this.taskQueues.set(taskKey, nextQueue);
  }
}

export const defaultClaimSessionManager = new ClaimSessionManager();
