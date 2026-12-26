/**
 * Tên thể loại hiển thị theo ngôn ngữ giao diện.
 *
 * Thể loại là chuỗi tự do do studio nhập (vd. "Drama / Strategy", "Kiếm Hiệp / Action"), dùng luôn
 * làm khoá lọc phía backend. Ở đây chỉ đổi phần hiển thị: tách theo "/", dịch từng phần đã biết,
 * phần lạ giữ nguyên. Giá trị gửi lên API vẫn là chuỗi gốc.
 */

const GENRE_TERMS: ReadonlyArray<{ en: string; vi: string }> = [
  { en: 'Action', vi: 'Hành động' },
  { en: 'Adventure', vi: 'Phiêu lưu' },
  { en: 'Comedy', vi: 'Hài hước' },
  { en: 'Drama', vi: 'Chính kịch' },
  { en: 'Fantasy', vi: 'Kỳ ảo' },
  { en: 'Food', vi: 'Ẩm thực' },
  { en: 'General', vi: 'Tổng hợp' },
  { en: 'Historical', vi: 'Lịch sử' },
  { en: 'Horror', vi: 'Kinh dị' },
  { en: 'Isekai', vi: 'Dị giới' },
  { en: 'Martial Arts', vi: 'Võ thuật' },
  { en: 'Mystery', vi: 'Bí ẩn' },
  { en: 'Romance', vi: 'Lãng mạn' },
  { en: 'School', vi: 'Học đường' },
  { en: 'Sci-Fi', vi: 'Khoa học viễn tưởng' },
  { en: 'Shonen', vi: 'Thiếu niên' },
  { en: 'Slice of Life', vi: 'Đời thường' },
  { en: 'Sports', vi: 'Thể thao' },
  { en: 'Strategy', vi: 'Mưu trí' },
  { en: 'Supernatural', vi: 'Siêu nhiên' },
  { en: 'Thriller', vi: 'Giật gân' },
  { en: 'Wuxia', vi: 'Kiếm hiệp' },
];

const fold = (value: string) => value.trim().toLocaleLowerCase('vi');

const BY_TERM = new Map<string, { en: string; vi: string }>();
for (const term of GENRE_TERMS) {
  BY_TERM.set(fold(term.en), term);
  BY_TERM.set(fold(term.vi), term);
}

/** Dịch tên thể loại sang `lang` ("vi" hoặc "en"); phần không có trong từ điển giữ nguyên. */
export function formatGenre(genre: string | null | undefined, lang: string): string {
  if (!genre) return '';
  const target = lang.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  return genre
    .split('/')
    .map((part) => BY_TERM.get(fold(part))?.[target] ?? part.trim())
    .filter(Boolean)
    .join(' / ');
}
