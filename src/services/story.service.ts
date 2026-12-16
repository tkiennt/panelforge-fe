import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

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

const urls = API_ENDPOINTS.STORY;

export const storyService = {
  async outline(seriesId: string) {
    return (await axiosClient.get<StoryOutline>(urls.OUTLINE(seriesId))).data;
  },
  async linkGraph(seriesId: string) {
    return (await axiosClient.get<StoryLinkGraph>(urls.LINK_GRAPH(seriesId))).data;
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
  async close(seriesId: string, arcId: string, rowVersion: number) {
    return (await axiosClient.post<StoryArcDto>(urls.CLOSE(seriesId, arcId), { rowVersion })).data;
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
};
