import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

export type ScriptPoolTier = 'Ready' | 'WaitingBible' | 'NeedsWriter';
export type ScriptPoolCheckCode =
  'SCRIPT_HASH_SYNCED' | 'MANIFEST_IN_SYNC' | 'CHAPTER_PAGES_READY' | 'BIBLE_CANON_LOCKED';
export type Gate1WarningCode =
  'CREW_MISSING_ARTIST_OR_LETTERER' | 'OPEN_SCRIPT_COMMENTS' | 'PAGE_COUNT_OFF_TARGET';

export interface ScriptPoolChapterDto {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  arcs: { id: string; title: string }[];
  submittedAt: string | null;
  lastSubmittedVersionId: string | null;
  lastSubmittedVersionNumber: number | null;
  openCommentCount: number;
  bibleLocked: number;
  bibleTotal: number;
  tier: ScriptPoolTier;
  failedChecks: { code: ScriptPoolCheckCode; reason: string }[];
  outOfOrderChapterNumbers: number[];
  pageCount: number;
  targetPageCount: number | null;
  pageCountOffTarget: boolean;
  gate1Warnings: { code: Gate1WarningCode; message: string }[];
}

export interface ScriptPoolDto {
  seriesId: string;
  reminderDays: number;
  crewMissingArtist: boolean;
  crewMissingLetterer: boolean;
  chapters: ScriptPoolChapterDto[];
  outsidePool:
    | {
        chapterId: string;
        chapterNumber: number;
        title: string | null;
        scriptStatus: 'Draft' | 'InReview' | 'Frozen';
      }[]
    | null;
}

const urls = API_ENDPOINTS.SCRIPT_POOL;

export const scriptPoolService = {
  async get(seriesId: string) {
    return (await axiosClient.get<ScriptPoolDto>(urls.BASE(seriesId))).data;
  },
  async setReminderDays(seriesId: string, days: number) {
    return (await axiosClient.put<{ days: number }>(urls.REMINDER_DAYS(seriesId), { days })).data;
  },
};
