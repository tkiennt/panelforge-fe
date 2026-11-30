/**
 * Gom mảng số trang thành chuỗi dải trang thu gọn: [1, 2, 3, 5, 7, 8, 9] -> "1–3, 5, 7–9"
 * Tự động lọc số không hợp lệ, loại bỏ trùng lặp và sắp xếp tăng dần.
 */
export function formatPageRanges(pages: (number | null | undefined)[]): string {
  const nums = Array.from(
    new Set(pages.filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0)),
  ).sort((a, b) => a - b);

  if (nums.length === 0) return '';

  const groups: string[] = [];
  let start = nums[0];
  let prev = nums[0];

  for (let i = 1; i <= nums.length; i++) {
    const curr = nums[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      groups.push(start === prev ? String(start) : `${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }

  return groups.join(', ');
}

export const ranges = formatPageRanges;
