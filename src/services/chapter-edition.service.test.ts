import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { chapterEditionService, EditionApiError } from './chapter-edition.service';

vi.mock('../api/axiosClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/axiosClient')>();
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

const post = vi.mocked(axiosClient.post);
const reject = (status: number, code: string) =>
  post.mockRejectedValueOnce({
    message: 'Request failed',
    response: { status, data: { code, error: 'Admin chưa đặt API cho loại việc AI này.' } },
  });

describe('chapterEditionService AI translation errors', () => {
  beforeEach(() => vi.resetAllMocks());

  it('maps AI_NOT_CONFIGURED to a bilingual "AI not ready, translate by hand" message', async () => {
    reject(503, 'AI_NOT_CONFIGURED');
    const err = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(err).toBeInstanceOf(EditionApiError);
    expect(err.status).toBe(503);
    expect(err.message).toMatch(/Dịch AI chưa sẵn sàng|AI translation isn't ready/);
    expect(err.message).not.toContain('Administrator');
  });

  it('maps AI_PROVIDERS_UNAVAILABLE to a retry-later message', async () => {
    reject(503, 'AI_PROVIDERS_UNAVAILABLE');
    const err = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(err.message).toMatch(/API dịch AI đang lỗi|AI translation API is failing/);
  });

  it('keeps the server message for other errors', async () => {
    post.mockRejectedValueOnce({
      message: 'x',
      response: { status: 429, data: { code: 'TRANSLATION_QUOTA_EXCEEDED', error: 'Hết hạn mức' } },
    });
    const err = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(err.message).toBe('Hết hạn mức');
  });
});
