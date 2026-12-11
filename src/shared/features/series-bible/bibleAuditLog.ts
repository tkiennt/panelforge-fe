import type { BibleEntryRevisionDto } from '@/services/bible.service';

type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface BibleAuditLogItem {
  time: string;
  actor: string;
  action: string;
  hash: string;
}

/**
 * Dòng "Lịch sử duyệt" của một bản Bible: ưu tiên sự kiện thật của bản (append-only),
 * nếu không có thì suy ra từ các bản cùng biến thể. Dùng chung cho hồ sơ và màn danh sách.
 */
export function buildBibleAuditLogs({
  revision,
  variantRevisions,
  entryName,
  entryCreatedAt,
  dateLocale,
  t,
}: {
  revision?: BibleEntryRevisionDto | null;
  variantRevisions?: BibleEntryRevisionDto[] | null;
  entryName: string;
  entryCreatedAt?: string | null;
  dateLocale: string;
  t: Translate;
}): BibleAuditLogItem[] {
  const list: BibleAuditLogItem[] = [];

  // Prioritize real chronological events from revision.events if available
  if (revision?.events && revision.events.length > 0) {
    revision.events.forEach((evt) => {
      let actionDesc = '';
      let actorDesc = t('bible.detailModal.actorSystem');
      switch (evt.type) {
        case 'Created':
          actorDesc = t('bible.detailModal.actorCreator');
          actionDesc = t('bible.detailModal.actionCreated', {
            version: revision.versionNumber,
          });
          break;
        case 'ConceptSubmitted':
          actorDesc = t('bible.detailModal.actorArtist');
          actionDesc = `${t('bible.detailModal.actionConceptSubmitted')}${evt.comment ? `: "${evt.comment}"` : ''}`;
          break;
        case 'DesignStarted':
          actorDesc = t('bible.detailModal.actorArtist');
          actionDesc = t('bible.productionBoard.actionStarted');
          break;
        case 'ReworkRequested':
          actorDesc = t('bible.detailModal.actorWriterEditor');
          actionDesc = `${t('bible.detailModal.actionReworkRequested')}${evt.comment ? `: "${evt.comment}"` : ''}`;
          break;
        case 'Endorsed':
          actorDesc = t('bible.detailModal.actorEditor');
          actionDesc = t('bible.detailModal.actionEndorsed');
          break;
        case 'Locked':
          actorDesc = t('bible.detailModal.actorEditor');
          actionDesc = t('bible.detailModal.actionLocked', {
            target: revision.stageName || entryName,
          });
          break;
        case 'Superseded':
          actorDesc = t('bible.detailModal.actorSystem');
          actionDesc = `${t('bible.detailModal.actionSuperseded')}${evt.comment ? `: "${evt.comment}"` : ''}`;
          break;
        case 'DraftOverwritten':
          actorDesc = t('bible.detailModal.actorWriterEditor');
          actionDesc = t('bible.detailModal.actionDraftOverwritten');
          break;
        default:
          actionDesc = t('bible.detailModal.actionDefaultEvent', { type: evt.type });
      }

      list.push({
        time: evt.createdAt
          ? new Date(evt.createdAt).toLocaleDateString(dateLocale)
          : t('bible.detailModal.timeNew'),
        actor: actorDesc,
        action: actionDesc,
        hash: '',
      });
    });
    return [...list].reverse();
  }

  if (variantRevisions) {
    variantRevisions.forEach((rev) => {
      if (rev.reviewStatus === 'CanonLocked') {
        list.push({
          time: rev.lockedAt
            ? new Date(rev.lockedAt).toLocaleDateString(dateLocale)
            : t('bible.detailModal.timeApproved'),
          actor: t('bible.detailModal.actorEditor'),
          action: t('bible.detailModal.actionLocked', {
            target: `${rev.stageName || entryName} (v${rev.versionNumber})`,
          }),
          hash: '',
        });
      }
      if (rev.reviewStatus === 'ConceptSubmitted') {
        list.push({
          time: rev.createdAt
            ? new Date(rev.createdAt).toLocaleDateString(dateLocale)
            : t('bible.detailModal.timeRecent'),
          actor: t('bible.detailModal.actorArtist'),
          action: t('bible.detailModal.actionConceptSubmittedVer', {
            version: rev.versionNumber,
          }),
          hash: '',
        });
      }
    });
  }
  if (list.length === 0) {
    list.push({
      time: entryCreatedAt
        ? new Date(entryCreatedAt).toLocaleDateString(dateLocale)
        : t('bible.detailModal.timeCreated'),
      actor: t('bible.detailModal.actorSystem'),
      action: t('bible.detailModal.actionInitialLog'),
      hash: '',
    });
  }
  return list;
}
