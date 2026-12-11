import { describe, it, expect } from 'vitest';
import { displayStageName } from './stageName';

const t = (key: string) => `[${key}]`;

describe('displayStageName', () => {
  it('translates only the system default stage names', () => {
    expect(displayStageName('Pencil', t)).toBe('[common.stageNames.pencil]');
    expect(displayStageName(' review ', t)).toBe('[common.stageNames.review]');
    expect(displayStageName('Lettering', t)).toBe('[common.stageNames.letter]');
  });

  it('keeps custom names typed by the Producer', () => {
    expect(displayStageName('Pencil nền', t)).toBe('Pencil nền');
    expect(displayStageName('Tô bóng', t)).toBe('Tô bóng');
    expect(displayStageName(null, t)).toBe('');
  });
});
