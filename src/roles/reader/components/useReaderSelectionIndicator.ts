import { useLayoutEffect, useState } from 'react';

const ACTIVE_BUTTON =
  'button:is([aria-selected="true"], [aria-current="true"], [aria-pressed="true"])';

/** Follow the selected control using layout offsets, independent of hover and scroll transforms. */
export function useReaderSelectionIndicator<T extends HTMLElement>(selection: string) {
  const [container, setContainer] = useState<T | null>(null);

  useLayoutEffect(() => {
    if (!container) return;

    const measure = () => {
      const active = container.querySelector<HTMLButtonElement>(ACTIVE_BUTTON);
      if (!active) {
        delete container.dataset.indicatorReady;
        return;
      }

      container.style.setProperty('--reader-selection-x', `${active.offsetLeft}px`);
      container.style.setProperty('--reader-selection-y', `${active.offsetTop}px`);
      container.style.setProperty('--reader-selection-width', `${active.offsetWidth}px`);
      container.style.setProperty('--reader-selection-height', `${active.offsetHeight}px`);
      container.dataset.indicatorReady = 'true';
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    container.querySelectorAll('button').forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [container, selection]);

  return setContainer;
}
