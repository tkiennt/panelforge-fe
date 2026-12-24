import { useEffect, type RefObject } from 'react';

const rise = (seen: number, act: HTMLElement) =>
  seen >= 0.3 ? 1 : seen <= 0 ? 0 : Number(act.style.getPropertyValue('--p'));

/**
 * Ghi tiến độ cuộn 0..1 vào biến CSS `--p` của từng phần tử `[data-act]`.
 * `top`: từ lúc chạm mép trên; `pin`: quãng đứng yên; `flow`: từ lúc ló ra đến lúc khuất;
 * `rise`: bật lên 1 khi hiện được 30%, chỉ về 0 khi đã khuất hẳn để lần sau chạy lại.
 * Khi người dùng tắt chuyển động thì không gắn gì, CSS giữ trạng thái hoàn chỉnh.
 */
export function useScrollActs(root: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    const el = root.current;
    const motion = window.matchMedia?.('(prefers-reduced-motion: no-preference)');
    if (!enabled || !el || !motion?.matches) return;
    const acts = [...el.querySelectorAll<HTMLElement>('[data-act]')];
    let frame = 0;
    const paint = () => {
      frame = 0;
      const vh = window.innerHeight;
      // Phần đệm dưới bằng chiều cao thanh menu cố định trên điện thoại.
      const dock = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      const boxes = acts.map((act) => act.getBoundingClientRect());
      acts.forEach((act, i) => {
        const { top, height } = boxes[i];
        const raw =
          act.dataset.act === 'top'
            ? -top / height
            : act.dataset.act === 'pin'
              ? -top / Math.max(height - vh, 1)
              : act.dataset.act === 'rise'
                ? rise((vh - dock - top) / height, act)
                : (vh - top) / (vh + height);
        const p = Math.min(1, Math.max(0, raw)).toFixed(4);
        if (act.style.getPropertyValue('--p') === p) return;
        act.style.setProperty('--p', p);
        act.dispatchEvent(new CustomEvent('act', { detail: Number(p) }));
      });
    };
    const queue = () => {
      frame ||= requestAnimationFrame(paint);
    };
    el.classList.add('moves');
    paint();
    const size = new ResizeObserver(queue);
    size.observe(el);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      el.classList.remove('moves');
    };
  }, [root, enabled]);
}
