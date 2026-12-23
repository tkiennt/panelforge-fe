import { describe, expect, it } from 'vitest';

import { formatGenre } from './genreLabel';

describe('formatGenre', () => {
  it('dịch từng phần của thể loại ghép sang tiếng Việt', () => {
    expect(formatGenre('Drama / Strategy', 'vi')).toBe('Chính kịch / Mưu trí');
    expect(formatGenre('Slice of Life', 'vi')).toBe('Đời thường');
    expect(formatGenre('General', 'vi')).toBe('Tổng hợp');
  });

  it('dịch phần tiếng Việt sang tiếng Anh khi giao diện là EN', () => {
    expect(formatGenre('Kiếm Hiệp / Action', 'en')).toBe('Wuxia / Action');
    expect(formatGenre('Kiếm Hiệp / Action', 'vi')).toBe('Kiếm hiệp / Hành động');
  });

  it('giữ nguyên phần chưa có trong từ điển và bỏ qua giá trị rỗng', () => {
    expect(formatGenre('Cyberpunk / Fantasy', 'vi')).toBe('Cyberpunk / Kỳ ảo');
    expect(formatGenre(null, 'vi')).toBe('');
  });
});
