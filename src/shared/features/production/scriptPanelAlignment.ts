import { useLayoutEffect, useState, type RefObject } from 'react';

/** Ba cột Kịch bản · Ảnh vẽ · Nhận xét chỉ đứng cạnh nhau từ 1101px (cùng mốc lưới của tab Đọc). */
const SIDE_BY_SIDE_QUERY = '(min-width: 1101px)';

export interface ScriptGroupMeasure {
  /** Đỉnh khung trên trang, tính theo tỉ lệ chiều cao trang (0–1); `null` khi dòng không gắn khung. */
  topRatio: number | null;
  /** Chiều cao nhóm dòng kịch bản, không tính khoảng đệm phía trên. */
  height: number;
}

/**
 * Khoảng đệm trên từng nhóm để tiêu đề "Khung n" nằm ngang đỉnh khung n trên ảnh.
 * Nhóm chỉ bị đẩy xuống, không kéo lên: kịch bản khung trước dài hơn khung tranh thì nhóm sau
 * nối tiếp ngay dưới với khoảng cách tối thiểu `gap`.
 */
export const computeScriptGroupSpacers = (
  artOffset: number,
  artHeight: number,
  groups: ScriptGroupMeasure[],
  gap: number,
): number[] => {
  let cursor = 0;
  return groups.map((group, idx) => {
    const minGap = idx > 0 ? gap : 0;
    const target = group.topRatio == null ? null : artOffset + group.topRatio * artHeight;
    const spacer = target == null ? minGap : Math.max(minGap, Math.round(target - cursor));
    cursor += spacer + group.height;
    return spacer;
  });
};

/**
 * Đo vị trí ảnh trang so với danh sách kịch bản rồi tính khoảng đệm cho từng nhóm khung.
 * Con trực tiếp của `listRef` là các nhóm theo thứ tự, mỗi nhóm mang `data-panel-top` (tỉ lệ) nếu có.
 * Màn hẹp (cột xếp chồng) hoặc chưa có ảnh/khung thì trả về đệm mặc định.
 */
export const useScriptPanelAlignment = (
  listRef: RefObject<HTMLElement | null>,
  artRef: RefObject<HTMLElement | null>,
  layoutKey: string,
  gap: number,
): number[] | null => {
  const [spacers, setSpacers] = useState<number[] | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const art = artRef.current;
    if (!list || !art || typeof window.matchMedia !== 'function') {
      setSpacers(null);
      return;
    }
    const media = window.matchMedia(SIDE_BY_SIDE_QUERY);

    const measure = () => {
      const groups = Array.from(list.children) as HTMLElement[];
      if (!media.matches || groups.every((el) => el.dataset.panelTop === undefined)) {
        setSpacers((prev) => (prev === null ? prev : null));
        return;
      }
      const artRect = art.getBoundingClientRect();
      // Danh sách là flex dọc không đệm trên: nhóm đầu bắt đầu từ đỉnh danh sách cộng đệm của nó.
      const next = computeScriptGroupSpacers(
        artRect.top - list.getBoundingClientRect().top,
        artRect.height,
        groups.map((el) => ({
          topRatio: el.dataset.panelTop === undefined ? null : Number(el.dataset.panelTop),
          height: el.offsetHeight,
        })),
        gap,
      );
      setSpacers((prev) =>
        prev && prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next,
      );
    };

    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(art);
    Array.from(list.children).forEach((el) => observer?.observe(el));
    media.addEventListener('change', measure);
    return () => {
      observer?.disconnect();
      media.removeEventListener('change', measure);
    };
  }, [listRef, artRef, layoutKey, gap]);

  return spacers;
};
