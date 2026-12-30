// src/services/scriptLine.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import type { ScriptLineSfxHint } from './chapter.service';
import { getServiceErrorMessage } from '@/lib/api-error';

export type NarrationMode =
  'Present' | 'Flashback' | 'Dream' | 'Imagination' | 'Lie' | 'Rumor' | 'UnreliableNarrator';

export enum ScriptLineKind {
  Action = 1,
  Dialogue = 2,
  Thought = 3,
  Narration = 4,
  Sfx = 5,
}

/** Một dòng kịch bản của chương (GET /api/chapters/{chapterId}/script-lines); page/panel null khi dòng chưa neo. */
export interface ChapterScriptLineDto {
  id: string;
  lineOrder: number;
  dialogueText?: string | null;
  stageDirection?: string | null;
  panelId?: string | null;
  bibleEntryIds?: string[];
  narrationMode?: NarrationMode;
  kind?: ScriptLineKind | number | string;
  speakerLabel?: string | null;
  text?: string | null;
  pageId?: string | null;
  pageNumber?: number | null;
  panelNumber?: number | null;
  sfx?: ScriptLineSfxHint | null;
}

export interface ScriptLineRefInput {
  surfaceText: string;
  bibleEntryId?: string | null;
  newDraft?: {
    name: string;
    category?: import('./bible.service').BibleCategory;
  } | null;
}

export const SCRIPT_WORKING_COPY_CHANGED_EVENT = 'panelforge:script-working-copy-changed';

export interface ScriptWorkingCopyChangedDetail {
  chapterId: string;
  source: 'restore' | 'ai-accept';
  kind?: string;
}

function extractError(error: any, defaultMsg: string): any {
  const message = getServiceErrorMessage(error, defaultMsg);
  const err: any = new Error(message);
  err.code =
    error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
  err.status = error.response?.status;
  return err;
}

export const scriptLineService = {
  async getChapterScriptLines(chapterId: string): Promise<ChapterScriptLineDto[]> {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/script-lines`);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.scriptLine.getChapterLinesFailed'));
    }
  },
};

export interface ScriptLineBibleLinkDto {
  id: string;
  scriptLineId: string;
  bibleEntryId: string;
  rawMentionText?: string | null;
  resolvedRevisionId?: string | null;
  entryName: string;
  category: string;
  isStub: boolean;
  stageName?: string | null;
  referenceImageUrl?: string | null;
  createdAt: string;
}
