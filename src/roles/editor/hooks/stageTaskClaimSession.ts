// src/roles/editor/hooks/stageTaskClaimSession.ts
import { assignmentService } from '@/services/assignment.service';

export interface ClaimApi {
  openStageTaskReview: (chapterId: string, taskId: string) => Promise<unknown>;
  releaseStageTaskReview: (chapterId: string, taskId: string) => Promise<unknown>;
}

export class ClaimSession {
  readonly id: number;
  readonly chapterId: string;
  readonly pageId: string;
  readonly claimedTaskIds = new Set<string>();
  readonly attemptedTaskIds = new Set<string>();
  readonly inFlightTaskIds = new Set<string>();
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

  constructor(api?: ClaimApi) {
    this.api = api || {
      openStageTaskReview: (chId, tId) => assignmentService.openStageTaskReview(chId, tId),
      releaseStageTaskReview: (chId, tId) => assignmentService.releaseStageTaskReview(chId, tId),
    };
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
              // Phiên cũ đã kết thúc và không có phiên mới -> nhả ngay
              try {
                await this.api.releaseStageTaskReview(session.chapterId, taskId);
              } catch {
                // Nuốt lỗi nhả
              }
              this.heldBySession.delete(taskKey);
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

  private queueRelease(session: ClaimSession, taskId: string): void {
    const taskKey = this.getTaskKey(session.chapterId, taskId);
    const prevQueue = this.getTaskQueue(taskKey);

    const nextQueue = prevQueue
      .then(async () => {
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
        }
      })
      .catch(() => {});

    this.taskQueues.set(taskKey, nextQueue);
  }
}

export const defaultClaimSessionManager = new ClaimSessionManager();
