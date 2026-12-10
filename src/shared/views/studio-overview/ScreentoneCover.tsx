import React from 'react';
import '../workspaceShelf.css';
import { TONE_COUNT, toneIndex, toneTitleLength } from './studioTones';

/**
 * Bìa khi bộ truyện chưa có ảnh: nền screentone kiểu manga + tên truyện như logo tựa truyện.
 * Tên vẽ từ data-title nên phần bìa chỉ để trang trí; tên thật nằm ở tiêu đề của thẻ.
 */
export const ScreentoneCover: React.FC<{
  id: string;
  title: string;
  testId?: string;
  compact?: boolean;
}> = ({ id, title, testId = 'screentone-cover', compact = false }) => {
  const displayTitle = compact
    ? title
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w.charAt(0))
        .join('')
        .toUpperCase() || title
    : title;
  return (
    <div
      className={`ws-tone-art ws-tone-art-portrait ws-tone-${toneIndex(id, TONE_COUNT)} ws-pattern-${toneIndex(`${id}#pattern`, 4)}`}
      data-testid={testId}
      aria-hidden='true'
    >
      <span
        className='ws-tone-title'
        data-title={displayTitle}
        data-len={toneTitleLength(displayTitle)}
      />
    </div>
  );
};

/**
 * Ô vuông nhỏ của studio (menu chuyển studio): cùng tông/hoa văn với thẻ ở màn chọn studio,
 * chữ cái đầu của tên studio làm "logo". `tone` lấy từ `studioToneMap` để khớp màu thẻ.
 */
export const StudioToneThumb: React.FC<{ id: string; name: string; tone?: number }> = ({
  id,
  name,
  tone,
}) => {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join('') || '?';
  return (
    <div
      className={`ws-tone-art ws-tone-art-thumb ws-tone-${tone ?? toneIndex(id, TONE_COUNT)} ws-pattern-${toneIndex(`${id}#pattern`, 4)}`}
      data-testid={`studio-tone-thumb-${id}`}
      aria-hidden='true'
    >
      <span className='ws-tone-title' data-title={initials} />
    </div>
  );
};
