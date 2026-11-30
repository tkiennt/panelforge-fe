import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chapterEditionService } from './chapter-edition.service';
import axiosClient from '../api/axiosClient';

vi.mock('../api/axiosClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    defaults: { baseURL: 'https://example.com' },
  },
}));

// BE ReviewEditionAction: Approve = 1, RequestChange = 2 (ChapterEditionDtos.cs)
describe('chapterEditionService.reviewEdition', () => {
  beforeEach(() => {
    vi.mocked(axiosClient.post).mockReset();
    vi.mocked(axiosClient.post).mockResolvedValue({ data: {} });
  });

  it('Approve gửi action = 1', async () => {
    await chapterEditionService.reviewEdition('ch-12', 'en', { action: 'Approve' });
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/ch-12/editions/en/review', {
      action: 1,
      comment: undefined,
    });
  });

  it('RequestChange gửi action = 2 kèm nhận xét', async () => {
    await chapterEditionService.reviewEdition('ch-12', 'en', {
      action: 'RequestChange',
      comment: 'Bóng 2 chưa dịch',
    });
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/ch-12/editions/en/review', {
      action: 2,
      comment: 'Bóng 2 chưa dịch',
    });
  });
});
