import type { BibleEntryDto, BibleEntryRevisionDto } from '@/services/bible.service';
import { parseBibleDetails } from './bibleSpec';

export function getBibleRevisionPreview(
  entry: BibleEntryDto,
  revision?: BibleEntryRevisionDto | null,
) {
  let snapshot: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(revision?.snapshotJson || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      snapshot = parsed as Record<string, unknown>;
    }
  } catch {
    // Legacy revisions can have an empty or unreadable snapshot.
  }

  const useEntry =
    !revision || (entry.effectiveRevision ?? entry.pendingReviewRevision)?.id === revision.id;
  const detailsJson = snapshot.DetailsJson ?? snapshot.detailsJson;
  const revisionDetails = parseBibleDetails(
    typeof detailsJson === 'string' ? detailsJson : null,
    snapshot,
  );
  const entryDetails = useEntry ? parseBibleDetails(entry.detailsJson) : undefined;
  const description = snapshot.Description ?? snapshot.description;
  const image =
    snapshot.ConceptImageUrl ||
    snapshot.conceptImageUrl ||
    snapshot.ReferenceImageUrl ||
    snapshot.referenceImageUrl;

  return {
    description: typeof description === 'string' ? description : useEntry ? entry.description : '',
    age: revision?.age ?? (revisionDetails.age || entryDetails?.age),
    artistNotes:
      revision?.artistNotes ?? (revisionDetails.artistNotes || entryDetails?.artistNotes),
    imageUrl:
      revision?.conceptImageUrl ||
      revision?.referenceImageUrl ||
      (typeof image === 'string' ? image : null) ||
      (useEntry ? entry.referenceImageUrl : null),
  };
}
