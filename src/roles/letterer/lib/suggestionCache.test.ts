import { afterEach, describe, expect, it } from 'vitest';
import { loadSuggestions, saveSuggestions, SUGGESTION_MAX_AGE_MS } from './suggestionCache';

const scope = 'ch-1/en/p-1';
const key = 'pf.translationSuggestions.' + scope;
const now = 1_000_000_000;
const entry = (text: string, at = now, sourceText = 'Xin chào') => ({
  text,
  token: 't-' + text,
  at,
  sourceText,
});

describe('suggestionCache (LTD-18 giữ gợi ý qua lần tải lại)', () => {
  afterEach(() => sessionStorage.clear());

  it('lưu rồi nạp lại gợi ý theo trang', () => {
    saveSuggestions(scope, { a: entry('Hello') });
    expect(loadSuggestions(scope, () => 'Xin chào', now)).toEqual({ a: entry('Hello') });
    expect(loadSuggestions('ch-1/en/p-2', () => 'Xin chào', now)).toEqual({});
  });

  it('bỏ gợi ý quá hạn vé và gợi ý của bóng gốc đã đổi chữ', () => {
    saveSuggestions(scope, {
      old: entry('Old', now - SUGGESTION_MAX_AGE_MS),
      changed: entry('Changed', now, 'Chữ cũ'),
      ok: entry('Ok'),
    });
    expect(Object.keys(loadSuggestions(scope, () => 'Xin chào', now))).toEqual(['ok']);
    expect(Object.keys(JSON.parse(sessionStorage.getItem(key)!))).toEqual(['ok']);
  });

  it('dữ liệu hỏng hoặc trống thì xoá khỏi bộ nhớ', () => {
    sessionStorage.setItem(key, '{not json');
    expect(loadSuggestions(scope, () => 'Xin chào', now)).toEqual({});
    expect(sessionStorage.getItem(key)).toBeNull();
    saveSuggestions(scope, { a: entry('Hello') });
    saveSuggestions(scope, {});
    expect(sessionStorage.getItem(key)).toBeNull();
  });
});
