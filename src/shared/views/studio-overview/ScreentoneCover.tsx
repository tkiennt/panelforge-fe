import React from 'react';
import '../workspaceShelf.css';

// Tông / kiểu screentone cố định theo id (không ngẫu nhiên để không đổi khi render lại)
const toneIndex = (key: string, mod: number) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % mod;
};

/**
 * Bìa khi bộ truyện chưa có ảnh: nền screentone kiểu manga + tên truyện như logo tựa truyện.
 * Tên vẽ từ data-title nên phần bìa chỉ để trang trí; tên thật nằm ở tiêu đề của thẻ.
 */
export const ScreentoneCover: React.FC<{ id: string; title: string; testId?: string }> = ({
  id,
  title,
  testId = 'screentone-cover',
}) => (
  <div
    className={`ws-tone-art ws-tone-art-portrait ws-tone-${toneIndex(id, 6)} ws-pattern-${toneIndex(`${id}#pattern`, 4)}`}
    data-testid={testId}
    aria-hidden='true'
  >
    <span className='ws-tone-title' data-title={title} />
  </div>
);

/**
 * Ô vuông nhỏ của studio (menu chuyển studio): cùng tông/hoa văn với thẻ ở màn chọn studio,
 * chữ cái đầu của tên studio làm "logo".
 */
export const StudioToneThumb: React.FC<{ id: string; name: string }> = ({ id, name }) => {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join('') || '?';
  return (
    <div
      className={`ws-tone-art ws-tone-art-thumb ws-tone-${toneIndex(id, 6)} ws-pattern-${toneIndex(`${id}#pattern`, 6) % 4}`}
      data-testid={`studio-tone-thumb-${id}`}
      aria-hidden='true'
    >
      <span className='ws-tone-title' data-title={initials} />
    </div>
  );
};
