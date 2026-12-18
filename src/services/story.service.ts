import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

import type { AiSuggestionDto } from './aiAgents.service';

export interface ChapterSummaryDto {
  chapterId: string;
  scriptVersionId: string;
  text: string;
  source: 'Manual' | 'AiAccepted';
  isStale: boolean;
  updatedBy: string;
  updatedAt: string;
  rowVersion: number;
}

export interface StoryArcDto {
  id: string;
  title: string;
  order: number;
  goal: string | null;
  status: 'Planned' | 'Active' | 'Closed';
  reopenReason: string | null;
  rowVersion: number;
  chapterIds: string[];
}

export interface StoryChapterDto {
  id: string;
  summary?: ChapterSummaryDto | null;
  chapterNumber: number;
  title: string | null;
  status: string;
  scriptStatus: 'Draft' | 'InReview' | 'Frozen';
  inStoryOrder: number | null;
  storyTimeLabel: string | null;
  arcIds: string[];
  rowVersion: number;
}

interface StoryOutline {
  seriesId: string;
  arcs: StoryArcDto[];
  chapters: StoryChapterDto[];
}

export type BeatKind = 'Setup' | 'Hint' | 'Escalate' | 'Payoff' | 'RedHerring';
/** Spec V3 §7.4 beat letters. */
export const beatLetter: Record<BeatKind, string> = {
  Setup: 'S',
  Hint: 'H',
  Escalate: 'E',
  Payoff: 'P',
  RedHerring: 'R',
};

export type ThreadKind = 'Foreshadowing' | 'Mystery' | 'Promise' | 'Subplot' | 'Relationship';
export type ThreadStatus = 'Open' | 'Resolved' | 'Abandoned';

export interface StoryLinkGraph {
  seriesId: string;
  arcs: Pick<StoryArcDto, 'id' | 'title' | 'order' | 'status' | 'chapterIds'>[];
  chapters: Pick<
    StoryChapterDto,
    'id' | 'chapterNumber' | 'title' | 'status' | 'scriptStatus' | 'arcIds'
  >[];
  threads: {
    id: string;
    title: string;
    kind: ThreadKind;
    status: ThreadStatus;
    plannedPayoffChapter: number | null;
    beats: { beatKind: BeatKind; chapterId: string }[];
    bibleEntryIds: string[];
  }[];
  bibleEntries: {
    id: string;
    name: string;
    category: string;
    canonStatus: string;
    threadIds: string[];
    chapterIds: string[];
  }[];
}

export interface PlotBeatDto {
  id: string;
  beatKind: BeatKind;
  chapterId: string;
  chapterNumber: number;
  scriptLineId: string | null;
  lineOrder: number | null;
  narrationMode: string | null;
  quotedText: string | null;
  isLineDeleted: boolean;
  isRetracted: boolean;
  createdBy: string;
  createdAt: string;
  retractedAt: string | null;
  retractedBy: string | null;
  retractedReason: string | null;
}

export interface PlotThreadDto {
  id: string;
  title: string;
  kind: ThreadKind;
  status: ThreadStatus;
  openedInChapterId: string;
  plannedPayoffChapter: number | null;
  resolvedInChapterId: string | null;
  ownerUserId: string;
  abandonReason: string | null;
  reopenReason: string | null;
  rowVersion: number;
  beats: PlotBeatDto[];
  entries: { bibleEntryId: string; name: string; category: string }[];
}

export interface StoryWarning {
  code: string;
  message: string;
}

interface ThreadChange {
  thread: PlotThreadDto;
  warnings: StoryWarning[];
}

export interface DueThread {
  threadId: string;
  title: string;
  kind: ThreadKind;
  plannedPayoffChapter: number;
  rowVersion: number;
}

export type ArcThreadResolution =
  | { threadId: string; action: 'attachPayoff'; payoff: { chapterId: string } }
  | { threadId: string; action: 'movePayoff'; newPlannedPayoffChapter: number }
  | { threadId: string; action: 'abandon'; reason: string };

export interface StoryboardLine {
  scriptLineId: string | null;
  lineOrder: number;
  type: string;
  characterName: string | null;
  text: string;
  narrationMode: string | null;
  bibleLinks: { bibleEntryId: string; surfaceText: string }[];
}

export interface StoryboardBeat {
  beatId: string;
  threadId: string;
  threadTitle: string;
  threadKind: ThreadKind;
  beatKind: BeatKind;
  scriptLineId: string | null;
  quotedText: string | null;
  isRetracted: boolean;
}

export interface StoryboardPanel {
  panelId: string | null;
  panelNumber: number;
  readingOrder: number | null;
  direction: string | null;
  lines: StoryboardLine[];
  bibleEntries: {
    id: string;
    name: string;
    category: string;
    canonStatus: string;
    lineIds: string[];
  }[];
  beats: StoryboardBeat[];
}

/** GET chapters/{id}/storyboard: the script version the caller may see, laid out page by panel. */
export interface ChapterStoryboard {
  chapter: {
    id: string;
    chapterNumber: number;
    title: string | null;
    scriptStatus: StoryChapterDto['scriptStatus'];
    /** Null when the Writer sees the live script. */
    versionShown: { id: string; number: number } | null;
  };
  pages: { pageNumber: number; panels: StoryboardPanel[] }[];
  unplacedLines: StoryboardLine[];
  chapterBeats: StoryboardBeat[];
  threads: { id: string; title: string; kind: ThreadKind; status: ThreadStatus }[];
}

/** A beat anchored to a saved script line; the quote must be part of the line text (B1, B2). */
export interface BeatAnchor {
  chapterId: string;
  scriptLineId?: string;
  quotedText?: string;
}

export type StoryFactPredicate = 'At' | 'Status' | 'Knows' | 'Has' | 'RelatesTo';
export type StoryFactStatus = 'Alive' | 'Dead' | 'Injured' | 'Missing' | 'Available';
export interface StoryFactInput {
  subjectEntryId: string;
  predicate: StoryFactPredicate;
  objectEntryId: string | null;
  value: string | null;
  fromChapter: number;
  toChapter: number | null;
}
export interface StoryFactDto extends StoryFactInput {
  id: string;
  seriesId: string;
  source: 'Manual' | 'Migrated';
  createdBy: string;
  updatedBy: string;
  updatedAt: string;
  rowVersion: number;
}

export type StoryTargetType = 'Arc' | 'Thread' | 'Fact' | 'Summary' | 'Chapter';

export interface StoryRevisionDto {
  id: string;
  seriesId: string;
  targetType: StoryTargetType;
  targetId: string;
  snapshotJson: string;
  changedBy: string;
  changedAt: string;
  reason: string | null;
  revertOfRevisionId: string | null;
}

export interface StoryCommentDto {
  id: string;
  seriesId: string;
  targetType: StoryTargetType;
  targetId: string;
  parentCommentId: string | null;
  body: string;
  authorId: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

const urls = API_ENDPOINTS.STORY;

export const storyService = {
  async listFacts(seriesId: string, params?: { subjectEntryId?: string; atChapter?: number }) {
    return (await axiosClient.get<StoryFactDto[]>(urls.FACTS(seriesId), { params })).data;
  },
  async createFact(seriesId: string, body: StoryFactInput) {
    return (await axiosClient.post<StoryFactDto>(urls.FACTS(seriesId), body)).data;
  },
  async updateFact(seriesId: string, id: string, body: StoryFactInput & { rowVersion: number }) {
    return (await axiosClient.put<StoryFactDto>(urls.FACT(seriesId, id), body)).data;
  },
  async endFact(seriesId: string, id: string, toChapter: number, rowVersion: number) {
    return (
      await axiosClient.post<StoryFactDto>(urls.END_FACT(seriesId, id), { toChapter, rowVersion })
    ).data;
  },
  async deleteFact(seriesId: string, id: string, rowVersion: number) {
    await axiosClient.delete(urls.FACT(seriesId, id), { params: { rowVersion } });
  },
  async outline(seriesId: string) {
    return (await axiosClient.get<StoryOutline>(urls.OUTLINE(seriesId))).data;
  },
  async saveChapterSummary(
    seriesId: string,
    chapterId: string,
    payload: {
      text: string;
      source?: ChapterSummaryDto['source'];
      suggestionId?: string;
      rowVersion?: number;
    },
  ) {
    return (await axiosClient.put<ChapterSummaryDto>(urls.SUMMARY(seriesId, chapterId), payload))
      .data;
  },
  async draftChapterSummary(seriesId: string, chapterId: string) {
    return (await axiosClient.post<AiSuggestionDto>(urls.SUMMARY(seriesId, chapterId) + '/draft'))
      .data;
  },
  async linkGraph(seriesId: string) {
    return (await axiosClient.get<StoryLinkGraph>(urls.LINK_GRAPH(seriesId))).data;
  },
  async storyboard(chapterId: string) {
    return (await axiosClient.get<ChapterStoryboard>(API_ENDPOINTS.CHAPTERS.STORYBOARD(chapterId)))
      .data;
  },
  async create(seriesId: string, payload: { title: string; goal?: string }) {
    return (await axiosClient.post<StoryArcDto>(urls.ARCS(seriesId), payload)).data;
  },
  async edit(
    seriesId: string,
    arcId: string,
    payload: Pick<StoryArcDto, 'title' | 'goal' | 'rowVersion'>,
  ) {
    return (await axiosClient.put<StoryArcDto>(urls.ARC(seriesId, arcId), payload)).data;
  },
  async reorder(seriesId: string, arcs: { arcId: string; rowVersion: number }[]) {
    return (await axiosClient.put<StoryArcDto[]>(urls.ORDER(seriesId), { arcs })).data;
  },
  async close(
    seriesId: string,
    arcId: string,
    rowVersion: number,
    resolutions?: ArcThreadResolution[],
  ) {
    return (
      await axiosClient.post<StoryArcDto & { warnings: StoryWarning[] }>(
        urls.CLOSE(seriesId, arcId),
        { rowVersion, resolutions },
      )
    ).data;
  },
  async reopen(seriesId: string, arcId: string, reason: string, rowVersion: number) {
    return (
      await axiosClient.post<StoryArcDto>(urls.REOPEN(seriesId, arcId), { reason, rowVersion })
    ).data;
  },
  async assign(seriesId: string, chapterId: string, arcIds: string[], rowVersion: number) {
    return (
      await axiosClient.put<StoryChapterDto>(urls.CHAPTER_ARCS(seriesId, chapterId), {
        arcIds,
        rowVersion,
      })
    ).data;
  },
  async setTime(
    seriesId: string,
    chapterId: string,
    payload: Pick<StoryChapterDto, 'inStoryOrder' | 'storyTimeLabel' | 'rowVersion'>,
  ) {
    return (await axiosClient.put<StoryChapterDto>(urls.STORY_TIME(seriesId, chapterId), payload))
      .data;
  },
  async threads(seriesId: string) {
    return (await axiosClient.get<PlotThreadDto[]>(urls.THREADS(seriesId))).data;
  },
  async createThread(
    seriesId: string,
    payload: {
      title: string;
      kind: ThreadKind;
      setup: BeatAnchor;
      plannedPayoffChapter?: number;
    },
  ) {
    return (await axiosClient.post<ThreadChange>(urls.THREADS(seriesId), payload)).data;
  },
  async editThread(
    seriesId: string,
    threadId: string,
    payload: { title: string; kind: ThreadKind; rowVersion: number },
  ) {
    return (await axiosClient.put<ThreadChange>(urls.THREAD(seriesId, threadId), payload)).data;
  },
  async addBeat(
    seriesId: string,
    threadId: string,
    payload: BeatAnchor & { beatKind: BeatKind; rowVersion: number },
  ) {
    return (await axiosClient.post<ThreadChange>(urls.THREAD(seriesId, threadId, 'beats'), payload))
      .data;
  },
  async retractBeat(
    seriesId: string,
    threadId: string,
    beatId: string,
    reason: string,
    rowVersion: number,
  ) {
    return (
      await axiosClient.post<ThreadChange>(
        urls.THREAD(seriesId, threadId, `beats/${beatId}/retract`),
        { reason, rowVersion },
      )
    ).data;
  },
  /** POST threads/{id}/abandon or /reopen, both take a reason. */
  async setThreadStatus(
    seriesId: string,
    threadId: string,
    action: 'abandon' | 'reopen',
    reason: string,
    rowVersion: number,
  ) {
    return (
      await axiosClient.post<ThreadChange>(urls.THREAD(seriesId, threadId, action), {
        reason,
        rowVersion,
      })
    ).data;
  },
  async setPlannedPayoff(
    seriesId: string,
    threadId: string,
    plannedPayoffChapter: number | null,
    rowVersion: number,
  ) {
    return (
      await axiosClient.put<ThreadChange>(urls.THREAD(seriesId, threadId, 'planned-payoff'), {
        plannedPayoffChapter,
        rowVersion,
      })
    ).data;
  },
  async linkEntry(seriesId: string, threadId: string, bibleEntryId: string, linked: boolean) {
    const url = urls.THREAD(seriesId, threadId, `entries/${bibleEntryId}`);
    return (
      await (linked ? axiosClient.put<ThreadChange>(url) : axiosClient.delete<ThreadChange>(url))
    ).data;
  },
  async listRevisions(seriesId: string, targetType: StoryTargetType, targetId: string) {
    return (
      await axiosClient.get<StoryRevisionDto[]>(urls.REVISIONS(seriesId), {
        params: { targetType, targetId },
      })
    ).data;
  },
  async revertRevision(seriesId: string, revisionId: string, rowVersion: number) {
    return (
      await axiosClient.post<StoryRevisionDto>(urls.REVERT_REVISION(seriesId, revisionId), {
        rowVersion,
      })
    ).data;
  },
  async listComments(seriesId: string, targetType: StoryTargetType, targetId: string) {
    return (
      await axiosClient.get<StoryCommentDto[]>(urls.COMMENTS(seriesId), {
        params: { targetType, targetId },
      })
    ).data;
  },
  async addComment(
    seriesId: string,
    payload: { targetType: StoryTargetType; targetId: string; body: string },
  ) {
    return (await axiosClient.post<StoryCommentDto>(urls.COMMENTS(seriesId), payload)).data;
  },
  async replyComment(seriesId: string, commentId: string, body: string) {
    return (
      await axiosClient.post<StoryCommentDto>(urls.COMMENT_REPLIES(seriesId, commentId), { body })
    ).data;
  },
  async resolveComment(seriesId: string, commentId: string) {
    return (await axiosClient.post<StoryCommentDto>(urls.COMMENT_RESOLVE(seriesId, commentId)))
      .data;
  },
};
