import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { scriptLineService } from './scriptLine.service';

vi.mock('../api/axiosClient', () => ({
  default: {
    get: vi.fn(),
  },
}));

describe('scriptLineService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getChapterScriptLines calls GET /chapters/{id}/script-lines', async () => {
    const lines = [
      {
        id: 'l1',
        lineOrder: 1,
        dialogueText: 'Hello',
        stageDirection: null,
        panelId: 'p1',
        bibleEntryIds: ['b1'],
        narrationMode: 'Present',
        kind: 'Dialogue',
        speakerLabel: 'AN',
        text: 'Hello',
        pageId: 'pg1',
        pageNumber: 1,
        panelNumber: 2,
      },
    ];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: lines });

    const res = await scriptLineService.getChapterScriptLines('c1');
    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/c1/script-lines');
    expect(res).toEqual(lines);
  });

  it('keeps BE error message and status on failure', async () => {
    vi.mocked(axiosClient.get).mockRejectedValueOnce({
      response: { status: 403, data: { error: 'Forbidden' } },
    });
    await expect(scriptLineService.getChapterScriptLines('c1')).rejects.toMatchObject({
      message: 'Forbidden',
      status: 403,
    });
  });
});
