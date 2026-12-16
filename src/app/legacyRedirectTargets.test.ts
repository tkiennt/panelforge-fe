import { describe, expect, it } from 'vitest';
import {
  fromChapterManagement,
  fromChapterReader,
  fromEditorDesk,
  fromEditorStudioBoard,
  fromExport,
  fromProductionWorkspace,
  fromScrollReview,
  fromSeriesWorkBoard,
  fromSeriesReview,
  hasLegacyBibleParams,
  needsStudioHomeRedirect,
  toCanonicalBible,
  toStudioBoard,
  toStudioHome,
  type RedirectContext,
} from './legacyRedirectTargets';

const S = '/workspaces/ws-1';
const SS = `${S}/series/ser-1`;

const ctx = (role: string, query = '', chapterId?: string): RedirectContext => ({
  role,
  workspaceId: 'ws-1',
  seriesId: 'ser-1',
  chapterId,
  search: new URLSearchParams(query),
});

describe('legacy studio redirects', () => {
  it('sends legacy studio tabs straight to their own page in one hop', () => {
    expect(toStudioHome(ctx('PRODUCER', 'tab=members'))).toBe(`${S}/members`);
    expect(toStudioHome(ctx('PRODUCER', 'tab=schedule'))).toBe(`${S}/schedule?view=release`);
    expect(toStudioHome(ctx('EDITOR', 'tab=schedule'))).toBe(`${S}/schedule?view=release`);
    expect(toStudioHome(ctx('EDITOR', 'tab=automation&x=1'))).toBe(`${S}?x=1`);
    expect(toStudioHome(ctx('LETTERER'))).toBe(S);
    expect(toStudioHome(ctx('ARTIST', 'tab=series'))).toBe(`${S}?tab=series`);
  });

  it('CTR-03: /overview of every contributor role lands on the studio overview in one hop with its query', () => {
    for (const role of ['WRITER', 'ARTIST', 'LETTERER', 'MEMBER']) {
      const target = toStudioHome(ctx(role, 'chapter=c1&from=notif'));
      expect(target).toBe(`${S}?chapter=c1&from=notif`);
      // The studio index renders directly for that target: no second redirect.
      expect(needsStudioHomeRedirect(role, new URLSearchParams('chapter=c1&from=notif'))).toBe(
        false,
      );
    }
  });

  it('only redirects the studio home when a legacy tab needs it', () => {
    expect(needsStudioHomeRedirect('PRODUCER', new URLSearchParams())).toBe(false);
    expect(needsStudioHomeRedirect('PRODUCER', new URLSearchParams('tab=series'))).toBe(false);
    expect(needsStudioHomeRedirect('PRODUCER', new URLSearchParams('tab=audit'))).toBe(true);
    expect(needsStudioHomeRedirect('EDITOR', new URLSearchParams('tab=automation'))).toBe(true);
    expect(needsStudioHomeRedirect('LETTERER', new URLSearchParams())).toBe(false);
  });

  it('keeps every board filter when Producer opens the review queue', () => {
    expect(toStudioBoard(ctx('PRODUCER', 'series=ser-1&chapter=c1&stage=st&flags=overdue'))).toBe(
      `${S}/board?series=ser-1&chapter=c1&stage=st&flags=overdue`,
    );
  });
});

describe('legacy series redirects', () => {
  it('chapter management: each role lands on a screen its guard allows', () => {
    expect(fromChapterManagement(ctx('PRODUCER', 'page=3', 'c1'))).toBe(
      `${SS}/production?chapter=c1&page=3`,
    );
    expect(fromChapterManagement(ctx('LETTERER', '', 'c1'))).toBe(`${SS}/production?chapter=c1`);
    expect(fromChapterManagement(ctx('ARTIST', '', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=grid`,
    );
    expect(fromChapterManagement(ctx('WRITER', '', 'c1'))).toContain(`${SS}/script/editor`);
    expect(fromChapterManagement(ctx('PUBLISHER', '', 'c1'))).toBe(`${SS}/chapters/c1/publishing`);
  });

  it('series review goes to production once for production roles, to the own desk otherwise', () => {
    expect(fromSeriesReview(ctx('EDITOR', 'chapter=c1&tab=review', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=review`,
    );
    expect(fromSeriesReview(ctx('ARTIST', 'chapter=c1', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=grid`,
    );
  });

  it('production workspace: crew tab to the crew popup, anything else to the task grid tab', () => {
    expect(fromProductionWorkspace(ctx('PRODUCER', 'tab=crew'))).toBe(`${SS}/overview?crew=1`);
    expect(fromProductionWorkspace(ctx('EDITOR', 'chapterId=c1', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=grid`,
    );
  });

  it('chapter reader: Producer/Editor read tab, Writer own reader, Artist/Letterer read approved chapters', () => {
    expect(fromChapterReader(ctx('EDITOR', 'page=2', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=read&page=2`,
    );
    expect(fromChapterReader(ctx('WRITER', '', 'c1'))).toBe(`${SS}/writer/chapters/c1/reader`);
    expect(fromChapterReader(ctx('ARTIST', '', 'c1'))).toBe(`${SS}/read?chapterId=c1`);
    expect(fromChapterReader(ctx('LETTERER', ''))).toBe(`${SS}/read`);
  });

  it('scroll review keeps page and stage (stageId is accepted)', () => {
    expect(fromScrollReview(ctx('EDITOR', 'pageId=p7&stageId=st', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=review&pageId=p7&stage=st`,
    );
    expect(fromScrollReview(ctx('PRODUCER', 'pageId=p7&stage=st', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=read&pageId=p7&stage=st`,
    );
  });

  it('export: Producer post-production, Editor read tab, others series home', () => {
    expect(fromExport(ctx('PRODUCER', '', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=postproduction`,
    );
    expect(fromExport(ctx('EDITOR', '', 'c1'))).toBe(`${SS}/production?chapter=c1&tab=read`);
    expect(fromExport(ctx('WRITER', '', 'c1'))).toBe(`${SS}/overview`);
  });

  it('Editor task board: series board opens the read-only assign tab, studio board the review queue', () => {
    expect(fromSeriesWorkBoard(ctx('EDITOR', 'chapter=c1&flags=overdue', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=grid&flags=overdue`,
    );
    expect(fromEditorStudioBoard(ctx('EDITOR', ''))).toBe(`${S}/review-queue`);
    expect(fromEditorStudioBoard(ctx('EDITOR', 'series=ser-1&chapter=c1&st=review'))).toBe(
      `${SS}/production?chapter=c1&tab=grid&st=review`,
    );
  });

  it('editor desk: Editor review queue, Producer task board of the chapter', () => {
    expect(fromEditorDesk(ctx('EDITOR', '', 'c1'))).toBe(`${S}/review-queue?series=ser-1`);
    expect(fromEditorDesk(ctx('PRODUCER', '', 'c1'))).toBe(`${SS}/production?chapter=c1&tab=grid`);
  });

  it('series task board: Producer lands on the chapter Assignments tab, board filters kept', () => {
    expect(fromSeriesWorkBoard(ctx('PRODUCER', 'flags=overdue&stage=s1', 'c1'))).toBe(
      `${SS}/production?chapter=c1&tab=grid&flags=overdue`,
    );
    expect(fromSeriesWorkBoard(ctx('PRODUCER'))).toBe(`${SS}/production?tab=grid`);
    expect(fromSeriesWorkBoard(ctx('PRODUCER', 'st=review'))).toBe(
      `${SS}/production?tab=grid&st=review`,
    );
  });

  it('bible: entityId becomes entry, tab is dropped, cat/era/search are kept', () => {
    expect(toCanonicalBible(ctx('PRODUCER', 'tab=characters&entityId=e1&cat=loc&era=2'))).toBe(
      `${SS}/bible?cat=loc&era=2&entry=e1`,
    );
    expect(toCanonicalBible(ctx('EDITOR', 'tab=review&search=Aoi'))).toBe(`${SS}/bible?search=Aoi`);
  });

  it('keeps the requested revision when opening Bible from a work card', () => {
    expect(toCanonicalBible(ctx('EDITOR', 'entityId=e1&revisionId=r2'))).toBe(
      `${SS}/bible?entry=e1&rev=r2`,
    );
    expect(toCanonicalBible(ctx('EDITOR', 'entityId=e1&workbench=e1&revisionId=r2'))).toBe(
      `${SS}/bible?workbench=e1&revisionId=r2&entry=e1`,
    );
  });

  it('leaves work-cell workbench links alone so Editor/Producer land on the workbench (TASK-44.10)', () => {
    expect(hasLegacyBibleParams(new URLSearchParams('workbench=e1&revisionId=r2'))).toBe(false);
    expect(hasLegacyBibleParams(new URLSearchParams('workbench=e1'))).toBe(false);
    expect(hasLegacyBibleParams(new URLSearchParams('entityId=e1&revisionId=r2'))).toBe(true);
  });
});
