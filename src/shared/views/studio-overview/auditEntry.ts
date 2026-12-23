export type AuditActionKind = 'CREATE' | 'UPDATE' | 'DELETE' | 'OTHER';

/** Một dòng nhật ký Studio; BE đổi tên vài trường qua các bản nên đọc theo thứ tự ưu tiên. */
export interface AuditEntry {
  id?: string;
  action?: string;
  operation?: string;
  entityName?: string;
  userEmail?: string;
  actorName?: string;
  userName?: string;
  timestampUtc?: string;
  timestamp?: string;
  createdAt?: string;
  createdUtc?: string;
}

export const auditTime = (log: AuditEntry): string | undefined =>
  log.timestampUtc || log.timestamp || log.createdAt || log.createdUtc;

export const auditActionKind = (action: string): AuditActionKind => {
  const head = action.split('_')[0]?.toUpperCase();
  return head === 'CREATE' || head === 'UPDATE' || head === 'DELETE' ? head : 'OTHER';
};
