import { useRef } from 'react';

/**
 * Shared keyboard navigation (ArrowRight, ArrowLeft, Home, End) for horizontal tablists
 * (`Tabs` and `SegTabs`). Skips IME composition events.
 */
export function useTabListKeyboard<T extends { id: string }>(
  items: readonly T[],
  onChange: (id: string) => void,
) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const selectAt = (index: number) => {
    const item = items[index];
    if (!item) return;
    onChange(item.id);
    buttons.current[index]?.focus();
  };

  const setButtonRef = (index: number) => (node: HTMLButtonElement | null) => {
    buttons.current[index] = node;
  };

  const handleKeyDown = (index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.nativeEvent.isComposing || items.length === 0) return;
    if (event.key === 'ArrowRight') selectAt((index + 1) % items.length);
    else if (event.key === 'ArrowLeft') selectAt((index - 1 + items.length) % items.length);
    else if (event.key === 'Home') selectAt(0);
    else if (event.key === 'End') selectAt(items.length - 1);
    else return;
    event.preventDefault();
  };

  return { buttons, setButtonRef, handleKeyDown };
}
