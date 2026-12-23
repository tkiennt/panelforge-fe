import type { ScriptLineItem } from '@/shared/features/lettering/types';

const DEFAULT_VARIANT_NAMES = new Set(['mặc định', 'default']);

/** Biến thể nhân vật mặc định không cần nhãn riêng trên từng câu thoại. */
export const isDefaultVariant = (variant?: string | null): boolean =>
  !variant || DEFAULT_VARIANT_NAMES.has(variant.trim().toLowerCase());

export function lineKind(line: ScriptLineItem): 'sfx' | 'caption' | 'dialogue' | 'action' {
  const mode = (line.narrationMode || '').toLowerCase();
  if (mode.includes('sfx') || mode.includes('sound')) return 'sfx';
  if (mode.includes('caption') || mode.includes('narrat') || mode.includes('voice'))
    return 'caption';
  if (line.dialogueText) return 'dialogue';
  return 'action';
}

/** Mục Bible được nhắc tên trong các dòng kịch bản này. */
export function mentionedEntities<T extends { name: string }>(
  lines: ScriptLineItem[],
  entities: T[],
): T[] {
  const text = lines
    .flatMap((line) => [line.characterName, line.dialogueText, line.stageDirection])
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('vi');
  return entities.filter((entity) => text.includes(entity.name.toLocaleLowerCase('vi')));
}
