import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { chapterEditionService, EditionApiError } from './chapter-edition.service';

vi.mock('../api/axiosClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/axiosClient')>();
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

const post = vi.mocked(axiosClient.post);
const reject = (status: number, code: string, error = 'Admin chưa đặt API cho loại việc AI này.') =>
  post.mockRejectedValueOnce({
    message: 'Request failed',
    response: { status, data: { code, error } },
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
    expect(err.message).toMatch(/AI chưa sẵn sàng|AI isn't ready/);
    expect(err.message).not.toContain('Administrator');
  });

  it('maps AI_PROVIDERS_UNAVAILABLE to a retry-later message', async () => {
    reject(503, 'AI_PROVIDERS_UNAVAILABLE');
    const err = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(err.message).toMatch(/API AI đang lỗi|The AI API is failing/);
  });

  it('maps AI_QUOTA_EXCEEDED and AI_DISABLED to shared AI error messages', async () => {
    reject(429, 'AI_QUOTA_EXCEEDED', 'Studio đã hết token AI.');
    const quotaErr = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(quotaErr.message).toMatch(/hết token AI|out of AI tokens/);

    reject(403, 'AI_DISABLED');
    const disabledErr = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(disabledErr.message).toMatch(/tắt AI cho Series này|turned AI off for this series/);
  });

  it('keeps the server message for other errors', async () => {
    post.mockRejectedValueOnce({
      message: 'x',
      response: { status: 500, data: { code: 'OTHER_ERROR', error: 'Lỗi máy chủ' } },
    });
    const err = await chapterEditionService
      .requestTranslationBatch('c1', 'en', 'p1', ['e1'])
      .catch((e) => e);
    expect(err.message).toBe('Lỗi máy chủ');
  });
});
