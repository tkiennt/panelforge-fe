import type { ScriptLineSfxHint } from '@/services/chapter.service';

export interface ScriptLineItem {
  id: string;
  pageId?: string;
  panelNumber?: number;
  pageNumber?: number;
  sceneId?: string;
  sceneNumber?: number;
  sceneTitle?: string;
  sceneSlugline?: string;
  speakerCharacterId?: string | null;
  speakerLabel?: string | null;
  characterName?: string;
  characterColor?: string;
  characterAvatarUrl?: string;
  /** Biến thể tạo hình đang dùng ở chương/panel (BR-15), vd "Lúc nhỏ". */
  characterVariant?: string;
  dialogueText?: string;
  stageDirection?: string;
  narrationMode?: string;
  kind?: string | number | null;
  text?: string | null;
  panelId?: string;
  lineOrder?: number;
  /** Gợi ý font và bậc cỡ của Writer trên dòng SFX (TASK-14.11). */
  sfx?: ScriptLineSfxHint | null;
}

export interface ChapterPanelRef {
  id: string;
  pageNumber?: number;
  panelNumber?: number;
  direction?: string | null;
  pageId?: string;
}
