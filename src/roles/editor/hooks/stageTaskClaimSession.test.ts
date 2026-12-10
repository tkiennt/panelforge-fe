import { describe, it, expect, vi } from 'vitest';
import { ClaimSessionManager, type ClaimApi } from './stageTaskClaimSession';

describe('ClaimSessionManager', () => {
  it('nhận ô và nhả đúng một lần khi phiên kết thúc', async () => {
    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockResolvedValue({}),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    const session = manager.startSession('ch-1', 'page-1');
    const ok = await session.claimTask('task-1');
    expect(ok).toBe(true);
    expect(api.openStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');
    expect(api.releaseStageTaskReview).not.toHaveBeenCalled();

    session.end();
    // Chờ microtasks trong queue
    await vi.waitFor(() => {
      expect(api.releaseStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');
    });
    expect(api.releaseStageTaskReview).toHaveBeenCalledTimes(1);
  });

  it('mỗi ô chỉ thử một lần trong một phiên, kể cả khi lỗi', async () => {
    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockRejectedValueOnce(new Error('Claim failed')),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    const session = manager.startSession('ch-1', 'page-1');
    const firstTry = await session.claimTask('task-1');
    expect(firstTry).toBe(false);

    // Thử lại lần hai
    const secondTry = await session.claimTask('task-1');
    expect(secondTry).toBe(false);
    expect(api.openStageTaskReview).toHaveBeenCalledTimes(1);

    session.end();
    expect(api.releaseStageTaskReview).not.toHaveBeenCalled();
  });

  it('hai phiên cùng trang (StrictMode): chuyển quyền giữ ô sang phiên mới, không nhả', async () => {
    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockResolvedValue({}),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    // Phiên 1 mở và nhận ô
    const session1 = manager.startSession('ch-1', 'page-1');
    await session1.claimTask('task-1');
    expect(api.openStageTaskReview).toHaveBeenCalledTimes(1);

    // StrictMode unmount session1 và mount session2
    session1.end();
    const session2 = manager.startSession('ch-1', 'page-1');

    // Chờ queue của session1 chạy
    await new Promise((r) => setTimeout(r, 10));

    // Không được nhả vì quyền đã chuyển sang session2
    expect(api.releaseStageTaskReview).not.toHaveBeenCalled();
    expect(session2.isClaimed('task-1')).toBe(true);

    // Khi session2 kết thúc hẳn -> nhả đúng một lần
    session2.end();
    await vi.waitFor(() => {
      expect(api.releaseStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');
    });
    expect(api.releaseStageTaskReview).toHaveBeenCalledTimes(1);
  });

  it('yêu cầu nhận của phiên cũ xong muộn không nhả mất ô phiên mới đang dùng', async () => {
    let resolveSlowClaim: (val?: any) => void;
    const slowClaimPromise = new Promise((resolve) => {
      resolveSlowClaim = resolve;
    });

    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockReturnValue(slowClaimPromise),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    // Session 1 bắt đầu nhận ô
    const session1 = manager.startSession('ch-1', 'page-1');
    const claimPromise = session1.claimTask('task-1');

    await new Promise((r) => setTimeout(r, 0));
    expect(api.openStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');

    // Session 1 unmount và Session 2 mount trước khi openStageTaskReview xong
    session1.end();
    const session2 = manager.startSession('ch-1', 'page-1');

    // openStageTaskReview của session1 xong muộn
    resolveSlowClaim!({});
    await claimPromise;

    // Chờ queue
    await new Promise((r) => setTimeout(r, 10));

    // Không nhả vì session2 đang mở cho trang này
    expect(api.releaseStageTaskReview).not.toHaveBeenCalled();
    expect(session2.isClaimed('task-1')).toBe(true);

    // Khi session2 kết thúc -> nhả đúng 1 lần
    session2.end();
    await vi.waitFor(() => {
      expect(api.releaseStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');
    });
    expect(api.releaseStageTaskReview).toHaveBeenCalledTimes(1);
  });

  it('phiên cũ xong muộn nhưng không có phiên mới thì nhả ngay', async () => {
    let resolveSlowClaim: (val?: any) => void;
    const slowClaimPromise = new Promise((resolve) => {
      resolveSlowClaim = resolve;
    });

    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockReturnValue(slowClaimPromise),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    const session1 = manager.startSession('ch-1', 'page-1');
    const claimPromise = session1.claimTask('task-1');

    // Để microtask bắt đầu openStageTaskReview
    await new Promise((r) => setTimeout(r, 0));
    expect(api.openStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');

    // Rời trang hẳn
    session1.end();

    // openStageTaskReview xong muộn
    resolveSlowClaim!({});
    await claimPromise;

    await vi.waitFor(() => {
      expect(api.releaseStageTaskReview).toHaveBeenCalledWith('ch-1', 'task-1');
    });
    expect(api.releaseStageTaskReview).toHaveBeenCalledTimes(1);
  });

  it('ô đã có quyết định (untrackTask) thì không bị nhả khi phiên kết thúc', async () => {
    const api: ClaimApi = {
      openStageTaskReview: vi.fn().mockResolvedValue({}),
      releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    };
    const manager = new ClaimSessionManager(api);

    const session = manager.startSession('ch-1', 'page-1');
    await session.claimTask('task-1');
    expect(session.isClaimed('task-1')).toBe(true);

    // Quyết định duyệt hoặc gửi yêu cầu sửa thành công
    session.untrackTask('task-1');

    // Kết thúc phiên
    session.end();
    await new Promise((r) => setTimeout(r, 10));

    expect(api.releaseStageTaskReview).not.toHaveBeenCalled();
  });
});
