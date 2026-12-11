export { crStatus, isCrClosed, type CrStatus } from './reviewModel';

/** Khoá neo của một phát hiện: dòng kịch bản nếu có, không thì "general". */
export const anchorKey = (lineId: string | null | undefined) =>
  lineId ? `line:${lineId}` : 'general';
