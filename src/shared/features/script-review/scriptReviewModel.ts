export { crStatus, isCrClosed, type CrStatus } from './reviewModel';

/**
 * Khoá neo của một phát hiện: dòng kịch bản nếu có, không thì "general".
 * Tham số đầu là `sceneId` cũ (TASK-74.4 bỏ Scene), giữ để ChecksTab còn biên dịch; giá trị bị bỏ qua.
 */
export const anchorKey = (_legacySceneId: unknown, lineId: string | null | undefined) =>
  lineId ? `line:${lineId}` : 'general';
