import { expect, it } from 'vitest';
import type { ElementSnapshotDto } from '@/services/element.service';
import { pageLetteringProgress } from './letteringScript';

it('counts only unique, present balloons linked to lines on the displayed page', () => {
  const lines = [
    { id: 'page2-line', pageId: 'page2', pageNumber: 2, dialogueText: 'Trang hai' },
    { id: 'page3-line', pageId: 'page3', pageNumber: 3, dialogueText: 'Trang ba' },
  ];
  const element = (id: string, scriptLineId: string, isRemoved = false) =>
    ({ elementId: id, scriptLineId, isRemoved }) as ElementSnapshotDto;
  const elements = [element('misplaced', 'page3-line'), element('removed', 'page2-line', true)];
  const page = { id: 'page2', pageNumber: 2 };
  expect(pageLetteringProgress(page, lines, elements)).toMatchObject({ lines: [lines[0]], placed: 0 });
  expect(pageLetteringProgress(page, lines, [
    ...elements, element('valid', 'page2-line'), element('duplicate', 'page2-line'),
  ]).placed).toBe(1);
});
