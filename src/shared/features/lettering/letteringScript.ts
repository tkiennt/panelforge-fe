import { classifyScriptLine } from '@/shared/utils/textStyle';
import { translate } from '@/lib/i18n';
import type { BalloonType } from './useLetteringBalloons';
import type { ScriptLineItem } from './types';
import type { PageDto } from '@/services/page.service';
import type { ElementSnapshotDto } from '@/services/element.service';

export const isOnScriptPage = (
  line: Pick<ScriptLineItem, 'pageId' | 'pageNumber'>,
  page: Pick<PageDto, 'id' | 'pageNumber'>,
) => (line.pageId ? line.pageId === page.id : line.pageNumber === page.pageNumber);

export function pageLetteringProgress(
  page: Pick<PageDto, 'id' | 'pageNumber'>,
  scriptLines: readonly ScriptLineItem[],
  elements: readonly ElementSnapshotDto[],
) {
  const lines = scriptLines.filter(
    (line) => isOnScriptPage(line, page) && suggestBalloonType(line).letterable,
  );
  const placedIds = new Set(
    elements.filter((element) => !element.isRemoved).map((element) => element.scriptLineId),
  );
  return { lines, placedIds, placed: lines.filter((line) => placedIds.has(line.id)).length };
}

const BALLOON_TYPES: BalloonType[] = [
  'SPEECH_BALLOON',
  'THOUGHT_BALLOON',
  'NARRATION_BOX',
  'SOUND_EFFECT',
];

export const isBalloonType = (type: string): type is BalloonType =>
  BALLOON_TYPES.includes(type as BalloonType);

export const BALLOON_TYPE_LABELS: Record<string, string> = {
  get SPEECH_BALLOON() {
    return translate('artist.balloonTypes.speech');
  },
  get THOUGHT_BALLOON() {
    return translate('artist.balloonTypes.thought');
  },
  get NARRATION_BOX() {
    return translate('artist.balloonTypes.narration');
  },
  get SOUND_EFFECT() {
    return translate('artist.balloonTypes.sfx');
  },
};

/** Loại bóng gợi ý cho một dòng kịch bản (script đã biết dòng nào là thoại / suy nghĩ / dẫn truyện / SFX). */
export function suggestBalloonType(line: ScriptLineItem): {
  type: BalloonType;
  letterable: boolean;
  text: string;
} {
  const c = classifyScriptLine({
    dialogueText: line.dialogueText,
    stageDirection: line.stageDirection,
    speakerName: line.characterName,
    narrationMode: line.narrationMode,
    kind: line.kind,
    text: line.text,
  });
  const type = isBalloonType(c.suggestedElementType) ? c.suggestedElementType : 'SPEECH_BALLOON';
  return { type, letterable: c.isLetterable, text: c.cleanText };
}
