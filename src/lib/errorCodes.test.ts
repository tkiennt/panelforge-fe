import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en/errors.json';
import vi from '@/locales/vi/errors.json';

/** Mã trong ResultErrorCodes của Backend (PanelForge.Application/Common/Result.cs). */
const BACKEND_CODES = [
  'ACTIVE_ARTWORK_ON_REMOVED_PAGE',
  'AI_BLOCKED_TERMS',
  'AI_CHAPTER_NOT_STARTED',
  'AI_CHAPTER_NOT_SUBMITTED',
  'AI_CHAPTER_SUBMITTED',
  'AI_DISABLED',
  'AI_DRAFT_LIMIT',
  'AI_DRAFT_OUTDATED',
  'AI_INVALID_OUTPUT',
  'AI_NOT_CONFIGURED',
  'AI_PROMPT_BLOCKED',
  'AI_PROVIDERS_UNAVAILABLE',
  'AI_QUOTA_EXCEEDED',
  'AI_SHEET_LIMIT',
  'AI_SHEET_MISSING',
  'AI_TOKENS_EXHAUSTED',
  'AI_TRIES_EXHAUSTED',
  'AI_UNAVAILABLE',
  'ALREADY_OWNED',
  'BIBLE_GATE_BLOCKED',
  'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE',
  'CANON_LOCKED',
  'CHAPTER_PAGE_LIMIT',
  'CHAPTER_READ_ONLY',
  'CONFLICT',
  'EDITION_NOT_PUBLISHED',
  'EMAIL_DELIVERY_FAILED',
  'FILE_TOO_LARGE',
  'FORBIDDEN',
  'HASH_MISMATCH',
  'INSUFFICIENT_STUDIO_RESOURCES',
  'NOT_FOUND',
  'PAGE_APPROVED',
  'PAGE_AWAITING_REVIEW',
  'PATCH_BASE_REQUIRED',
  'PATCH_CHANGE_REQUEST_CLOSED',
  'PAYMENT_PROVIDER_UNAVAILABLE',
  'PERSONAL_WORKSPACE_EXISTS',
  'PRICE_CHANGED',
  'SCRIPT_FROZEN',
  'SCRIPT_MANIFEST_OUTDATED',
  'SCRIPT_VERSION_OUTDATED',
  'STALE_DATA',
  'STUDIO_LIMIT_REACHED',
  'SUBMISSION_CANVAS_CHANGED',
  'UNAUTHORIZED',
  'UNSAVED_SCRIPT_DRAFT',
  'VALIDATION_FAILED',
];
const BACKEND_FILE =
  '../../Backend/PanelForge_FA26SE251/src/PanelForge.Application/Common/Result.cs';

describe('mã lỗi Backend', () => {
  it.each(BACKEND_CODES)('%s có câu tiếng Việt và tiếng Anh', (code) => {
    expect((vi as Record<string, unknown>)[code]).toEqual(expect.any(String));
    expect((en as Record<string, unknown>)[code]).toEqual(expect.any(String));
  });

  // Chỉ chạy khi hai repo nằm cạnh nhau: báo ngay khi Backend thêm mã mà danh sách trên chưa có
  it.skipIf(!existsSync(BACKEND_FILE))('danh sách khớp với Backend', () => {
    const codes = [
      ...readFileSync(BACKEND_FILE, 'utf8').matchAll(/const string \w+ = "([A-Z_]+)"/g),
    ].map((m) => m[1]);
    expect(codes.sort()).toEqual([...BACKEND_CODES].sort());
  });
});
