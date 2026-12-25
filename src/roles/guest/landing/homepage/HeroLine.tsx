import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from '@/lib/i18n';

type Point = readonly [number, number];

const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
const add = (a: Point, x: number, y: number): Point => [a[0] + x, a[1] + y];
const curve = (...p: Point[]) => `C${p.map((q) => q.join(' ')).join(' ')}`;

/** Điểm neo của vòng mực, trên hệ 1000 x 1000 của ảnh nhân vật; ngòi bút ở (14, 949). */
const SWEEP: Point[] = [
  [-78.6, 1021],
  [-218, 1053],
  [-366.2, 1054.2],
  [-514.4, 1055.4],
  [-671.4, 1025.7],
  [-783.5, 958],
  [-895.7, 890.3],
  [-966, 783.7],
  [-904, 641],
];
const LOOP: Point[] = [
  [-718, 299],
  [-203, 650],
  [-532, 814],
  [-861, 978],
  [-671, 175],
  [-57, 302],
  [240, 365],
  [503, 295],
  [733, 92],
];

/** Một nét mực: từ ngòi bút, gạch chân tiêu đề, rồi lượn thành vòng khi cuộn. */
export function HeroLine() {
  const { lang } = useTranslation('landing');
  const svg = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const line = svg.current!;
    const hero = line.closest<HTMLElement>('.hero')!;
    const frame = line.parentElement!;
    const title = frame.querySelector('h1')!;
    const words = title.querySelector('em')!;
    const intro = title.parentElement!;
    const pen = frame.querySelector('.pen')!;
    const [tie, loop] = line.querySelectorAll('path');

    const paint = () => {
      const stage = frame.getBoundingClientRect();
      const box = pen.getBoundingClientRect();
      if (!box.width) return;
      const style = getComputedStyle(line);
      const p = Number(style.getPropertyValue('--p'));
      const phone = style.getPropertyValue('--stacked').trim() === '1';
      const size = box.width / 1000;
      const nib: Point = [box.left - stage.left + 14 * size, box.top - stage.top + 949 * size];
      const place = ([x, y]: Point): Point =>
        add(nib, (x - 14) * size * (phone ? -0.88 : 1), (y - 949) * size * (phone ? 1.2 : 1));

      // Vị trí thật của gạch chân sau khi tiêu đề trượt, xoay và thu nhỏ.
      const css = getComputedStyle(title);
      const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat);
      const matrix = new DOMMatrix(css.transform === 'none' ? '' : css.transform);
      const on = (x: number): Point => {
        const y = words.offsetTop + words.offsetHeight;
        const q = matrix.transformPoint({ x: x - ox, y: y - oy });
        return [
          intro.offsetLeft + title.offsetLeft + ox + q.x,
          intro.offsetTop + title.offsetTop + oy + q.y,
        ];
      };
      const gap = words.offsetHeight * 0.06;
      const right = on(words.offsetLeft + words.offsetWidth + gap);
      let left = on(words.offsetLeft - gap);
      // Trên điện thoại, kéo gạch chân ra sát lề để nét không đè lên phần mô tả.
      const margin = stage.width * 0.08;
      if (phone && left[0] > margin)
        left = mix(right, left, (right[0] - margin) / (right[0] - left[0]));
      const [near, far] = phone ? [left, right] : [right, left];
      const ux = (far[0] - near[0]) / 3;
      const uy = (far[1] - near[1]) / 3;

      // Khi tiêu đề khuất sau nhân vật, nét rời chữ và trở về vòng lượn đầy đủ.
      const [from, to] = phone ? [0.27, 0.42] : [0.33, 0.5];
      const k = Math.min(1, Math.max(0, (p - from) / (to - from)));
      const free = k * k * (3 - 2 * k);
      const sweep = SWEEP.map(place);
      const reach = Math.abs(nib[1] - near[1]);
      const edge = sweep[8];
      const turn: Point = [
        phone ? Math.max(edge[0], far[0] + 60) : Math.min(edge[0], far[0] - 60),
        far[1] - reach * 0.22,
      ];
      const start = place(LOOP[0]);
      const tied: Point[] = [
        phone ? [near[0] - 28, nib[1] - reach * 0.45] : add(nib, -reach * 0.25, reach * 0.2),
        phone ? add(near, -34, 6) : add(near, reach * 0.45, (-uy * reach * 0.45) / Math.abs(ux)),
        near,
        add(near, ux, uy),
        add(far, -ux, -uy),
        far,
        add(far, (turn[0] - far[0]) * 0.55, (uy * (turn[0] - far[0]) * 0.55) / ux),
        add(turn, (edge[0] - start[0]) * 0.3, (edge[1] - start[1]) * 0.3),
        turn,
      ];
      const path = tied.map((q, i) => mix(q, sweep[i], free));
      // Hai tay nắm ở mỗi điểm nối luôn thẳng hàng để nét không gãy góc.
      for (const i of [2, 5]) {
        const [a, q, b] = [path[i - 1], path[i], path[i + 1]];
        const [bx, by] = [b[0] - a[0], b[1] - a[1]];
        const span = Math.hypot(bx, by) || 1;
        const before = Math.hypot(q[0] - a[0], q[1] - a[1]) / span;
        const after = Math.hypot(b[0] - q[0], b[1] - q[1]) / span;
        path[i - 1] = add(q, -bx * before, -by * before);
        path[i + 1] = add(q, bx * after, by * after);
      }
      const end = path[8];
      const rest = LOOP.map(place).map((q) => add(q, end[0] - edge[0], end[1] - edge[1]));

      tie.setAttribute('d', `M${nib.join(' ')}${curve(...path.slice(0, 6))}`);
      loop.setAttribute('d', `M${path[5].join(' ')}${curve(...path.slice(6), ...rest)}`);
      line.setAttribute('stroke-width', String(Math.max(4, 11 * size)));
    };

    paint();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint);
    for (const el of [frame, pen, title]) observer?.observe(el);
    for (const type of ['act', 'focusin', 'focusout']) hero.addEventListener(type, paint);
    document.fonts?.addEventListener('loadingdone', paint);
    return () => {
      observer?.disconnect();
      for (const type of ['act', 'focusin', 'focusout']) hero.removeEventListener(type, paint);
      document.fonts?.removeEventListener('loadingdone', paint);
    };
  }, [lang]);

  return (
    <svg className='hero-line' ref={svg} fill='none' aria-hidden='true'>
      <path />
      <path className='loop' pathLength='1' />
    </svg>
  );
}
