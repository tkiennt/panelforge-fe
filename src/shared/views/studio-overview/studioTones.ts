// Tông / kiểu screentone cố định theo id (không ngẫu nhiên để không đổi khi render lại)
export const TONE_COUNT = 8;

export const toneIndex = (key: string, mod: number) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % mod;
};

/**
 * Tông cho các studio của một người: xếp id rồi chia lần lượt 8 tông, nên tối đa 8 studio không
 * bao giờ trùng màu (băm id thì hay trùng). Màn chọn studio và menu chuyển studio dùng cùng danh
 * sách nên cùng màu; thứ tự sắp xếp trên màn hình không làm đổi màu.
 */
export const studioToneMap = (ids: string[]) =>
  new Map([...ids].sort().map((id, i) => [id, i % TONE_COUNT] as const));

/** Tên dài trên bìa screentone thì chữ nhỏ lại (CSS `.ws-tone-title[data-len]`) để không bị cắt. */
export const toneTitleLength = (title: string): 'long' | 'xlong' | undefined =>
  title.length > 28 ? 'xlong' : title.length > 16 ? 'long' : undefined;
