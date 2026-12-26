import type { BibleEntryDto } from '@/services/bible.service';
import type { VisualDeviationDto } from '@/types/pipeline';

export interface DesignSheetRef {
  id: string;
  versionNumber?: number | null;
  imageUrl?: string | null;
}

/** Ảnh và số phiên bản đang hiệu lực của từng mục Bible, để đối chiếu với phiên bản Vision đã dùng. */
export const toDesignSheets = (entries: ReadonlyArray<BibleEntryDto> = []): DesignSheetRef[] =>
  entries
    .filter((entry) => entry.isActive !== false)
    .map((entry) => ({
      id: entry.id,
      versionNumber: entry.effectiveRevision?.versionNumber,
      imageUrl:
        entry.effectiveRevision?.referenceImageUrl ||
        entry.referenceImageUrl ||
        entry.effectiveRevision?.conceptImageUrl,
    }));

/** Keep report URLs and use only the design version Vision checked. */
export function withDesignSheets(
  findings: VisualDeviationDto[],
  designs: ReadonlyArray<DesignSheetRef>,
): VisualDeviationDto[] {
  return findings.map((finding) => {
    if (finding.characterSheetImageUrl || finding.characterSheetVersion == null) return finding;
    const sheet = designs.find(
      (design) =>
        design.id === finding.characterId && design.versionNumber === finding.characterSheetVersion,
    );
    return sheet?.imageUrl ? { ...finding, characterSheetImageUrl: sheet.imageUrl } : finding;
  });
}
