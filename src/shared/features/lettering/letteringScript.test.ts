import { expect, it } from 'vitest';
import type { ElementSnapshotDto } from '@/services/element.service';
import { pageLetteringProgress, suggestBalloonType } from './letteringScript';

it('counts only unique, present balloons linked to lines on the displayed page', () => {
  const lines = [
    { id: 'page2-line', pageId: 'page2', pageNumber: 2, dialogueText: 'Trang hai' },
    { id: 'page3-line', pageId: 'page3', pageNumber: 3, dialogueText: 'Trang ba' },
  ];
  const element = (id: string, scriptLineId: string, isRemoved = false) =>
    ({ elementId: id, scriptLineId, isRemoved }) as ElementSnapshotDto;
  const elements = [element('misplaced', 'page3-line'), element('removed', 'page2-line', true)];
  const page = { id: 'page2', pageNumber: 2 };
  expect(pageLetteringProgress(page, lines, elements)).toMatchObject({
    lines: [lines[0]],
    placed: 0,
  });
  expect(
    pageLetteringProgress(page, lines, [
      ...elements,
      element('valid', 'page2-line'),
      element('duplicate', 'page2-line'),
    ]).placed,
  ).toBe(1);
});

it('letters only script dialogue and SFX; action and narration lines stay hidden', () => {
  const lines = [
    { id: 'sfx-num', pageNumber: 1, kind: 5, stageDirection: 'BÙM' },
    { id: 'sfx-str', pageNumber: 1, kind: 'Sfx', text: 'RẮC' },
    { id: 'nar', pageNumber: 1, kind: 4, stageDirection: 'Ba năm sau...' },
    { id: 'act', pageNumber: 1, kind: 'Action', stageDirection: 'Kai chạy.' },
  ];
  expect(suggestBalloonType(lines[0])).toEqual({
    type: 'SOUND_EFFECT',
    letterable: true,
    text: 'BÙM',
  });
  expect(suggestBalloonType(lines[1])).toEqual({
    type: 'SOUND_EFFECT',
    letterable: true,
    text: 'RẮC',
  });
  expect(suggestBalloonType(lines[2]).letterable).toBe(false);
  expect(suggestBalloonType(lines[3]).letterable).toBe(false);
  expect(
    pageLetteringProgress({ id: 'p1', pageNumber: 1 }, lines, []).lines.map((l) => l.id),
  ).toEqual(['sfx-num', 'sfx-str']);
});
